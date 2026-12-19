import { describe, expect, it } from 'vitest'
import * as sim from '../src/core-sim/index'

const addV = (s: sim.WorldState, key: string, id: number, x = 0, y = 0) =>
  sim.applyCommand(s, { type: 'add-vessel', vessel: sim.createVessel(key, id, x, y) }).state
const run = (s: sim.WorldState, cmd: sim.Command) => sim.applyCommand(s, cmd)
const addS = (s: sim.WorldState, id: number, speciesId: string, opts: { mmol?: number; volumeMl?: number; concentrationM?: number } = {}) =>
  sim.applyCommand(s, { type: 'add-species', vesselId: id, speciesId, ...opts }).state
const v = (s: sim.WorldState, id: number) => s.vessels.find((item) => item.id === id)!
const edge = (id: string, kind: sim.ApparatusEdge['kind'], from: [number, string], to: [number, string], extra: Partial<sim.ApparatusEdge> = {}): sim.ApparatusEdge => ({
  id, kind, from: { vesselId: from[0], portId: from[1] }, to: { vesselId: to[0], portId: to[1] }, sealed: false, ...extra,
})

describe('preset tasks removal & apparatus/migration/plugins', () => {
  it('removes preset task module exports from core-sim', () => {
    const ns = sim as Record<string, unknown>
    expect(ns.evaluateTask).toBeUndefined()
    expect(ns.checkWorldTask).toBeUndefined()
    expect(ns.semantic).toBeUndefined()
    expect(ns.TASK_LIBRARY).toBeUndefined()
  })

  it('adds NB apparatus and fixes open/measuring realism flags', () => {
    for (const key of ['buretClamp', 'kipp', 'ammeter', 'voltmeter', 'saltBridge', 'buchner', 'uTube', 'cobaltGlass']) {
      expect(sim.getApparatus(key), key).toBeDefined()
    }
    expect(sim.APPARATUS_SPECS.cylinder.needsMesh).toBe(false)
    expect(sim.APPARATUS_SPECS.cylinder.heatable).toBe(false)
    expect(sim.APPARATUS_SPECS.cylinder.sealable).toBe(false)
    for (const openKey of ['beaker', 'evap', 'water', 'crucible', 'mortar']) {
      expect(sim.APPARATUS_SPECS[openKey].sealable, openKey).toBe(false)
    }
  })

  it('migrateV1ToV2 maps legacy wire to gas-tube and computes organic volumeMl', () => {
    const lab = {
      version: 1, name: 'mig', serial: 5, selected: 1,
      items: [
        { id: 1, key: 'flask', name: 'f', x: 0, y: 0, angle: 0, temp: 25, cap: 250, vol: 0, mix: { CCl4: 100 }, sealed: false, on: false },
        { id: 2, key: 'jar', name: 'j', x: 100, y: 0, angle: 0, temp: 25, cap: 250, vol: 0, mix: {}, sealed: false, on: false },
        { id: 3, key: 'wire', name: '导气管', x: 50, y: 0, angle: 0, temp: 25, cap: 0, vol: 0, mix: {}, sealed: false, on: false, hoseEnds: [{ target: 1 }, { target: 2 }] },
      ],
    }
    const state = sim.migrateV1ToV2(lab)
    expect(state.graph.edges.some((e) => e.kind === 'gas-tube' && e.from.vesselId === 1 && e.to.vesselId === 2)).toBe(true)
    expect(state.graph.edges.some((e) => e.kind === 'wire')).toBe(false)
    expect(v(state, 1).chem.organic?.volumeMl ?? 0).toBeGreaterThan(5)
  })

  it('plugin validator recognizes full core-sim SPECIES catalog (including organics)', () => {
    const res = sim.checkRuleBalance({ id: 'test-org', lhs: { C2H5OH: 1, O2: 3 }, rhs: { CO2: 2, H2O: 3 } })
    expect(res.ok).toBe(true)
    const packRes = sim.validatePack({
      packVersion: 1, packId: 'org-ext', name: 'Organic Ext', species: [],
      rules: [{ id: 'r-org', category: 'combustion', lhs: { C2H5OH: 1, O2: 3 }, rhs: { CO2: 2, H2O: 3 }, baseRate: 1, activationFactor: 1, deltaH_kJPerMol: -1367 }],
    })
    expect(packRes.ok).toBe(true)
  })
})

describe('species & rules realism', () => {
  it('audits cleanly with I2:g, Al(OH)3 Ksp, and calibrated minTempC', () => {
    const spAudit = sim.auditSpecies()
    expect(spAudit.missingFields).toEqual([])
    expect(spAudit.overSaturated).toEqual([])
    expect(spAudit.misclassified).toEqual([])
    expect(sim.SPECIES['I2:g']?.phase).toBe('g')
    expect(sim.KSP_TABLE['Al(OH)3']).toBeDefined()

    const rAudit = sim.auditRules()
    expect(rAudit.unbalanced).toEqual([])
    expect(rAudit.missingSpecies).toEqual([])
    expect(rAudit.duplicateIds).toEqual([])

    const kmno4 = sim.RULES_V2.find((r) => r.lhs['KMnO4:s'] && Object.keys(r.lhs).length === 1)!
    const kclo3Cat = sim.RULES_V2.find((r) => r.lhs['KClO3:s'] && r.catalyst?.includes('MnO2'))!
    const kclo3Uncat = sim.RULES_V2.find((r) => r.lhs['KClO3:s'] && !r.catalyst?.length)!
    const caco3 = sim.RULES_V2.find((r) => r.lhs.CaCO3 && Object.keys(r.lhs).length === 1)!
    const cuH2so4 = sim.RULES_V2.find((r) => r.lhs.Cu && r.lhs['H2SO4:conc'])!
    const hgo = sim.RULES_V2.find((r) => r.lhs.HgO && Object.keys(r.lhs).length === 1)!
    const nh4cl = sim.RULES_V2.find((r) => r.lhs['NH4Cl:s'] && Object.keys(r.lhs).length === 1)!
    expect(kmno4.minTempC).toBeGreaterThanOrEqual(220)
    expect(kclo3Cat.minTempC).toBeGreaterThanOrEqual(180)
    expect(kclo3Uncat.minTempC).toBeGreaterThanOrEqual(350)
    expect(caco3.minTempC).toBeGreaterThanOrEqual(850)
    expect(cuH2so4.minTempC).toBeGreaterThanOrEqual(120)
    expect(hgo.minTempC).toBeGreaterThanOrEqual(400)
    expect(nh4cl.minTempC).toBeGreaterThanOrEqual(300)

    const cuCl2 = sim.RULES_V2.find((r) => r.lhs.Cu && r.lhs.Cl2)!
    const naCl2 = sim.RULES_V2.find((r) => r.lhs.Na && r.lhs.Cl2)!
    expect(cuCl2.medium).toBe('any')
    expect(naCl2.medium).toBe('any')

    const ester = sim.getRule('organic.acetic-acid.esterification')!
    expect(ester.reversible?.logK25).toBeCloseTo(0.60, 2)
    expect(sim.getRule('organic.glucose.fermentation')?.catalyst).toContain('yeast')
    expect(sim.getRule('organic.ethanol.oxidation.acid')?.lhs.KMnO4).toBeGreaterThan(0)
    expect(sim.getRule('organic.acetaldehyde.permanganate.acidic')).toBeDefined()
    expect(sim.getRule('organic.oxalic-acid.permanganate.acidic')).toBeDefined()
    expect(sim.getRule('organic.acetylene.bromination.ccl4')).toBeDefined()
    expect(sim.getRule('classic.thermite')).toBeDefined()
    expect(sim.getRule('classic.no2.dimerization')).toBeDefined()
    expect(sim.getRule('classic.fecl3.hydrolysis')).toBeDefined()
    expect(sim.getRule('classic.iodine.sublimation')).toBeDefined()
  })
})

describe('equilibrium, kinetics, and sensors realism', () => {
  it('fixes Ksp volume unit bug, protects insoluble sulfides, and supports KOH/Ba(OH)2 amphoteric dissolution', () => {
    const vessel: sim.VesselChemState = {
      temperatureC: 25, pressureKPa: 101.3,
      aqueous: { solvent: 'water', volumeMl: 100, density: 1, species: { H2O: 5550, AgNO3: 1, NaCl: 1 } },
      solids: [], gasMmol: {}, indicators: {},
    }
    sim.precipitate(vessel)
    expect(vessel.solids.find((s) => s.speciesId === 'AgCl')?.mmol).toBeCloseTo(1, 2)
    const free = sim.freeIonConcentrations(vessel)
    expect(free['Ag+'] * free['Cl-']).toBeCloseTo(sim.KSP_TABLE.AgCl.ksp25, 11)

    const cus: sim.VesselChemState = {
      temperatureC: 25, pressureKPa: 101.3,
      aqueous: { solvent: 'water', volumeMl: 50, density: 1, species: { H2O: 2775, HCl: 10 } },
      solids: [{ speciesId: 'CuS', mmol: 1, morphology: 'floc', surfaceAreaFactor: 1, settlingProgress: 0 }],
      gasMmol: {}, indicators: {},
    }
    sim.dissolvePrecipitates(cus)
    expect(cus.solids.find((s) => s.speciesId === 'CuS')?.mmol).toBeCloseTo(1, 6)

    const aloh: sim.VesselChemState = {
      temperatureC: 25, pressureKPa: 101.3,
      aqueous: { solvent: 'water', volumeMl: 50, density: 1, species: { H2O: 2775, KOH: 5 } },
      solids: [{ speciesId: 'Al(OH)3', mmol: 2, morphology: 'floc', surfaceAreaFactor: 1, settlingProgress: 0 }],
      gasMmol: {}, indicators: {},
    }
    sim.dissolvePrecipitates(aloh)
    expect(aloh.solids.length).toBe(0)
  })

  it('unifies computePH with equilibrium solver and fixes Nernst voltage + saltBridge cell', () => {
    const na2co3 = sim.createVessel('beaker', 1)
    na2co3.chem.aqueous = { solvent: 'water', volumeMl: 100, density: 1, species: { Na2CO3: 10 } }
    expect(sim.computePH(na2co3)!).toBeGreaterThan(11.3)

    const pureHcl = sim.createVessel('beaker', 2)
    pureHcl.probe = { kind: 'voltage', active: true }
    pureHcl.chem.aqueous = { solvent: 'water', volumeMl: 100, density: 1, species: { HCl: 10 } }
    expect(sim.computeVoltage(pureHcl)).toBe(0)

    const cellLow = sim.createVessel('beaker', 3)
    cellLow.probe = { kind: 'voltage', active: true }
    cellLow.chem.aqueous = { solvent: 'water', volumeMl: 100, density: 1, species: { CuSO4: 1, ZnSO4: 10 } }
    cellLow.chem.solids = [{ speciesId: 'Zn', mmol: 5, morphology: 'strip', surfaceAreaFactor: 1, settlingProgress: 0 }]
    const cellHigh = sim.createVessel('beaker', 4)
    cellHigh.probe = { kind: 'voltage', active: true }
    cellHigh.chem.aqueous = { solvent: 'water', volumeMl: 100, density: 1, species: { CuSO4: 10, ZnSO4: 1 } }
    cellHigh.chem.solids = [{ speciesId: 'Zn', mmol: 5, morphology: 'strip', surfaceAreaFactor: 1, settlingProgress: 0 }]
    expect(sim.computeVoltage(cellHigh)).toBeGreaterThan(sim.computeVoltage(cellLow))

    // Two-vessel galvanic cell connected via saltBridge
    let s = addV(addV(addV(sim.createWorld(), 'beaker', 1), 'beaker', 2), 'saltBridge', 3)
    s = addS(s, 1, 'ZnSO4', { volumeMl: 100, concentrationM: 1 })
    s = addS(s, 1, 'Zn', { mmol: 10 })
    s = addS(s, 2, 'CuSO4', { volumeMl: 100, concentrationM: 1 })
    s = addS(s, 2, 'Cu', { mmol: 10 })
    s = run(s, { type: 'connect-port', edge: edge('sb1', 'wire', [1, 'probe'], [3, 'end0']) }).state
    s = run(s, { type: 'connect-port', edge: edge('sb2', 'wire', [3, 'end1'], [2, 'probe']) }).state
    s = run(s, { type: 'set-sensor', vesselId: 1, kind: 'voltage', active: true }).state
    expect(sim.computeVoltage(v(s, 1), s)).toBeCloseTo(1.10, 1)
  })

  it('fixes dry reactions (no 10 mL water), two-phase media, and silver-mirror wall coating', () => {
    // Dry Cu + Cl2 produces solid CuCl2:s, zero aqueous phase!
    const dryCu: sim.VesselChemState = {
      temperatureC: 500, pressureKPa: 101.3,
      solids: [{ speciesId: 'Cu', mmol: 2, morphology: 'strip', surfaceAreaFactor: 1, settlingProgress: 0 }],
      gasMmol: { Cl2: 2 }, indicators: {},
    }
    sim.stepKinetics(dryCu, 1, { trigger: '点燃' })
    expect(dryCu.aqueous).toBeUndefined()
    expect(dryCu.solids.some((s) => s.speciesId.startsWith('CuCl2'))).toBe(true)

    // Silver-mirror deposits onto 'wall'
    const tollens: sim.VesselChemState = {
      temperatureC: 60, pressureKPa: 101.3,
      aqueous: { solvent: 'water', volumeMl: 20, density: 1, species: { H2O: 1110, CH3CHO: 2, 'Ag(NH3)2OH': 4 } },
      solids: [], gasMmol: {}, indicators: {},
    }
    sim.stepKinetics(tollens, 2, { ruleIds: ['organic.acetaldehyde.silver-mirror'] })
    const agWall = tollens.solids.find((s) => s.speciesId === 'Ag')
    expect(agWall).toBeDefined()
    expect(agWall?.coatingOn).toBe('wall')

    // Two-phase vessel matches both aq and org rules
    const twoPhase: sim.VesselChemState = {
      temperatureC: 25, pressureKPa: 101.3,
      aqueous: { solvent: 'water', volumeMl: 20, density: 1, species: { H2O: 1110, HCl: 2, NaOH: 2 } },
      organic: { solvent: 'organic', volumeMl: 20, density: 1.59, species: { CCl4: 100, 'Br2:CCl4': 2 } },
      solids: [], gasMmol: { C2H4: 1 }, indicators: {},
    }
    const eligible = sim.findEligibleRules(twoPhase)
    expect(eligible.some((r) => r.medium === 'aq')).toBe(true)
    expect(eligible.some((r) => r.medium === 'org')).toBe(true)
  })
})

describe('thermo, world, and commands realism', () => {
  it('heats 10 mL faster than 200 mL, vaporizes H2O:g at boiling, and does NOT crack boiling liquid in upright tube', () => {
    let s = addV(addV(sim.createWorld(), 'beaker', 1), 'beaker', 2)
    s = addS(s, 1, 'H2O', { volumeMl: 10 })
    s = addS(s, 2, 'H2O', { volumeMl: 200 })
    s = run(s, { type: 'toggle-heat', vesselId: 1, active: true, powerW: 300, hasMesh: true }).state
    s = run(s, { type: 'toggle-heat', vesselId: 2, active: true, powerW: 300, hasMesh: true }).state
    for (let i = 0; i < 30; i++) s = sim.stepWorld(s, 50, 10)
    expect(v(s, 1).chem.temperatureC).toBeGreaterThan(v(s, 2).chem.temperatureC + 20)

    // Boiling water in upright test tube does NOT crack
    let t = addV(sim.createWorld(), 'tube', 1)
    t = addS(t, 1, 'H2O', { volumeMl: 5 })
    t = run(t, { type: 'toggle-heat', vesselId: 1, active: true, powerW: 300 }).state
    for (let i = 0; i < 30; i++) t = sim.stepWorld(t, 50, 10)
    expect(v(t, 1).legacy?.cracked).not.toBe(true)
    expect(v(t, 1).chem.temperatureC).toBeLessThanOrEqual(101)
  })

  it('dissolves soluble solids with enthalpy (NaOH heats, NH4NO3 cools)', () => {
    let s = addV(addV(sim.createWorld(), 'beaker', 1), 'beaker', 2)
    s = addS(s, 1, 'H2O', { volumeMl: 50 })
    s = addS(s, 1, 'NaOH:s', { mmol: 50 })
    s = addS(s, 2, 'H2O', { volumeMl: 50 })
    s = addS(s, 2, 'NH4NO3:s', { mmol: 50 })
    for (let i = 0; i < 20; i++) s = sim.stepWorld(s, 50, 10)
    expect(v(s, 1).chem.temperatureC).toBeGreaterThan(26)
    expect(v(s, 2).chem.temperatureC).toBeLessThan(24)
  })

  it('fixes organic density, layer message, grossMassG double-counting, and capMl overflow', () => {
    let s = addV(addV(sim.createWorld(), 'sep', 1), 'beaker', 2)
    s = addS(s, 1, 'H2O', { volumeMl: 20 })
    s = addS(s, 1, 'C6H6', { volumeMl: 20 })
    const benzeneShake = run(s, { type: 'shake-separatory', vesselId: 1 })
    const splitEvt = benzeneShake.events.find((e) => e.type === 'phase-split')
    expect(splitEvt?.message).toContain('上层为有机相')
    expect(splitEvt?.data?.organicOnTop).toBe(true)

    // grossMassG: 100 mL benzene should weigh ~87.9 g + tare, NOT ~176 g!
    let b = addV(sim.createWorld(), 'beaker', 1)
    b = addS(b, 1, 'C6H6', { volumeMl: 100 })
    const tare = sim.APPARATUS_SPECS.beaker.tareMassG
    expect(sim.grossMassG(v(b, 1)) - tare).toBeCloseTo(87.9, 0)

    // capMl overflow emits spill
    let c = addV(sim.createWorld(), 'tube', 1) // capMl = 20
    const over = run(c, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 30 })
    expect(v(over.state, 1).chem.aqueous!.volumeMl).toBeLessThanOrEqual(20)
    expect(over.events.some((e) => e.type === 'spill')).toBe(true)
  })

  it('supports new commands, spatially coupled heat source, and compliance seal-while-heating', () => {
    let s = addV(addV(sim.createWorld(), 'lamp', 1, 100, 300), 'beaker', 2, 100, 180)
    s = addS(s, 2, 'H2O', { volumeMl: 50 })
    s = run(s, { type: 'toggle-heat', vesselId: 1, active: true }).state
    expect(v(s, 2).heat?.active).toBe(true)
    s = run(s, { type: 'toggle-heat', vesselId: 1, active: false }).state
    expect(v(s, 2).heat?.active).toBe(false)

    s = run(s, { type: 'rotate-vessel', vesselId: 2, angle: 180 }).state
    expect(v(s, 2).angle).toBe(180)
    expect(sim.isMouthUp(v(s, 2))).toBe(false)
    s = run(s, { type: 'rename-vessel', vesselId: 2, name: '我的烧杯' }).state
    expect(v(s, 2).name).toBe('我的烧杯')
    s = run(s, { type: 'stir', vesselId: 2, durationS: 3 }).state
    s = run(s, { type: 'set-electrolysis', vesselId: 2, active: true }).state
    s = run(s, { type: 'set-light', vesselId: 2, active: true }).state
    s = run(s, { type: 'set-gas-valves', vesselId: 2, inlet: false }).state
    s = run(s, { type: 'set-display-flags', vesselId: 2, showEquation: true }).state
    s = run(s, { type: 'place-stopper', vesselId: 2, upright: true }).state
    s = run(s, { type: 'read-meniscus', vesselId: 2, sight: 'upward' }).state
    expect(v(s, 2).showEquation).toBe(true)

    const flask = addV(sim.createWorld(), 'flask', 1)
    const heated = run(flask, { type: 'toggle-heat', vesselId: 1, active: true, powerW: 300 }).state
    const diag = sim.diagnoseAction(heated, { type: 'seal-vessel', vesselId: 1, sealed: true })
    expect(diag.some((r) => r.code === 'seal-while-heating' && r.severity === 'danger')).toBe(true)
  })
})

describe('gasNetwork realism', () => {
  it('distinguishes air from pure O2 in splintTest', () => {
    expect(sim.splintTest({}, { airMmol: 10 }).result).toBe('no-change')
    expect(sim.splintTest({ O2: 5 }).result).toBe('relight')
    expect(sim.splintTest({ CO2: 5 }).result).toBe('extinguish')
    expect(sim.splintTest({ H2: 2, O2: 1 }).result).toBe('pop')
  })

  it('uses real wash solution chemistry (brine keeps Cl2, conc H2SO4 keeps Cl2/CO2, NaOH absorbs CO2, limewater precipitates CaCO3)', () => {
    const testWash = (washSpecies: Record<string, number>, gasId: string) => {
      let s = addV(addV(sim.createWorld(), 'gasBag', 1), 'gasWash', 2)
      s = addS(s, 2, 'H2O', { volumeMl: 100 })
      for (const [id, mmol] of Object.entries(washSpecies)) s = addS(s, 2, id, { mmol })
      s = {
        ...s,
        vessels: s.vessels.map((item) => item.id === 1 ? { ...item, chem: { ...item.chem, airMmol: 0, gasMmol: { [gasId]: 20 }, headspaceMl: 250 } } : item),
        graph: sim.addEdge(s.graph, edge('e', 'gas-tube', [1, 'outlet'], [2, 'gas-in-long'])),
      }
      return sim.stepGasNetwork(s, 0.2, [])
    }

    const brineCl2 = testWash({ NaCl: 500 }, 'Cl2')
    expect(v(brineCl2, 2).chem.gasMmol.Cl2 ?? 0).toBeGreaterThan(0)
    expect(v(brineCl2, 2).chem.aqueous!.species.HClO ?? 0).toBe(0)

    const acidCl2 = testWash({ 'H2SO4:conc': 100 }, 'Cl2')
    expect(v(acidCl2, 2).chem.gasMmol.Cl2 ?? 0).toBeGreaterThan(0)

    const naohCo2 = testWash({ NaOH: 50 }, 'CO2')
    expect(v(naohCo2, 2).chem.aqueous!.species.Na2CO3 ?? 0).toBeGreaterThan(0)
    expect(v(naohCo2, 2).chem.aqueous!.species.NaOH ?? 50).toBeLessThan(50)

    const limeCo2 = testWash({ 'Ca(OH)2': 10 }, 'CO2')
    expect(v(limeCo2, 2).chem.solids.some((s) => s.speciesId === 'CaCO3')).toBe(true)
  })
})
