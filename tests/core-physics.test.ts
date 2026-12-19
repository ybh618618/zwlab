import { describe, expect, it } from 'vitest'
import * as sim from '../src/core-sim/index'
import { LEGACY_RULE_INDEX_TO_KEY } from '../src/core-sim/catalog/rules'

const addV = (state: sim.WorldState, key: string, id: number, x = 0, y = 0): sim.WorldState =>
  sim.applyCommand(state, { type: 'add-vessel', vessel: sim.createVessel(key, id, x, y) }).state
const run = (state: sim.WorldState, command: sim.Command) => sim.applyCommand(state, command)
const v = (state: sim.WorldState, id: number) => state.vessels.find((item) => item.id === id)!
const connect = (state: sim.WorldState, edge: sim.ApparatusEdge): sim.WorldState => {
  const result = sim.applyCommand(state, { type: 'connect-port', edge })
  return result.state
}
const edge = (id: string, kind: sim.ApparatusEdge['kind'], from: [number, string], to: [number, string], extra: Partial<sim.ApparatusEdge> = {}): sim.ApparatusEdge => ({
  id, kind, from: { vesselId: from[0], portId: from[1] }, to: { vesselId: to[0], portId: to[1] }, sealed: false, ...extra,
})
const addSpecies = (state: sim.WorldState, vesselId: number, speciesId: string, opts: { mmol?: number; volumeMl?: number; concentrationM?: number } = {}) =>
  sim.applyCommand(state, { type: 'add-species', vesselId, speciesId, ...opts }).state

describe('器材多端口元数据', () => {
  it('69 器材、角色纠偏、端口模板与兼容性', () => {
    expect(Object.keys(sim.APPARATUS_SPECS).length).toBeGreaterThanOrEqual(69)
    expect(sim.APPARATUS_SPECS.long.role).toBe('addition-funnel')
    expect(sim.APPARATUS_SPECS.mortar.role).toBe('grind')
    expect(sim.APPARATUS_SPECS.wash.role).toBe('wash-bottle')
    expect(sim.APPARATUS_SPECS.syringe.role).toBe('syringe')
    expect(sim.APPARATUS_SPECS.buret.role).toBe('acid-buret')
    expect(sim.APPARATUS_SPECS.rubberBuret.role).toBe('base-buret')
    expect(sim.APPARATUS_SPECS.amber.amber).toBe(true)
    expect(sim.APPARATUS_SPECS.hotplate.heatSource?.adjustable).toBe(true)
    expect(sim.APPARATUS_SPECS.bath.heatSource?.adjustable).toBe(true)
    expect(sim.getApparatus('buretClamp')).toBeTruthy()
    expect(sim.APPARATUS_SPECS.beaker.tareMassG).toBeGreaterThan(0)
    for (const key of ['beaker', 'tube', 'flask', 'round', 'flat', 'cylinder', 'bottle', 'wide', 'amber', 'jar', 'vol', 'buret', 'rubberBuret', 'pipette', 'sep', 'distill', 'gasWash', 'suction', 'twoNeck', 'sideTube', 'glass', 'evap', 'crucible', 'combust']) {
      expect(sim.isClampable(key), key).toBe(true)
    }
    expect(sim.portTemplates('capTube').map((p) => p.id)).toEqual(expect.arrayContaining(['hole-long', 'hole-short']))
    expect(sim.portTemplates('gasWash').map((p) => p.kind)).toEqual(expect.arrayContaining(['gas-in-long', 'gas-out-short']))
    expect(sim.portTemplates('condenser').map((p) => p.kind)).toEqual(expect.arrayContaining(['coolant-in', 'coolant-out']))
    expect(sim.portTemplates('distill').map((p) => p.kind)).toContain('sidearm')
  })
})

describe('气体物理 PV=nRT 与气路', () => {
  it('PV=nRT 压强随温度上升', () => {
    const flask = sim.createVessel('flask', 1)
    flask.sealed = true
    flask.chem.headspaceMl = 1000
    flask.chem.airMmol = 40.87
    flask.chem.temperatureC = 25
    expect(sim.gasPressure(flask, 25)).toBeCloseTo(101.3, 0)
    expect(sim.gasPressure(flask, 75)).toBeGreaterThan(sim.gasPressure(flask, 25))
    flask.chem.temperatureC = 75
    expect(sim.gasPressure(flask)).toBeGreaterThan(115)
  })

  it('气体密度与 Rb/Cs/Sr 焰色', () => {
    expect(sim.gasDensityRelativeToAir('CO2')).toBeGreaterThan(1.4)
    expect(sim.gasDensityRelativeToAir('H2')).toBeLessThan(0.2)
    expect(sim.flameColorFor('RbCl')?.color).toContain('紫红')
    expect(sim.flameColorFor('CsCl')?.color).toContain('蓝紫')
    expect(sim.flameColorFor('SrCl2')?.color).toContain('洋红')
    expect(sim.flameColorFor('NaCl')?.color).toContain('黄')
  })

  it('排水集气使集气瓶液位下降', () => {
    let s = addV(addV(sim.createWorld(), 'gasBag', 1), 'jar', 2)
    s = { ...s, vessels: s.vessels.map((item) => {
      if (item.id === 1) return { ...item, chem: { ...item.chem, airMmol: 0, gasMmol: { CO2: 20 }, headspaceMl: 250, pressureKPa: sim.ATM_KPA } }
      if (item.id === 2) return { ...item, chem: { ...item.chem, aqueous: { solvent: 'water', volumeMl: 200, density: 1, species: {} }, headspaceMl: 50, airMmol: 0 } }
      return item
    }) }
    s = { ...s, graph: sim.addEdge(s.graph, edge('e1', 'gas-tube', [1, 'outlet'], [2, 'mouth'], { submerged: true })) }
    const events: sim.SimEvent[] = []
    const next = sim.collectByWaterDisplacement(s, 1, 2, { dtSeconds: 0.02, events })
    expect(v(next, 2).chem.aqueous!.volumeMl).toBeLessThan(200)
    expect(v(next, 2).chem.gasMmol.CO2 ?? 0).toBeGreaterThan(0)
    expect(v(next, 1).chem.gasMmol.CO2 ?? 0).toBeLessThan(20)
    expect(events.some((e) => e.type === 'gas-flow' && (e.data?.displacedMl as number) > 0)).toBe(true)
  })

  it('排空气集气：倒放 CO2 漏气，正放可收集', () => {
    const build = (angle: number) => {
      let s = addV(addV(sim.createWorld(), 'gasBag', 1), 'jar', 2)
      s = { ...s, vessels: s.vessels.map((item) => {
        if (item.id === 1) return { ...item, chem: { ...item.chem, airMmol: 0, gasMmol: { CO2: 20 }, headspaceMl: 250 } }
        if (item.id === 2) return { ...item, angle, chem: { ...item.chem, airMmol: sim.airForHeadspace(250), headspaceMl: 250 } }
        return item
      }) }
      return s
    }
    const uprightEvents: sim.SimEvent[] = []
    const upright = sim.collectByAirDisplacement(build(0), 1, 2, { dtSeconds: 0.1, events: uprightEvents })
    expect(v(upright, 2).chem.gasMmol.CO2 ?? 0).toBeGreaterThan(0)
    expect(uprightEvents.some((e) => e.type === 'spill')).toBe(false)
    const invertedEvents: sim.SimEvent[] = []
    const inverted = sim.collectByAirDisplacement(build(Math.PI), 1, 2, { dtSeconds: 0.1, events: invertedEvents })
    const leaked = invertedEvents.find((e) => e.type === 'spill')
    expect(leaked).toBeTruthy()
    expect((leaked?.data?.leakedMmol as number) ?? 0).toBeGreaterThan(0)
    expect((v(inverted, 2).chem.gasMmol.CO2 ?? 0)).toBeLessThan(v(upright, 2).chem.gasMmol.CO2 ?? 0)
  })

  it('集气囊质量守恒扣减与常压停流', () => {
    let s = addV(addV(sim.createWorld(), 'gasBag', 1), 'jar', 2)
    s = { ...s, vessels: s.vessels.map((item) => item.id === 1 ? { ...item, chem: { ...item.chem, airMmol: 0, gasMmol: { CO2: 20 }, headspaceMl: 250 } } : item) }
    s = { ...s, graph: sim.addEdge(s.graph, edge('g', 'gas-tube', [1, 'outlet'], [2, 'mouth'])) }
    const events: sim.SimEvent[] = []
    for (let i = 0; i < 200; i++) s = sim.stepGasNetwork(s, 0.05, events)
    const left = v(s, 1).chem.gasMmol.CO2 ?? 0
    const got = v(s, 2).chem.gasMmol.CO2 ?? 0
    expect(left).toBeGreaterThan(0)
    expect(got).toBeGreaterThan(0)
    expect(left + got).toBeCloseTo(20, 5)
    expect(sim.gasPressure(v(s, 1))).toBeLessThanOrEqual(sim.ATM_KPA + 0.5)
    const snapshot = left
    for (let i = 0; i < 20; i++) s = sim.stepGasNetwork(s, 0.05, [])
    expect(v(s, 1).chem.gasMmol.CO2 ?? 0).toBeCloseTo(snapshot, 6)
  })

  it('洗气瓶长短管方向与反向压液', () => {
    expect(sim.washBottleDirection(edge('a', 'gas-tube', [1, 'outlet'], [2, 'gas-in-long']))).toBe('correct')
    expect(sim.washBottleDirection(edge('b', 'gas-tube', [1, 'outlet'], [2, 'gas-out-short']))).toBe('reversed')
    const build = (reversed: boolean) => {
      let s = addV(addV(addV(sim.createWorld(), 'gasBag', 1), 'gasWash', 2), 'beaker', 3)
      s = addSpecies(s, 2, 'H2O', { volumeMl: 100 })
      s = { ...s, vessels: s.vessels.map((item) => item.id === 1 ? { ...item, chem: { ...item.chem, airMmol: 0, gasMmol: { CO2: 20 }, headspaceMl: 250 } } : item) }
      const firstPort = reversed ? 'gas-out-short' : 'gas-in-long'
      const secondFrom = reversed ? 'gas-in-long' : 'gas-out-short'
      s = { ...s, graph: sim.addEdge(s.graph, edge('e1', 'gas-tube', [1, 'outlet'], [2, firstPort])) }
      s = { ...s, graph: sim.addEdge(s.graph, edge('e2', 'gas-tube', [2, secondFrom], [3, 'mouth'])) }
      return s
    }
    const reverseEvents: sim.SimEvent[] = []
    const reversed = sim.stepGasNetwork(build(true), 0.2, reverseEvents)
    expect(reverseEvents.some((e) => e.type === 'spill' && e.data?.kind === 'wash-reverse')).toBe(true)
    expect(v(reversed, 2).chem.aqueous!.volumeMl).toBeLessThan(100)
    expect(v(reversed, 3).chem.aqueous?.volumeMl ?? 0).toBeGreaterThan(0)
    const correct = sim.stepGasNetwork(build(false), 0.2, [])
    expect(v(correct, 2).chem.aqueous!.species.H2CO3 ?? 0).toBeGreaterThan(0)
  })

  it('燃着木条：O2 复燃、CO2/N2 熄灭、H2 爆鸣并耗氧', () => {
    expect(sim.splintTest('O2').result).toBe('relight')
    expect(sim.splintTest('CO2').result).toBe('extinguish')
    expect(sim.splintTest('N2').result).toBe('extinguish')
    expect(sim.splintTest({ H2: 2, O2: 1 }).result).toBe('pop')
    let s = addV(sim.createWorld(), 'jar', 1)
    s = { ...s, vessels: s.vessels.map((item) => item.id === 1 ? { ...item, chem: { ...item.chem, airMmol: 0, gasMmol: { O2: 5 }, headspaceMl: 250 } } : item) }
    const result = sim.applySplintTest(s, 1)
    expect(result.result).toBe('relight')
    expect(v(result.state, 1).chem.gasMmol.O2).toBeLessThan(5)
  })
})

describe('热学、倒吸与玻璃热应力', () => {
  it('气密性水柱：冷却形成负压可计算液柱高度', () => {
    let s = addV(addV(sim.createWorld(), 'flask', 1), 'beaker', 2)
    s = addSpecies(s, 2, 'H2O', { volumeMl: 100 })
    s = { ...s, vessels: s.vessels.map((item) => item.id === 1 ? { ...item, capMl: 1000, heat: { active: false, sourceKey: 'lamp' }, chem: { ...item.chem, headspaceMl: 1000, airMmol: 40.87, temperatureC: 0 } } : item) }
    s = { ...s, graph: sim.addEdge(s.graph, edge('sb', 'gas-tube', [1, 'mouth'], [2, 'mouth'], { submerged: true })) }
    const report = sim.checkSuckBack(s)
    expect(report.alerts.length).toBe(1)
    expect(report.alerts[0].columnMm).toBeGreaterThan(20)
    expect(report.alerts[0].pressureKPa).toBeLessThan(sim.ATM_KPA)
  })

  it('先灭灯后倒吸炸裂', () => {
    let s = addV(addV(sim.createWorld(), 'flask', 1), 'water', 2)
    s = addSpecies(s, 2, 'H2O', { volumeMl: 600 })
    s = { ...s, graph: sim.addEdge(s.graph, edge('sb', 'gas-tube', [1, 'mouth'], [2, 'mouth'], { submerged: true })) }
    s = run(s, { type: 'toggle-heat', vesselId: 1, active: true, powerW: 400, targetC: 180 }).state
    const events: sim.SimEvent[] = []
    for (let i = 0; i < 4; i++) { const out = sim.stepWorldWithEvents(s, 50, 10); s = out.state; events.push(...out.events) }
    s = run(s, { type: 'toggle-heat', vesselId: 1, active: false }).state
    for (let i = 0; i < 4; i++) { const out = sim.stepWorldWithEvents(s, 50, 10); s = out.state; events.push(...out.events) }
    expect(events.some((e) => e.type === 'suck-back-alert')).toBe(true)
    expect(events.some((e) => e.type === 'vessel-crack' && e.data?.reason === 'suck-back')).toBe(true)
    expect(v(s, 1).legacy?.cracked).toBe(true)
  })

  it('烧杯无陶土网直烧 4s 裂损，有网不裂', () => {
    const build = (withMesh: boolean) => {
      let s = addV(addV(addV(sim.createWorld(), 'beaker', 1), 'lamp', 2), 'mesh', 3)
      s = addSpecies(s, 1, 'H2O', { volumeMl: 50 })
      s = connect(s, edge('m1', 'mount', [2, 'top'], [1, 'mouth']))
      if (withMesh) s = connect(s, edge('m2', 'mount', [3, 'top'], [1, 'mouth']))
      s = run(s, { type: 'toggle-heat', vesselId: 1, active: true, powerW: 300, targetC: 120 }).state
      const events: sim.SimEvent[] = []
      for (let i = 0; i < 9; i++) { const out = sim.stepWorldWithEvents(s, 50, 10); s = out.state; events.push(...out.events) }
      return { s, events }
    }
    const bare = build(false)
    expect(bare.events.some((e) => e.type === 'vessel-crack' && e.data?.reason === 'no-mesh')).toBe(true)
    expect(v(bare.s, 1).legacy?.cracked).toBe(true)
    const meshed = build(true)
    expect(meshed.events.some((e) => e.type === 'vessel-crack')).toBe(false)
    expect(v(meshed.s, 1).legacy?.cracked).not.toBe(true)
  })

  it('试管管口向上含结晶水加热回流炸裂', () => {
    let s = addV(sim.createWorld(), 'tube', 1)
    s = addSpecies(s, 1, 'CuSO4·5H2O', { mmol: 2 })
    s = run(s, { type: 'toggle-heat', vesselId: 1, active: true, powerW: 300, targetC: 160 }).state
    const events: sim.SimEvent[] = []
    for (let i = 0; i < 30; i++) { const out = sim.stepWorldWithEvents(s, 50, 2); s = out.state; events.push(...out.events) }
    expect(events.some((e) => e.type === 'vessel-crack' && e.data?.reason === 'reflux-condensation')).toBe(true)
  })

  it('圆底烧瓶无沸石暴沸，有沸石不暴沸', () => {
    const build = (chips: boolean) => {
      let s = addV(sim.createWorld(), 'round', 1)
      s = addSpecies(s, 1, 'H2O', { volumeMl: 50 })
      if (chips) s = addSpecies(s, 1, 'boilingChips', { mmol: 1 })
      s = run(s, { type: 'toggle-heat', vesselId: 1, active: true, powerW: 400, targetC: 140 }).state
      const events: sim.SimEvent[] = []
      for (let i = 0; i < 12; i++) { const out = sim.stepWorldWithEvents(s, 50, 10); s = out.state; events.push(...out.events) }
      return { s, events }
    }
    const bare = build(false)
    expect(bare.events.some((e) => e.type === 'phase-boil' && e.data?.bumping === true)).toBe(true)
    expect(bare.events.some((e) => e.type === 'vessel-crack' && e.data?.reason === 'bumping')).toBe(true)
    const chips = build(true)
    expect(chips.events.some((e) => e.type === 'phase-boil' && e.data?.bumping === true)).toBe(false)
  })

  it('液相蒸干后持续受热 3s 裂损，坩埚除外', () => {
    const dry = (key: string) => {
      let s = addV(sim.createWorld(), key, 1)
      s = addSpecies(s, 1, 'H2O', { volumeMl: 2 })
      s = run(s, { type: 'toggle-heat', vesselId: 1, active: true, powerW: 300, targetC: 200 }).state
      const events: sim.SimEvent[] = []
      for (let i = 0; i < 40; i++) { const out = sim.stepWorldWithEvents(s, 50, 10); s = out.state; events.push(...out.events) }
      return { s, events }
    }
    const beaker = dry('beaker')
    expect(beaker.events.some((e) => e.type === 'vessel-crack' && e.data?.reason === 'dry-boil')).toBe(true)
    const crucible = dry('crucible')
    expect(crucible.events.some((e) => e.type === 'vessel-crack' && e.data?.reason === 'dry-boil')).toBe(false)
  })
})

describe('蒸馏与 Raoult 分馏', () => {
  const buildDistill = () => {
    let s = sim.createWorld()
    for (const [key, id] of [['distill', 1], ['flask', 2], ['lamp', 3], ['thermo', 4], ['condenser', 5], ['beaker', 6], ['beaker', 7]] as const) s = addV(s, key, id)
    s = addSpecies(s, 1, 'H2O', { volumeMl: 60 })
    s = connect(s, edge('m1', 'mount', [3, 'top'], [1, 'mouth']))
    s = connect(s, edge('m2', 'mount', [4, 'tip'], [1, 'probe']))
    s = connect(s, edge('g1', 'gas-tube', [1, 'sidearm'], [5, 'vapor-in']))
    s = connect(s, edge('g2', 'gas-tube', [5, 'vapor-out'], [2, 'mouth']))
    s = connect(s, edge('c1', 'coolant-hose', [6, 'mouth'], [5, 'coolant-in']))
    s = connect(s, edge('c2', 'coolant-hose', [5, 'coolant-out'], [7, 'mouth']))
    s = run(s, { type: 'toggle-heat', vesselId: 1, active: true, powerW: 300, targetC: 120 }).state
    return s
  }

  it('蒸馏拓扑校验与执行', () => {
    const s = buildDistill()
    const topology = sim.validateDistillation(s, 1, 2)
    expect(topology.complete).toBe(true)
    expect(topology.missing).toEqual([])
    const out = run(s, { type: 'distill', fromId: 1, toId: 2, volumeMl: 30 })
    expect(v(out.state, 1).chem.aqueous!.volumeMl).toBeCloseTo(30, 1)
    expect(v(out.state, 2).chem.aqueous!.volumeMl).toBeCloseTo(30, 1)
    expect(out.events.some((e) => e.type === 'flow' && e.data?.distill === true)).toBe(true)
    // Removing the thermometer breaks completeness.
    const broken = { ...s, graph: { ...s.graph, edges: s.graph.edges.filter((e) => e.id !== 'm2') } }
    const check = sim.validateDistillation(broken, 1, 2)
    expect(check.complete).toBe(false)
    expect(check.missing).toContain('温度计')
  })

  it('冷凝水接反则拓扑不完整', () => {
    let s = buildDistill()
    s = { ...s, graph: { ...s.graph, edges: s.graph.edges.filter((e) => e.id !== 'c1' && e.id !== 'c2') } }
    s = { ...s, graph: sim.addEdge(s.graph, edge('c1', 'coolant-hose', [5, 'coolant-in'], [6, 'mouth'])) }
    s = { ...s, graph: sim.addEdge(s.graph, edge('c2', 'coolant-hose', [7, 'mouth'], [5, 'coolant-out'])) }
    const topology = sim.validateDistillation(s, 1, 2)
    expect(topology.complete).toBe(false)
    expect(topology.missing).toContain('冷却水下进上出')
  })

  it('Raoult 近似使乙醇-水气相富集乙醇', () => {
    const still = sim.createVessel('distill', 1)
    still.chem.aqueous = { solvent: 'water', volumeMl: 1.8, density: 1, species: { C2H5OH: 10, NaCl: 1 } }
    const raoult = sim.raoultVaporComposition(still)
    const xEthanol = 10 / 111
    expect(raoult.vapor.C2H5OH).toBeGreaterThan(xEthanol * 1.5)
    expect(raoult.temperatureC).toBeLessThan(100)
    const receiver = sim.createVessel('flask', 2)
    const cut = sim.distillCut(still, 0.5, receiver)
    expect(cut.collectedMl).toBeGreaterThan(0.3)
    const ethanolReceiver = receiver.chem.aqueous?.species.C2H5OH ?? 0
    const waterReceiver = (receiver.chem.aqueous?.volumeMl ?? 0) / 0.018
    expect(ethanolReceiver / Math.max(1e-9, ethanolReceiver + waterReceiver)).toBeGreaterThan(xEthanol)
  })
})

describe('化学反应、萃取与操作', () => {
  it('I2 两相振荡萃取与逐相放液', () => {
    let s = sim.createWorld()
    s = addV(s, 'sep', 1)
    s = addV(s, 'beaker', 2)
    s = addSpecies(s, 1, 'H2O', { volumeMl: 20 })
    s = addSpecies(s, 1, 'I2:aq', { mmol: 1 })
    s = addSpecies(s, 1, 'CCl4', { volumeMl: 10 })
    s = run(s, { type: 'shake-separatory', vesselId: 1 }).state
    const aqI2 = v(s, 1).chem.aqueous!.species['I2:aq'] ?? 0
    const orgSpecies = v(s, 1).chem.organic!.species
    const orgI2 = (orgSpecies.I2 ?? 0) + (orgSpecies['I2:CCl4'] ?? 0)
    expect(orgI2).toBeGreaterThan(0.8)
    expect(aqI2).toBeLessThan(0.2)
    const out = run(s, { type: 'drain-phase', vesselId: 1, phase: 'organic', toId: 2, volumeMl: 10 })
    expect(v(out.state, 1).chem.organic?.volumeMl ?? 0).toBeCloseTo(0, 3)
    const drainedSpecies = v(out.state, 2).chem.organic?.species ?? {}
    expect((drainedSpecies.I2 ?? 0) + (drainedSpecies['I2:CCl4'] ?? 0)).toBeGreaterThan(0.8)
    expect(v(out.state, 2).chem.organic?.volumeMl ?? 0).toBeCloseTo(10, 3)
  })

  it('浓硫酸注入水中放热，水入浓硫酸产生危险诊断', () => {
    let s = addV(addV(sim.createWorld(), 'beaker', 1), 'beaker', 2)
    s = addSpecies(s, 1, 'H2O', { volumeMl: 50 })
    s = addSpecies(s, 2, 'H2SO4:conc', { mmol: 5, volumeMl: 5 })
    const before = v(s, 1).chem.temperatureC
    const out = run(s, { type: 'pour', fromId: 2, toId: 1, volumeMl: 5 })
    expect(v(out.state, 1).chem.temperatureC).toBeGreaterThan(before)
    const danger = run(s, { type: 'pour', fromId: 1, toId: 2, volumeMl: 5 })
    expect(danger.events.some((e) => e.type === 'compliance-violation' && e.severity === 'danger' && e.data?.code === 'water-into-conc-acid')).toBe(true)
    expect(danger.state.compliance.some((r) => r.code === 'water-into-conc-acid' && r.severity === 'danger')).toBe(true)
    // Adding species water into concentrated sulfuric acid is also diagnosed.
    const diag = sim.diagnoseAction(s, { type: 'add-species', vesselId: 2, speciesId: 'H2O', mmol: 1 })
    expect(diag.some((r) => r.code === 'water-into-conc-acid')).toBe(true)
  })

  it('天平去皮与称量', () => {
    let s = addV(sim.createWorld(), 'beaker', 1)
    s = run(s, { type: 'tare', vesselId: 1 }).state
    const tare = v(s, 1).legacy?.tareG as number
    expect(tare).toBeGreaterThan(0)
    s = addSpecies(s, 1, 'SiO2', { mmol: 10 })
    const out = run(s, { type: 'weigh', vesselId: 1 })
    const weighing = out.state.metadata?.lastWeighing as { netG: number }
    expect(weighing.netG).toBeGreaterThan(0.5)
    expect(weighing.netG).toBeLessThan(0.8)
  })

  it('旋塞固定步长连续滴定', () => {
    let s = addV(addV(sim.createWorld(), 'buret', 1), 'flask', 2)
    s = addSpecies(s, 1, 'NaOH', { mmol: 4, volumeMl: 40, concentrationM: 0.1 })
    s = connect(s, edge('dr', 'liquid-drop', [1, 'tip'], [2, 'mouth']))
    s = run(s, { type: 'set-stopcock', vesselId: 1, state: 'slow' }).state
    for (let i = 0; i < 20; i++) s = sim.stepWorld(s, 50, 1)
    expect(v(s, 1).chem.aqueous!.volumeMl).toBeCloseTo(39.5, 2)
    expect(v(s, 2).chem.aqueous!.volumeMl).toBeCloseTo(0.5, 2)
    expect(v(s, 1).chem.aqueous!.species.NaOH).toBeCloseTo(3.95, 2)
    // half drop is discrete
    let h = addV(addV(sim.createWorld(), 'buret', 1), 'flask', 2)
    h = addSpecies(h, 1, 'NaOH', { mmol: 4, volumeMl: 40, concentrationM: 0.1 })
    h = connect(h, edge('dr', 'liquid-drop', [1, 'tip'], [2, 'mouth']))
    h = run(h, { type: 'set-stopcock', vesselId: 1, state: 'half-drop' }).state
    for (let i = 0; i < 20; i++) h = sim.stepWorld(h, 50, 1)
    expect(v(h, 1).chem.aqueous!.volumeMl).toBeCloseTo(39.975, 3)
  })

  it('事故后滴定立即停止且不记体积', () => {
    let s = addV(addV(sim.createWorld(), 'buret', 1), 'beaker', 2)
    s = addSpecies(s, 1, 'NaOH', { mmol: 4, volumeMl: 40, concentrationM: 0.1 })
    s = addSpecies(s, 2, 'H2O', { volumeMl: 20 })
    s = connect(s, edge('dr', 'liquid-drop', [1, 'tip'], [2, 'mouth']))
    s = run(s, { type: 'set-stopcock', vesselId: 1, state: 'stream' }).state
    // Crack the receiving beaker manually; the next step must not transfer any liquid.
    s = { ...s, vessels: s.vessels.map((item) => item.id === 2 ? { ...item, legacy: { ...(item.legacy ?? {}), cracked: true }, stale: true } : item) }
    const before = v(s, 2).chem.aqueous!.volumeMl
    const out = sim.stepWorldWithEvents(s, 50, 1)
    expect(v(out.state, 1).stopcock).toBe('closed')
    expect(v(out.state, 2).chem.aqueous!.volumeMl).toBeCloseTo(before, 6)
    expect(v(out.state, 1).chem.aqueous!.volumeMl).toBeCloseTo(40, 6)
  })

  it('容量瓶定容与研钵研磨', () => {
    let s = addV(addV(sim.createWorld(), 'vol', 1), 'mortar', 2)
    s = addSpecies(s, 1, 'CuSO4', { mmol: 10, volumeMl: 10 })
    s = run(s, { type: 'fill-to-mark', vesselId: 1 }).state
    expect(v(s, 1).chem.aqueous!.volumeMl).toBe(100)
    s = addSpecies(s, 2, 'SiO2', { mmol: 2 })
    expect(v(s, 2).chem.solids[0].surfaceAreaFactor).toBe(1)
    s = run(s, { type: 'grind', vesselId: 2, strokes: 2 }).state
    expect(v(s, 2).chem.solids[0].surfaceAreaFactor).toBeGreaterThan(1.5)
    expect(v(s, 2).chem.solids[0].morphology).toBe('powder')
  })
})

describe('过滤规范、溶液传感器与电导', () => {
  const buildFilter = () => {
    let s = sim.createWorld()
    s = addV(s, 'beaker', 1)
    s = addV(s, 'beaker', 2)
    s = addV(s, 'funnel', 3)
    s = addV(s, 'paper', 4)
    s = addV(s, 'rod', 5)
    s = addSpecies(s, 1, 'H2O', { volumeMl: 50 })
    s = addSpecies(s, 1, 'SiO2', { mmol: 2 })
    s = connect(s, edge('p1', 'mount', [4, 'center'], [3, 'mouth']))
    s = connect(s, edge('p2', 'mount', [3, 'stem'], [2, 'mouth']))
    return s
  }

  it('无漏斗/未折叠润湿滤纸拒绝过滤，完整准备后滤渣留在滤纸上', () => {
    let noFunnel = addV(addV(addV(sim.createWorld(), 'beaker', 1), 'beaker', 2), 'beaker', 3)
    noFunnel = addSpecies(noFunnel, 1, 'H2O', { volumeMl: 20 })
    expect(() => run(noFunnel, { type: 'filter', fromId: 1, toId: 2, hasFunnel: true, hasFilterPaper: true })).toThrow(/过滤/)
    expect(sim.validateFiltration(noFunnel, 1, 2)).toBe(false)
    let s = buildFilter()
    expect(() => run(s, { type: 'filter', fromId: 1, toId: 2, hasFunnel: true, hasFilterPaper: true })).toThrow(/过滤被拒绝/)
    expect(sim.validateFiltration(s, 1, 2)).toBe(false)
    s = run(s, { type: 'prepare-filter', vesselId: 3 }).state
    const diag = sim.filtrationDiagnosis(s, 1, 2)
    expect(diag.ok).toBe(true)
    const out = run(s, { type: 'filter', fromId: 1, toId: 2, hasFunnel: true, hasFilterPaper: true })
    expect(v(out.state, 2).chem.aqueous!.volumeMl).toBeCloseTo(50, 3)
    expect(v(out.state, 4).chem.solids.find((x) => x.speciesId === 'SiO2')?.mmol).toBeCloseTo(2, 6)
    expect(v(out.state, 1).chem.solids.length).toBe(0)
    expect(v(out.state, 2).chem.solids.length).toBe(0)
    const removed = sim.removeFilterPaper(out.state, 3)
    expect(v(removed, 4).holder).toBeUndefined()
    expect(v(removed, 4).chem.solids.length).toBe(1)
    const dried = sim.dryFilterResidue(removed, 4)
    expect(v(dried, 4).chem.solids.length).toBe(1)
  })

  it('Ba(OH)2 滴 H2SO4 电导率先降后升', () => {
    const sample = (h2so4: number) => {
      const vessel = sim.createVessel('beaker', 1)
      vessel.chem.aqueous = { solvent: 'water', volumeMl: 100, density: 1, species: { 'Ba(OH)2': 1, H2SO4: h2so4 } }
      return sim.computeConductivity(vessel)
    }
    const start = sample(0)
    const mid = sample(1)
    const end = sample(2)
    expect(mid).toBeLessThan(start * 0.05)
    expect(end).toBeGreaterThan(mid * 10)
    expect(end).toBeGreaterThan(1)
  })

  it('电压/电流随电极与浓度变化；传感器环形缓冲、CSV/SVG 导出', () => {
    const cell = (cuMmol: number) => {
      const vessel = sim.createVessel('beaker', 1)
      vessel.probe = { kind: 'voltage', active: true }
      vessel.chem.aqueous = { solvent: 'water', volumeMl: 100, density: 1, species: { CuSO4: cuMmol } }
      vessel.chem.solids = [{ speciesId: 'Zn', mmol: 1, morphology: 'strip', surfaceAreaFactor: 1, settlingProgress: 0 }]
      return vessel
    }
    const low = cell(0.1)
    const high = cell(10)
    expect(sim.computeVoltage(high)).toBeGreaterThan(sim.computeVoltage(low))
    expect(sim.computeCurrent(high)).toBeGreaterThan(sim.computeCurrent(low))
    expect(sim.computeVoltage(sim.createVessel('beaker', 2))).toBe(0)
    let s = addV(sim.createWorld(), 'beaker', 1)
    s = addSpecies(s, 1, 'HCl', { mmol: 5, volumeMl: 50 })
    s = run(s, { type: 'set-sensor', vesselId: 1, kind: 'ph', active: true }).state
    s = { ...s, sensors: { ...s.sensors, capacity: 2 } }
    const events: sim.SimEvent[] = []
    for (let i = 0; i < 4; i++) { s = { ...s, timeMs: s.timeMs + 50 }; s = sim.recordSensorSamples(s, 0.05, events) }
    const samples = s.sensors.samples['ph:1']
    expect(samples.length).toBe(2)
    expect(samples[0].ph).toBeDefined()
    const csv = sim.exportSensorCSV(s)
    expect(csv.split('\n')[0]).toContain('ph:1')
    expect(csv.split('\n').length).toBeGreaterThan(2)
    const svg = sim.exportSensorSVG(s)
    expect(svg).toContain('<svg')
    expect(svg).toContain('polyline')
    const buffer = new sim.SeriesBuffer<number>(3)
    for (let i = 0; i < 5; i++) buffer.push(i)
    expect(buffer.values()).toEqual([2, 3, 4])
    expect(buffer.latest()).toBe(4)
  })
})

describe('毒气暴露与操作规范诊断', () => {
  it('毒气盖塞/清除/通风后暴露可逆衰减', () => {
    let s = addV(sim.createWorld(), 'jar', 1)
    s = addSpecies(s, 1, 'Cl2', { mmol: 5 })
    let exposed = s
    for (let i = 0; i < 6; i++) exposed = sim.stepExposure(exposed, 0.5, [])
    expect(exposed.exposure.concentrationPpm).toBeGreaterThan(1)
    expect(exposed.exposure.toxicMmol).toBe(5)
    const sealed = run(exposed, { type: 'seal-vessel', vesselId: 1, sealed: true }).state
    let cleared = sealed
    for (let i = 0; i < 20; i++) cleared = sim.stepExposure(cleared, 0.5, [])
    expect(cleared.exposure.toxicMmol).toBe(0)
    expect(cleared.exposure.concentrationPpm).toBeLessThan(0.05)
    const cleared2 = run(exposed, { type: 'clear-vessel', vesselId: 1 }).state
    let c2 = cleared2
    for (let i = 0; i < 20; i++) c2 = sim.stepExposure(c2, 0.5, [])
    expect(c2.exposure.concentrationPpm).toBeLessThan(0.05)
    const hood = run(exposed, { type: 'set-fume-hood', on: true }).state
    expect(sim.exposureSourceMmol(hood)).toBe(0)
    // Undo: the original state before adding gas has zero exposure.
    expect(sim.stepExposure(sim.createWorld(), 1, []).exposure.concentrationPpm).toBe(0)
  })

  it('分级诊断：先灭灯后撤管、瓶塞正放、滴管碰壁、仰视/俯视、滴定管禁忌', () => {
    let s = addV(addV(sim.createWorld(), 'flask', 1), 'beaker', 2)
    s = addSpecies(s, 2, 'H2O', { volumeMl: 50 })
    s = { ...s, graph: sim.addEdge(s.graph, edge('sb', 'gas-tube', [1, 'mouth'], [2, 'mouth'], { submerged: true })) }
    s = { ...s, vessels: s.vessels.map((item) => item.id === 1 ? { ...item, heat: { active: true, sourceKey: 'lamp' }, chem: { ...item.chem, temperatureC: 90 } } : item) }
    expect(sim.diagnoseAction(s, { type: 'toggle-heat', vesselId: 1, active: false })[0]?.code).toBe('extinguish-before-remove-tube')
    expect(sim.diagnoseAction(s, { type: 'place-stopper', vesselId: 1, upright: true })[0]?.code).toBe('stopper-upright')
    expect(sim.diagnoseAction(s, { type: 'drip', vesselId: 2, touchedWall: true })[0]?.code).toBe('dropper-wall')
    expect(sim.diagnoseAction(s, { type: 'read-volume', vesselId: 2, sight: 'upward' })[0]?.code).toBe('meniscus-upward')
    expect(sim.diagnoseAction(s, { type: 'read-volume', vesselId: 2, sight: 'downward' })[0]?.code).toBe('meniscus-downward')
    let b = addV(sim.createWorld(), 'buret', 5)
    const acidErr = sim.diagnoseAction(b, { type: 'add-species', vesselId: 5, speciesId: 'NaOH', mmol: 1 })
    expect(acidErr.some((r) => r.code === 'buret-reagent-mismatch' && r.severity === 'danger')).toBe(true)
    let b2 = addV(sim.createWorld(), 'rubberBuret', 6)
    const baseErr = sim.diagnoseAction(b2, { type: 'add-species', vesselId: 6, speciesId: 'KMnO4', mmol: 1 })
    expect(baseErr.some((r) => r.code === 'buret-reagent-mismatch')).toBe(true)
    const acidBaseErr = sim.diagnoseAction(b2, { type: 'add-species', vesselId: 6, speciesId: 'HCl', mmol: 1 })
    expect(acidBaseErr.some((r) => r.code === 'buret-reagent-mismatch')).toBe(true)
  })

  it('合规评分与记录生成', () => {
    const s = sim.createWorld()
    const record = sim.createComplianceRecord(s, { severity: 'warning', code: 'x', title: '问题', detail: '详情' })
    expect(record.penalty).toBeGreaterThan(0)
    const empty = sim.assessCompliance([])
    expect(empty.score).toBe(100)
    const assessed = sim.assessCompliance([record, { ...record, id: 'd', severity: 'danger', penalty: 20 }])
    expect(assessed.score).toBe(100 - record.penalty - 20)
    expect(['A', 'B', 'C', 'D']).toContain(assessed.grade)
    expect(assessed.issues.length).toBe(2)
  })
})

describe('存档迁移与坏档隔离', () => {
  const legacyLab = () => ({
    version: 1, name: '旧实验', serial: 5, selected: 1,
    items: [
      { id: 1, key: 'beaker', name: '烧杯', x: 0, y: 0, angle: 0, temp: 40, cap: 250, vol: 80, mix: { NaCl: 10, H2O: 1, SiO2: 2, CO2: 0.5 }, indicator: 'litmus', sealed: false, on: false, to: 2 },
      { id: 2, key: 'beaker', name: '接收', x: 100, y: 0, angle: 0, temp: 25, cap: 250, vol: 0, mix: {}, sealed: false, on: false },
      { id: 3, key: 'paper', name: '滤纸', x: 0, y: 0, angle: 0, temp: 25, cap: 0, vol: 0, mix: {}, sealed: false, on: false, folded: true, holder: 4 },
      { id: 4, key: 'funnel', name: '漏斗', x: 0, y: 0, angle: 0, temp: 25, cap: 0, vol: 0, mix: {}, sealed: false, on: false, holder: 2 },
    ],
    logs: [{ time: '00:01', text: '混合', rule: 0, vessel: 1, type: 'add' }],
    lesson: 1, passed: true, task: 2, notes: '备注',
  })

  it('v1 -> v2 拆分 mix、映射规则键、转换 to/holder 为图边且深拷贝', () => {
    const lab = legacyLab()
    const state = sim.migrateV1ToV2(lab)
    expect(state.schemaVersion).toBe(2)
    const first = state.vessels.find((x) => x.id === 1)!
    expect(first.chem.aqueous?.species.NaCl).toBe(10)
    expect(first.chem.aqueous?.volumeMl).toBe(80)
    expect(first.chem.solids.find((x) => x.speciesId === 'SiO2')?.mmol).toBe(2)
    expect(first.chem.gasMmol.CO2).toBe(0.5)
    expect(first.chem.indicators.litmus).toBe(1)
    expect(state.graph.edges.some((e) => e.kind === 'gas-tube' && e.from.vesselId === 1 && e.to.vesselId === 2)).toBe(true)
    expect(state.graph.edges.some((e) => e.kind === 'mount' && ((e.from.vesselId === 3 && e.to.vesselId === 4) || (e.from.vesselId === 4 && e.to.vesselId === 3)))).toBe(true)
    expect(state.graph.edges.some((e) => e.kind === 'mount' && ((e.from.vesselId === 4 && e.to.vesselId === 2) || (e.from.vesselId === 2 && e.to.vesselId === 4)))).toBe(true)
    const logs = state.metadata?.legacyLogs as Array<{ ruleKey?: string }>
    const expectedRuleKey = LEGACY_RULE_INDEX_TO_KEY[0]
    expect(logs[0].ruleKey).toBeTruthy()
    if (expectedRuleKey) expect(logs[0].ruleKey).toBe(expectedRuleKey)
    // Deep copy: mutating the v1 input must not affect migrated state.
    lab.items[0].mix.NaCl = 999
    expect(first.chem.aqueous!.species.NaCl).toBe(10)
    // Round-trip through JSON + strict schema.
    const parsed = sim.parseWorldState(JSON.parse(JSON.stringify(state)))
    expect(parsed.vessels.length).toBe(4)
    expect(sim.isV2State(state)).toBe(true)
  })

  it('hoseEnds 转为图边；坏 vessel 逐条隔离；坏档返回失败', () => {
    const lab = legacyLab()
    const labWithHose = { ...lab, items: [...lab.items, { id: 5, key: 'hose', name: '导管', x: 0, y: 0, angle: 0, temp: 25, cap: 0, vol: 0, mix: {}, sealed: false, on: false, hoseEnds: [{ x: 0, y: 0, target: 1 }, { x: 1, y: 1, target: 2 }] }] }
    const withHose = sim.migrateV1ToV2(labWithHose)
    expect(withHose.vessels.some((x) => x.key === 'hose')).toBe(false)
    expect(withHose.graph.edges.filter((e) => e.kind === 'gas-tube' && e.from.vesselId === 1 && e.to.vesselId === 2).length).toBeGreaterThanOrEqual(1)
    const state = sim.migrateV1ToV2(lab)
    const broken = JSON.parse(JSON.stringify(state))
    broken.vessels.push({ id: 99, key: 'beaker' })
    const skipped: string[] = []
    const tolerant = sim.parseWorldState(broken, { tolerant: true, onSkip: (reason) => skipped.push(reason) })
    expect(tolerant.vessels.some((x) => x.id === 99)).toBe(false)
    expect(skipped.length).toBeGreaterThan(0)
    expect(sim.upgradeSave({ version: 2, vessels: 'bad' }).ok).toBe(false)
    const upgraded = sim.upgradeSave(lab)
    expect(upgraded.ok).toBe(true)
    if (upgraded.ok) expect(upgraded.migrated).toBe(true)
  })
})

describe('不可变世界、命令与支架联动', () => {
  it('applyCommand 深拷贝且支架移动带动夹具与容器', () => {
    let s = addV(addV(addV(sim.createWorld(), 'stand', 1), 'ring', 2), 'flask', 3)
    s = connect(s, edge('a1', 'mount', [2, 'base'], [1, 'rod']))
    s = connect(s, edge('a2', 'mount', [3, 'mouth'], [2, 'base']))
    const beforeX = v(s, 3).x
    const out = run(s, { type: 'move-vessel', vesselId: 1, x: 50, y: 20, group: true })
    expect(v(out.state, 1).x).toBe(50)
    expect(v(out.state, 3).x).toBe(beforeX + 50)
    expect(v(s, 1).x).toBe(0)
    expect(out.state.vessels[0]).not.toBe(s.vessels[0])
    out.state.vessels[0].chem.solids.push({ speciesId: 'X', mmol: 1, morphology: 'powder', surfaceAreaFactor: 1, settlingProgress: 0 })
    expect(s.vessels[0].chem.solids.length).toBe(0)
  })

  it('事件总线与批量命令', () => {
    const bus = new sim.SimEventBus(10)
    const seen: sim.SimEvent[] = []
    const off = bus.on((event) => seen.push(event))
    let s = sim.createWorld()
    const result = sim.dispatchCommands(s, [
      { type: 'add-vessel', vessel: sim.createVessel('beaker', 1) },
      { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 20 },
    ])
    expect(result.commandsApplied).toBe(2)
    bus.emitAll(result.events)
    expect(seen.length).toBe(result.events.length)
    off()
    expect(bus.history.length).toBeGreaterThan(0)
    s = result.state
    expect(v(s, 1).chem.aqueous?.volumeMl).toBe(20)
  })

  it('runUntilEquilibrium 推进反应与气体生成', () => {
    let s = addV(sim.createWorld(), 'flask', 1)
    s = addV(s, 'beaker', 2)
    s = addSpecies(s, 1, 'CaCO3', { mmol: 5 })
    s = addSpecies(s, 1, 'HCl', { mmol: 10, volumeMl: 50 })
    const out = sim.runUntilEquilibrium(s, 10)
    const gas = sim.vesselGasMolesMmol(v(out.state, 1))
    expect(gas).toBeGreaterThan(0.1)
    expect(out.state.vessels.some((x) => Object.keys(x.chem.gasMmol).includes('CO2'))).toBe(true)
  })
})

describe('语义验收任务与插件协议', () => {
  it('语义任务不绑定 vessel.id：删除重建同款容器仍通过', () => {
    let s = addV(sim.createWorld(), 'jar', 1)
    s = addSpecies(s, 1, 'O2', { mmol: 1 })
    const task = { semantic: sim.semantic.all(sim.semantic.hasSpecies('O2', { phase: 'g' }), sim.semantic.not(sim.semantic.hasSpecies('CO2'))) }
    expect(sim.evaluateTask(task, s)).toBe(true)
    s = run(s, { type: 'remove-vessel', vesselId: 1 }).state
    s = addV(s, 'jar', 5)
    s = addSpecies(s, 5, 'O2', { mmol: 1 })
    expect(sim.evaluateTask(task, s)).toBe(true)
    const delivered = sim.semantic.any(sim.semantic.gasDelivery('O2', { to: 'jar' }), sim.semantic.temperatureAtLeast(2000))
    expect(sim.evaluateTask({ semantic: delivered }, s, { events: [{ type: 'gas-flow', atMs: 0, targetVesselId: 5, amountMmol: 1, data: { species: 'O2' } }] })).toBe(true)
    s = addV(s, 'stand', 6)
    s = addV(s, 'flask', 7)
    s = connect(s, edge('m', 'mount', [7, 'mouth'], [6, 'rod']))
    expect(sim.evaluateTask({ semantic: sim.semantic.bound({ vesselKey: 'flask', requireStand: true }) }, s)).toBe(true)
    expect(sim.evaluateTask({ semantic: sim.semantic.phaseObserved('g', 'O2') }, s)).toBe(true)
  })

  it('插件元素与电荷守恒自动验算并指明元素', () => {
    const species = {
      A: { id: 'A', formula: 'NaCl', name: 'A', molarMass: 58.44, phase: 'aq' as const, charge: 0 },
      B: { id: 'B', formula: 'Na', name: 'B', molarMass: 22.99, phase: 'aq' as const, charge: 1 },
      C: { id: 'C', formula: 'Cl', name: 'C', molarMass: 35.45, phase: 'aq' as const, charge: -1 },
      D: { id: 'D', formula: 'Na', name: 'D', molarMass: 22.99, phase: 'aq' as const, charge: 0 },
    }
    const badElement = sim.checkRuleBalance({ id: 'r1', lhs: { A: 1 }, rhs: { B: 1 } }, species)
    expect(badElement.ok).toBe(false)
    expect(badElement.errors.join(' ')).toContain('Cl')
    const badCharge = sim.checkRuleBalance({ id: 'r2', lhs: { B: 1 }, rhs: { D: 1 } }, species)
    expect(badCharge.errors.join(' ')).toContain('电荷')
    const okBalance = sim.checkRuleBalance({ id: 'r3', lhs: { A: 1 }, rhs: { B: 1, C: 1 } }, species)
    expect(okBalance.ok).toBe(true)
    const basePack = {
      packVersion: 1, packId: 'demo', name: '演示扩展',
      species: [
        { id: 'PNa', formula: 'NaCl', name: '演示钠盐', pinyin: '', molarMass: 58.44, phase: 'aq', charge: 0 },
        { id: 'PNaIon', formula: 'Na', name: '演示钠离子', pinyin: '', molarMass: 22.99, phase: 'aq', charge: 1 },
        { id: 'PClIon', formula: 'Cl', name: '演示氯离子', pinyin: '', molarMass: 35.45, phase: 'aq', charge: -1 },
      ],
      rules: [{ id: 'p-r1', category: 'neutralization', lhs: { PNa: 1 }, rhs: { PNaIon: 1, PClIon: 1 }, baseRate: 1, activationFactor: 1, deltaH_kJPerMol: 0 }],
    }
    const valid = sim.validatePack(basePack)
    expect(valid.ok).toBe(true)
    const dirty = { ...basePack, rules: [{ ...basePack.rules[0], id: 'bad', rhs: { PNaIon: 1 } }] }
    const invalid = sim.validatePack(dirty)
    expect(invalid.ok).toBe(false)
    expect(invalid.errors.join(' ')).toContain('Cl')
    const unknown = { ...basePack, rules: [{ ...basePack.rules[0], id: 'unknown', lhs: { Ghost: 1 }, rhs: { PNaIon: 1, PClIon: 1 } }] }
    expect(sim.validatePack(unknown).errors.join(' ')).toContain('未知物种')
    const installed = sim.installPack(basePack)
    expect(installed.ok).toBe(true)
    expect(installed.installed?.rules).toBe(1)
    sim.clearInstalledPacks()
  })
})
describe('补充物理与规范出口', () => {
  it('长颈漏斗仅加液且液封校验、双孔塞端口', () => {
    let s = addV(addV(addV(sim.createWorld(), 'long', 1), 'flask', 2), 'beaker', 3)
    expect(() => connect(s, edge('g', 'gas-tube', [1, 'mouth'], [3, 'mouth']))).toThrow(/长颈漏斗/)
    const bad = sim.validateConnection(s, edge('l', 'liquid-drop', [1, 'stem'], [3, 'mouth']))
    expect(bad.ok).toBe(false)
    expect(bad.reason).toContain('液封')
    s = addSpecies(s, 3, 'H2O', { volumeMl: 20 })
    s = addSpecies(s, 2, 'H2O', { volumeMl: 20 })
    expect(sim.validateConnection(s, edge('l', 'liquid-drop', [1, 'stem'], [3, 'mouth'])).ok).toBe(true)
    expect(() => run(s, { type: 'pour', fromId: 1, toId: 2, volumeMl: 5 })).toThrow(/长颈漏斗仅用于加液/)
    s = connect(s, edge('l', 'liquid-drop', [1, 'stem'], [2, 'mouth']))
    const pouredIntoFunnel = run(s, { type: 'pour', fromId: 3, toId: 1, volumeMl: 5 })
    expect(v(pouredIntoFunnel.state, 2).chem.aqueous!.volumeMl).toBeCloseTo(25, 2)
    let t = addV(addV(addV(sim.createWorld(), 'capTube', 4), 'flask', 5), 'beaker', 6)
    expect(sim.portTemplates('capTube').map((p) => p.id)).toEqual(['hole-long', 'hole-short'])
    t = connect(t, edge('d1', 'gas-tube', [4, 'hole-long'], [5, 'mouth']))
    t = connect(t, edge('d2', 'gas-tube', [4, 'hole-short'], [6, 'mouth']))
    expect(t.graph.edges.filter((e) => e.from.vesselId === 4).length).toBe(2)
  })

  it('铁架台多夹具高度调节：只移动夹具及其容器', () => {
    let s = addV(addV(addV(sim.createWorld(), 'stand', 1, 0, 0), 'clip', 2, 0, -100), 'buret', 3, 0, -100)
    s = connect(s, edge('c1', 'mount', [2, 'grip'], [1, 'rod']))
    s = connect(s, edge('c2', 'mount', [3, 'mouth'], [2, 'arm']))
    const moved = sim.setClampHeight(s, 2, -40)
    expect(v(moved, 2).y).toBe(-140)
    expect(v(moved, 3).y).toBe(-140)
    expect(v(moved, 1).y).toBe(0)
    expect(v(moved, 3).x).toBe(0)
  })

  it('无陶土网加热触发 warning 级规范诊断', () => {
    let s = addV(addV(sim.createWorld(), 'beaker', 1), 'lamp', 2)
    s = connect(s, edge('m', 'mount', [2, 'top'], [1, 'mouth']))
    const records = sim.diagnoseAction(s, { type: 'toggle-heat', vesselId: 1, active: true, hasMesh: false })
    expect(records.some((r) => r.code === 'no-wire-gauze' && r.severity === 'warning')).toBe(true)
  })

  it('加热中裂损的事故步不记入滴定体积并自动关闭旋塞', () => {
    let s = addV(addV(addV(sim.createWorld(), 'buret', 1), 'beaker', 2), 'lamp', 3)
    s = addSpecies(s, 1, 'NaOH', { mmol: 4, volumeMl: 40, concentrationM: 0.1 })
    s = addSpecies(s, 2, 'H2O', { volumeMl: 20 })
    s = connect(s, edge('dr', 'liquid-drop', [1, 'tip'], [2, 'mouth']))
    s = connect(s, edge('mh', 'mount', [3, 'top'], [2, 'mouth']))
    s = run(s, { type: 'set-stopcock', vesselId: 1, state: 'stream' }).state
    s = run(s, { type: 'toggle-heat', vesselId: 2, active: true, powerW: 300, targetC: 120 }).state
    const events: sim.SimEvent[] = []
    let crackedAt = -1
    for (let i = 0; i < 9; i++) {
      const out = sim.stepWorldWithEvents(s, 50, 10)
      s = out.state
      events.push(...out.events)
      if (crackedAt < 0 && out.events.some((e) => e.type === 'vessel-crack' && e.vesselId === 2)) crackedAt = i
    }
    expect(crackedAt).toBeGreaterThanOrEqual(0)
    expect(v(s, 1).stopcock).toBe('closed')
    const titrated = (v(s, 1).legacy?.titratedMl as number) ?? 0
    const beakerVolume = v(s, 2).chem.aqueous?.volumeMl ?? 0
    for (let i = 0; i < 3; i++) s = sim.stepWorld(s, 50, 10)
    expect((v(s, 1).legacy?.titratedMl as number) ?? 0).toBeCloseTo(titrated, 6)
    expect(v(s, 2).chem.aqueous?.volumeMl ?? 0).toBeCloseTo(beakerVolume, 6)
    expect(events.some((e) => e.type === 'notice' && e.message?.includes('滴定立即停止'))).toBe(true)
  })
})

