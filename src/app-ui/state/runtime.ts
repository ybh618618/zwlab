import { create } from 'zustand'
import { clearSoundScene, setSoundBeds } from '../../model/audio'
import { benchBeds } from '../../model/audio/scenes'
import { readPreferences, writePreferences } from './preferences'
import { readWorkbench, readWorkbenchIDB, writeWorkbench } from './persistence'
import { cloneLab, gasFlowReady } from './queries'
import type { Lab } from './schema'
import type { UI } from './types'

export const initialView = { x: 0, y: 0, zoom: 1 }
export const stamp = () => new Date().toTimeString().slice(0, 8)

export function blank(name = '自由实验'): Lab {
  return { version: 1, name, serial: 0, items: [], selected: 0, logs: [], timeMs: 0 }
}

export function record(l: Lab, text: string, type = 'info', rule?: number, vessel?: number) {
  l.logs.unshift({ text, rule, vessel, type, time: stamp() })
  if (l.logs.length > 500) l.logs.pop()
}

const prefs = readPreferences()
const initialLab = readWorkbench() ?? blank('未命名')

export const useLab = create<UI>(() => ({
  lab: initialLab,
  past: [],
  future: [],
  tool: 'select',
  source: 0,
  view: initialView,
  viewport: null,
  interaction: 0,
  dialog: null,
  reagent: '',
  target: 0,
  mode: '倾倒',
  notice: '',
  fx: {},
  drawer: '',
  saved: true,
  libraryQuery: '',
  effects: {},
  pourMotion: null,
  ...prefs,
  presenting: false,
  selection: [],
  incident: null,
  exposure: null,
  totem: 'available',
  timeScale: 1,
  paused: false,
  simTimeMs: 0,
  initialSnapshot: cloneLab(initialLab),
  keyframes: [],
  onboardingStep: prefs.onboardingDone ? 5 : 0,
  sensorRecording: false,
  sensorSamples: [],
  sensorChannels: ['temperature', 'ph'],
  thumbnail: '',
}))

export const get = useLab.getState,
  set = useLab.setState

export const selected = () => {
  const { lab } = get()
  return lab.items.find((v) => v.id === lab.selected)
}

let msgTimer: ReturnType<typeof setTimeout> | undefined
export function toast(notice: string) {
  set({ notice })
  clearTimeout(msgTimer)
  msgTimer = setTimeout(() => set({ notice: '' }), 3000)
}

export function show(dialog: UI['dialog'], extra: Partial<UI> = {}) {
  set({ dialog, drawer: '', ...(dialog ? { notice: '' } : {}), ...extra })
}

export function selectItems(selection: number[]) {
  set((s) => ({ selection, lab: { ...s.lab, selected: selection.at(-1) || 0 } }))
}

export function pick(id: number) {
  selectItems(id ? [id] : [])
}

export function save() {
  if (typeof document === 'undefined') return
  const ok = writeWorkbench(get().lab)
  set({ saved: ok })
}

export function persistenceKey() {
  return 'zhiwei.workbench.1'
}

export function refreshInitialSnapshot() {
  set({ initialSnapshot: cloneLab(get().lab) })
}

/** Restore the autosaved bench from IndexedDB when localStorage is empty/unavailable. */
export async function hydrateWorkbenchFromIDB() {
  if (readWorkbench()) return false
  const lab = await readWorkbenchIDB()
  if (!lab) return false
  set({ lab, initialSnapshot: cloneLab(lab), onboardingStep: get().onboardingDone ? 5 : 0 })
  return true
}

const preferenceFields = [
  'background',
  'theme',
  'motion',
  'explosionDuration',
  'equationSymbol',
  'scientificNotation',
  'cobaltGlass',
  'easterEgg',
  'onboardingDone',
] as const

useLab.subscribe((s, prev) => {
  if (s.lab !== prev.lab) save()
  if (
    s.lab.items !== prev.lab.items ||
    s.view !== prev.view ||
    s.viewport !== prev.viewport ||
    s.dialog !== prev.dialog ||
    s.incident !== prev.incident ||
    s.interaction !== prev.interaction
  ) {
    setSoundBeds(s.dialog || s.incident ? [] : benchBeds(s.lab, s.view, s.viewport, gasFlowReady))
  }
  if (preferenceFields.some((key) => s[key] !== prev[key])) {
    writePreferences(
      Object.fromEntries(preferenceFields.map((key) => [key, s[key]])) as Record<string, unknown>,
    )
  }
})

export { clearSoundScene }
