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
import {
  V2_ONBOARDED_KEY,
  type SpawnReagentOptions,
  type V2Actions,
  type V2Background,
  type V2CameraMode,
  type V2Store,
  type V2UiState,
} from '../contracts'
import {
  appendEvents,
  pruneEquations,
  pruneFx,
  pruneFxMap,
} from './events'
import { findFreeSpot } from './geometry'
import { speciesFormula, speciesName } from './selectors'
import { readStorage, readWorkbench, writeStorage, writeWorkbench } from './storage'

export const logCapacity = 500
export const HISTORY_LIMIT = 50

export type SensorKind = 'temperature' | 'ph' | 'pressure' | 'conductivity' | 'voltage'

const LIGHT_SENSITIVE_IDS = new Set([
  'AgNO3',
  'HNO3:conc',
  'H2O2',
  'Br2',
  'I2',
  'KMnO4',
  'HClO',
])

const BUILT_IN_HEAT_TOAST = '请先将酒精灯、喷灯、电热板或水浴锅放到容器下方（或在设置中开启快捷加热）'

/** Extended action helpers covering every core-sim Command plus NB-style workbench conveniences. */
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
  stir(vesselId: number, intensity?: number): boolean
  rotateVessel(vesselId: number, angleDeg: number): boolean
  setElectrolysis(vesselId: number, active: boolean, voltageV?: number): boolean
  setLight(vesselId: number, active: boolean, intensity?: number): boolean
  setGasValves(vesselId: number, inlet: boolean, outlet: boolean): boolean
  renameVessel(vesselId: number, name: string): boolean
  setDisplayFlags(
    vesselId: number,
    flags: { showEquation?: boolean; showParameters?: boolean; topLabel?: string; bottomLabel?: string },
  ): boolean
  placeStopper(vesselId: number, upright: boolean): boolean
  drip(fromId: number, toId: number, drops?: number, touchedWall?: boolean): boolean
  readMeniscus(vesselId: number, sight: 'level' | 'upward' | 'downward'): boolean
  setTimeScale(timeScale: number): boolean
  fastForward(maxSeconds?: number): boolean
  advance(dtMs: number, timeScale?: number): boolean
  setFumeHood(on: boolean): boolean
  toggleFumeHood(): boolean
  toggleCobaltGlass(): void
  toggleObservationMode(): void
  toggleEquations(): void
  toggleShelf(): void
  toggleInspector(open?: boolean): void
  toggleSensorsPanel(open?: boolean): void
  openMicro(vesselId: number | null): void
  openCrystal(open?: boolean): void
  setCameraMode(mode: V2CameraMode): void
  setBackground(bg: V2Background): void
  setSoundVolume(vol: number): void
  setContinuousSound(on: boolean): void
  duplicateVessel(vesselId: number): number | null
  spawnReagentBottle(speciesId: string, x?: number, y?: number, opts?: SpawnReagentOptions): number | null
  setPaused(paused: boolean): void
  togglePause(): void
  removeVessels(ids: number[]): boolean
  rename(name: string): void
}

export type V2ActionsAll = V2Actions & V2ExtraActions

function persist(world: WorldState): void {
  writeWorkbench(world)
}

function playSounds(
  events: readonly { type: string }[],
  world: WorldState,
  sound: boolean,
  reducedMotion: boolean,
): void {
  if (!sound || !events.length) return
  // Audio is optional: load it lazily so state modules stay import-safe in Node/tests.
  void import('./audio')
    .then((mod) =>
      mod.playEventSounds(events as Parameters<typeof mod.playEventSounds>[0], {
        enabled: sound,
        reducedMotion,
        world,
      }),
    )
    .catch(() => {})
}

function fireFoley(
  action: 'pickup' | 'place' | 'cap-open' | 'cap-close' | 'couple' | 'detach' | 'stir' | 'scoop' | 'weigh' | 'drop' | 'pour' | 'ignite' | 'undo' | 'redo' | 'snap',
  vesselX?: number,
): void {
  const s = useV2.getState()
  if (!s.sound) return
  void import('./audio')
    .then((mod) => mod.triggerFoley(action, vesselX, undefined, s.sound))
    .catch(() => {})
}

function syncAudioBedState(world: WorldState, sound: boolean, paused: boolean, continuous: boolean): void {
  void import('./audio')
    .then((mod) => mod.syncWorldAudioBeds(world, { enabled: sound, paused, continuous }))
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
  // Spatial fallback: heat source placed directly underneath this vessel.
  for (const other of world.vessels) {
    if (other.id === vessel.id || !isHeatSourceKey(other.key)) continue
    const dx = Math.abs(other.x - vessel.x)
    const dy = other.y - vessel.y
    if (dx <= 72 && dy > 0 && dy <= 165) return true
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

function readSoundEnabled(): boolean {
  try {
    return readStorage('zhiwei.sound.1') !== 'off'
  } catch {
    return true
  }
}

function readSoundVolume(): number {
  const raw = readStorage('zhiwei.sound.volume.1')
  if (raw === null) return 0.85
  const n = Number(raw)
  if (!Number.isFinite(n)) return 0.85
  // audio/index.ts stores integer [0, 100]
  return Math.max(0, Math.min(1, n / 100))
}

function readContinuousSound(): boolean {
  try {
    return readStorage('zhiwei.sound.beds.1') !== 'off'
  } catch {
    return true
  }
}

export function isOnboarded(): boolean {
  return readStorage(V2_ONBOARDED_KEY) === '1'
}

export function markOnboarded(): void {
  writeStorage(V2_ONBOARDED_KEY, '1')
  useV2.setState({ onboardingStep: 99 })
}

const initialWorld: WorldState = readWorkbench() ?? createWorld('自由实验')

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
  fxMap: {},
  equations: {},
  shatterMap: {},
  stirMap: {},
  shelfDrag: null,
  logs: [],
  events: [],
  reducedMotion: false,
  theme: 'light',
  background: '默认',
  cameraMode: 'perspective',
  cobaltGlass: false,
  observationMode: false,
  showEquations: true,
  shelfCollapsed: false,
  inspectorOpen: false,
  sensorsPanelOpen: false,
  microVesselId: null,
  crystalOpen: false,
  sound: readSoundEnabled(),
  soundVolume: readSoundVolume(),
  continuousSound: readContinuousSound(),
  savedAt: Date.now(),
  onboardingStep: isOnboarded() ? 99 : 0,
  builtInHeat: false,
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
let lastPersistWall = 0

export const useV2 = create<V2Store>((set, get) => {
  const applyWorld: V2Store['applyWorld'] = (world, opts = {}) => {
    const s = get()
    const events = opts.events ?? []
    const merged = appendEvents(
      {
        world,
        logs: s.logs,
        fx: s.fx,
        fxMap: s.fxMap,
        equations: s.equations,
        shatterMap: s.shatterMap,
        events: s.events,
      },
      events,
    )
    const patch: Partial<V2Store> = {
      world,
      logs: merged.logs,
      fx: merged.fx,
      fxMap: merged.fxMap,
      equations: merged.equations,
      shatterMap: merged.shatterMap,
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
      playSounds(events, world, s.sound, s.reducedMotion)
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
        const now = Date.now()
        const merged = appendEvents(
          {
            world: nextWorld,
            logs: s.logs,
            fx: s.fx,
            fxMap: s.fxMap,
            equations: s.equations,
            shatterMap: s.shatterMap,
            events: s.events,
          },
          events,
          now,
        )
        const patch: Partial<V2Store> = {
          world: nextWorld,
          saved: false,
          revision: s.revision + 1,
          selection,
          logs: merged.logs,
          fx: pruneFx(merged.fx, now),
          fxMap: pruneFxMap(merged.fxMap, now),
          equations: pruneEquations(merged.equations, now),
          shatterMap: merged.shatterMap,
        }
        if (opts.undo !== false) patch.past = [...s.past.slice(-(HISTORY_LIMIT - 1)), s.world]
        patch.future = []
        if (opts.silent) {
          set(patch)
        } else {
          patch.events = merged.events
          set(patch)
          persist(nextWorld)
          lastPersistWall = now
          playSounds(events, nextWorld, s.sound, s.reducedMotion)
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
        const now = Date.now()
        const merged = appendEvents(
          {
            world: out.state,
            logs: s.logs,
            fx: s.fx,
            fxMap: s.fxMap,
            equations: s.equations,
            shatterMap: s.shatterMap,
            events: s.events,
          },
          out.events,
          now,
        )
        set({
          world: out.state,
          logs: merged.logs,
          fx: pruneFx(merged.fx, now),
          fxMap: pruneFxMap(merged.fxMap, now),
          equations: pruneEquations(merged.equations, now),
          shatterMap: merged.shatterMap,
          events: merged.events,
          revision: s.revision + 1,
        })
        if (out.events.length) playSounds(out.events, out.state, s.sound, s.reducedMotion)
        const important = out.events.some(
          (e) => e.type === 'notice' || e.type === 'compliance-violation' || e.type === 'explosion' || e.type === 'vessel-crack',
        )
        if (important || now - lastPersistWall > 1500) {
          persist(out.state)
          lastPersistWall = now
        }
      } catch {
        /* keep running even if a step is rejected */
      }
    },
    setUi(patch) {
      const prev = get()
      const nextPatch: Partial<V2UiState> = { ...patch }
      if (patch.onboardingStep !== undefined && patch.onboardingStep >= 99) {
        writeStorage(V2_ONBOARDED_KEY, '1')
      }
      if (patch.background === '深色' && patch.theme === undefined) {
        nextPatch.theme = 'dark'
      } else if ((patch.background === '白色' || patch.background === '浅灰') && patch.theme === undefined) {
        nextPatch.theme = 'light'
      }
      set(nextPatch as Partial<V2Store>)

      const next = get()
      // Sync WebAudio flags/volume whenever UI modifies sound settings.
      if (
        patch.sound !== undefined ||
        patch.soundVolume !== undefined ||
        patch.continuousSound !== undefined
      ) {
        void import('../../audio')
          .then((audio) => {
            const state = audio.useSound?.getState?.()
            if (patch.sound !== undefined && state && state.enabled !== patch.sound) {
              audio.switchSound?.()
            }
            if (patch.soundVolume !== undefined) {
              audio.setSoundVolume?.(Math.round(Math.max(0, Math.min(1, patch.soundVolume)) * 100))
            }
            if (patch.continuousSound !== undefined && state && state.continuous !== patch.continuousSound) {
              audio.switchContinuous?.()
            }
          })
          .catch(() => {})
      }
      if (patch.paused !== undefined || patch.sound !== undefined || patch.continuousSound !== undefined) {
        if (prev.paused !== next.paused || prev.sound !== next.sound || prev.continuousSound !== next.continuousSound) {
          syncAudioBedState(next.world, next.sound, next.paused, next.continuousSound)
        }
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
        fxMap: {},
        equations: {},
        shatterMap: {},
        stirMap: {},
        events: [],
        saved: false,
        revision: s.revision + 1,
      })
      persist(prev)
      fireFoley('undo')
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
        fxMap: {},
        equations: {},
        shatterMap: {},
        stirMap: {},
        events: [],
        saved: false,
        revision: s.revision + 1,
      })
      persist(next)
      fireFoley('redo')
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
        fxMap: {},
        equations: {},
        shatterMap: {},
        stirMap: {},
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
      const s = get()
      writeWorkbench(s.world)
      const now = Date.now()
      lastPersistWall = now
      set({ saved: true, savedAt: now })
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
      const ok = s.dispatch({ type: 'add-vessel', vessel })
      if (ok) fireFoley('place', px)
      return ok ? id : null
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
    const command: Extract<Command, { type: 'add-species' }> = {
      type: 'add-species',
      vesselId,
      speciesId: id,
      recordExposure: true,
    }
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
        const defaultConc = defaultConcentrationOf(id) ?? 1
        command.concentrationM = defaultConc
        command.mmol = defaultConc * opts.volumeMl
      }
      if (id === 'H2O' && opts.volumeMl === undefined) command.volumeMl = (opts.mmol ?? 1) * 0.018
    }
    return v2().dispatch(command, { select: vesselId })
  },
  pour(fromId, toId, volumeMl, mode = 'pour') {
    const target = v2().world.vessels.find((v) => v.id === toId)
    const ok = v2().dispatch({ type: 'pour', fromId, toId, volumeMl, mode }, { select: toId })
    if (ok) fireFoley('pour', target?.x)
    return ok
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
        if (!s.builtInHeat) {
          s.toast(BUILT_IN_HEAT_TOAST, 'info')
          return false
        }
        command.powerW = 450
        command.targetC = command.targetC ?? 180
      }
    }
    const ok = s.dispatch(command, { select: vesselId })
    if (ok && active) fireFoley('ignite', vessel?.x)
    return ok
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
    const ok = s.dispatch({ type: 'connect-port', edge: { ...edge, id } })
    if (ok) fireFoley('couple')
    return ok
  },
  disconnect(edgeId) {
    const ok = v2().dispatch({ type: 'disconnect-port', edgeId })
    if (ok) fireFoley('detach')
    return ok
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
    const vessel = v2().world.vessels.find((v) => v.id === vesselId)
    const ok = v2().dispatch({ type: 'seal-vessel', vesselId, sealed }, { select: vesselId })
    if (ok) fireFoley(sealed ? 'cap-close' : 'cap-open', vessel?.x)
    return ok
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
    const vessel = v2().world.vessels.find((v) => v.id === vesselId)
    const ok = v2().dispatch({ type: 'weigh', vesselId, ...(tareG !== undefined ? { tareG } : {}) }, { select: vesselId })
    if (ok) fireFoley('weigh', vessel?.x)
    return ok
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
    const vessel = v2().world.vessels.find((v) => v.id === vesselId)
    const ok = v2().dispatch(
      { type: 'add-indicator', vesselId, indicator: id, ...(mmol !== undefined ? { mmol } : {}) },
      { select: vesselId },
    )
    if (ok) fireFoley('drop', vessel?.x)
    return ok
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
    const vessel = v2().world.vessels.find((v) => v.id === vesselId)
    const ok = v2().dispatch({ type: 'ignite', vesselId }, { select: vesselId })
    if (ok) fireFoley('ignite', vessel?.x)
    return ok
  },
  stir(vesselId, intensity) {
    const s = v2()
    const vessel = s.world.vessels.find((v) => v.id === vesselId)
    const ok = s.dispatch(
      { type: 'stir', vesselId, ...(intensity !== undefined ? { intensity } : {}) },
      { select: vesselId },
    )
    if (ok) {
      useV2.setState((curr) => ({
        stirMap: { ...curr.stirMap, [vesselId]: Date.now() },
      }))
      fireFoley('stir', vessel?.x)
    }
    return ok
  },
  rotateVessel(vesselId, angleDeg) {
    return v2().dispatch({ type: 'rotate-vessel', vesselId, angle: angleDeg }, { select: vesselId })
  },
  setElectrolysis(vesselId, active, voltageV) {
    return v2().dispatch(
      { type: 'set-electrolysis', vesselId, active, ...(voltageV !== undefined ? { voltageV } : {}) },
      { select: vesselId },
    )
  },
  setLight(vesselId, active, intensity) {
    return v2().dispatch(
      { type: 'set-light', vesselId, active, ...(intensity !== undefined ? { intensity } : {}) },
      { select: vesselId },
    )
  },
  setGasValves(vesselId, inlet, outlet) {
    return v2().dispatch({ type: 'set-gas-valves', vesselId, inlet, outlet }, { select: vesselId })
  },
  renameVessel(vesselId, name) {
    return v2().dispatch({ type: 'rename-vessel', vesselId, name }, { select: vesselId })
  },
  setDisplayFlags(vesselId, flags) {
    return v2().dispatch(
      {
        type: 'set-display-flags',
        vesselId,
        ...(flags.showEquation !== undefined ? { showEquation: flags.showEquation } : {}),
        ...(flags.showParameters !== undefined ? { showParameters: flags.showParameters } : {}),
        ...(flags.topLabel !== undefined || flags.bottomLabel !== undefined
          ? {
              labels: {
                ...(flags.topLabel !== undefined ? { top: flags.topLabel } : {}),
                ...(flags.bottomLabel !== undefined ? { bottom: flags.bottomLabel } : {}),
              },
            }
          : {}),
      },
      { select: vesselId },
    )
  },
  placeStopper(vesselId, upright) {
    return v2().dispatch({ type: 'place-stopper', vesselId, upright }, { select: vesselId })
  },
  drip(fromId, toId, drops = 1, touchedWall = false) {
    const target = v2().world.vessels.find((v) => v.id === toId)
    const count = Math.max(1, Math.round(drops))
    const ok = v2().dispatch(
      { type: 'drip', vesselId: toId, fromId, volumeMl: count * 0.05, touchedWall },
      { select: toId },
    )
    if (ok) fireFoley('drop', target?.x)
    return ok
  },
  readMeniscus(vesselId, sight) {
    return v2().dispatch({ type: 'read-meniscus', vesselId, sight }, { select: vesselId })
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
  toggleCobaltGlass() {
    const s = v2()
    s.setUi({ cobaltGlass: !s.cobaltGlass })
  },
  toggleObservationMode() {
    const s = v2()
    s.setUi({ observationMode: !s.observationMode })
  },
  toggleEquations() {
    const s = v2()
    s.setUi({ showEquations: !s.showEquations })
  },
  toggleShelf() {
    const s = v2()
    s.setUi({ shelfCollapsed: !s.shelfCollapsed })
  },
  toggleInspector(open) {
    const s = v2()
    s.setUi({ inspectorOpen: open !== undefined ? open : !s.inspectorOpen })
  },
  toggleSensorsPanel(open) {
    const s = v2()
    s.setUi({ sensorsPanelOpen: open !== undefined ? open : !s.sensorsPanelOpen })
  },
  openMicro(vesselId) {
    v2().setUi({ microVesselId: vesselId })
  },
  openCrystal(open) {
    const s = v2()
    s.setUi({ crystalOpen: open !== undefined ? open : !s.crystalOpen })
  },
  setCameraMode(mode) {
    v2().setUi({ cameraMode: mode })
  },
  setBackground(bg) {
    v2().setUi({ background: bg })
  },
  setSoundVolume(vol) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.85))
    v2().setUi({ soundVolume: clamped })
  },
  setContinuousSound(on) {
    v2().setUi({ continuousSound: on })
  },
  duplicateVessel(vesselId) {
    const s = v2()
    const source = s.world.vessels.find((v) => v.id === vesselId)
    if (!source) {
      s.toast('找不到要复制的容器', 'danger')
      return null
    }
    const id = s.world.sequence + 1
    const clone: WorldVessel = {
      ...structuredClone(source),
      id,
      x: source.x + 70,
      y: source.y,
      holder: undefined,
    }
    const ok = s.dispatch({ type: 'add-vessel', vessel: clone }, { select: id })
    if (ok) fireFoley('place', clone.x)
    return ok ? id : null
  },
  spawnReagentBottle(speciesId, x, y, opts = {}) {
    const s = v2()
    const id = normalizeSpeciesId(speciesId)
    const spec = getSpecies(id)
    if (!spec) {
      s.toast(`未知物质：${speciesId}`, 'danger')
      return null
    }
    const isLightSensitive = LIGHT_SENSITIVE_IDS.has(id) || LIGHT_SENSITIVE_IDS.has(speciesId) || spec.lightSensitive === true
    let containerKey = 'bottle'
    if (spec.phase === 'g') containerKey = 'jar'
    else if (spec.phase === 's') containerKey = 'wide'
    else if (isLightSensitive) containerKey = 'amber'

    const vesselId = s.world.sequence + 1
    let px = x
    let py = y
    if (px === undefined || py === undefined) {
      const spot = findFreeSpot(s.world, containerKey)
      px = px ?? spot.x
      py = py ?? spot.y
    }

    const name = speciesName(id)
    const formula = speciesFormula(id)
    const conc =
      spec.phase === 'aq' && id !== 'H2O'
        ? (opts.concentrationM ?? defaultConcentrationOf(id) ?? 1)
        : undefined
    const concTag = conc !== undefined && conc >= 0.005 ? ` ${conc >= 10 ? conc.toFixed(0) : conc.toFixed(1)}M` : ''
    const label = formula && formula !== name ? `${name}\n${formula}${concTag}` : `${name}${concTag}`

    let vessel: WorldVessel
    try {
      vessel = createVessel(containerKey, vesselId, px, py)
    } catch (error) {
      s.toast(error instanceof Error ? error.message : `无法创建试剂瓶：${name}`, 'danger')
      return null
    }
    vessel.name = name
    vessel.stock = id
    vessel.sealed = false // Populate contents first, then seal below.
    vessel.labels = { ...(vessel.labels ?? {}), top: label }

    if (!s.dispatch({ type: 'add-vessel', vessel }, { select: vesselId })) return null

    const addCmd: Extract<Command, { type: 'add-species' }> = {
      type: 'add-species',
      vesselId,
      speciesId: id,
      recordExposure: false,
    }
    if (spec.phase === 's') {
      addCmd.mmol = opts.mmol ?? 10
    } else if (spec.phase === 'g') {
      addCmd.mmol = opts.mmol ?? 5
    } else if (id === 'H2O') {
      addCmd.volumeMl = opts.volumeMl ?? 100
    } else {
      const vol = opts.volumeMl ?? 100
      addCmd.volumeMl = vol
      if (opts.mmol !== undefined) addCmd.mmol = opts.mmol
      else if (conc !== undefined) {
        addCmd.concentrationM = conc
        addCmd.mmol = conc * vol
      }
    }
    s.dispatch(addCmd, { undo: false, silent: true, select: vesselId })
    s.dispatch({ type: 'seal-vessel', vesselId, sealed: true }, { undo: false, silent: true, select: vesselId })
    fireFoley('place', px)
    return vesselId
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
