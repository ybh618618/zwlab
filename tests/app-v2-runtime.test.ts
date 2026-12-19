import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyCommand, computePH, createVessel, createWorld, type SimEvent, type WorldState } from '../src/core-sim'
import { actions, selectedVessel, useV2, vesselById } from '../src/app-v2/state/store'
import {
  apparatusList,
  apparatusSpec,
  findVessel,
  formatAmount,
  formatPH,
  formatTemperature,
  formatVolume,
  phaseOrderOf,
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
import { appendEvents, eventToFx, eventToLog, pruneFx, pruneFxMap } from '../src/app-v2/state/events'
import { findFreeSpot, fitView } from '../src/app-v2/state/geometry'

function buildGasWorld(): WorldState {
  let world = createWorld('二氧化碳的制取与收集')
  world = applyCommand(world, { type: 'add-vessel', vessel: createVessel('flask', 1, -100, 90) }).state
  world = applyCommand(world, { type: 'add-vessel', vessel: createVessel('jar', 2, 100, 90) }).state
  world = applyCommand(world, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 20 }).state
  world = applyCommand(world, { type: 'add-species', vesselId: 1, speciesId: 'CaCO3:s', mmol: 5 }).state
  world = applyCommand(world, { type: 'add-species', vesselId: 1, speciesId: 'HCl', volumeMl: 20, concentrationM: 1 }).state
  world = applyCommand(world, {
    type: 'connect-port',
    edge: {
      id: 'e-gas-1-2',
      kind: 'gas-tube',
      sealed: true,
      from: { vesselId: 1, portId: 'mouth' },
      to: { vesselId: 2, portId: 'mouth' },
    },
  }).state
  return world
}

function buildExtractionWorld(): WorldState {
  let world = createWorld('碘水的萃取与分液')
  world = applyCommand(world, { type: 'add-vessel', vessel: createVessel('sep', 1, -80, 90) }).state
  world = applyCommand(world, { type: 'add-vessel', vessel: createVessel('beaker', 2, 100, 90) }).state
  world = applyCommand(world, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 30 }).state
  world = applyCommand(world, { type: 'add-species', vesselId: 1, speciesId: 'I2', mmol: 0.2 }).state
  world = applyCommand(world, { type: 'add-species', vesselId: 1, speciesId: 'CCl4', volumeMl: 20 }).state
  return world
}

function buildTitrationWorld(): WorldState {
  let world = createWorld('酸碱滴定')
  world = applyCommand(world, { type: 'add-vessel', vessel: createVessel('buret', 1, 0, 40) }).state
  world = applyCommand(world, { type: 'add-vessel', vessel: createVessel('flask', 2, 0, 110) }).state
  world = applyCommand(world, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 25 }).state
  world = applyCommand(world, { type: 'add-species', vesselId: 1, speciesId: 'HCl', mmol: 2.5 }).state
  world = applyCommand(world, { type: 'add-species', vesselId: 2, speciesId: 'H2O', volumeMl: 20 }).state
  world = applyCommand(world, { type: 'add-species', vesselId: 2, speciesId: 'NaOH', mmol: 2 }).state
  world = applyCommand(world, { type: 'add-indicator', vesselId: 2, indicator: 'phenol', mmol: 0.02 }).state
  world = applyCommand(world, {
    type: 'connect-port',
    edge: {
      id: 'e-drop-1-2',
      kind: 'liquid-drop',
      sealed: false,
      from: { vesselId: 1, portId: 'tip' },
      to: { vesselId: 2, portId: 'mouth' },
    },
  }).state
  return world
}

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
    expect(actions.toggleHeat(flask, true, { targetC: 70 })).toBe(false)
    actions.setUi({ builtInHeat: true })
    expect(actions.toggleHeat(flask, true, { targetC: 70 })).toBe(true)
    let hot = findVessel(useV2.getState().world, flask)!
    expect(hot.heat?.active).toBe(true)
    for (let i = 0; i < 120; i++) useV2.getState().step(50)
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
    expect(speciesColor('CuSO4')).toBe('#2f7ee8')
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
    const world = buildExtractionWorld()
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
    const base = buildGasWorld()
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
    expect((paths[0] as { kind?: string }).kind).toBe('gas-tube')
    expect(buildPipePoses(world, view).length).toBe(1)

    const now = Date.now()
    const fxMap = { [flask.id]: [{ kind: 'bubble' as const, at: now, color: '#88ccff' }, { kind: 'heat' as const, at: now, color: '#e6f2ff' }] }
    const withFx = buildBenchPoses(world, [], fxMap, { view, fxMap })
    const fxPose = withFx.poses.find((item) => item.vessel.id === flask.id) as unknown as {
      emitters?: Array<{ kind: string; origin?: [number, number, number] }>
    }
    expect(fxPose.emitters?.some((emitter) => emitter.kind === 'bubble')).toBe(true)
    expect(fxPose.emitters?.some((emitter) => emitter.kind === 'vapor')).toBe(true)
    const bubbleEmitter = fxPose.emitters?.find((emitter) => emitter.kind === 'bubble')
    expect(Array.isArray(bubbleEmitter?.origin)).toBe(true)
    expect(bubbleEmitter!.origin!).toHaveLength(3)
    expect(bubbleEmitter!.origin!.every((n) => Number.isFinite(n))).toBe(true)

    const quiet = buildBenchPoses(world, [], fxMap, { view, reducedMotion: true, fxMap })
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

describe('v2 NB runtime actions and optical / phase logic', () => {
  it('spawnReagentBottle chooses bottle/amber/wide/jar containers and attaches bilingual labels', () => {
    const aqId = actions.spawnReagentBottle('HCl', -120, 90, { volumeMl: 100, concentrationM: 1 })
    const amberId = actions.spawnReagentBottle('AgNO3', -40, 90)
    const solidId = actions.spawnReagentBottle('NaCl:s', 40, 90)
    const gasId = actions.spawnReagentBottle('O2', 120, 90)
    expect(aqId).not.toBeNull()
    expect(amberId).not.toBeNull()
    expect(solidId).not.toBeNull()
    expect(gasId).not.toBeNull()
    const w = useV2.getState().world
    expect(findVessel(w, aqId!)?.key).toBe('bottle')
    expect(findVessel(w, aqId!)?.labels?.top).toContain('HCl')
    expect(findVessel(w, amberId!)?.key).toBe('amber')
    expect(findVessel(w, solidId!)?.key).toBe('wide')
    expect(findVessel(w, gasId!)?.key).toBe('jar')
    expect(actions.spawnReagentBottle('UNKNOWN_XYZ')).toBeNull()
  })

  it('supports setStopcock, stir, rotateVessel, setElectrolysis, setLight and UI toggles', () => {
    actions.load(buildTitrationWorld())
    expect(actions.setStopcock(1, 'slow')).toBe(true)
    expect(findVessel(useV2.getState().world, 1)?.stopcock).toBe('slow')
    expect(actions.stir(2)).toBe(true)
    expect(useV2.getState().stirMap[2]).toBeGreaterThan(0)
    expect(actions.rotateVessel(2, -35)).toBe(true)
    expect(findVessel(useV2.getState().world, 2)?.angle).toBeCloseTo(-35, 3)

    const electroId = actions.addVessel('electro', 80, 90)!
    expect(actions.setElectrolysis(electroId, true)).toBe(true)
    expect(findVessel(useV2.getState().world, electroId)?.legacy?.electrolyzing).toBe(true)
    expect(actions.setLight(electroId, true)).toBe(true)
    expect(findVessel(useV2.getState().world, electroId)?.legacy?.light).toBe(true)

    const prevHood = useV2.getState().world.fumeHood
    actions.toggleFumeHood()
    expect(useV2.getState().world.fumeHood).toBe(!prevHood)

    const prevCobalt = useV2.getState().cobaltGlass
    actions.toggleCobaltGlass()
    expect(useV2.getState().cobaltGlass).toBe(!prevCobalt)

    const prevObs = useV2.getState().observationMode
    actions.toggleObservationMode()
    expect(useV2.getState().observationMode).toBe(!prevObs)

    actions.markSaved()
    expect(useV2.getState().saved).toBe(true)
    actions.rename('已修改实验名')
    expect(useV2.getState().saved).toBe(false)
    actions.markSaved()
    expect(useV2.getState().saved).toBe(true)
  })

  it('titration runs continuously via setStopcock and updates pH & indicator', () => {
    actions.load(buildTitrationWorld())
    const start = useV2.getState().world
    const flask = start.vessels.find((v) => v.key === 'flask')!
    expect(vesselIndicator(flask)?.id).toBe('phenol')
    expect(vesselIndicator(flask)?.colorName).toBe('红色')
    expect(actions.setTimeScale(8)).toBe(true)
    expect(actions.setStopcock(1, 'slow')).toBe(true)
    const startPh = computePH(flask)!
    for (let i = 0; i < 120; i++) useV2.getState().step(50)
    const afterPh = computePH(findVessel(useV2.getState().world, flask.id)!)!
    expect(afterPh).toBeLessThan(startPh)
  })

  it('phaseOrderOf resolves CCl4 lower vs C6H6 upper accurately', () => {
    let w = createWorld('分液顺序')
    w = applyCommand(w, { type: 'add-vessel', vessel: createVessel('sep', 1, 0, 80) }).state
    w = applyCommand(w, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 20 }).state
    w = applyCommand(w, { type: 'add-species', vesselId: 1, speciesId: 'CCl4', volumeMl: 20 }).state
    const heavyOrder = phaseOrderOf(findVessel(w, 1)!)
    expect(heavyOrder).toEqual({ bottom: 'organic', top: 'aqueous' })

    let wLight = createWorld('轻有机相')
    wLight = applyCommand(wLight, { type: 'add-vessel', vessel: createVessel('sep', 1, 0, 80) }).state
    wLight = applyCommand(wLight, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 20 }).state
    wLight = applyCommand(wLight, { type: 'add-species', vesselId: 1, speciesId: 'C6H6', volumeMl: 20 }).state
    const lightOrder = phaseOrderOf(findVessel(wLight, 1)!)
    expect(lightOrder).toEqual({ bottom: 'aqueous', top: 'organic' })
  })

  it('Beer-Lambert optical layers increase opacity with solute concentration', () => {
    let dilute = createWorld('稀硫酸铜')
    dilute = applyCommand(dilute, { type: 'add-vessel', vessel: createVessel('beaker', 1) }).state
    dilute = applyCommand(dilute, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 50 }).state
    dilute = applyCommand(dilute, { type: 'add-species', vesselId: 1, speciesId: 'CuSO4', mmol: 0.2 }).state

    let conc = createWorld('浓硫酸铜')
    conc = applyCommand(conc, { type: 'add-vessel', vessel: createVessel('beaker', 1) }).state
    conc = applyCommand(conc, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 50 }).state
    conc = applyCommand(conc, { type: 'add-species', vesselId: 1, speciesId: 'CuSO4', mmol: 20 }).state

    const diluteLayer = vesselLayers(findVessel(dilute, 1)!)[0]!
    const concLayer = vesselLayers(findVessel(conc, 1)!)[0]!
    expect(concLayer.opacity).toBeGreaterThan(diluteLayer.opacity)
  })
})

describe('v2 persistence', () => {
  it('saves, lists, loads and deletes archives', () => {
    actions.load(buildExtractionWorld())
    const meta = saveArchive('萃取存档')
    expect(meta).toBeTruthy()
    expect(meta!.name).toBe('萃取存档')
    expect(meta!.vesselCount).toBe(2)
    expect(listArchives().length).toBe(1)
    expect(listArchives()[0]!.id).toBe(meta!.id)
    expect(getArchive(meta!.id)?.world.name).toBe('萃取存档')
    expect(getArchive('missing-archive')).toBeNull()

    const second = saveArchive(buildTitrationWorld(), '滴定快照')
    expect(second?.name).toBe('滴定快照')
    expect(second?.vesselCount).toBe(2)
    expect(listArchives().length).toBe(2)
    expect(listArchives().some((item) => item.id === second!.id)).toBe(true)

    actions.load(buildTitrationWorld())
    const loaded = loadArchive(meta!.id)
    expect(loaded?.name).toBe('萃取存档')
    expect(useV2.getState().world.name).toBe('萃取存档')
    expect(deleteArchive(meta!.id)).toBe(true)
    expect(deleteArchive(meta!.id)).toBe(false)
    expect(listArchives().length).toBe(1)
    expect(memory.get('zhiwei.v2.archives')).toContain('滴定快照')
  })

  it('exports and validates imported JSON', () => {
    actions.load(buildGasWorld())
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
    const world = buildExtractionWorld()
    const hash = worldShareHash(world)
    expect(hash.startsWith('#v2=')).toBe(true)
    const shared = readShareHash(hash)
    expect(shared?.name).toBe(world.name)
    expect(shared?.vessels.length).toBe(world.vessels.length)
    expect(shared?.sensors.samples).toEqual({})
    expect(readShareHash('#v2=@@@not-base64@@@')).toBeNull()
    expect(readShareHash('#other=1')).toBeNull()
    expect(readShareHash('')).toBeNull()
    actions.load(buildTitrationWorld())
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
  it('maps simulation events to logs, multi-FX fxMap, equations and audio cues', () => {
    const world = buildExtractionWorld()
    const log = eventToLog({ type: 'notice', atMs: 100, message: '加入试剂', severity: 'info', vesselId: 1 }, world)
    expect(log?.text).toBe('加入试剂')
    expect(log?.severity).toBe('info')
    expect(eventToLog({ type: 'sensor-sample', atMs: 100 }, world)).toBeNull()
    expect(eventToLog({ type: 'reaction-progress', atMs: 100, vesselId: 1, amountMmol: 0 }, world)).toBeNull()
    expect(eventToFx({ type: 'precipitation', atMs: 50, vesselId: 2 })?.fx.kind).toBe('precipitate')
    expect(eventToFx({ type: 'temperature-change', atMs: 50, vesselId: 2, data: { temperatureC: 95 } })?.fx.kind).toBe('heat')
    expect(eventToFx({ type: 'heating', atMs: 50, vesselId: 2, data: { active: false } })).toBeNull()
    expect(eventToFx({ type: 'gas-evolve', atMs: 50 })).toBeNull()
    const acc = appendEvents(
      { world, logs: [], fx: {}, fxMap: {}, equations: {}, shatterMap: {}, events: [] },
      [
        { type: 'reaction-progress', atMs: 1000, vesselId: 1, message: 'CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑' },
        { type: 'reaction-progress', atMs: 1200, vesselId: 1, message: 'CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑' },
        { type: 'gas-evolve', atMs: 1250, vesselId: 2, message: '气泡生成' },
        { type: 'precipitation', atMs: 1300, vesselId: 2, message: '生成沉淀' },
      ],
      10_000,
    )
    expect(acc.logs.filter((entry) => entry.text === 'CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑').length).toBe(1)
    expect(acc.logs[0]!.text).toBe('生成沉淀')
    expect(acc.fx[2]!.kind).toBe('precipitate')
    // Multi-FX map retains simultaneous bubble + precipitate on vessel 2
    expect(acc.fxMap[2]!.map((f) => f.kind)).toEqual(expect.arrayContaining(['bubble', 'precipitate']))
    // Equation extracted for vessel 1
    expect(acc.equations[1]?.equation).toContain('CaCO₃')
    expect(acc.events.length).toBe(4)
    expect(pruneFx({ 1: { kind: 'bubble', at: 0 } }, 10_000)).toEqual({})
    expect(pruneFx({ 1: { kind: 'bubble', at: 9_900 } }, 10_000)[1]?.kind).toBe('bubble')
    expect(pruneFxMap({ 1: [{ kind: 'bubble', at: 0 }, { kind: 'heat', at: 9_900 }] }, 10_000)[1]!.map((f) => f.kind)).toEqual(['heat'])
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
