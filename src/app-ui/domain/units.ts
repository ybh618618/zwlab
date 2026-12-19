import { chemicals as db, round } from '../../model/chemistry'
import { molar } from '../../model/elements'
import { liquids, type Vessel } from '../../model/engine'
import type { EquationSymbol } from '../state/types'

type DensityCurve = [molarity: number, density: number][]
const densityCurves: Record<string, DensityCurve> = {
  H2SO4: [
    [0, 1.0],
    [1, 1.06],
    [2, 1.12],
    [4, 1.24],
    [6, 1.34],
    [10, 1.55],
    [14, 1.7],
    [18, 1.84],
  ],
  'H2SO4:conc': [
    [0, 1.0],
    [1, 1.06],
    [2, 1.12],
    [4, 1.24],
    [6, 1.34],
    [10, 1.55],
    [14, 1.7],
    [18, 1.84],
  ],
  HCl: [
    [0, 1.0],
    [6, 1.1],
    [12, 1.19],
  ],
  'HCl:conc': [
    [0, 1.0],
    [6, 1.1],
    [12, 1.19],
  ],
  HNO3: [
    [0, 1.0],
    [6, 1.2],
    [15, 1.42],
  ],
  'HNO3:conc': [
    [0, 1.0],
    [6, 1.2],
    [15, 1.42],
  ],
  H2O2: [
    [0, 1.0],
    [1, 1.01],
    [3, 1.03],
  ],
}

function interpolate(curve: DensityCurve, c: number) {
  if (!curve?.length) return 1
  if (c <= curve[0][0]) return curve[0][1]
  for (let i = 1; i < curve.length; i++) {
    const [c1, d1] = curve[i - 1],
      [c2, d2] = curve[i]
    if (c <= c2) return d1 + ((d2 - d1) * (c - c1)) / (c2 - c1)
  }
  return curve.at(-1)![1]
}

/** Density (g/mL) of a solute's solution, interpolated from concentration. */
export function solutionDensity(soluteId: string, concentrationM: number): number {
  const key = soluteId.split(':')[0] === 'H2SO4' ? 'H2SO4' : soluteId
  const curve = densityCurves[soluteId] || densityCurves[key]
  if (curve) return interpolate(curve, concentrationM)
  return 1
}

/** Corrected mass fraction (wt%) = c·M / (ρ·1000) · 100. */
export function massFractionPercent(v: Vessel, solute: string): number {
  if (!v.vol || !v.mix[solute] || solute === 'H2O') return 0
  const c = v.mix[solute] / v.vol
  const M = molar(solute)
  const density = solutionDensity(solute, c)
  if (!M || !density) return 0
  return round((c * M * 100) / (density * 1000), 3)
}

/** Inverse conversion wt% → mol/L, accounting for solution density. */
export function massFractionToMolarity(solute: string, wtPercent: number): number {
  const M = molar(solute)
  if (!M) return 0
  let density = 1
  let c = 0
  for (let i = 0; i < 5; i++) {
    c = (Math.max(0, wtPercent) / 100) * density * 1000 / M
    density = solutionDensity(solute, c)
  }
  return round(c, 4)
}

export function molarityOf(v: Vessel, solute: string): number {
  return v.vol > 0 && v.mix[solute] ? round(v.mix[solute] / v.vol, 4) : 0
}

/** All liquid solutes with concentration and corrected wt%. */
export function solutionRows(v: Vessel) {
  return liquids(v)
    .concat(v.vol && !liquids(v).length ? ['H2O'] : [])
    .map((s) => ({
      id: s,
      name: db[s]?.name || '水',
      formula: db[s]?.formula || 'H₂O',
      molarity: molarityOf(v, s),
      wtPercent: massFractionPercent(v, s),
      amountMmol: v.mix[s] || 0,
    }))
}

const superscript: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '-': '⁻',
  '+': '⁺',
}

/** Format a number, optionally switching to superscript scientific notation. */
export function formatNumber(n: number, scientific = false): string {
  if (!Number.isFinite(n)) return '—'
  if (!scientific) return String(round(n, 4))
  if (n === 0) return '0'
  const abs = Math.abs(n)
  if (abs >= 1e-3 && abs < 1e4) return String(round(n, 4))
  const exp = Math.floor(Math.log10(abs))
  const mantissa = n / 10 ** exp
  const sup = String(exp)
    .split('')
    .map((c) => superscript[c] || c)
    .join('')
  return `${round(mantissa, 3)}×10${sup}`
}

/** Render a reaction equation with the user's preferred connector. */
export function formatEquation(eq: string, symbol: EquationSymbol = '→'): string {
  if (!eq) return eq
  return eq.replace(/\s*(?:⇌|→|↔|=)\s*/g, ` ${symbol} `)
}

export function equationConnectorLabel(symbol: EquationSymbol): string {
  return symbol === '=' ? '等号（=）' : symbol === '→' ? '箭头（→）' : '可逆（⇌）'
}
