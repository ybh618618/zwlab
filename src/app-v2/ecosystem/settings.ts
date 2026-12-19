export type V2Background = 'studio' | 'grid' | 'paper' | 'night'
export type V2EquationSymbols = 'unicode' | 'ascii'

/** Extra display preferences that are not part of the simulated WorldState. */
export interface V2Extras {
  background: V2Background
  explosionDurationMs: number
  equationSymbols: V2EquationSymbols
  scientificNotation: boolean
  cobaltGlass: boolean
}

export const V2_EXTRAS_KEY = 'zhiwei.v2.settings'
export const V2_EXTRAS_EVENT = 'v2:extras-change'
export const EXPLOSION_MIN_MS = 200
export const EXPLOSION_MAX_MS = 3000

export const DEFAULT_V2_EXTRAS: V2Extras = {
  background: 'studio',
  explosionDurationMs: 600,
  equationSymbols: 'unicode',
  scientificNotation: false,
  cobaltGlass: false,
}

const BACKGROUNDS: V2Background[] = ['studio', 'grid', 'paper', 'night']

export const BACKGROUND_LABELS: Record<V2Background, string> = {
  studio: '工作室',
  grid: '网格',
  paper: '纸张',
  night: '夜间',
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** Normalize unknown stored data into a complete V2Extras object. */
export function normalizeV2Extras(raw: unknown): V2Extras {
  const input = raw && typeof raw === 'object' ? (raw as Partial<V2Extras>) : {}
  return {
    background: BACKGROUNDS.includes(input.background as V2Background) ? (input.background as V2Background) : DEFAULT_V2_EXTRAS.background,
    explosionDurationMs: clampNumber(input.explosionDurationMs, EXPLOSION_MIN_MS, EXPLOSION_MAX_MS, DEFAULT_V2_EXTRAS.explosionDurationMs),
    equationSymbols: input.equationSymbols === 'ascii' ? 'ascii' : 'unicode',
    scientificNotation: input.scientificNotation === true,
    cobaltGlass: input.cobaltGlass === true,
  }
}

export function loadV2Extras(): V2Extras {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_V2_EXTRAS }
    const raw = localStorage.getItem(V2_EXTRAS_KEY)
    if (!raw) return { ...DEFAULT_V2_EXTRAS }
    return normalizeV2Extras(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_V2_EXTRAS }
  }
}

export function saveV2Extras(patch: Partial<V2Extras>): V2Extras {
  const next = normalizeV2Extras({ ...loadV2Extras(), ...patch })
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(V2_EXTRAS_KEY, JSON.stringify(next))
  } catch {
    /* storage may be unavailable */
  }
  applyV2ExtrasToDocument(next)
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent(V2_EXTRAS_EVENT, { detail: next }))
    }
  } catch {
    /* ignored */
  }
  return next
}

export function resetV2Extras(): V2Extras {
  return saveV2Extras({ ...DEFAULT_V2_EXTRAS })
}

/** Reflect extra preferences onto <html> data attributes so CSS (and other panels) can react. */
export function applyV2ExtrasToDocument(extras: V2Extras): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.v2Bg = extras.background
  root.dataset.v2Eq = extras.equationSymbols
  root.dataset.v2Sci = extras.scientificNotation ? 'true' : 'false'
  root.dataset.v2Cobalt = extras.cobaltGlass ? 'true' : 'false'
  root.style.setProperty('--v2-explosion-duration', `${extras.explosionDurationMs}ms`)
}

const SUBSCRIPTS: Record<string, string> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' }
const SUPERSCRIPTS: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-' }

/** Convert unicode chemistry symbols to ASCII when the user prefers plain symbols. */
export function formatEquation(text: string, mode: V2EquationSymbols = 'unicode'): string {
  if (mode !== 'ascii') return text
  return text
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (ch) => SUBSCRIPTS[ch] ?? ch)
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, (ch) => SUPERSCRIPTS[ch] ?? ch)
    .replace(/⇌/g, '<=>')
    .replace(/→/g, '->')
    .replace(/↑/g, '^')
    .replace(/↓/g, 'v')
}

/** Format a number for reports/sensor values, optionally switching to scientific notation for small values. */
export function formatNumber(value: number, scientific = false, digits = 2): string {
  if (!Number.isFinite(value)) return '—'
  if (scientific && value !== 0 && (Math.abs(value) < 0.01 || Math.abs(value) >= 100000)) {
    return value.toExponential(2).replace('e+', '×10^').replace('e-', '×10^-')
  }
  const fixed = value.toFixed(digits)
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') || '0' : fixed
}
