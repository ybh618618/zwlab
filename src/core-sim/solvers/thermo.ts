// Thermal solver: Newton cooling, continuous heating, boiling/evaporation, crystallization,
// thermal stress and dilution heat/density/mass-fraction helpers.
import type { SimEvent, SolidMorphology, VesselChemState } from '../types'
import { SPECIES } from '../catalog/species'
import { DENSITY_TABLES } from '../catalog/ions'

export const WATER_Kb = 0.512
export const WATER_Kvap_J_per_mol = 40700

const WATER_DENSITY_TABLE: [number, number][] = [
  [0, 0.99984],
  [10, 0.9997],
  [20, 0.99821],
  [25, 0.99705],
  [30, 0.99565],
  [40, 0.9922],
  [50, 0.98805],
  [60, 0.9832],
  [80, 0.9718],
  [100, 0.9584],
]

function interpolateTable(table: [number, number][], x: number): number {
  const sorted = [...table].sort((a, b) => a[0] - b[0])
  if (x <= sorted[0][0]) return sorted[0][1]
  if (x >= sorted[sorted.length - 1][0]) {
    const last = sorted[sorted.length - 1]
    const prev = sorted[sorted.length - 2]
    const slope = (last[1] - prev[1]) / (last[0] - prev[0])
    return Math.max(0.5, last[1] + slope * (x - last[0]))
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const [x0, y0] = sorted[i]
    const [x1, y1] = sorted[i + 1]
    if (x >= x0 && x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
  }
  return sorted[sorted.length - 1][1]
}

export function waterDensity(tempC = 25): number {
  return interpolateTable(WATER_DENSITY_TABLE, tempC)
}

/** g/mL from molarity for a solute, interpolating standard density tables. */
export function solutionDensity(concentrationM: number, soluteId: string, tempC = 25): number {
  const c = Math.max(0, concentrationM)
  const table = DENSITY_TABLES[soluteId] ?? DENSITY_TABLES[soluteId.split(':')[0]]
  let rho: number
  if (table) {
    rho = interpolateTable(table, c)
  } else {
    const spec = SPECIES[soluteId] ?? SPECIES[soluteId.split(':')[0]]
    const molarMass = spec?.molarMass ?? 58.44
    const base = waterDensity(tempC)
    rho = base + (c * molarMass * 0.65) / 1000
  }
  if (tempC !== 25) rho *= waterDensity(tempC) / waterDensity(25)
  return Math.max(0.5, rho)
}

/** Mass fraction in percent (0-100) from molarity, solute and optional density. */
export function massFraction(concentrationM: number, soluteId: string, density?: number): number {
  const spec = SPECIES[soluteId] ?? SPECIES[soluteId.split(':')[0]]
  const molarMass = spec?.molarMass ?? 0
  if (!(concentrationM > 0) || !(molarMass > 0)) return 0
  const rho = density && density > 0 ? density : solutionDensity(concentrationM, soluteId)
  const percent = (concentrationM * molarMass) / (1000 * rho) * 100
  if (!Number.isFinite(percent)) return 0
  return Math.max(0, Math.min(100, percent))
}

const DILUTION_HEAT_KJ_PER_MOL: Record<string, number> = {
  'H2SO4:conc': -95,
  H2SO4: -95,
  'HCl:conc': -75,
  HCl: -75,
  'HNO3:conc': -35,
  HNO3: -35,
  H3PO4: -20,
  CH3COOH: -1.5,
  'NaOH:s': -44.5,
  NaOH: -44.5,
}

/** Enthalpy of dilution in kJ (negative = exothermic) for acid mmol in water mmol. */
export function dilutionHeat(amountAcidMmol: number, waterMmol: number, acidId: string): number {
  const perMol = DILUTION_HEAT_KJ_PER_MOL[acidId] ?? DILUTION_HEAT_KJ_PER_MOL[acidId.split(':')[0]]
  if (!perMol || !(amountAcidMmol > 0) || !(waterMmol > 0)) return 0
  const acidMol = amountAcidMmol / 1000
  // full hydration needs about 2 mol water per mol strong acid
  const waterFactor = Math.min(1, waterMmol / (amountAcidMmol * 2))
  return perMol * acidMol * waterFactor
}

export function dilutionSafety(acidId: string, waterIntoAcid: boolean): { safe: boolean; message: string } {
  const isConc = acidId.includes('conc') || acidId === 'H2SO4'
  if (waterIntoAcid && isConc) {
    return { safe: false, message: '不能把水倒入浓酸：局部剧烈放热会使酸液沸腾飞溅，应将浓酸沿器壁缓慢倒入水中并搅拌。' }
  }
  return { safe: true, message: '应将浓酸缓慢加入水中并不断搅拌，及时散热。' }
}

/** Mix/dilute an acid in a vessel, updating temperature and reporting safe/unsafe dilution. */
export function mixDilution(
  vessel: VesselChemState,
  acidId: string,
  acidMmol: number,
  waterMmol: number,
  opts: { waterIntoAcid?: boolean; timeMs?: number } = {},
): { events: SimEvent[]; deltaT: number; splashed: boolean } {
  const events: SimEvent[] = []
  const atMs = opts.timeMs ?? 0
  const heatKJ = dilutionHeat(acidMmol, waterMmol, acidId)
  if (heatKJ !== 0) {
    const cap = heatCapacityJK(vessel)
    const deltaT = (-heatKJ * 1000) / cap
    vessel.temperatureC += deltaT
    events.push({
      type: 'temperature-change',
      atMs,
      severity: 'info',
      message: '稀释放热，温度变化 ' + deltaT.toFixed(2) + ' °C',
      data: { deltaT, deltaH_kJ: heatKJ, temperatureC: vessel.temperatureC },
    })
  }
  const safety = dilutionSafety(acidId, !!opts.waterIntoAcid)
  if (!safety.safe) {
    events.push({
      type: 'spill',
      atMs,
      severity: 'danger',
      message: safety.message,
      data: { splash: true, acidId, waterIntoAcid: true },
    })
  }
  return { events, deltaT: heatKJ === 0 ? 0 : (-heatKJ * 1000) / heatCapacityJK(vessel), splashed: !safety.safe }
}

export function heatCapacityJK(vessel: VesselChemState): number {
  let c = 80
  if (vessel.aqueous) c += Math.max(0, vessel.aqueous.volumeMl) * (vessel.aqueous.density || 1) * 4.18
  if (vessel.organic) c += Math.max(0, vessel.organic.volumeMl) * (vessel.organic.density || 1) * 2.0
  for (const s of vessel.solids) {
    const mm = SPECIES[s.speciesId]?.molarMass ?? 50
    c += (s.mmol / 1000) * mm * 0.5
  }
  return Math.max(30, c)
}

export function coolingCoefficient(vessel: VesselChemState): number {
  const vol = (vessel.aqueous?.volumeMl ?? 0) + (vessel.organic?.volumeMl ?? 0)
  if (vol <= 0) return 0.003
  if (vol <= 50) return 0.018
  if (vol <= 200) return 0.012
  return 0.007
}

/** Newton cooling rate in positive °C/s (temperature falls toward ambient). */
export function coolingRate(vessel: VesselChemState, ambientC = 25): number {
  return coolingCoefficient(vessel) * Math.max(0, vessel.temperatureC - ambientC)
}

export const CRYSTAL_FORM: Record<string, string> = {
  KNO3: 'KNO3:s',
  NaNO3: 'NaNO3:s',
  'NH4NO3': 'NH4NO3:s',
  NH4Cl: 'NH4Cl:s',
  KCl: 'KCl:s',
  NaCl: 'NaCl:s',
  Na2SO4: 'Na2SO4:s',
  Na2CO3: 'Na2CO3:s',
  NaHCO3: 'NaHCO3:s',
  CuSO4: 'CuSO4·5H2O',
  Na2SO3: 'Na2SO3:s',
  Na2S: 'Na2S:s',
  Na2SiO3: 'Na2SiO3:s',
  MgCl2: 'MgCl2:s',
  AgNO3: 'AgNO3:s',
  KMnO4: 'KMnO4:s',
  KClO3: 'KClO3:s',
  'Ca(OH)2': 'Ca(OH)2:s',
  NaOH: 'NaOH:s',
  KOH: 'KOH:s',
  CuCl2: 'CuCl2:s',
  C6H12O6: 'C6H12O6',
  C12H22O11: 'C12H22O11',
  CuSO4_s: 'CuSO4:s',
}

const SOLUBILITY_CURVES: Record<string, number[]> = {
  KNO3: [1.32, 3.13, 6.32, 10.88, 16.72, 24.32],
  NaNO3: [6.1, 7.6, 9.2, 11.0, 12.9, 15.0],
  'NH4NO3': [14.8, 23.8, 37, 52, 72, 92],
  NH4Cl: [5.5, 6.9, 8.56, 10.33, 12.27, 14.47],
  KCl: [3.7, 4.56, 5.37, 6.13, 6.87, 7.59],
  NaCl: [6.1, 6.15, 6.27, 6.39, 6.57, 6.81],
  CuSO4: [0.9, 1.3, 1.78, 2.5, 3.45, 4.7],
  'Ca(OH)2': [0.025, 0.022, 0.019, 0.016, 0.013, 0.01],
}

/** Saturation concentration (mol/L) of a solute at temperature tempC. */
export function solubilityAt(soluteId: string, tempC: number): number | undefined {
  const curve = SOLUBILITY_CURVES[soluteId]
  const t = Math.max(0, Math.min(100, tempC))
  if (curve) {
    const idx = t / 20
    const lo = Math.min(4, Math.floor(idx))
    return curve[lo] + (curve[lo + 1] - curve[lo]) * (idx - lo)
  }
  const spec = SPECIES[soluteId]
  if (spec?.solubility25M === undefined) return undefined
  const dH = spec.dissolutionHeatKJPerMol ?? 20
  const T = tempC + 273.15
  const factor = Math.exp(-((dH * 1000) / 8.314) * (1 / T - 1 / 298.15))
  return Math.min(spec.solubility25M * 50, spec.solubility25M * factor)
}

export function crystallizeExcess(vessel: VesselChemState, tempC: number, events: SimEvent[], atMs: number): void {
  const aq = vessel.aqueous
  if (!aq || aq.volumeMl <= 0) return
  for (const [id, mmol] of Object.entries(aq.species)) {
    if (id === 'H2O' || mmol <= 1e-12) continue
    const crystal = CRYSTAL_FORM[id]
    if (!crystal || !SPECIES[crystal]) continue
    const satM = solubilityAt(id, tempC)
    if (satM === undefined) continue
    const maxMmol = satM * aq.volumeMl
    if (mmol > maxMmol + 1e-9) {
      const excess = mmol - maxMmol
      const left = mmol - excess
      if (left <= 1e-12) delete aq.species[id]
      else aq.species[id] = left
      const existing = vessel.solids.find((s) => s.speciesId === crystal && !s.coatingOn)
      if (existing) existing.mmol += excess
      else {
        const spec = SPECIES[crystal]
        vessel.solids.push({
          speciesId: crystal,
          mmol: excess,
          morphology: (spec?.solidMorphology ?? 'crystal') as SolidMorphology,
          surfaceAreaFactor: 1,
          settlingProgress: 0,
        })
      }
      events.push({
        type: 'precipitation',
        atMs,
        ruleId: 'cooling:' + crystal,
        amountMmol: excess,
        severity: 'info',
        message: (SPECIES[crystal]?.name ?? crystal) + ' 因降温过饱和而结晶析出',
        data: { species: crystal, reason: 'cooling', temperatureC: tempC },
      })
    }
  }
}

function volatileComponents(vessel: VesselChemState): { id: string; mmol: number; bp: number; alpha: number }[] {
  const comps: { id: string; mmol: number; bp: number; alpha: number }[] = []
  if (vessel.aqueous) {
    const waterMmol =
      vessel.aqueous.species.H2O !== undefined
        ? vessel.aqueous.species.H2O
        : vessel.aqueous.volumeMl * 55.5
    if (waterMmol > 0) comps.push({ id: 'H2O', mmol: waterMmol, bp: 100, alpha: 1 })
    for (const [id, mmol] of Object.entries(vessel.aqueous.species)) {
      if (id === 'H2O' || mmol <= 0) continue
      const spec = SPECIES[id]
      if (!spec || spec.phase !== 'l' || !spec.waterMiscible || spec.boilingPoint === undefined) continue
      comps.push({ id, mmol, bp: spec.boilingPoint, alpha: id === 'C2H5OH' ? 2.3 : id === 'CH3OH' ? 2.7 : id === 'CH3COCH3' ? 3.1 : id === 'CH3COOH' ? 0.6 : 1 })
    }
  }
  if (vessel.organic) {
    for (const [id, mmol] of Object.entries(vessel.organic.species)) {
      if (mmol <= 0) continue
      const spec = SPECIES[id]
      if (!spec || spec.boilingPoint === undefined) continue
      comps.push({ id, mmol, bp: spec.boilingPoint, alpha: 1 })
    }
  }
  return comps
}

/** Boiling point in °C (boiling-point elevation for aqueous solutions; mixture boiling for volatile liquids). */
export function boilingPointOf(vessel: VesselChemState): number {
  const hasAq = !!vessel.aqueous && vessel.aqueous.volumeMl > 0
  const hasOrg = !!vessel.organic && vessel.organic.volumeMl > 0
  if (!hasAq && !hasOrg) return Number.POSITIVE_INFINITY
  if (hasAq) {
    const aq = vessel.aqueous!
    const waterMmol = aq.species.H2O !== undefined ? aq.species.H2O : aq.volumeMl * 55.5
    const comps = volatileComponents(vessel).filter((c) => c.id === 'H2O' || SPECIES[c.id]?.waterMiscible)
    const totalVolatile = comps.reduce((s, c) => s + c.mmol, 0)
    let baseTb = 100
    if (totalVolatile > 0 && comps.length > 1) {
      baseTb = comps.reduce((s, c) => s + (c.mmol / totalVolatile) * c.bp, 0)
    }
    let particles = 0
    const volatileIds = new Set(comps.map((c) => c.id))
    for (const [id, mmol] of Object.entries(aq.species)) {
      if (id === 'H2O' || mmol <= 0) continue
      if (volatileIds.has(id)) continue
      const spec = SPECIES[id]
      const ionCount = spec?.ions ? Object.values(spec.ions).reduce((s, n) => s + n, 0) : 1
      particles += mmol * Math.max(1, ionCount)
    }
    const waterKg = (waterMmol * 18.015) / 1e6
    const molality = waterKg > 1e-12 ? particles / 1000 / waterKg : 0
    const elevation = Math.min(25, WATER_Kb * molality)
    return baseTb + elevation
  }
  const comps = volatileComponents(vessel)
  if (!comps.length) return 100
  const total = comps.reduce((s, c) => s + c.mmol, 0)
  return comps.reduce((s, c) => s + (c.mmol / total) * c.bp, 0)
}

/** Approximate vapour composition (mole fractions) for distillation (e.g. ethanol-water enrichment). */
export function vaporComposition(vessel: VesselChemState): Record<string, number> {
  const comps = volatileComponents(vessel)
  const weighted = comps.map((c) => ({ id: c.id, w: c.mmol * c.alpha }))
  const total = weighted.reduce((s, c) => s + c.w, 0)
  const out: Record<string, number> = {}
  if (total <= 0) return out
  for (const c of weighted) out[c.id] = c.w / total
  return out
}

export interface ThermalStressOptions {
  hasMesh?: boolean
  heated?: boolean
  ambientC?: number
  vesselKey?: string
}

export function thermalStressCheck(
  vessel: VesselChemState,
  opts: ThermalStressOptions = {},
): { stress: number; cracked: boolean; reason?: string } {
  const T = vessel.temperatureC
  const ambient = opts.ambientC ?? 25
  const thin = (opts.vesselKey ?? '').includes('tube') || (opts.vesselKey ?? '').includes('test')
  const noMesh = opts.hasMesh === false
  if (opts.heated && noMesh && T > (thin ? 140 : 200)) {
    return { stress: 1 + (T - 200) / 100, cracked: true, reason: '未垫石棉网直接加热导致局部过热，玻璃受热不均而炸裂' }
  }
  if (opts.heated && T > (opts.hasMesh ? 480 : 420)) {
    return { stress: 1.2, cracked: true, reason: '干烧温度过高，玻璃软化炸裂' }
  }
  if (T > 150 && ambient < 0) {
    return { stress: 1.1, cracked: true, reason: '热玻璃骤冷产生热应力而炸裂' }
  }
  const stress = opts.heated ? Math.min(0.95, Math.max(0, (T - ambient) / 500) + (noMesh ? 0.25 : 0)) : Math.max(0, (T - ambient) / 600)
  return { stress, cracked: false }
}

function addDryResidue(vessel: VesselChemState, speciesId: string, mmol: number): void {
  if (!(mmol > 1e-12)) return
  if (!vessel.dryResidue) vessel.dryResidue = []
  const existing = vessel.dryResidue.find((s) => s.speciesId === speciesId)
  if (existing) existing.mmol += mmol
  else {
    const spec = SPECIES[speciesId]
    vessel.dryResidue.push({
      speciesId,
      mmol,
      morphology: (spec?.phase === 's' ? spec.solidMorphology ?? 'powder' : 'crystal') as SolidMorphology,
      surfaceAreaFactor: 1,
      settlingProgress: 0,
    })
  }
}

/** Evaporate water/organic solvent from the liquid phases; returns evaporated amounts (mmol). */
export function evaporate(
  vessel: VesselChemState,
  energyJ: number,
  tempC: number,
  events: SimEvent[],
  atMs: number,
): number {
  if (!(energyJ > 0)) return 0
  const vapor = vaporComposition(vessel)
  let remainingEnergy = energyJ
  const evaporated: Record<string, number> = {}
  if (vessel.aqueous && vessel.aqueous.volumeMl > 0) {
    const waterMmol =
      vessel.aqueous.species.H2O !== undefined
        ? vessel.aqueous.species.H2O
        : vessel.aqueous.volumeMl * 55.5
    for (const [id, frac] of Object.entries(vapor)) {
      if (frac <= 0) continue
      const isWater = id === 'H2O'
      const available = isWater ? waterMmol : (vessel.aqueous.species[id] ?? 0) + (vessel.organic?.species[id] ?? 0) * 0
      if (available <= 1e-12) continue
      const dvapKJ = isWater ? 40.7 : (id === 'C2H5OH' ? 38.6 : id === 'CH3OH' ? 35.2 : id === 'CH3COCH3' ? 29.2 : 40)
      const maxByEnergy = remainingEnergy / (dvapKJ * 1000) * 1000 // kJ/(kJ/mol) = mol -> *1000 mmol
      const want = Math.min(available, maxByEnergy * Math.min(1, frac * 2))
      if (!(want > 1e-12)) continue
      remainingEnergy -= (want / 1000) * dvapKJ * 1000
      if (isWater) {
        if (vessel.aqueous.species.H2O !== undefined) {
          vessel.aqueous.species.H2O = Math.max(0, vessel.aqueous.species.H2O - want)
          if (vessel.aqueous.species.H2O <= 1e-12) delete vessel.aqueous.species.H2O
        }
        vessel.aqueous.volumeMl = Math.max(0, vessel.aqueous.volumeMl - (want * 18.015) / 1000)
      } else {
        const aqHave = vessel.aqueous.species[id] ?? 0
        const takeAq = Math.min(aqHave, want)
        if (takeAq > 0) {
          vessel.aqueous.species[id] = aqHave - takeAq
          if (vessel.aqueous.species[id] <= 1e-12) delete vessel.aqueous.species[id]
        }
        let rest = want - takeAq
        if (rest > 1e-12 && vessel.organic) {
          const orgHave = vessel.organic.species[id] ?? 0
          const takeOrg = Math.min(orgHave, rest)
          if (takeOrg > 0) {
            vessel.organic.species[id] = orgHave - takeOrg
            if (vessel.organic.species[id] <= 1e-12) delete vessel.organic.species[id]
            vessel.organic.volumeMl = Math.max(0, vessel.organic.volumeMl - (takeOrg * (SPECIES[id]?.molarMass ?? 50)) / (1000 * (SPECIES[id]?.density ?? 1)))
            rest -= takeOrg
          }
        }
      }
      evaporated[id] = (evaporated[id] ?? 0) + want
      const gasKey = isWater ? 'H2O:g' : id
      vessel.gasMmol[gasKey] = (vessel.gasMmol[gasKey] ?? 0) + want
    }
    if (vessel.aqueous.volumeMl <= 0.05) {
      // dry out: solutes become dry residue
      const residues: { speciesId: string; mmol: number }[] = []
      for (const [id, mmol] of Object.entries(vessel.aqueous.species)) {
        if (id === 'H2O' || mmol <= 1e-12) continue
        const solidId = CRYSTAL_FORM[id] ?? (SPECIES[id + ':s'] ? id + ':s' : id)
        addDryResidue(vessel, solidId, mmol)
        residues.push({ speciesId: solidId, mmol })
      }
      vessel.aqueous = undefined
      events.push({
        type: 'notice',
        atMs,
        severity: 'info',
        message: '溶液蒸干，溶质转化为固体残留',
        data: { dry: true, residues, temperatureC: tempC },
      })
    }
  } else if (vessel.organic && vessel.organic.volumeMl > 0) {
    for (const [id, mmol] of Object.entries(vessel.organic.species)) {
      if (mmol <= 1e-12) continue
      const spec = SPECIES[id]
      const dvapKJ = spec?.boilingPoint !== undefined && spec.boilingPoint < 80 ? 32 : 40
      const maxMmol = (remainingEnergy / (dvapKJ * 1000)) * 1000
      const take = Math.min(mmol, maxMmol)
      if (!(take > 1e-12)) continue
      remainingEnergy -= (take / 1000) * dvapKJ * 1000
      vessel.organic.species[id] = mmol - take
      if (vessel.organic.species[id] <= 1e-12) delete vessel.organic.species[id]
      vessel.organic.volumeMl = Math.max(0, vessel.organic.volumeMl - (take * (spec?.molarMass ?? 100)) / (1000 * (spec?.density ?? 1)))
      vessel.gasMmol[id] = (vessel.gasMmol[id] ?? 0) + take
      evaporated[id] = (evaporated[id] ?? 0) + take
    }
    if (vessel.organic.volumeMl <= 0.01) {
      for (const [id, mmol] of Object.entries(vessel.organic.species)) {
        if (mmol > 1e-12) addDryResidue(vessel, id, mmol)
      }
      vessel.organic = undefined
    }
  }
  if (Object.keys(evaporated).length) {
    events.push({
      type: 'phase-boil',
      atMs,
      severity: 'info',
      message: '液体沸腾并蒸发',
      amountMmol: Object.values(evaporated).reduce((s, n) => s + n, 0),
      data: { evaporated, vapor, temperatureC: tempC },
    })
  }
  return Object.values(evaporated).reduce((s, n) => s + n, 0)
}

export interface ThermoStepOptions {
  ambientC?: number
  heated?: boolean
  heatPowerW?: number
  targetC?: number
  hasMesh?: boolean
  vesselKey?: string
  timeMs?: number
}

/** Advance thermal state by dtSeconds (mutates vessel). */
export function stepThermo(
  vessel: VesselChemState,
  dtSeconds: number,
  opts: ThermoStepOptions = {},
): { events: SimEvent[]; cracked?: boolean } {
  const events: SimEvent[] = []
  const dt = Math.max(0, dtSeconds)
  if (!(dt > 0)) return { events, cracked: false }
  const atMs = opts.timeMs ?? 0
  const ambient = opts.ambientC ?? 25
  const heated = !!opts.heated
  const powerW = opts.heatPowerW ?? 300
  const hasLiquid = (!!vessel.aqueous && vessel.aqueous.volumeMl > 0) || (!!vessel.organic && vessel.organic.volumeMl > 0)
  const nSub = Math.min(2000, Math.max(1, Math.ceil(dt / 0.25)))
  const subDt = dt / nSub
  let cracked = false
  let dryBurnWarned = false
  for (let sub = 0; sub < nSub; sub++) {
    const cap = heatCapacityJK(vessel)
    const k = coolingCoefficient(vessel)
    if (heated) {
      let effectivePower = powerW
      if (opts.targetC !== undefined && vessel.temperatureC >= opts.targetC) effectivePower = 0
      if (effectivePower > 0) {
        const loss = k * cap * (vessel.temperatureC - ambient)
        const usable = Math.max(0, effectivePower - loss)
        let dT = (usable * subDt) / cap
        if (opts.targetC !== undefined && vessel.temperatureC + dT > opts.targetC) {
          dT = Math.max(0, opts.targetC - vessel.temperatureC)
        }
        vessel.temperatureC += dT
      } else if (opts.targetC !== undefined && vessel.temperatureC > opts.targetC) {
        vessel.temperatureC = Math.max(opts.targetC, vessel.temperatureC - k * (vessel.temperatureC - opts.targetC) * subDt)
      }
      if (!hasLiquid && vessel.temperatureC > 250 && !dryBurnWarned) {
        dryBurnWarned = true
        events.push({
          type: 'notice',
          atMs,
          severity: 'danger',
          message: '容器内无液体，正在干烧，请立即停止加热',
          data: { dryBurn: true, temperatureC: vessel.temperatureC },
        })
      }
      const stress = thermalStressCheck(vessel, { hasMesh: opts.hasMesh, heated: true, ambientC: ambient, vesselKey: opts.vesselKey })
      if (stress.cracked) {
        cracked = true
        events.push({
          type: 'vessel-crack',
          atMs,
          severity: 'danger',
          message: stress.reason ?? '容器因热应力炸裂',
          data: { stress: stress.stress, temperatureC: vessel.temperatureC, hasMesh: opts.hasMesh },
        })
        break
      }
      if (hasLiquid) {
        const bp = boilingPointOf(vessel)
        if (vessel.temperatureC >= bp - 0.05) {
          vessel.temperatureC = Math.min(vessel.temperatureC, bp)
          const energyJ = powerW * subDt
          evaporate(vessel, energyJ, vessel.temperatureC, events, atMs)
        }
      }
    } else if (vessel.temperatureC > ambient + 1e-6) {
      const newT = ambient + (vessel.temperatureC - ambient) * Math.exp(-k * subDt)
      vessel.temperatureC = newT
      if (hasLiquid && vessel.aqueous) crystallizeExcess(vessel, vessel.temperatureC, events, atMs)
    }
    vessel.temperatureC = Math.max(-273.15, Math.min(3500, vessel.temperatureC))
  }
  if (!heated && vessel.aqueous) crystallizeExcess(vessel, vessel.temperatureC, events, atMs)
  return { events, cracked }
}

/** Alias used by distillation integrations (vapour composition at the boiling head). */
export const distillVaporComposition = vaporComposition
