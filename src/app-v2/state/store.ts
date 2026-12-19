import { create } from 'zustand'
import {
  applyCommand,
  createVessel,
  createWorld,
  defaultConcentrationOf,
  getApparatus,
  getSpecies,
  isHeatSourceKey,
  molarMassOf,
  normalizeSpeciesId,
  resolveIndicatorId,
  stepWorldWithEvents,
  type Command,
  type StopcockState,
  type WorldState,
  type WorldVessel,
} from '../../core-sim'
import type { V2Actions, V2Store, V2UiState } from '../contracts'
import { appendEvents, pruneFx } from './events'
import { findFreeSpot } from './geometry'
import { readWorkbench, writeWorkbench } from './storage'

export const logCapacity = 500
export const HISTORY_LIMIT = 50

export type SensorKind = 'temperature' | 'ph' | 'pressure' | 'conductivity' | 'voltage'

/** Extended action helpers covering every core-sim Command plus a few UI conveniences. */
export interface V2ExtraActions {
  setStopcock(vesselId: number, state: StopcockState): boolean
  sealVessel(vesselId: number, sealed: boolean): boolean
  clearVessel(vesselId: number): boolean
  filter(fromId: number, toId: number, opts?: { hasFunnel?: boolean; hasFilterPaper?: boolean }): boolean
  distill(
    fromId: number,
    toId: number,
    volumeMl: number,
    opts?: { hasCondenser?: boolean; coolantIn?: boolean; coolantOut?: boolean; thermometer?: boolean },
  ): boolean
  weigh(vesselId: number, tareG?: number): boolean
  tare(vesselId: number): boolean
  shakeSeparatory(vesselId: number): boolean
  drainPhase(vesselId: number, phase: 'organic' | 'aqueous', toId?: number, volumeMl?: number): boolean
  addIndicator(vesselId: number, indicator: string, mmol?: number): boolean
  setSensor(vesselId: number, kind: SensorKind, active: boolean): boolean
  fillToMark(vesselId: number): boolean
  grind(vesselId: number, strokes?: number): boolean
  prepareFilter(vesselId: number): boolean
  flameTest(vesselId: number): boolean
  splintTest(vesselId: number): boolean
  ignite(vesselId: number): boolean
  setTimeScale(timeScale: number): boolean
  fastForward(maxSeconds?: number): boolean
  advance(dtMs: number, timeScale?: number): boolean
  setFumeHood(on: boolean): boolean
  toggleFumeHood(): boolean
  setPaused(paused: boolean): void
  togglePause(): void
  removeVessels(ids: number[]): boolean
  rename(name: string): void
}

export type V2ActionsAll = V2Actions & V2ExtraActions

function persist(world: WorldState): void {
  writeWorkbench(world)
}

function playSounds(events: readonly { type: string }[], sound: boolean, reducedMotion: boolean): void {
  if (!sound || !events.length) return
  // Audio is optional: load it lazily so state modules stay import-safe in Node/tests.
  void import('./audio')
    .then((mod) => mod.playEventSounds(events as Parameters<typeof mod.playEventSounds>[0], { enabled: sound, reducedMotion }))
    .catch(() => {})
}

function hasHeatSource(world: WorldState, vessel: WorldVessel): boolean {
  if (vessel.heat?.sourceId !== undefined) {
    const source = world.vessels.find((v) => v.id === vessel.heat!.sourceId)
    if (source) return true
  }
  for (const edge of world.graph.edges) {
    if (edge.kind !== 'mount') continue
    if (edge.from.vesselId !== vessel.id && edge.to.vesselId !== vessel.id) continue
    const otherId = edge.from.vesselId === vessel.id ? edge.to.vesselId : edge.from.vesselId
    const other = world.vessels.find((v) => v.id === otherId)
    if (other && isHeatSourceKey(other.key)) return true
  }
  return false
}

function selectionAfterCommand(state: V2Store, command: Command, opts: { select?: number }): number[] {
  if (command.type === 'reset') return []
  if (command.type === 'add-vessel') return [command.vessel.id]
  if (command.type === 'remove-vessel') {
    const rest = state.selection.filter((id) => id !== command.vesselId)
    return rest.filter((id) => state.world.vessels.some((v) => v.id === id))
  }
  if (opts.select !== undefined) return opts.select ? [opts.select] : []
  return state.selection.filter((id) => state.world.vessels.some((v) => v.id === id))
}

const initialWorld: WorldState = readWorkbench() ?? createWorld('自由实验')

function readSoundEnabled(): boolean {
  try {
    return typeof localStorage === 'undefined' ? true : localStorage.getItem('zhiwei.sound.1') !== 'off'
  } catch {
    return true
  }
}

const uiDefault: V2UiState = {
  selection: initialWorld.selectedId ? [initialWorld.selectedId] : [],
  tool: 'select',
  dialog: null,
  drawer: '',
  view: { x: 0, y: 0, zoom: 1 },
  paused: false,
  hoverVessel: 0,
  notice: '',
  noticeKind: 'info',
  fx: {},
  logs: [],
  events: [],
  reducedMotion: false,
  theme: 'light',
  sound: readSoundEnabled(),
  savedAt: Date.now(),
  onboardingStep: 99,
  builtInHeat: true,
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
let lastPersistWall = 0

export const useV2 = create<V2Store>((set, get) => {
  const applyWorld: V2Store['applyWorld'] = (world, opts = {}) => {
    const s = get()
    const events = opts.events ?? []
    const merged = appendEvents({ world, logs: s.logs, fx: s.fx, events: s.events }, events)
    const patch: Partial<V2Store> = {
      world,
      logs: merged.logs,
      fx: merged.fx,
      saved: false,
      revision: s.revision + 1,
    }
    if (opts.undo !== false) patch.past = [...s.past.slice(-(HISTORY_LIMIT - 1)), s.world]
    patch.future = []
    if (opts.silent) {
      patch.events = s.events
      set(patch)
    } else {
      patch.events = merged.events
      set(patch)
      persist(world)
      playSounds(events, s.sound, s.reducedMotion)
    }
  }

  return {
    ...uiDefault,
    world: initialWorld,
    past: [],
    future: [],
    initial: initialWorld,
    saved: true,
    revision: 0,
    applyWorld,
    dispatch(command, opts = {}) {
      const s = get()
      try {
        const { state, events } = applyCommand(s.world, command, { atMs: s.world.timeMs })
        const selection = selectionAfterCommand(s, command, opts)
        const selectedId = selection.at(-1) ?? 0
        const nextWorld = state.selectedId === selectedId ? state : { ...state, selectedId }
        const merged = appendEvents({ world: nextWorld, logs: s.logs, fx: s.fx, events: s.events }, events)
        const patch: Partial<V2Store> = {
          world: nextWorld,
          saved: false,
          revision: s.revision + 1,
          selection,
          logs: merged.logs,
          fx: pruneFx(merged.fx),
        }
        if (opts.undo !== false) patch.past = [...s.past.slice(-(HISTORY_LIMIT - 1)), s.world]
        patch.future = []
        if (opts.silent) {
          set(patch)
        } else {
          patch.events = merged.events
          set(patch)
          persist(nextWorld)
          lastPersistWall = Date.now()
          playSounds(events, s.sound, s.reducedMotion)
        }
        return true
      } catch (error) {
        if (!opts.silent) get().toast(error instanceof Error ? error.message : '操作无法完成', 'danger')
        return false
      }
    },
    step(dtMs = 50) {
      const s = get()
      if (s.paused) return
      try {
        const out = stepWorldWithEvents(s.world, dtMs, s.world.timeScale)
        if (out.state.timeMs === s.world.timeMs && out.events.length === 0) return
        const merged = appendEvents({ world: out.state, logs: s.logs, fx: s.fx, events: s.events }, out.events)
        const now = Date.now()
        set({
          world: out.state,
          logs: merged.logs,
          fx: pruneFx(merged.fx, now),
          events: merged.events,
          revision: s.revision + 1,
        })
        if (out.events.length) playSounds(out.events, s.sound, s.reducedMotion)
        const important = out.events.some((e) => e.type === 'notice' || e.type === 'compliance-violation' || e.type === 'explosion' || e.type === 'vessel-crack')
        if (important || now - lastPersistWall > 1500) {
          persist(out.state)
          lastPersistWall = now
        }
      } catch {
        /* keep running even if a step is rejected */
      }
    },
    setUi(patch) {
      set(patch as Partial<V2Store>)
      // Keep the shared WebAudio engine's enabled flag in sync (and persist it to zhiwei.sound.1)
      // whenever the v2 UI toggles sound from the header or settings dialog.
      if (patch.sound !== undefined) {
        void import('../../audio')
          .then((audio) => {
            const current = (audio as { useSound?: { getState?: () => { enabled: boolean } } }).useSound?.getState?.()
            if (current && current.enabled !== patch.sound) (audio as { switchSound?: () => void }).switchSound?.()
          })
          .catch(() => {})
      }
    },
    toast(message, kind = 'info') {
      set({ notice: message, noticeKind: kind })
      clearTimeout(toastTimer)
      toastTimer = setTimeout(() => set({ notice: '' }), 3200)
    },
    undo() {
      const s = get()
      const prev = s.past.at(-1)
      if (!prev) return
      set({
        world: prev,
        past: s.past.slice(0, -1),
        future: [s.world, ...s.future].slice(0, HISTORY_LIMIT),
        selection: prev.selectedId ? [prev.selectedId] : [],
        fx: {},
        events: [],
        saved: false,
        revision: s.revision + 1,
      })
      persist(prev)
    },
    redo() {
      const s = get()
      const next = s.future[0]
      if (!next) return
      set({
        world: next,
        past: [...s.past, s.world].slice(-HISTORY_LIMIT),
        future: s.future.slice(1),
        selection: next.selectedId ? [next.selectedId] : [],
        fx: {},
        events: [],
        saved: false,
        revision: s.revision + 1,
      })
      persist(next)
    },
    load(world) {
      const s = get()
      set({
        world,
        initial: world,
        past: [],
        future: [],
        selection: world.selectedId ? [world.selectedId] : [],
        logs: [],
        events: [],
        fx: {},
        saved: true,
        savedAt: Date.now(),
        revision: s.revision + 1,
      })
      persist(world)
      lastPersistWall = Date.now()
    },
    reset() {
      // Reset is undoable: it is applied as the core-sim `reset` command.
      get().dispatch({ type: 'reset' }, { select: 0 })
    },
    markSaved() {
      set({ saved: true, savedAt: Date.now() })
    },
  }
})

export const v2 = () => useV2.getState()

const v2Actions: V2ActionsAll = {
  addVessel(key, x, y) {
    const s = v2()
    if (!getApparatus(key)) {
      s.toast(`未知器材：${key}`, 'danger')
      return null
    }
    const id = s.world.sequence + 1
    let px = x
    let py = y
    if (px === undefined || py === undefined) {
      const spot = findFreeSpot(s.world, key)
      px = px ?? spot.x
      py = py ?? spot.y
    }
    try {
      const vessel = createVessel(key, id, px, py)
      return s.dispatch({ type: 'add-vessel', vessel }) ? id : null
    } catch (error) {
      s.toast(error instanceof Error ? error.message : `无法放置器材：${key}`, 'danger')
      return null
    }
  },
  addSpecies(vesselId, speciesId, opts = {}) {
    const id = normalizeSpeciesId(speciesId)
    const spec = getSpecies(id)
    if (!spec) {
      v2().toast(`未知物质：${speciesId}`, 'danger')
      return false
    }
    const command: Extract<Command, { type: 'add-species' }> = { type: 'add-species', vesselId, speciesId: id, recordExposure: true }
    if (spec.phase === 's') {
      command.mmol = opts.mmol ?? (opts.grams !== undefined ? (opts.grams / Math.max(1e-9, molarMassOf(id))) * 1000 : 1)
    } else if (spec.phase === 'g') {
      if (opts.volumeMl !== undefined && opts.mmol === undefined && opts.concentrationM === undefined) {
        // Gas volume is approximated as mmol at room temperature via the ideal gas law.
        command.mmol = (opts.volumeMl / 24000) * 1000
      } else {
        command.mmol = opts.mmol ?? 1
      }
    } else {
      if (opts.volumeMl !== undefined) command.volumeMl = opts.volumeMl
      if (opts.mmol !== undefined) command.mmol = opts.mmol
      else if (opts.concentrationM !== undefined) command.concentrationM = opts.concentrationM
      else if (spec.phase === 'aq' && opts.volumeMl !== undefined && id !== 'H2O') {
        command.concentrationM = defaultConcentrationOf(id) ?? 1
        command.mmol = (defaultConcentrationOf(id) ?? 1) * opts.volumeMl
      }
      if (id === 'H2O' && opts.volumeMl === undefined) command.volumeMl = (opts.mmol ?? 1) * 0.018
    }
    return v2().dispatch(command, { select: vesselId })
  },
  pour(fromId, toId, volumeMl, mode = 'pour') {
    return v2().dispatch({ type: 'pour', fromId, toId, volumeMl, mode }, { select: toId })
  },
  moveVessel(id, x, y) {
    v2().dispatch({ type: 'move-vessel', vesselId: id, x, y })
  },
  removeVessel(id) {
    v2().dispatch({ type: 'remove-vessel', vesselId: id })
  },
  select(ids) {
    const s = v2()
    const valid = ids.filter((id) => s.world.vessels.some((v) => v.id === id))
    const last = valid.at(-1) ?? 0
    const world = s.world.selectedId === last ? s.world : { ...s.world, selectedId: last }
    useV2.setState({ selection: valid, world })
  },
  toggleHeat(vesselId, active, opts = {}) {
    const s = v2()
    const vessel = s.world.vessels.find((v) => v.id === vesselId)
    const command: Extract<Command, { type: 'toggle-heat' }> = { type: 'toggle-heat', vesselId, active, ...opts }
    if (active && vessel && command.powerW === undefined) {
      const isHeatDevice = ['lamp', 'burner', 'hotplate', 'bath'].includes(vessel.key)
      if (!isHeatDevice && !hasHeatSource(s.world, vessel)) {
        // Built-in hotplate fallback so heating works without first placing a heat source.
        command.powerW = 450
        command.targetC = command.targetC ?? 180
      }
    }
    return s.dispatch(command, { select: vesselId })
  },
  connect(edge) {
    const s = v2()
    const duplicate = s.world.graph.edges.some(
      (existing) =>
        existing.kind === edge.kind &&
        ((existing.from.vesselId === edge.from.vesselId &&
          existing.from.portId === edge.from.portId &&
          existing.to.vesselId === edge.to.vesselId &&
          existing.to.portId === edge.to.portId) ||
          (edge.kind !== 'gas-tube' &&
            existing.from.vesselId === edge.to.vesselId &&
            existing.from.portId === edge.to.portId &&
            existing.to.vesselId === edge.from.vesselId &&
            existing.to.portId === edge.from.portId)),
    )
    if (duplicate) {
      s.toast('这两个端口已经连接', 'danger')
      return false
    }
    const baseId = edge.id ?? `edge-${edge.kind}-${edge.from.vesselId}-${edge.from.portId}-${edge.to.vesselId}-${edge.to.portId}`
    let id = baseId
    let suffix = 2
    while (s.world.graph.edges.some((existing) => existing.id === id)) id = `${baseId}-${suffix++}`
    return s.dispatch({ type: 'connect-port', edge: { ...edge, id } })
  },
  disconnect(edgeId) {
    return v2().dispatch({ type: 'disconnect-port', edgeId })
  },
  setUi(patch) {
    v2().setUi(patch)
  },
  dispatch(command, opts) {
    return v2().dispatch(command, opts)
  },
  undo() {
    v2().undo()
  },
  redo() {
    v2().redo()
  },
  load(world) {
    v2().load(world)
  },
  reset() {
    v2().reset()
  },
  toast(message, kind) {
    v2().toast(message, kind)
  },
  markSaved() {
    v2().markSaved()
  },
  setStopcock(vesselId, state) {
    return v2().dispatch({ type: 'set-stopcock', vesselId, state }, { select: vesselId })
  },
  sealVessel(vesselId, sealed) {
    return v2().dispatch({ type: 'seal-vessel', vesselId, sealed }, { select: vesselId })
  },
  clearVessel(vesselId) {
    return v2().dispatch({ type: 'clear-vessel', vesselId }, { select: vesselId })
  },
  filter(fromId, toId, opts = {}) {
    return v2().dispatch(
      { type: 'filter', fromId, toId, hasFunnel: opts.hasFunnel ?? true, hasFilterPaper: opts.hasFilterPaper ?? true },
      { select: toId },
    )
  },
  distill(fromId, toId, volumeMl, opts = {}) {
    return v2().dispatch(
      {
        type: 'distill',
        fromId,
        toId,
        volumeMl,
        hasCondenser: opts.hasCondenser,
        coolantIn: opts.coolantIn,
        coolantOut: opts.coolantOut,
        thermometer: opts.thermometer,
      },
      { select: toId },
    )
  },
  weigh(vesselId, tareG) {
    return v2().dispatch({ type: 'weigh', vesselId, ...(tareG !== undefined ? { tareG } : {}) }, { select: vesselId })
  },
  tare(vesselId) {
    return v2().dispatch({ type: 'tare', vesselId }, { select: vesselId })
  },
  shakeSeparatory(vesselId) {
    return v2().dispatch({ type: 'shake-separatory', vesselId }, { select: vesselId })
  },
  drainPhase(vesselId, phase, toId, volumeMl) {
    return v2().dispatch(
      {
        type: 'drain-phase',
        vesselId,
        phase,
        ...(toId !== undefined ? { toId } : {}),
        ...(volumeMl !== undefined ? { volumeMl } : {}),
      },
      { select: toId ?? vesselId },
    )
  },
  addIndicator(vesselId, indicator, mmol) {
    const id = resolveIndicatorId(indicator)
    return v2().dispatch({ type: 'add-indicator', vesselId, indicator: id, ...(mmol !== undefined ? { mmol } : {}) }, { select: vesselId })
  },
  setSensor(vesselId, kind, active) {
    return v2().dispatch({ type: 'set-sensor', vesselId, kind, active }, { select: vesselId })
  },
  fillToMark(vesselId) {
    return v2().dispatch({ type: 'fill-to-mark', vesselId }, { select: vesselId })
  },
  grind(vesselId, strokes = 1) {
    return v2().dispatch({ type: 'grind', vesselId, strokes }, { select: vesselId })
  },
  prepareFilter(vesselId) {
    return v2().dispatch({ type: 'prepare-filter', vesselId }, { select: vesselId })
  },
  flameTest(vesselId) {
    return v2().dispatch({ type: 'flame-test', vesselId }, { select: vesselId })
  },
  splintTest(vesselId) {
    return v2().dispatch({ type: 'splint-test', vesselId }, { select: vesselId })
  },
  ignite(vesselId) {
    return v2().dispatch({ type: 'ignite', vesselId }, { select: vesselId })
  },
  setTimeScale(timeScale) {
    return v2().dispatch({ type: 'set-time-scale', timeScale })
  },
  fastForward(maxSeconds = 30) {
    return v2().dispatch({ type: 'fast-forward', maxSeconds })
  },
  advance(dtMs, timeScale) {
    return v2().dispatch({ type: 'advance', dtMs, ...(timeScale !== undefined ? { timeScale } : {}) })
  },
  setFumeHood(on) {
    return v2().dispatch({ type: 'set-fume-hood', on })
  },
  toggleFumeHood() {
    const s = v2()
    return s.dispatch({ type: 'set-fume-hood', on: !s.world.fumeHood })
  },
  setPaused(paused) {
    v2().setUi({ paused })
  },
  togglePause() {
    const s = v2()
    s.setUi({ paused: !s.paused })
  },
  removeVessels(ids) {
    let ok = false
    ids.forEach((id, index) => {
      const done = v2().dispatch({ type: 'remove-vessel', vesselId: id }, { undo: index === 0 })
      ok = ok || done
    })
    return ok
  },
  rename(name) {
    const s = v2()
    const trimmed = name.trim().slice(0, 120)
    if (!trimmed || trimmed === s.world.name) return
    s.applyWorld({ ...s.world, name: trimmed }, { undo: true })
  },
}

export const actions = v2Actions

export function selectedVessel(state: V2Store = useV2.getState()): WorldVessel | undefined {
  const id = state.selection.at(-1) ?? state.world.selectedId
  return state.world.vessels.find((v) => v.id === id)
}

export function vesselById(state: V2Store, id: number): WorldVessel | undefined {
  return state.world.vessels.find((v) => v.id === id)
}
