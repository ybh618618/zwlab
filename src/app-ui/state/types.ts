import type { Lab } from './schema'
import type { Transfer } from '../../model/engine'
import type { Effect } from '../../model/phenomena'
import type { TransferMotion } from '../../model/transferView'
import type { GasExposure, Incident } from '../../model/incidents'
import type { Totem } from '../../model/incidents'

export type Tool = 'select' | 'pan' | 'link' | 'text' | 'pour'
export type Dialog =
  | 'add'
  | 'transfer'
  | 'trigger'
  | 'tool'
  | 'edit'
  | 'clear'
  | 'new'
  | 'library'
  | 'courses'
  | 'elements'
  | 'files'
  | 'help'
  | 'settings'
  | 'records'
  | 'labels'
  | 'example'
  | 'notes'
  | 'titrate'
  | 'evap'
  | 'setup'
  | 'console'
  | 'micro'
  | 'plugins'
  | 'assessment'
  | 'sensors'
  | null
export type View = { x: number; y: number; zoom: number }
export type EquationSymbol = '=' | '→' | '⇌'
export type ThemeName = '默认' | '白色' | '灰色' | '深色'
export type SensorChannel = 'temperature' | 'ph' | 'pressure' | 'conductivity' | 'voltage'
export type SensorPoint = {
  t: number
  temperatureC?: number
  ph?: number
  pressureKPa?: number
  conductivity?: number
  voltage?: number
}

export type Preferences = {
  background: '默认' | '白色' | '浅灰'
  theme: ThemeName
  motion: 'auto' | 'reduced'
  explosionDuration: number
  equationSymbol: EquationSymbol
  scientificNotation: boolean
  cobaltGlass: boolean
  easterEgg: boolean
  onboardingDone: boolean
}

export type Keyframe = { label: string; atMs: number; lab: Lab }

export type UI = {
  lab: Lab
  past: Lab[]
  future: Lab[]
  tool: Tool
  source: number
  view: View
  viewport: { width: number; height: number; base: number } | null
  interaction: number
  dialog: Dialog
  reagent: string
  target: number
  mode: Transfer
  notice: string
  effects: Record<number, { entry?: Effect; result?: Effect; serial: number }>
  pourMotion: TransferMotion | null
  fx: Record<number, string>
  drawer: string
  saved: boolean
  libraryQuery: string
  background: string
  motion: 'auto' | 'reduced'
  explosionDuration: number
  presenting: boolean
  selection: number[]
  incident: Incident | null
  exposure: GasExposure | null
  totem: Totem
  /** Simulation clock controls. */
  timeScale: number
  paused: boolean
  /** Simulated elapsed time in ms (memory only; never causes lab autosave churn). */
  simTimeMs: number
  initialSnapshot: Lab | null
  keyframes: Keyframe[]
  onboardingStep: number
  sensorRecording: boolean
  sensorSamples: SensorPoint[]
  sensorChannels: SensorChannel[]
  /** UI preferences mirrored from persisted preferences. */
  theme: ThemeName
  equationSymbol: EquationSymbol
  scientificNotation: boolean
  cobaltGlass: boolean
  easterEgg: boolean
  onboardingDone: boolean
  /** Snapshot thumbnail for the current experiment (data URL, memory only). */
  thumbnail: string
}
