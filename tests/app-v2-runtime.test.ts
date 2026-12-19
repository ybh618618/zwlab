import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computePH, createWorld, evaluateTask, type SimEvent, type WorldState } from '../src/core-sim'
import { actions, selectedVessel, useV2, vesselById } from '../src/app-v2/state/store'
import {
  apparatusList,
  apparatusSpec,
  findVessel,
  formatAmount,
  formatPH,
  formatTemperature,
  formatVolume,
  portList,
  selectedVessels,
  speciesColor,
  speciesFormula,
  speciesName,
  vesselActions,
  vesselBox,
  vesselColor,
  vesselHints,
  vesselIndicator,
  vesselLayers,
  vesselSpeciesEntries,
  vesselState,
  vesselVolume,
} from '../src/app-v2/state/selectors'
import { buildBenchPoses, buildPipePoses, DEFAULT_VIEW } from '../src/app-v2/state/poses'
import { isSimulationRunning, setPaused, startSimulation, stopSimulation, togglePaused } from '../src/app-v2/state/simulation'
import {
  EXAMPLE_KEYS,
  V2_DEMOS,
  V2_TASKS,
  createDemoWorld,
  evaluateV2Task,
  listDemos,
  loadDemo,
} from '../src/app-v2/state/examples'
import {
  applyShareHash,
  deleteArchive,
  exportWorldJSON,
  getArchive,
  importWorldJSON,
  listArchives,
  loadArchive,
  readShareHash,
  readWorkbench,
  saveArchive,
  worldShareHash,
} from '../src/app-v2/state/persistence'
import { eventCues, playEventSounds } from '../src/app-v2/state/audio'
import { appendEvents, eventToFx, eventToLog, pruneFx } from '../src/app-v2/state/events'
import { findFreeSpot, fitView } from '../src/app-v2/state/geometry'

let memory: Map<string, string>

function installMemoryStorage(): Map<string, string> {
  const map = new Map<string, string>()
  const area = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
    clear: () => {
      map.clear()
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
  }
  ;(globalThis as unknown as { localStorage: typeof area }).localStorage = area
  return map
}

beforeEach(() => {
  memory = installMemoryStorage()
  actions.load(createWorld('测试'))
})

afterEach(() => {
  stopSimulation()
  vi.useRealTimers()
})

describe('v2 store and command actions', () => {
  it('adds vessels with auto placement and converts species amounts', () => {
    const beaker = actions.addVessel('beaker')
    const flask = actions.addVessel('flask')
    expect(beaker).toBe(1)
    expect(flask).toBe(2)
    const state = useV2.getState()
    expect(state.selection).toEqual([flask])
    expect(state.world.selectedId).toBe(flask)
    expect(state.past.length).toBe(2)
    const v1 = vesselById(state, beaker!)!
    const v2 = vesselById(state, flask!)!
    expect(v1.x).toBeGreaterThanOrEqual(-260)
    expect(v1.x).toBeLessThanOrEqual(240)
    expect(v1.y).toBeGreaterThanOrEqual(20)
    expect(v1.y).toBeLessThanOrEqual(130)
    expect(`${v1.x},${v1.y}`).not.toBe(`${v2.x},${v2.y}`)
    expect(actions.addVessel('not-apparatus')).toBeNull()
    expect(useV2.getState().notice).toContain('未知器材')

    expect(actions.addSpecies(beaker!, 'BaSO4', { grams: 2.33 })).toBe(true)
    expect(actions.addSpecies(flask!, 'H2O', { volumeMl: 50 })).toBe(true)
    expect(actions.addSpecies(flask!, 'CuSO4', { volumeMl: 20, concentrationM: 0.5 })).toBe(true)
    expect(actions.addSpecies(flask!, 'NaCl', { volumeMl: 10 })).toBe(true)
    expect(actions.addSpecies(flask!, 'O2', { mmol: 2 })).toBe(true)
    const next = useV2.getState()
    const solid = findVessel(next.world, beaker!)!.chem.solids.find((item) => item.speciesId === 'BaSO4')
    expect(solid?.mmol).toBeCloseTo(10, 0)
    const f = findVessel(next.world, flask!)!
    expect(vesselVolume(f)).toBeCloseTo(80, 5)
    expect(f.chem.aqueous?.species.CuSO4).toBeCloseTo(10, 5)
    expect(f.chem.aqueous?.species.NaCl).toBeCloseTo(1, 5)
    expect(f.chem.gasMmol.O2).toBeCloseTo(2, 5)
    expect(actions.addSpecies(flask!, '不存在的物质')).toBe(false)
    expect(useV2.getState().notice).toContain('未知物质')
  })

  it('supports undo/redo boundaries, select/rename/reset and bulk removal', () => {
    actions.addVessel('beaker', 0, 120)
    for (let i = 0; i < 55; i++) actions.moveVessel(1, i, 120)
    let state = useV2.getState()
    expect(state.past.length).toBe(50)
    const movedX = state.world.vessels[0]!.x
    // Selection is UI state and never creates history.
    const pastBeforeSelect = state.past.length
    actions.select([1])
    actions.select([])
    expect(useV2.getState().past.length).toBe(pastBeforeSelect)
    expect(useV2.getState().world.selectedId).toBe(0)
    for (let i = 0; i < 50; i++) actions.undo()
    state = useV2.getState()
    expect(state.past.length).toBe(0)
    expect(state.world.vessels[0]!.x).not.toBe(movedX)
    actions.undo()
    expect(useV2.getState().world.vessels[0]!.x).toBe(state.world.vessels[0]!.x)
    actions.redo()
    actions.redo()
    expect(useV2.getState().future.length).toBe(48)
    // A new command clears the redo stack.
    actions.moveVessel(1, 3, 120)
    expect(useV2.getState().future.length).toBe(0)

    actions.load(createWorld('测试'))
    actions.addVessel('beaker', 0, 120)
    actions.addVessel('flask', 100, 120)
    expect(actions.removeVessels([1, 2])).toBe(true)
    expect(useV2.getState().world.vessels.length).toBe(0)
    expect(useV2.getState().past.length).toBe(3)
    actions.undo()
    expect(useV2.getState().world.vessels.length).toBe(2)

    actions.rename('新实验名称')
    expect(useV2.getState().world.name).toBe('新实验名称')
    actions.undo()
    expect(useV2.getState().world.name).toBe('测试')

    actions.addVessel('beaker', 0, 120)
    actions.reset()
    expect(useV2.getState().world.vessels.length).toBe(0)
    actions.undo()
    expect(useV2.getState().world.vessels.length).toBe(3)
  })

  it('wraps pour, connect, seal, stopcock, heat, sensor and misc commands', () => {
    const b1 = actions.addVessel('beaker', -120, 120)!
    const b2 = actions.addVessel('beaker', 120, 120)!
    expect(actions.addSpecies(b1, 'H2O', { volumeMl: 80 })).toBe(true)
    expect(actions.pour(b1, b2, 30)).toBe(true)
    expect(vesselVolume(findVessel(useV2.getState().world, b1)!)).toBeCloseTo(50, 4)
    expect(vesselVolume(findVessel(useV2.getState().world, b2)!)).toBeCloseTo(30, 4)

    const flask = actions.addVessel('flask', -100, 60)!
    const jar = actions.addVessel('jar', 100, 60)!
    expect(actions.connect({ kind: 'gas-tube', from: { vesselId: flask, portId: 'mouth' }, to: { vesselId: jar, portId: 'mouth' }, sealed: false })).toBe(true)
    const edge = useV2.getState().world.graph.edges.find((e) => e.kind === 'gas-tube')!
    expect(edge.id).toContain('gas-tube')
    expect(actions.connect({ kind: 'gas-tube', from: { vesselId: flask, portId: 'mouth' }, to: { vesselId: jar, portId: 'mouth' }, sealed: false })).toBe(false)
    expect(actions.disconnect(edge.id)).toBe(true)
    expect(actions.disconnect('missing-edge')).toBe(false)
    expect(actions.sealVessel(jar, true)).toBe(true)
    expect(findVessel(useV2.getState().world, jar)!.sealed).toBe(true)
    expect(actions.setStopcock(flask, 'closed')).toBe(true)
    expect(actions.setFumeHood(true)).toBe(true)
    expect(useV2.getState().world.fumeHood).toBe(true)
    expect(actions.toggleFumeHood()).toBe(true)
    expect(useV2.getState().world.fumeHood).toBe(false)

    // Built-in heating works without placing a heat source; sensor sampling is automatic.
    expect(actions.addSpecies(flask, 'H2O', { volumeMl: 60 })).toBe(true)
    expect(actions.setSensor(flask, 'temperature', true)).toBe(true)
    expect(useV2.getState().world.sensors.running).toBe(true)
    useV2.getState().step(50)
    expect(useV2.getState().world.sensors.samples[`temperature:${flask}`]?.length ?? 0).toBeGreaterThan(0)
    expect(actions.toggleHeat(flask, true, { targetC: 70 })).toBe(true)
    let hot = findVessel(useV2.getState().world, flask)!
    expect(hot.heat?.active).toBe(true)
    for (let i = 0; i < 40; i++) useV2.getState().step(50)
    hot = findVessel(useV2.getState().world, flask)!
    expect(hot.chem.temperatureC).toBeGreaterThan(32)
    expect(actions.toggleHeat(flask, false)).toBe(true)
    expect(findVessel(useV2.getState().world, flask)!.heat?.active).toBe(false)
    expect(actions.clearVessel(flask)).toBe(true)
    expect(vesselVolume(findVessel(useV2.getState().world, flask)!)).toBe(0)

    expect(actions.setTimeScale(4)).toBe(true)
    expect(useV2.getState().world.timeScale).toBe(4)
    const beforeJump = useV2.getState().world.timeMs
    expect(actions.fastForward(2)).toBe(true)
    expect(useV2.getState().world.timeMs).toBeGreaterThan(beforeJump)
  })

  it('wraps measure, flame, splint, ignition, grind and fill-to-mark commands', () => {
    const mortar = actions.addVessel('mortar', -160, 120)!
    expect(actions.addSpecies(mortar, 'BaSO4', { grams: 2.33 })).toBe(true)
    expect(actions.grind(mortar, 2)).toBe(true)
    const vol = actions.addVessel('vol', -40, 120)!
    expect(actions.addSpecies(vol, 'CuSO4', { mmol: 1 })).toBe(true)
    expect(actions.fillToMark(vol)).toBe(true)
    expect(vesselVolume(findVessel(useV2.getState().world, vol)!)).toBeCloseTo(100, 3)
    const beaker = actions.addVessel('beaker', 140, 120)!
    expect(actions.addSpecies(beaker, 'NaCl', { volumeMl: 20 })).toBe(true)
    expect(actions.flameTest(beaker)).toBe(true)
    expect(actions.weigh(beaker)).toBe(true)
    expect(actions.tare(beaker)).toBe(true)
    const logs = useV2.getState().logs.map((entry) => entry.text).join('\n')
    expect(logs).toContain('焰色')
    expect(logs).toContain('称量')
    expect(logs).toContain('去皮')
    const tube = actions.addVessel('tube', -240, 120)!
    expect(actions.addSpecies(tube, 'O2', { mmol: 2 })).toBe(true)
    expect(actions.splintTest(tube)).toBe(true)
    const tube2 = actions.addVessel('tube', 230, 120)!
    expect(actions.addSpecies(tube2, 'H2', { mmol: 2 })).toBe(true)
    expect(actions.ignite(tube2)).toBe(true)
    expect(actions.prepareFilter(tube)).toBe(false)
    expect(actions.filter(tube, beaker)).toBe(false)
    expect(actions.distill(tube, beaker, 5)).toBe(false)
  })

  it('paused state skips stepping and time scale multiplies simulated time', () => {
    actions.setPaused(true)
    const t0 = useV2.getState().world.timeMs
    useV2.getState().step(50)
    expect(useV2.getState().world.timeMs).toBe(t0)
    actions.setPaused(false)
    useV2.getState().step(50)
    expect(useV2.getState().world.timeMs).toBe(t0 + 50)
    actions.setTimeScale(2)
    useV2.getState().step(50)
    expect(useV2.getState().world.timeMs).toBe(t0 + 150)
    const beforeAdvance = useV2.getState().world.timeMs
    expect(actions.advance(100, 1)).toBe(true)
    expect(useV2.getState().world.timeMs).toBe(beforeAdvance + 100)
  })
})

describe('v2 simulation loop', () => {
  it('ticks every 50 ms, is idempotent and respects pause', () => {
    vi.useFakeTimers()
    const release = startSimulation()
    expect(isSimulationRunning()).toBe(true)
    vi.advanceTimersByTime(200)
    const afterLoop = useV2.getState().world.timeMs
    expect(afterLoop).toBeGreaterThanOrEqual(150)
    expect(afterLoop % 50).toBe(0)
    release()
    expect(isSimulationRunning()).toBe(false)
    vi.advanceTimersByTime(100)
    expect(useV2.getState().world.timeMs).toBe(afterLoop)

    const first = startSimulation()
    const second = startSimulation()
    vi.advanceTimersByTime(100)
    const afterShared = useV2.getState().world.timeMs
    expect(afterShared).toBeGreaterThan(afterLoop)
    first()
    expect(isSimulationRunning()).toBe(true)
    second()
    expect(isSimulationRunning()).toBe(false)
    vi.advanceTimersByTime(100)
    expect(useV2.getState().world.timeMs).toBe(afterShared)

    startSimulation()
    setPaused(true)
    vi.advanceTimersByTime(150)
    expect(useV2.getState().world.timeMs).toBe(afterShared)
    togglePaused()
    vi.advanceTimersByTime(150)
    expect(useV2.getState().world.timeMs).toBeGreaterThan(afterShared)
    stopSimulation()
    expect(isSimulationRunning()).toBe(false)
  })
})

describe('v2 selectors', () => {
  it('describes vessel contents, colour, indicator, state and available actions', () => {
    const flask = actions.addVessel('flask', 0, 120)!
    expect(actions.addSpecies(flask, 'H2O', { volumeMl: 40 })).toBe(true)
    expect(actions.addSpecies(flask, 'CuSO4', { volumeMl: 10, concentrationM: 0.5 })).toBe(true)
    expect(actions.addSpecies(flask, 'SiO2', { grams: 0.6 })).toBe(true)
    expect(actions.addIndicator(flask, '酚酞')).toBe(true)
    const state = useV2.getState()
    const vessel = findVessel(state.world, flask)!
    expect(vesselById(state, flask)?.key).toBe('flask')
    expect(vesselVolume(vessel)).toBeCloseTo(50, 5)
    const entries = vesselSpeciesEntries(vessel)
    const cuso4 = entries.find((entry) => entry.id === 'CuSO4')!
    expect(cuso4.phase).toBe('aq')
    expect(cuso4.mmol).toBeCloseTo(5, 5)
    expect(cuso4.concentrationM).toBeCloseTo(0.1, 5)
    expect(entries.find((entry) => entry.id === 'H2O')?.phase).toBe('water')
    expect(entries.find((entry) => entry.id === 'SiO2')?.phase).toBe('s')
    expect(entries.find((entry) => entry.id === 'SiO2')!.mmol).toBeCloseTo(10, 0)
    expect(speciesName('H2O')).toBe('水')
    expect(speciesName('NaOH')).toContain('氢氧化')
    expect(speciesName('未知物质X')).toBe('未知物质X')
    expect(speciesFormula('H2O')).toBe('H₂O')
    expect(speciesColor('CuSO4')).toBe('#1597ef')
    expect(speciesColor('H2O')).toBeUndefined()
    const indicator = vesselIndicator(vessel)!
    expect(indicator.id).toBe('phenol')
    expect(indicator.ph).not.toBeNull()
    expect(indicator.name).toContain('酚酞')
    expect(vesselColor(vessel)).toMatch(/^#[0-9a-f]{6}$/)
    expect(vesselLayers(vessel).length).toBe(1)
    const info = vesselState(vessel)
    expect(info.volumeMl).toBeCloseTo(50, 5)
    expect(info.isEmpty).toBe(false)
    expect(info.sealed).toBe(false)
    expect(info.heating).toBe(false)
    const act = vesselActions(state.world, vessel)
    expect(act.canHeat).toBe(true)
    expect(act.canSeal).toBe(true)
    expect(act.canAddIndicator).toBe(true)
    expect(act.canPour).toBe(true)
    expect(act.canShake).toBe(false)
    expect(act.canDistill).toBe(true)
    expect(portList(state.world, flask).length).toBeGreaterThan(0)
    expect(apparatusSpec('beaker')?.width).toBe(188)
    expect(apparatusSpec('unknown-key')).toBeUndefined()
    expect(apparatusList().length).toBeGreaterThan(50)
    expect(selectedVessels(state).map((item) => item.id)).toEqual([flask])
    expect(selectedVessel(state)?.id).toBe(flask)
    expect(actions.sealVessel(flask, true)).toBe(true)
    const sealed = findVessel(useV2.getState().world, flask)!
    expect(vesselHints(useV2.getState().world, sealed).some((hint) => hint.includes('已盖紧'))).toBe(true)
    expect(formatAmount(2.5)).toBe('2.5')
    expect(formatAmount(1500)).toBe('1500')
    expect(formatAmount(0.0123)).toBe('0.012')
    expect(formatVolume(50)).toBe('50 mL')
    expect(formatVolume(1500)).toBe('1.5 L')
    expect(formatTemperature(25)).toBe('25.0 °C')
    expect(formatPH(7)).toBe('7.00')
    expect(formatPH(null)).toBe('—')
  })

  it('reports two liquid layers in the extraction demo with the dense organic phase below', () => {
    const world = createDemoWorld('extraction')!
    const sep = findVessel(world, 1)!
    const layers = vesselLayers(sep)
    expect(layers.length).toBe(2)
    expect(layers[0]!.phase).toBe('org')
    expect(layers[1]!.phase).toBe('aq')
    expect(vesselColor(sep)).toBeTruthy()
  })
})

describe('v2 render poses and geometry', () => {
  it('builds renderer poses, pipe paths and vessel boxes from the world', () => {
    const base = createDemoWorld('gas-collection')!
    const world: WorldState = {
      ...base,
      vessels: base.vessels.map((v) =>
        v.id === 1
          ? { ...v, chem: { ...v.chem, solids: [{ speciesId: 'CaCO3', mmol: 10, morphology: 'powder' as const, surfaceAreaFactor: 1, settlingProgress: 0.25 }] } }
          : v,
      ),
    }
    const view = { x: 10, y: -20, zoom: 0.5 }
    const flask = world.vessels.find((v) => v.key === 'flask')!
    const box = vesselBox(flask, view)
    expect(box.left).toBeCloseTo((flask.x + 10) * 0.5, 5)
    expect(box.top).toBeCloseTo((flask.y - 20) * 0.5, 5)
    expect(box.width).toBeCloseTo(180 * 0.5, 5)
    expect(box.height).toBeCloseTo(264 * 0.5, 5)
    expect(box.scale).toBe(0.5)
    expect(vesselBox(flask)).toEqual(vesselBox(flask, DEFAULT_VIEW))
    const { poses, paths } = buildBenchPoses(world, [flask.id], {}, view)
    expect(poses.length).toBe(world.vessels.length)
    const pose = poses.find((item) => item.vessel.id === flask.id)!
    expect(pose.left).toBeCloseTo(box.left, 5)
    expect(pose.top).toBeCloseTo(box.top, 5)
    expect(pose.scale).toBe(0.5)
    expect(pose.vessel.key).toBe('flask')
    expect(pose.vessel.cap).toBe(flask.capMl)
    expect(pose.volume).toBeCloseTo(vesselVolume(flask), 5)
    const extras = pose as unknown as {
      layers: Array<{ volumeMl: number; color: string; kind?: string }>
      solids: Array<{ speciesId: string; morphology?: string }>
      turbidity?: number
    }
    expect(extras.layers.length).toBe(1)
    expect(extras.layers[0]!.volumeMl).toBeGreaterThan(0)
    expect(extras.layers[0]!.color).toMatch(/^#[0-9a-f]{6}$/)
    expect(extras.solids.some((solid) => solid.speciesId === 'CaCO3' && solid.morphology === 'powder')).toBe(true)
    expect(extras.turbidity).toBeGreaterThan(0)
    expect(paths.length).toBe(1)
    expect(paths[0]!.curve.length).toBe(8)
    expect(paths[0]!.rubber).toBe(false)
    expect(buildPipePoses(world, view).length).toBe(1)

    const fx = { [flask.id]: { kind: 'bubble' as const, at: Date.now(), color: '#88ccff' } }
    const withFx = buildBenchPoses(world, [], fx, view)
    const fxPose = withFx.poses.find((item) => item.vessel.id === flask.id) as unknown as { emitters?: Array<{ kind: string }> }
    expect(fxPose.emitters?.some((emitter) => emitter.kind === 'bubble')).toBe(true)
    const quiet = buildBenchPoses(world, [], fx, { view, reducedMotion: true })
    const quietPose = quiet.poses.find((item) => item.vessel.id === flask.id) as unknown as { emitters?: unknown[] }
    expect(quietPose.emitters).toBeUndefined()
    const stale = buildBenchPoses(world, [], { [flask.id]: { kind: 'bubble', at: 0 } }, view)
    const stalePose = stale.poses.find((item) => item.vessel.id === flask.id) as unknown as { emitters?: Array<{ id: string }> }
    expect(stalePose.emitters?.some((emitter) => emitter.id.startsWith('fx-')) ?? false).toBe(false)

    const spot = findFreeSpot(createWorld('空'), 'beaker')
    expect(spot.x).toBeGreaterThanOrEqual(-260)
    expect(spot.x).toBeLessThanOrEqual(240)
    expect(spot.y).toBeLessThanOrEqual(130)
    expect(fitView(world, { width: 800, height: 600 }).zoom).toBeGreaterThan(0)
  })
})

describe('v2 demos and tasks', () => {
  it('exposes aligned demo keys and builds valid worlds', () => {
    expect(EXAMPLE_KEYS).toEqual(['titration', 'gas-collection', 'extraction', 'esterification'])
    expect(V2_DEMOS.length).toBe(4)
    expect(listDemos().map((demo) => demo.key)).toEqual(EXAMPLE_KEYS)
    for (const demo of listDemos()) {
      expect(demo.taskId).toBeTruthy()
      expect(V2_TASKS.some((task) => task.id === demo.taskId)).toBe(true)
      const world = createDemoWorld(demo.key)!
      expect(world.schemaVersion).toBe(2)
      expect(world.vessels.length).toBeGreaterThanOrEqual(2)
      expect(world.taskId).toBe(demo.taskId)
      for (const vessel of world.vessels) {
        expect(vessel.x).toBeGreaterThanOrEqual(-260)
        expect(vessel.x).toBeLessThanOrEqual(240)
        expect(vessel.y).toBeGreaterThanOrEqual(20)
        expect(vessel.y).toBeLessThanOrEqual(130)
      }
      expect(createDemoWorld(`${demo.key}-missing`)).toBeNull()
    }
    expect(loadDemo('missing-demo')).toBe(false)
    expect(loadDemo('titration')).toBe(true)
    expect(useV2.getState().world.taskId).toBe('acid-base-ph')
    expect(useV2.getState().past.length).toBe(0)
  })

  it('titration demo reaches the endpoint and passes the pH task', () => {
    expect(loadDemo('titration')).toBe(true)
    const start = useV2.getState().world
    const flask = start.vessels.find((v) => v.key === 'flask')!
    expect(evaluateV2Task('acid-base-ph', start)).toBe(false)
    expect(vesselIndicator(flask)?.id).toBe('phenol')
    expect(vesselIndicator(flask)?.colorName).toBe('红色')
    expect(actions.setTimeScale(8)).toBe(true)
    expect(actions.setStopcock(1, 'slow')).toBe(true)
    let passedAt = -1
    for (let i = 0; i < 170; i++) {
      useV2.getState().step(50)
      if (evaluateV2Task('acid-base-ph', useV2.getState().world)) {
        passedAt = i
        break
      }
    }
    expect(passedAt).toBeGreaterThan(0)
    const after = useV2.getState()
    const ph = computePH(findVessel(after.world, flask.id)!)
    expect(ph).not.toBeNull()
    expect(ph!).toBeGreaterThanOrEqual(6.5)
    expect(ph!).toBeLessThanOrEqual(7.5)
    expect(after.world.sensors.samples[`ph:${flask.id}`]?.length ?? 0).toBeGreaterThan(0)
    expect(after.logs.some((entry) => entry.text.includes('旋塞'))).toBe(true)
  })

  it('gas demo evolves CO2 and collects it in the jar', () => {
    expect(loadDemo('gas-collection')).toBe(true)
    expect(evaluateV2Task('gas-prep-co2', useV2.getState().world)).toBe(false)
    for (let i = 0; i < 120; i++) useV2.getState().step(50)
    const world = useV2.getState().world
    const jar = findVessel(world, world.vessels.find((v) => v.key === 'jar')!.id)!
    expect(jar.chem.gasMmol.CO2 ?? 0).toBeGreaterThan(0.2)
    expect(evaluateV2Task('gas-prep-co2', world)).toBe(true)
    expect(world.graph.edges.some((edge) => edge.kind === 'gas-tube')).toBe(true)
  })

  it('extraction demo shakes, extracts iodine and drains the organic phase', () => {
    expect(loadDemo('extraction')).toBe(true)
    expect(evaluateV2Task('extraction-iodine', useV2.getState().world)).toBe(false)
    expect(actions.shakeSeparatory(1)).toBe(true)
    const shaken = useV2.getState().world
    const sep = findVessel(shaken, 1)!
    expect(sep.chem.organic?.species['I2:CCl4'] ?? 0).toBeGreaterThan(0.005)
    expect(evaluateV2Task('extraction-iodine', shaken)).toBe(true)
    expect(vesselSpeciesEntries(sep).some((entry) => entry.id === 'I2:CCl4' && entry.phase === 'org')).toBe(true)
    expect(actions.drainPhase(1, 'organic', 2, 10)).toBe(true)
    const drained = useV2.getState().world
    const beaker = findVessel(drained, 2)!
    expect(beaker.chem.organic?.volumeMl ?? 0).toBeGreaterThan(0)
    expect(beaker.chem.organic?.species['I2:CCl4'] ?? 0).toBeGreaterThan(0)
  })

  it('esterification demo produces ethyl acetate in the organic phase', () => {
    expect(loadDemo('esterification')).toBe(true)
    const initial = useV2.getState().world
    expect(initial.vessels[0]!.heat?.active).toBe(true)
    expect(evaluateV2Task('esterification-ethyl-acetate', initial)).toBe(false)
    for (let i = 0; i < 120; i++) useV2.getState().step(50)
    const world = useV2.getState().world
    const flask = world.vessels[0]!
    expect(flask.chem.temperatureC).toBeGreaterThan(80)
    expect(flask.chem.organic?.species.CH3COOC2H5 ?? 0).toBeGreaterThan(0.5)
    expect(evaluateV2Task('esterification-ethyl-acetate', world)).toBe(true)
    expect(vesselSpeciesEntries(flask).some((entry) => entry.id === 'CH3COOC2H5' && entry.phase === 'org')).toBe(true)
  })

  it('evaluateV2Task delegates to core-sim evaluateTask', () => {
    expect(loadDemo('extraction')).toBe(true)
    expect(actions.shakeSeparatory(1)).toBe(true)
    const world = useV2.getState().world
    const entry = V2_TASKS.find((task) => task.id === 'extraction-iodine')!
    expect(evaluateV2Task(entry.id, world)).toBe(true)
    expect(evaluateTask(entry.task, world)).toBe(true)
    expect(evaluateV2Task('not-a-task', world)).toBe(false)
  })
})

describe('v2 persistence', () => {
  it('saves, lists, loads and deletes archives', () => {
    expect(loadDemo('extraction')).toBe(true)
    const meta = saveArchive('萃取存档')
    expect(meta).toBeTruthy()
    expect(meta!.name).toBe('萃取存档')
    expect(meta!.taskId).toBe('extraction-iodine')
    expect(meta!.vesselCount).toBe(2)
    expect(listArchives().length).toBe(1)
    expect(listArchives()[0]!.id).toBe(meta!.id)
    expect(getArchive(meta!.id)?.world.name).toBe('萃取存档')
    expect(getArchive('missing-archive')).toBeNull()

    const second = saveArchive(createDemoWorld('titration')!, '滴定快照')
    expect(second?.name).toBe('滴定快照')
    expect(second?.vesselCount).toBe(3)
    expect(listArchives().length).toBe(2)
    expect(listArchives().some((item) => item.id === second!.id)).toBe(true)

    expect(loadDemo('titration')).toBe(true)
    const loaded = loadArchive(meta!.id)
    expect(loaded?.name).toBe('萃取存档')
    expect(useV2.getState().world.name).toBe('萃取存档')
    expect(deleteArchive(meta!.id)).toBe(true)
    expect(deleteArchive(meta!.id)).toBe(false)
    expect(listArchives().length).toBe(1)
    expect(memory.get('zhiwei.v2.archives')).toContain('滴定快照')
  })

  it('exports and validates imported JSON', () => {
    expect(loadDemo('gas-collection')).toBe(true)
    const json = exportWorldJSON()
    const parsed = JSON.parse(json) as WorldState
    expect(parsed.schemaVersion).toBe(2)
    expect(parsed.vessels.length).toBe(2)
    const roundTrip = importWorldJSON(json)
    expect(roundTrip.ok).toBe(true)
    expect(roundTrip.errors).toEqual([])
    expect(roundTrip.world?.name).toBe('二氧化碳的制取与收集')
    expect(importWorldJSON('').ok).toBe(false)
    expect(importWorldJSON('{not json').ok).toBe(false)
    const invalid = importWorldJSON(JSON.stringify({ schemaVersion: 1, name: '旧存档' }))
    expect(invalid.ok).toBe(false)
    expect(invalid.errors.length).toBeGreaterThan(0)
    expect(importWorldJSON('null').ok).toBe(false)
  })

  it('round-trips worlds through the share hash and applies them', () => {
    const world = createDemoWorld('extraction')!
    const hash = worldShareHash(world)
    expect(hash.startsWith('#v2=')).toBe(true)
    const shared = readShareHash(hash)
    expect(shared?.name).toBe(world.name)
    expect(shared?.vessels.length).toBe(world.vessels.length)
    expect(shared?.taskId).toBe('extraction-iodine')
    expect(shared?.sensors.samples).toEqual({})
    expect(readShareHash('#v2=@@@not-base64@@@')).toBeNull()
    expect(readShareHash('#other=1')).toBeNull()
    expect(readShareHash('')).toBeNull()
    expect(loadDemo('titration')).toBe(true)
    expect(applyShareHash(hash)).toBe(true)
    expect(useV2.getState().world.name).toBe('碘水的萃取与分液')
    expect(applyShareHash('#v2=broken')).toBe(false)
  })

  it('persists the workbench and supports default archive/share targets', () => {
    expect(actions.addVessel('beaker', 0, 120)).toBe(1)
    expect(memory.has('zhiwei.v2.workbench')).toBe(true)
    const saved = readWorkbench()
    expect(saved?.vessels.length).toBe(1)
    expect(readWorkbench()?.vessels[0]!.key).toBe('beaker')
    const meta = saveArchive()
    expect(meta?.name).toBe('测试')
    expect(meta?.vesselCount).toBe(1)
    const hash = worldShareHash()
    expect(readShareHash(hash)?.vessels.length).toBe(1)
  })
})

describe('v2 events and audio mapping', () => {
  it('maps simulation events to logs, fx and audio cues', () => {
    const world = createDemoWorld('extraction')!
    const log = eventToLog({ type: 'notice', atMs: 100, message: '加入试剂', severity: 'info', vesselId: 1 }, world)
    expect(log?.text).toBe('加入试剂')
    expect(log?.severity).toBe('info')
    expect(eventToLog({ type: 'sensor-sample', atMs: 100 }, world)).toBeNull()
    expect(eventToLog({ type: 'reaction-progress', atMs: 100, vesselId: 1, amountMmol: 0 }, world)).toBeNull()
    expect(eventToFx({ type: 'precipitation', atMs: 50, vesselId: 2 })?.fx.kind).toBe('precipitate')
    expect(eventToFx({ type: 'temperature-change', atMs: 50, vesselId: 2, data: { temperatureC: 95 } })?.fx.kind).toBe('heat')
    expect(eventToFx({ type: 'heating', atMs: 50, vesselId: 2, data: { active: false } })).toBeNull()
    expect(eventToFx({ type: 'gas-evolve', atMs: 50 })).toBeNull()
    const acc = appendEvents({ world, logs: [], fx: {}, events: [] }, [
      { type: 'reaction-progress', atMs: 1000, vesselId: 1, message: 'A → B' },
      { type: 'reaction-progress', atMs: 1200, vesselId: 1, message: 'A → B' },
      { type: 'precipitation', atMs: 1300, vesselId: 2, message: '生成沉淀' },
    ])
    expect(acc.logs.filter((entry) => entry.text === 'A → B').length).toBe(1)
    expect(acc.logs[0]!.text).toBe('生成沉淀')
    expect(acc.fx[2]!.kind).toBe('precipitate')
    expect(acc.events.length).toBe(3)
    expect(pruneFx({ 1: { kind: 'bubble', at: 0 } }, 10_000)).toEqual({})
    expect(pruneFx({ 1: { kind: 'bubble', at: 9_900 } }, 10_000)[1]?.kind).toBe('bubble')
    const events: SimEvent[] = [
      { type: 'gas-evolve', atMs: 10, vesselId: 1 },
      { type: 'precipitation', atMs: 20, vesselId: 1 },
      { type: 'explosion', atMs: 30, vesselId: 1 },
    ]
    const cues = eventCues(events)
    expect(cues.length).toBe(3)
    expect(cues[0]!.kind).toBe('effervescence')
    expect(playEventSounds(events, { enabled: false }).length).toBe(3)
    expect(() => playEventSounds(events, { enabled: true })).not.toThrow()
  })
})
