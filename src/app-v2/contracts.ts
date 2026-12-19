import type { ApparatusEdge, Command, SimEvent, WorldState } from '../core-sim'

/**
 * Shared contract for the v2 app (src/app-v2). WorldState from core-sim is the single source
 * of truth; every mutation goes through applyCommand/stepWorld. No v1 Lab persistence is read.
 */
export type V2Dialog =
  | null
  | 'console'
  | 'report'
  | 'plugins'
  | 'sensors'
  | 'micro'
  | 'crystal'
  | 'settings'
  | 'help'
  | 'onboarding'

export type V2Background = '默认' | '白色' | '浅灰' | '深色'

export type V2CameraMode = 'perspective' | 'orthographic'

export interface V2LogEntry {
  id: string
  atMs: number
  text: string
  severity: 'info' | 'warning' | 'danger'
  vesselId?: number
}

export interface V2Fx {
  kind: 'gas' | 'flame' | 'bubble' | 'precipitate' | 'smoke' | 'flash' | 'shake' | 'heat' | 'cold' | 'flow'
  at: number
  color?: string
  /** Optional element symbol for flame tests (e.g. 'Na', 'K', 'Cu'). */
  element?: string
  /** Optional subtype hint (e.g. 'mist' vs 'smoke', 'boil'). */
  variant?: string
}

export interface V2EquationEntry {
  equation: string
  summary: string
  at: number
}

export interface V2ShelfDrag {
  kind: 'apparatus' | 'reagent'
  key: string
  label: string
  clientX: number
  clientY: number
}

export interface V2UiState {
  selection: number[]
  tool: 'select'
  dialog: V2Dialog
  drawer: 'supply' | 'inspector' | ''
  view: { x: number; y: number; zoom: number }
  paused: boolean
  hoverVessel: number
  notice: string
  noticeKind: 'info' | 'success' | 'danger'
  /** Latest transient FX per vessel (kept for backward compatibility). */
  fx: Record<number, V2Fx>
  /** Multi-FX map per vessel so simultaneous bubble/heat/smoke/precipitate do not overwrite each other. */
  fxMap: Record<number, V2Fx[]>
  /** Live balanced equation & phenomenon summary per reacting vessel. */
  equations: Record<number, V2EquationEntry>
  /** vesselId -> wall timestamp (ms) when glass cracked/shattered (passed as ModelPose.shatterAt). */
  shatterMap: Record<number, number>
  /** vesselId -> wall timestamp (ms) of most recent stirring action (drives ModelPose.stirring). */
  stirMap: Record<number, number>
  /** Active drag payload from NB-style right apparatus/reagent shelf. */
  shelfDrag: V2ShelfDrag | null
  logs: V2LogEntry[]
  events: SimEvent[]
  reducedMotion: boolean
  theme: 'light' | 'dark'
  background: V2Background
  cameraMode: V2CameraMode
  cobaltGlass: boolean
  /** When true, Inspector hides unmeasured pH/temp/mass/mmol until measured by real probe/balance/indicator. */
  observationMode: boolean
  /** Show live balanced chemical equations & phenomena floating on reacting vessels. */
  showEquations: boolean
  /** Collapsible NB-style right apparatus/reagent shelf. */
  shelfCollapsed: boolean
  /** On-demand inspector drawer (keeps bench canvas spacious by default). */
  inspectorOpen: boolean
  /** Non-blocking floating live sensor graph panel. */
  sensorsPanelOpen: boolean
  /** Non-blocking floating MicroView panel for the specified vessel id (null = closed). */
  microVesselId: number | null
  /** 3D CrystalViewer floating window. */
  crystalOpen: boolean
  sound: boolean
  /** Normalized sound volume in [0, 1]. */
  soundVolume: number
  /** Whether continuous ambient sound beds (burners, bubbling, fume hood) are active. */
  continuousSound: boolean
  savedAt: number
  onboardingStep: number
  builtInHeat: boolean
}

export interface V2Store extends V2UiState {
  /** Single authoritative simulation state (core-sim v2). */
  world: WorldState
  past: WorldState[]
  future: WorldState[]
  initial: WorldState
  saved: boolean
  revision: number
  /** Apply one command through core-sim; returns false and toasts on rejection. */
  dispatch(command: Command, opts?: { undo?: boolean; silent?: boolean; select?: number }): boolean
  /** Replace state from a step/load; history handling is controlled by opts. */
  applyWorld(world: WorldState, opts?: { undo?: boolean; silent?: boolean; events?: SimEvent[] }): void
  step(dtMs?: number): void
  setUi(patch: Partial<V2UiState>): void
  toast(message: string, kind?: V2UiState['noticeKind']): void
  undo(): void
  redo(): void
  load(world: WorldState): void
  reset(): void
  markSaved(): void
}

export type AddSpeciesOptions = {
  /** Solution volume to add (mL); aqueous/organic species use this with concentrationM. */
  volumeMl?: number
  /** Solute amount (mmol) or gas/solid amount. */
  mmol?: number
  /** Solid mass (g); converted with molarMassOf. */
  grams?: number
  /** Molar concentration; defaults to the species' defaultConcentrationOf. */
  concentrationM?: number
}

export type SpawnReagentOptions = {
  volumeMl?: number
  concentrationM?: number
  mmol?: number
}

/** High-level wrappers around dispatch() for UI code. */
export interface V2Actions {
  addVessel(key: string, x?: number, y?: number): number | null
  addSpecies(vesselId: number, speciesId: string, opts?: AddSpeciesOptions): boolean
  pour(fromId: number, toId: number, volumeMl: number, mode?: 'pour' | 'transfer' | 'filter' | 'distill' | 'gas'): boolean
  moveVessel(id: number, x: number, y: number): void
  removeVessel(id: number): void
  select(ids: number[]): void
  toggleHeat(vesselId: number, active: boolean, opts?: { powerW?: number; targetC?: number; hasMesh?: boolean }): boolean
  connect(edge: Omit<ApparatusEdge, 'id'> & { id?: string }): boolean
  disconnect(edgeId: string): boolean
  setUi(patch: Partial<V2UiState>): void
  dispatch(command: Command, opts?: { undo?: boolean; silent?: boolean; select?: number }): boolean
  undo(): void
  redo(): void
  load(world: WorldState): void
  reset(): void
  toast(message: string, kind?: V2UiState['noticeKind']): void
  markSaved(): void
}

export const APP_VERSION = '2.0.0'
export const V2_STORAGE_PREFIX = 'zhiwei.v2.'
export const V2_WORKBENCH_KEY = 'zhiwei.v2.workbench'
export const V2_ARCHIVE_KEY = 'zhiwei.v2.archives'
export const V2_ONBOARDED_KEY = 'zhiwei.v2.onboarded'
