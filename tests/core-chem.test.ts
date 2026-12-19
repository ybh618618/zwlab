import { describe, expect, it } from 'vitest'
import type { SolidEntry, VesselChemState } from '../src/core-sim/types'
import {
  SPECIES,
  ORGANIC_SPECIES,
  DEFAULT_CONCENTRATIONS,
  SATURATION_CONCENTRATIONS,
  getSpecies,
  searchSpecies,
  speciesByIon,
  speciesByGroup,
  allSpecies,
  formatChemicalFormula,
  defaultConcentrationOf,
  saturationLimitM,
  chargeOf,
  auditSpecies,
  type CoreSpeciesSpec,
} from '../src/core-sim/catalog/species'
import {
  KSP_TABLE,
  DENSITY_TABLES,
  AMPHOTERIC,
  FLAME_COLORS,
  INDICATORS,
  WATER_KW,
  waterKw,
  indicatorColorAt,
  indicatorColorName,
} from '../src/core-sim/catalog/ions'
import {
  RULES_V2,
  ORGANIC_RULES,
  CLASSIC_INORGANIC_RULES,
  getRule,
  rulesByMedium,
  LEGACY_RULE_INDEX_TO_KEY,
  auditRules,
  checkRuleBalance,
} from '../src/core-sim/catalog/rules'
import {
  waterKw as equilibriumWaterKw,
  solvePH,
  distributionFractions,
  equilibrateVessel,
  precipitate,
  dissolvePrecipitates,
  complexDissolve,
  titrationPH,
  titrationCurve,
  freeIonConcentrations,
  ionConcentrations,
} from '../src/core-sim/solvers/equilibrium'
import {
  effectiveRate,
  stepKinetics,
  findEligibleRules,
  equilibriumConstantAt,
  reactionQuotient,
} from '../src/core-sim/solvers/kinetics'
import {
  stepThermo,
  coolingRate,
  boilingPointOf,
  dilutionHeat,
  solutionDensity,
  massFraction,
  thermalStressCheck,
  solubilityAt,
  vaporComposition,
  dilutionSafety,
  mixDilution,
} from '../src/core-sim/solvers/thermo'
import { stepPhaseSplit, extractIntoOrganic, drainPhase } from '../src/core-sim/solvers/phaseSplit'

function solid(speciesId: string, mmol: number, surfaceAreaFactor = 1): SolidEntry {
  return { speciesId, mmol, morphology: 'powder', surfaceAreaFactor, settlingProgress: 0 }
}

function makeVessel(
  species: Record<string, number>,
  opts: {
    volumeMl?: number
    solids?: SolidEntry[]
    organic?: { volumeMl: number; species: Record<string, number>; density?: number }
    temperatureC?: number
    gasMmol?: Record<string, number>
    indicators?: Record<string, number>
  } = {},
): VesselChemState {
  const volumeMl = opts.volumeMl ?? 100
  const vessel: VesselChemState = {
    temperatureC: opts.temperatureC ?? 25,
    pressureKPa: 101.3,
    aqueous: { solvent: 'water', volumeMl, density: 1, species: { H2O: volumeMl * 55.5, ...species } },
    solids: opts.solids ?? [],
    gasMmol: opts.gasMmol ?? {},
    indicators: opts.indicators ?? {},
    headspaceMl: 100,
  }
  if (opts.organic) {
    vessel.organic = {
      solvent: 'organic',
      volumeMl: opts.organic.volumeMl,
      density: opts.organic.density ?? 1,
      species: { ...opts.organic.species },
    }
  }
  return vessel
}

function strongStrongPH(ca: number, va: number, cb: number, vb: number): number {
  const nA = ca * va
  const nB = cb * vb
  const V = va + vb
  if (Math.abs(nA - nB) < 1e-12) return 7
  if (nA > nB) return -Math.log10((nA - nB) / V)
  return 14 + Math.log10((nB - nA) / V)
}

describe('core-chem catalog', () => {
  it('物种库覆盖 313 无机 + 32 核心有机并补全物理常数/检索字段', () => {
    const audit = auditSpecies()
    expect(audit.legacy).toBe(313)
    expect(audit.organicCore).toBeGreaterThanOrEqual(32)
    expect(Object.keys(SPECIES).length).toBeGreaterThanOrEqual(313 + 32)
    expect(audit.missingFields).toEqual([])
    expect(audit.overSaturated).toEqual([])
    expect(audit.misclassified).toEqual([])
    expect(allSpecies().length).toBe(Object.keys(SPECIES).length)
    const required = [
      'CH4', 'C2H4', 'C2H2', 'C6H6', 'C7H8', 'C6H14', 'CCl4', 'C2H5Br', 'C2H5OH', 'CH3CHO', 'CH3COOH',
      'CH3COOC2H5', 'C6H5OH', 'HCHO', 'CH3COCH3', 'C6H12O6', 'C12H22O11', 'starch', 'protein', 'oil',
      'Ag(NH3)2OH', 'Cu(OH)2', 'Na2CO3', 'I2:aq', 'HNO3:conc', 'KMnO4', 'Br2:CCl4', 'I2:CCl4',
    ]
    for (const id of required) expect(getSpecies(id), id).toBeDefined()
    expect(ORGANIC_SPECIES.length).toBeGreaterThanOrEqual(32)
    for (const s of ORGANIC_SPECIES) expect(s.id).toBeTruthy()
    for (const id of ['H2O', 'CuSO4·5H2O', 'Na2CO3·10H2O', 'H2SO4:conc']) {
      const s = getSpecies(id) as CoreSpeciesSpec
      expect(s.pinyin, id).toBeTruthy()
      expect(s.pinyinInitials, id).toBeTruthy()
      expect(s.colorHex, id).toBeTruthy()
      expect(s.molarMass, id).toBeGreaterThan(0)
      expect(typeof s.charge, id).toBe('number')
    }
    expect(SPECIES.H2O.molarMass).toBeCloseTo(18.015, 2)
    expect(SPECIES['CuSO4·5H2O'].molarMass).toBeCloseTo(249.68, 1)
    expect(SPECIES['Na2CO3·10H2O'].molarMass).toBeCloseTo(286.14, 1)
    expect(SPECIES.C2H5OH.functionalGroups).toContain('醇')
    expect(SPECIES.CH3CHO.functionalGroups).toContain('醛')
    expect(SPECIES.C2H5OH.density).toBeCloseTo(0.789, 2)
    expect(SPECIES.C2H5OH.boilingPoint).toBeCloseTo(78.3, 1)
  })

  it('化学式两位结晶水渲染与卤水分类修正', () => {
    expect(SPECIES['Na2CO3·10H2O'].formula).toBe('Na₂CO₃·10H₂O')
    expect(SPECIES['CuSO4·5H2O'].formula).toBe('CuSO₄·5H₂O')
    expect(SPECIES['Fe2O3·3H2O'].formula).toBe('Fe₂O₃·3H₂O')
    expect(formatChemicalFormula('Na2CO3·10H2O')).toBe('Na₂CO₃·10H₂O')
    expect(SPECIES['Na2CO3·10H2O'].formula).not.toContain('·₁')
    for (const id of ['Cl2:aq', 'Br2:aq', 'I2:aq', 'O3:aq']) expect(SPECIES[id].group).not.toBe('盐')
    expect(SPECIES['Cl2:aq'].group).toBe('溶液')
  })

  it('默认浓度、Br2/H2O2 校准与饱和上限', () => {
    expect(DEFAULT_CONCENTRATIONS.Br2).toBeCloseTo(19.5, 1)
    expect(DEFAULT_CONCENTRATIONS.H2O2).toBeCloseTo(9.8, 1)
    expect(DEFAULT_CONCENTRATIONS['HCl:conc']).toBeCloseTo(12, 1)
    expect(DEFAULT_CONCENTRATIONS['HNO3:conc']).toBeCloseTo(15, 1)
    expect(DEFAULT_CONCENTRATIONS['H2SO4:conc']).toBeCloseTo(18, 1)
    expect(SPECIES.Br2.defaultConcentrationM).toBeCloseTo(19.5, 1)
    expect(SPECIES.H2O2.defaultConcentrationM).toBeCloseTo(9.8, 1)
    for (const s of allSpecies()) {
      if (s.phase !== 'aq') continue
      expect(defaultConcentrationOf(s.id), s.id).toBeLessThanOrEqual(saturationLimitM(s.id) + 1e-9)
      if (s.solubility25M !== undefined) expect(SATURATION_CONCENTRATIONS[s.id]).toBeCloseTo(s.solubility25M, 5)
    }
    expect(defaultConcentrationOf('I2:aq')).toBeLessThanOrEqual(SPECIES['I2:aq'].solubility25M ?? Infinity)
  })

  it('四维检索支持中文/俗名/化学式/全拼/首字母/离子/官能团/学段', () => {
    expect(searchSpecies('乙醇')[0].id).toBe('C2H5OH')
    expect(searchSpecies('酒精')[0].id).toBe('C2H5OH')
    expect(searchSpecies('C2H5OH')[0].id).toBe('C2H5OH')
    expect(searchSpecies('C2H6O')[0].id).toBe('C2H5OH')
    expect(searchSpecies('yichun')[0].id).toBe('C2H5OH')
    expect(searchSpecies('yc')[0].id).toBe('C2H5OH')
    for (const [q, id] of [
      ['小苏打', 'NaHCO3'],
      ['胆矾', 'CuSO4·5H2O'],
      ['纯碱', 'Na2CO3'],
      ['双氧水', 'H2O2'],
      ['电石', 'CaC2'],
      ['新制Cu(OH)2', 'Cu(OH)2'],
      ['碘水', 'I2:aq'],
      ['浓硝酸', 'HNO3:conc'],
    ] as const) {
      expect(searchSpecies(q).some((s) => s.id === id), q).toBe(true)
    }
    expect(speciesByIon('Cu2+').some((s) => s.id === 'CuSO4')).toBe(true)
    expect(speciesByIon('SO4^2-').some((s) => s.id === 'CuSO4')).toBe(true)
    expect(speciesByIon('SO42-').some((s) => s.id === 'CuSO4')).toBe(true)
    expect(speciesByIon('NH4+').some((s) => s.id === 'NH4Cl')).toBe(true)
    expect(speciesByIon('CO3^2-').some((s) => s.id === 'Na2CO3')).toBe(true)
    expect(speciesByIon('Fe3+').some((s) => s.id === 'FeCl3')).toBe(true)
    const aldehydes = speciesByGroup('醛').map((s) => s.id)
    expect(aldehydes).toContain('CH3CHO')
    expect(aldehydes).toContain('HCHO')
    expect(searchSpecies('', { ion: 'Cu2+' }).every((s) => speciesByIon('Cu2+').some((x) => x.id === s.id))).toBe(true)
    const stage = searchSpecies('', { stage: '高中选修' })
    expect(stage.length).toBeGreaterThan(0)
    expect(stage.every((s) => (s.stages ?? []).includes('高中选修'))).toBe(true)
    expect(chargeOf('NaCl')).toBe(0)
    expect(chargeOf('CuSO4')).toBe(0)
  })

  it('ions.ts 提供 Ksp 约 60+、密度表、焰色、连续指示剂与 Kw(T)', () => {
    expect(Object.keys(KSP_TABLE).length).toBeGreaterThanOrEqual(60)
    for (const [key, entry] of Object.entries(KSP_TABLE)) {
      expect(SPECIES[entry.species], key).toBeDefined()
      expect(entry.ksp25).toBeGreaterThan(0)
      expect(Object.keys(entry.ions).length).toBeGreaterThan(0)
    }
    for (const acid of ['H2SO4', 'HCl', 'NaOH', 'HNO3']) expect(DENSITY_TABLES[acid]?.length).toBeGreaterThan(1)
    expect(AMPHOTERIC['Al(OH)3']).toBeDefined()
    expect(AMPHOTERIC['Zn(OH)2']).toBeDefined()
    for (const el of ['Na', 'K', 'Ca', 'Cu', 'Rb', 'Cs', 'Sr']) expect(FLAME_COLORS[el], el).toBeTruthy()
    expect(waterKw(25)).toBeCloseTo(1e-14, 15)
    expect(WATER_KW.pKw(25)).toBeCloseTo(14, 6)
    expect(waterKw(100)).toBeGreaterThan(waterKw(25) * 5)
    expect(waterKw(0)).toBeLessThan(waterKw(25))
    expect(equilibriumWaterKw(100)).toBeCloseTo(waterKw(100), 18)
    for (const id of ['phenol', 'methyl', 'litmus', 'universal']) {
      const spec = INDICATORS[id]
      expect(spec, id).toBeDefined()
      expect(spec.transition[1]).toBeGreaterThan(spec.transition[0])
      expect(indicatorColorAt(id, 0)).not.toBe('')
      expect(indicatorColorName(id, 0)).toBe(spec.acidColor)
      expect(indicatorColorName(id, 14)).toBe(spec.baseColor)
    }
    const colors = new Set<string>()
    for (let ph = 1; ph <= 14; ph++) colors.add(indicatorColorAt('universal', ph))
    expect(colors.size).toBeGreaterThanOrEqual(5)
    expect(indicatorColorAt('phenol', 9.1)).not.toBe(indicatorColorAt('phenol', 7))
    expect(indicatorColorAt('methyl', 3.7)).not.toBe(indicatorColorAt('methyl', 1))
  })
})

describe('core-chem reaction rules', () => {
  it('旧 699 条规则稳定映射且全部物种存在、元素守恒', () => {
    expect(LEGACY_RULE_INDEX_TO_KEY.length).toBe(699)
    expect(new Set(LEGACY_RULE_INDEX_TO_KEY).size).toBe(699)
    const rulesWithLegacy = LEGACY_RULE_INDEX_TO_KEY.filter((id) => getRule(id))
    expect(rulesWithLegacy.length).toBe(699)
    const audit = auditRules()
    expect(audit.legacyRules).toBe(699)
    expect(audit.unbalanced).toEqual([])
    expect(audit.missingSpecies).toEqual([])
    expect(audit.duplicateIds).toEqual([])
    expect(audit.legacyMapped).toBe(699)
    expect(audit.organicRules).toBeGreaterThanOrEqual(32)
    for (const r of RULES_V2) {
      expect(checkRuleBalance(r).ok, r.id).toBe(true)
      expect(r.deltaH_kJPerMol).toBeTypeOf('number')
      expect(r.baseRate).toBeGreaterThan(0)
      expect(r.activationFactor).toBeGreaterThan(0)
    }
    expect(RULES_V2.length).toBe(699 + ORGANIC_RULES.length + CLASSIC_INORGANIC_RULES.length)
    expect(CLASSIC_INORGANIC_RULES.length).toBeGreaterThanOrEqual(5)
    expect(rulesByMedium('aq').length).toBeGreaterThan(0)
  })

  it('核心有机规则覆盖乙烯/乙醇/酯化/银镜/斐林/苯酚/卤代烃/碘仿/甲烷苯取代', () => {
    const required = [
      'organic.ethylene.hydrogenation',
      'organic.ethylene.bromination.water',
      'organic.ethylene.bromination.ccl4',
      'organic.ethylene.permanganate.acidic',
      'organic.ethanol.catalytic-oxidation',
      'organic.ethanol.sodium',
      'organic.ethanol.dehydration',
      'organic.ethanol.esterification',
      'organic.ethyl-acetate.hydrolysis.base',
      'organic.acetaldehyde.silver-mirror',
      'organic.acetaldehyde.fehlings',
      'organic.phenol.ferric-chloride',
      'organic.phenol.bromine-water',
      'organic.bromoethane.hydrolysis',
      'organic.bromoethane.elimination',
      'organic.acetone.iodoform',
      'organic.methane.chlorination.mono',
      'organic.benzene.nitration',
      'organic.benzene.bromination',
      'organic.starch.iodine',
      'organic.silver-ammonia.prepare.2',
      'organic.calcium-carbide.acetylene',
    ]
    for (const id of required) {
      const rule = getRule(id)
      expect(rule, id).toBeDefined()
      expect(checkRuleBalance(rule!).ok, id).toBe(true)
    }
    expect(ORGANIC_RULES.every((r) => checkRuleBalance(r).ok)).toBe(true)
    expect(ORGANIC_RULES.length).toBeGreaterThanOrEqual(32)
    const feHydroxideOxidation = RULES_V2.find(
      (r) => (r.lhs['Fe(OH)2'] ?? 0) > 0 && (r.lhs.O2 ?? 0) > 0 && (r.rhs['Fe(OH)3'] ?? 0) > 0,
    )
    expect(feHydroxideOxidation).toBeDefined()
    expect(SPECIES['Fe(OH)2'].colorHex).not.toBe(SPECIES['Fe(OH)3'].colorHex)
    const cuDilute = RULES_V2.find((r) => (r.lhs.Cu ?? 0) > 0 && (r.lhs.HNO3 ?? 0) > 0 && (r.rhs.NO ?? 0) > 0)
    const cuConc = RULES_V2.find((r) => (r.lhs.Cu ?? 0) > 0 && (r.lhs['HNO3:conc'] ?? 0) > 0 && (r.rhs.NO2 ?? 0) > 0)
    expect(cuDilute).toBeDefined()
    expect(cuConc).toBeDefined()
    expect(cuDilute!.id).not.toBe(cuConc!.id)
  })
})

describe('core-chem equilibrium solver', () => {
  it('4 组滴定曲线与基准误差 < 0.05 pH（HCl/NaOH、HAc/NaOH、HCl/NH3、Na2CO3/HCl 双突跃）', () => {
    // 1) strong acid / strong base
    for (const frac of [0, 0.25, 0.5, 0.9, 0.99, 1, 1.01, 1.5, 2]) {
      const v = frac * 20
      const actual = titrationPH({ speciesId: 'HCl', concM: 0.1, volumeMl: 20 }, { speciesId: 'NaOH', concM: 0.1 }, v)
      const ref = strongStrongPH(0.1, 20, 0.1, v)
      expect(Math.abs(actual - ref), 'HCl/NaOH @' + v).toBeLessThan(0.05)
    }
    // 2) HAc / NaOH buffer + equivalence
    for (const frac of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const v = frac * 20
      const actual = titrationPH({ speciesId: 'CH3COOH', concM: 0.1, volumeMl: 20 }, { speciesId: 'NaOH', concM: 0.1 }, v)
      const ref = 4.76 + Math.log10(frac / (1 - frac))
      expect(Math.abs(actual - ref), 'HAc/NaOH @' + frac).toBeLessThan(0.05)
    }
    const eqHac = titrationPH({ speciesId: 'CH3COOH', concM: 0.1, volumeMl: 20 }, { speciesId: 'NaOH', concM: 0.1 }, 20)
    const refHac = 0.5 * (14 + 4.76 + Math.log10(0.05))
    expect(Math.abs(eqHac - refHac)).toBeLessThan(0.05)
    // 3) NH3 / HCl
    for (const frac of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const v = frac * 20
      const actual = titrationPH({ speciesId: 'NH3·H2O', concM: 0.1, volumeMl: 20 }, { speciesId: 'HCl', concM: 0.1 }, v)
      const ref = 9.25 + Math.log10((1 - frac) / frac)
      expect(Math.abs(actual - ref), 'NH3/HCl @' + frac).toBeLessThan(0.05)
    }
    const eqNh3 = titrationPH({ speciesId: 'NH3·H2O', concM: 0.1, volumeMl: 20 }, { speciesId: 'HCl', concM: 0.1 }, 20)
    const refNh3 = 0.5 * (14 - 4.75 - Math.log10(0.05))
    expect(Math.abs(eqNh3 - refNh3)).toBeLessThan(0.05)
    // 4) Na2CO3 / HCl double jump
    const na = { speciesId: 'Na2CO3', concM: 0.1, volumeMl: 20 }
    const hcl = { speciesId: 'HCl', concM: 0.1 }
    const firstEq = titrationPH(na, hcl, 20)
    expect(Math.abs(firstEq - 0.5 * (6.35 + 10.33))).toBeLessThan(0.05)
    const secondEq = titrationPH(na, hcl, 40)
    const refSecond = 0.5 * (6.35 - Math.log10(2 / 60))
    expect(Math.abs(secondEq - refSecond)).toBeLessThan(0.05)
    const jump1 = titrationPH(na, hcl, 19) - titrationPH(na, hcl, 21)
    const jump2 = titrationPH(na, hcl, 39) - titrationPH(na, hcl, 41)
    expect(jump1).toBeGreaterThan(1)
    expect(jump2).toBeGreaterThan(1.5)
    const curve = titrationCurve(na, hcl, { steps: 24, maxVolumeMl: 48 })
    expect(curve.length).toBe(25)
    const maxDrop = Math.max(...curve.slice(1).map((p, i) => curve[i].pH - p.pH))
    expect(maxDrop).toBeGreaterThan(0.4)
    expect(equilibrateTrend(curve)).toBe(true)
  })

  it('分布分数、盐类水解、稀释与缓冲', () => {
    expect(distributionFractions([4.76], 4.76)).toEqual([0.5, 0.5])
    const carb = distributionFractions([6.35, 10.33], 8.34)
    expect(carb.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 8)
    expect(carb[1]).toBeGreaterThan(0.97)
    expect(distributionFractions([6.35, 10.33], 0)[0]).toBeGreaterThan(0.999)
    const na2co3 = solvePH({ species: { Na2CO3: 0.1 } })
    const kb = 1e-14 / Math.pow(10, -10.33)
    const oh = (-kb + Math.sqrt(kb * kb + 4 * kb * 0.1)) / 2
    expect(Math.abs(na2co3 - (14 + Math.log10(oh)))).toBeLessThan(0.05)
    expect(na2co3).toBeCloseTo(11.63, 1)
    const nh4cl = solvePH({ species: { NH4Cl: 0.1 } })
    expect(Math.abs(nh4cl - 0.5 * (14 - 4.75 - Math.log10(0.1)))).toBeLessThan(0.05)
    const acetate = solvePH({ species: { CH3COONa: 0.1 } })
    expect(Math.abs(acetate - 0.5 * (14 + 4.76 + Math.log10(0.1)))).toBeLessThan(0.05)
    const bicarbonate = solvePH({ species: { NaHCO3: 0.1 } })
    expect(Math.abs(bicarbonate - 0.5 * (6.35 + 10.33))).toBeLessThan(0.05)
    expect(solvePH({ species: { NaCl: 0.1 } })).toBeCloseTo(7, 2)
    const ha0 = solvePH(0.1, 25, { kind: 'acid', pKa: [4.76] })
    const ha1 = solvePH(0.01, 25, { kind: 'acid', pKa: [4.76] })
    const ha2 = solvePH(0.001, 25, { kind: 'acid', pKa: [4.76] })
    expect(ha1 - ha0).toBeGreaterThan(0.45)
    expect(ha1 - ha0).toBeLessThan(0.55)
    expect(ha2 - ha1).toBeGreaterThan(0.45)
    expect(ha2 - ha1).toBeLessThan(0.55)
    expect(solvePH(0.01) - solvePH(0.1)).toBeCloseTo(1, 2)
    const buffer1 = solvePH({ species: { CH3COOH: 0.1, CH3COONa: 0.1 } })
    const buffer2 = solvePH({ species: { CH3COOH: 0.01, CH3COONa: 0.01 } })
    expect(buffer1).toBeCloseTo(4.76, 2)
    expect(Math.abs(buffer1 - buffer2)).toBeLessThan(0.05)
  })

  it('H2SO4 18 mol/L 质量分数≈96% 且不超过 100%，H2O2 30% 校准', () => {
    const rho = solutionDensity(18, 'H2SO4')
    expect(rho).toBeCloseTo(1.835, 2)
    const w = massFraction(18, 'H2SO4')
    expect(w).toBeCloseTo(96.2, 0)
    expect(w).toBeGreaterThan(94)
    expect(w).toBeLessThanOrEqual(100)
    expect(massFraction(40, 'H2SO4')).toBeLessThanOrEqual(100)
    const wH2O2 = massFraction(9.8, 'H2O2', solutionDensity(9.8, 'H2O2'))
    expect(wH2O2).toBeCloseTo(30, 0)
    const mw = SPECIES.NaCl.molarMass
    const rhoNaCl = solutionDensity(1, 'NaCl')
    expect(massFraction(1, 'NaCl', rhoNaCl)).toBeCloseTo((1 * mw) / (1000 * rhoNaCl) * 100, 6)
  })

  it('Ksp 沉淀、酸溶、两性溶解与铜氨/银氨络合', () => {
    const ag = makeVessel({ AgNO3: 2, NaCl: 2 })
    const ev = precipitate(ag)
    expect(ev.some((e) => e.ruleId === 'ksp:AgCl')).toBe(true)
    const agcl = ag.solids.find((s) => s.speciesId === 'AgCl')
    expect(agcl?.mmol).toBeCloseTo(2, 2)
    const free = freeIonConcentrations(ag)
    expect(free['Ag+'] * free['Cl-']).toBeCloseTo(KSP_TABLE.AgCl.ksp25, 12)
    const agInv = ionConcentrations(ag)
    expect(agInv['Ag+'] * 100 + (agcl?.mmol ?? 0)).toBeCloseTo(2, 2)
    const ba = makeVessel({ BaCl2: 1, Na2SO4: 1 })
    precipitate(ba)
    expect(ba.solids.some((s) => s.speciesId === 'BaSO4')).toBe(true)
    const ca = makeVessel({ HCl: 5 }, { solids: [solid('CaCO3', 1)] })
    const dis = dissolvePrecipitates(ca)
    expect(dis.some((e) => e.ruleId === 'ksp-acid:CaCO3')).toBe(true)
    expect(ca.solids.length).toBe(0)
    expect(ca.gasMmol.CO2).toBeCloseTo(1, 2)
    expect(ca.aqueous?.species.CaCl2).toBeCloseTo(1, 2)
    expect(ca.aqueous?.species.HCl).toBeCloseTo(3, 2)
    const al = makeVessel({ NaOH: 3 }, { solids: [solid('Al(OH)3', 2)] })
    dissolvePrecipitates(al)
    expect(al.aqueous?.species.NaAlO2).toBeCloseTo(2, 2)
    expect(al.solids.length).toBe(0)
    const zn = makeVessel({ NaOH: 6 }, { solids: [solid('Zn(OH)2', 2)] })
    dissolvePrecipitates(zn)
    expect(zn.aqueous?.species.Na2ZnO2).toBeCloseTo(2, 2)
    const cu = makeVessel({ 'NH3·H2O': 10 }, { solids: [solid('Cu(OH)2', 2)] })
    complexDissolve(cu)
    expect(cu.solids.length).toBe(0)
    expect(cu.aqueous?.species['Cu(NH3)4(OH)2']).toBeCloseTo(2, 2)
    const agclV = makeVessel({ 'NH3·H2O': 10 }, { solids: [solid('AgCl', 1)] })
    complexDissolve(agclV)
    expect(agclV.solids.length).toBe(0)
    expect(agclV.aqueous?.species['Ag(NH3)2Cl']).toBeCloseTo(1, 2)
    const eq = equilibrateVessel(makeVessel({ AgNO3: 1, NaCl: 1 }))
    expect(eq.ph).toBeCloseTo(7, 1)
    expect(eq.events.some((e) => e.type === 'precipitation')).toBe(true)
  })
})

function equilibrateTrend(curve: { pH: number }[]): boolean {
  for (let i = 1; i < curve.length; i++) if (curve[i].pH > curve[i - 1].pH + 1e-6) return false
  return true
}

describe('core-chem kinetics solver', () => {
  it('Arrhenius 温度/催化剂/浓度影响与宽温域不封顶 100°C', () => {
    const rule = getRule('organic.ethanol.catalytic-oxidation')!
    const ctx = (temperatureC: number, catalysts: string[] = ['Cu']) => ({
      temperatureC,
      catalysts,
      concentrationsM: { C2H5OH: 1, O2: 1 },
      medium: 'any' as const,
    })
    const r200 = effectiveRate(rule, ctx(200))
    const r300 = effectiveRate(rule, ctx(300))
    const r900 = effectiveRate(rule, ctx(900))
    expect(r200).toBeGreaterThan(0)
    expect(r300).toBeGreaterThan(r200)
    expect(r900).toBeGreaterThan(r300)
    expect(Number.isFinite(r900)).toBe(true)
    expect(effectiveRate(rule, ctx(100))).toBe(0)
    expect(effectiveRate(rule, ctx(250, []))).toBe(0)
    const dilute = effectiveRate(rule, { ...ctx(250), concentrationsM: { C2H5OH: 0.01, O2: 0.01 } })
    const conc = effectiveRate(rule, ctx(250))
    expect(conc).toBeGreaterThan(dilute * 10)
    const dec = RULES_V2.find((r) => (r.lhs.CaCO3 ?? 0) > 0 && (r.rhs.CO2 ?? 0) > 0 && (r.rhs.CaO ?? 0) > 0)!
    expect(effectiveRate(dec, { temperatureC: 500, concentrationsM: {} })).toBe(0)
    const d850 = effectiveRate(dec, { temperatureC: 850, concentrationsM: {} })
    const d1000 = effectiveRate(dec, { temperatureC: 1000, concentrationsM: {} })
    expect(d1000).toBeGreaterThan(d850)
    expect(d850).toBeGreaterThan(0)
  })

  it('Fe + CuSO4 动力学镀层、放热与连续步进', () => {
    const vessel = makeVessel({ CuSO4: 5 }, { solids: [solid('Fe', 10)] })
    const rule = RULES_V2.find((r) => (r.lhs.Fe ?? 0) > 0 && (r.lhs.CuSO4 ?? 0) > 0 && (r.rhs.Cu ?? 0) > 0)!
    expect(findEligibleRules(vessel, { ruleIds: [rule.id] }).length).toBe(1)
    const extents: number[] = []
    const events = []
    for (let i = 0; i < 6; i++) {
      const res = stepKinetics(vessel, 0.2, { timeMs: i * 200, ruleIds: [rule.id] })
      extents.push(res.extent[rule.id] ?? 0)
      events.push(...res.events)
    }
    expect(extents[0]).toBeGreaterThan(0)
    expect(extents[0]).toBeGreaterThan(extents[5])
    expect(vessel.temperatureC).toBeGreaterThan(25)
    const copper = vessel.solids.find((s) => s.speciesId === 'Cu')
    expect(copper).toBeDefined()
    expect(copper?.morphology).toBe('coating')
    expect(copper?.coatingOn).toBe('Fe')
    expect(vessel.solids.find((s) => s.speciesId === 'Fe')?.mmol).toBeLessThan(10)
    expect(events.some((e) => e.type === 'reaction-progress' && e.ruleId === rule.id)).toBe(true)
    expect(events.some((e) => e.type === 'temperature-change' && Number(e.data?.deltaT) > 0)).toBe(true)
    expect(events.some((e) => e.data?.coating === true && e.data?.species === 'Cu')).toBe(true)
  })

  it('吸热分解与放热中和', () => {
    const dec = RULES_V2.find((r) => (r.lhs.CaCO3 ?? 0) > 0 && (r.rhs.CO2 ?? 0) > 0 && (r.rhs.CaO ?? 0) > 0)!
    const hot = makeVessel({}, { solids: [solid('CaCO3', 5)], temperatureC: 900 })
    const res = stepKinetics(hot, 2, { timeMs: 0, trigger: '高温', ruleIds: [dec.id] })
    expect(res.extent[dec.id]).toBeCloseTo(5, 1)
    expect(hot.temperatureC).toBeLessThan(900)
    expect(hot.gasMmol.CO2).toBeCloseTo(5, 1)
    expect(res.events.some((e) => e.type === 'temperature-change' && Number(e.data?.deltaT) < 0)).toBe(true)
    const neut = RULES_V2.find((r) => (r.lhs.HCl ?? 0) > 0 && (r.lhs.NaOH ?? 0) > 0 && (r.rhs.H2O ?? 0) > 0)!
    const vessel = makeVessel({ HCl: 2, NaOH: 2 })
    const r2 = stepKinetics(vessel, 1, { timeMs: 0, ruleIds: [neut.id] })
    expect(r2.extent[neut.id]).toBeGreaterThan(0)
    expect(vessel.temperatureC).toBeGreaterThan(25)
  })

  it('可逆反应范特霍夫与平衡趋近', () => {
    const ester = getRule('organic.acetic-acid.esterification')!
    const K25 = equilibriumConstantAt(ester, 25)!
    const K90 = equilibriumConstantAt(ester, 90)!
    expect(K25).toBeGreaterThan(K90)
    const hydrolysis = getRule('organic.ethyl-acetate.hydrolysis.acid')!
    expect(equilibriumConstantAt(hydrolysis, 90)!).toBeGreaterThan(equilibriumConstantAt(hydrolysis, 25)!)
    const vessel = makeVessel({ CH3COOH: 50, C2H5OH: 50 }, { volumeMl: 10, temperatureC: 90 })
    for (let i = 0; i < 120; i++) stepKinetics(vessel, 0.5, { timeMs: i * 500, ruleIds: [ester.id], catalyst: ['H2SO4:conc'] })
    const formed = vessel.organic?.species.CH3COOC2H5 ?? 0
    expect(formed).toBeGreaterThan(5)
    expect(formed).toBeLessThan(50)
    expect(reactionQuotient(ester, vessel)).toBeLessThanOrEqual(K90 * 1.05)
  })

  it('Cu 与浓/稀硝酸竞争通道分别生成 NO2/NO', () => {
    const diluteRule = RULES_V2.find((r) => (r.lhs.Cu ?? 0) > 0 && (r.lhs.HNO3 ?? 0) > 0 && (r.rhs.NO ?? 0) > 0)!
    const concRule = RULES_V2.find((r) => (r.lhs.Cu ?? 0) > 0 && (r.lhs['HNO3:conc'] ?? 0) > 0 && (r.rhs.NO2 ?? 0) > 0)!
    const dilute = makeVessel({ HNO3: 5 }, { solids: [solid('Cu', 2)] })
    const rD = stepKinetics(dilute, 1, { timeMs: 0, ruleIds: [diluteRule.id] })
    expect(rD.extent[diluteRule.id]).toBeGreaterThan(0)
    expect(dilute.gasMmol.NO).toBeGreaterThan(0)
    expect(dilute.gasMmol.NO2 ?? 0).toBe(0)
    const conc = makeVessel({ 'HNO3:conc': 1500 }, { solids: [solid('Cu', 2)] })
    const rC = stepKinetics(conc, 0.2, { timeMs: 0, ruleIds: [concRule.id] })
    expect(rC.extent[concRule.id]).toBeGreaterThan(rD.extent[diluteRule.id])
    expect(conc.gasMmol.NO2).toBeGreaterThan(0)
    expect(conc.gasMmol.NO ?? 0).toBe(0)
    const rateConc = effectiveRate(concRule, { temperatureC: 25, concentrationsM: { 'HNO3:conc': 15 }, catalysts: [] })
    const rateDilute = effectiveRate(diluteRule, { temperatureC: 25, concentrationsM: { HNO3: 0.05 }, catalysts: [] })
    expect(rateConc).toBeGreaterThan(rateDilute * 100)
  })
})

describe('core-chem thermo solver', () => {
  it('牛顿冷却、加热沸腾蒸发、干烧/蒸干残留与沸点升高', () => {
    const cool = makeVessel({}, { volumeMl: 100, temperatureC: 90 })
    expect(coolingRate(cool, 25)).toBeGreaterThan(0)
    const r = stepThermo(cool, 1, { ambientC: 25 })
    expect(cool.temperatureC).toBeLessThan(90)
    expect(cool.temperatureC).toBeGreaterThan(85)
    expect(r.cracked).toBe(false)
    for (let i = 0; i < 60; i++) stepThermo(cool, 1, { ambientC: 25 })
    expect(cool.temperatureC).toBeLessThan(70)
    expect(cool.temperatureC).toBeGreaterThan(25)
    const pure = makeVessel({}, { volumeMl: 100 })
    const salt = makeVessel({ NaCl: 100 }, { volumeMl: 100 })
    expect(boilingPointOf(pure)).toBeCloseTo(100, 1)
    expect(boilingPointOf(salt)).toBeCloseTo(101.02, 1)
    expect(boilingPointOf(salt)).toBeGreaterThan(100.5)
    // evaporation to dryness with NaCl residue
    const ev = makeVessel({ NaCl: 2 }, { volumeMl: 10 })
    let dry = false
    let boilEvents = 0
    for (let i = 0; i < 160 && !dry; i++) {
      const res = stepThermo(ev, 1, { heated: true, heatPowerW: 400, hasMesh: true, ambientC: 25, timeMs: i * 1000 })
      boilEvents += res.events.filter((e) => e.type === 'phase-boil').length
      if (res.events.some((e) => e.data?.dry === true)) dry = true
    }
    expect(dry).toBe(true)
    expect(ev.aqueous).toBeUndefined()
    expect(boilEvents).toBeGreaterThan(0)
    expect((ev.gasMmol['H2O:g'] ?? 0)).toBeGreaterThan(400)
    const residue = ev.dryResidue ?? []
    expect(residue.find((s) => s.speciesId === 'NaCl:s')?.mmol).toBeCloseTo(2, 2)
    // dry burning
    const empty = makeVessel({}, { volumeMl: 0 })
    empty.aqueous = undefined
    let dryBurn = false
    for (let i = 0; i < 60; i++) {
      const res = stepThermo(empty, 1, { heated: true, heatPowerW: 400, hasMesh: true, ambientC: 25 })
      if (res.events.some((e) => e.data?.dryBurn === true)) dryBurn = true
    }
    expect(dryBurn).toBe(true)
  })

  it('热应力/石棉网、冷却析晶与稀释放热/安全稀释', () => {
    const hot: VesselChemState = { temperatureC: 250, pressureKPa: 101.3, solids: [], gasMmol: {}, indicators: {} }
    expect(thermalStressCheck(hot, { heated: true, hasMesh: false }).cracked).toBe(true)
    expect(thermalStressCheck(hot, { heated: true, hasMesh: true }).cracked).toBe(false)
    const tube = makeVessel({}, { volumeMl: 0 })
    tube.aqueous = undefined
    const cracked = stepThermo(tube, 60, { heated: true, heatPowerW: 400, hasMesh: false, ambientC: 25 })
    expect(cracked.cracked).toBe(true)
    expect(cracked.events.some((e) => e.type === 'vessel-crack')).toBe(true)
    const kn = makeVessel({ KNO3: 60 }, { volumeMl: 10, temperatureC: 25 })
    const ev = stepThermo(kn, 0.1, { ambientC: 25 })
    const crystals = kn.solids.find((s) => s.speciesId === 'KNO3:s')
    expect(crystals?.mmol).toBeGreaterThan(10)
    expect((kn.aqueous?.species.KNO3 ?? 0) + (crystals?.mmol ?? 0)).toBeCloseTo(60, 2)
    expect(ev.events.some((e) => e.type === 'precipitation' && e.data?.reason === 'cooling')).toBe(true)
    expect(solubilityAt('KNO3', 25)).toBeCloseTo(3.93, 2)
    expect(solubilityAt('KNO3', 90)).toBeCloseTo(20.52, 1)
    expect(dilutionHeat(100, 5000, 'H2SO4')).toBeCloseTo(-9.5, 1)
    expect(dilutionHeat(100, 5000, 'H2SO4')).toBeLessThan(0)
    expect(dilutionHeat(100, 5000, 'H2SO4')).toBeLessThan(dilutionHeat(100, 100, 'H2SO4'))
    expect(dilutionSafety('H2SO4:conc', true).safe).toBe(false)
    expect(dilutionSafety('H2SO4:conc', false).safe).toBe(true)
    const d = makeVessel({}, { volumeMl: 100 })
    const bad = mixDilution(d, 'H2SO4:conc', 100, 5000, { waterIntoAcid: true })
    expect(bad.splashed).toBe(true)
    expect(bad.events.some((e) => e.type === 'spill' && e.severity === 'danger')).toBe(true)
    expect(d.temperatureC).toBeGreaterThan(25)
    const d2 = makeVessel({}, { volumeMl: 100 })
    const good = mixDilution(d2, 'H2SO4:conc', 100, 5000, { waterIntoAcid: false })
    expect(good.splashed).toBe(false)
    expect(d2.temperatureC).toBeGreaterThan(25)
  })

  it('乙醇-水蒸馏气相富集与沸点', () => {
    const v = makeVessel({ C2H5OH: 1000 }, { volumeMl: 18 })
    const vapor = vaporComposition(v)
    expect(vapor.C2H5OH).toBeGreaterThan(0.5)
    expect(vapor.H2O).toBeGreaterThan(0)
    expect((vapor.C2H5OH ?? 0) + (vapor.H2O ?? 0)).toBeCloseTo(1, 6)
    const bp = boilingPointOf(v)
    expect(bp).toBeGreaterThan(78)
    expect(bp).toBeLessThan(100)
  })
})

describe('core-chem phase split solver', () => {
  it('I2 从水相萃取到 CCl4 相 KD≈85 且质量守恒、可逐相放液', () => {
    const vessel = makeVessel({ 'I2:aq': 1 }, { organic: { volumeMl: 100, density: 1.59, species: { CCl4: 100 } } })
    const events = stepPhaseSplit(vessel, { shake: true, timeMs: 1000 })
    const aq = vessel.aqueous?.species['I2:aq'] ?? 0
    const org = vessel.organic?.species['I2:CCl4'] ?? 0
    expect(aq + org).toBeCloseTo(1, 8)
    const ratio = (org / 100) / (aq / 100)
    expect(ratio).toBeCloseTo(85, 0)
    const extraction = events.find((e) => e.type === 'extraction')
    expect(extraction).toBeDefined()
    expect(Number(extraction?.data?.ratio)).toBeCloseTo(85, 0)
    const split = events.find((e) => e.type === 'phase-split')
    expect(split?.data?.layers).toBe(2)
    expect(split?.data?.organicOnTop).toBe(false)
    const direct = makeVessel({ 'I2:aq': 1 }, { organic: { volumeMl: 100, species: { CCl4: 100 } } })
    extractIntoOrganic(direct, 'I2:aq', 50)
    expect((direct.organic?.species['I2:CCl4'] ?? 0) / (direct.aqueous?.species['I2:aq'] ?? 1)).toBeCloseTo(50, 0)
    const drain = drainPhase(vessel, 'organic', 100)
    expect(drain[0].type).toBe('flow')
    expect(vessel.organic).toBeUndefined()
    expect(vessel.aqueous?.species['I2:aq']).toBeCloseTo(1 / 86, 6)
  })

  it('互溶判定与萃取后相密度/分层', () => {
    const ethanolOrg = makeVessel({}, { organic: { volumeMl: 50, species: { C2H5OH: 850 } } })
    const ev = stepPhaseSplit(ethanolOrg, { shake: true })
    expect(ethanolOrg.organic).toBeUndefined()
    expect(ethanolOrg.aqueous?.species.C2H5OH).toBeCloseTo(850, 3)
    expect(ev.some((e) => e.type === 'phase-split' && e.data?.merged === true)).toBe(true)
    const ccl4 = makeVessel({}, { organic: { volumeMl: 50, species: { CCl4: 500 } } })
    const ev2 = stepPhaseSplit(ccl4, { shake: true })
    expect(ccl4.organic).toBeDefined()
    expect(ev2.some((e) => e.type === 'phase-split' && e.data?.organicOnTop === false)).toBe(true)
  })
})
