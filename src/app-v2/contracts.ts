import type { ApparatusEdge, Command, SimEvent, WorldState } from '../core-sim'

/**
 * Shared contract for the v2 app (src/app-v2). WorldState from core-sim is the single source
 * of truth; every mutation goes through applyCommand/stepWorld. No v1 Lab persistence is read.
 */
export type V2Dialog =
  | null
  | 'console'
  | 'report'
  | 'tasks'
  | 'plugins'
  | 'sensors'
  | 'micro'
  | 'crystal'
  | 'settings'
  | 'help'
  | 'onboarding'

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
  fx: Record<number, V2Fx>
  logs: V2LogEntry[]
  events: SimEvent[]
  reducedMotion: boolean
  theme: 'light' | 'dark'
  sound: boolean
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
