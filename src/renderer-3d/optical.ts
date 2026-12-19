// Physically inspired, deterministic colour/optics helpers for solutions.
// Pure TypeScript (no DOM/Three) so it can be unit-tested and reused by
// renderer-3d, model/three/units.ts and UI previews.

export type RGB = [number, number, number]

export const CLEAR_WATER_COLOR = '#dff3ff'
export const DEFAULT_REFERENCE_M = 0.2
export const DEFAULT_PATH_LENGTH_CM = 1

export const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const smoothstep = (edge0: number, edge1: number, x: number) => {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

export function hexToRgb(hex: string): RGB {
  let h = (hex || '').trim().replace(/^#/, '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  if (h.length === 8) h = h.slice(0, 6)
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return [1, 1, 1]
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ]
}

export function rgbToHex(rgb: RGB): string {
  const to = (v: number) =>
    Math.round(clamp01(v) * 255)
      .toString(16)
      .padStart(2, '0')
  return '#' + to(rgb[0]) + to(rgb[1]) + to(rgb[2])
}

export const srgbToLinear = (c: number) => {
  const v = clamp01(c)
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}
export const linearToSrgb = (c: number) => {
  const v = clamp01(c)
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055
}

export function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const k = clamp01(t)
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}

export function rgbToHsl(rgb: RGB): { h: number; s: number; l: number } {
  const r = clamp01(rgb[0]),
    g = clamp01(rgb[1]),
    b = clamp01(rgb[2])
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2
  const d = max - min
  if (d < 1e-9) return { h: 0, s: 0, l }
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
  else if (max === g) h = ((b - r) / d + 2) / 6
  else h = ((r - g) / d + 4) / 6
  return { h: h * 360, s, l }
}

/** Observed sRGB colour -> absorbance (per channel, linear light). */
export function absorbanceFromColor(rgb: RGB): RGB {
  const lin = rgb.map((c) => Math.max(srgbToLinear(c), 0.002)) as RGB
  return [-Math.log10(lin[0]), -Math.log10(lin[1]), -Math.log10(lin[2])]
}

export interface OpticalComponent {
  color: string
  /** Solute concentration in mol/L. */
  concentrationM?: number
  /** Relative absorptivity multiplier for this species. */
  molarAbsorptivity?: number
  /** Concentration at which `color` is the observed colour. */
  referenceM?: number
  pathLengthCm?: number
  /** Extra strength multiplier (e.g. indicator tint). */
  strength?: number
}

/** Common ion/solute reference colours used by the teaching catalog. */
export const SOLUTE_OPTICAL: Record<string, { color: string; molarAbsorptivity: number }> = {
  'Cu2+': { color: '#2f7ee8', molarAbsorptivity: 1 },
  CuSO4: { color: '#2f7ee8', molarAbsorptivity: 1 },
  CuCl2: { color: '#18bbbf', molarAbsorptivity: 0.85 },
  'Fe3+': { color: '#e8c23a', molarAbsorptivity: 1.4 },
  FeCl3: { color: '#e8c23a', molarAbsorptivity: 1.4 },
  'Fe2+': { color: '#9ad0b0', molarAbsorptivity: 0.8 },
  FeSO4: { color: '#9ad0b0', molarAbsorptivity: 0.8 },
  'MnO4-': { color: '#9b2fb8', molarAbsorptivity: 1.6 },
  KMnO4: { color: '#9b2fb8', molarAbsorptivity: 1.6 },
  'Cr2O7^2-': { color: '#ef7b1c', molarAbsorptivity: 1.4 },
  K2Cr2O7: { color: '#ef7b1c', molarAbsorptivity: 1.4 },
  'Cr3+': { color: '#3d9b6c', molarAbsorptivity: 1.1 },
  'Ni2+': { color: '#4aa85a', molarAbsorptivity: 1 },
  'Co2+': { color: '#d76a94', molarAbsorptivity: 1 },
  Br2: { color: '#b45124', molarAbsorptivity: 1.2 },
  I2: { color: '#8642db', molarAbsorptivity: 1.2 },
}

export function componentAbsorbance(component: OpticalComponent): RGB {
  const base = absorbanceFromColor(hexToRgb(component.color))
  const reference = component.referenceM ?? DEFAULT_REFERENCE_M
  const concentration = component.concentrationM ?? reference
  const scale =
    (concentration / Math.max(1e-6, reference)) *
    (component.molarAbsorptivity ?? 1) *
    (component.pathLengthCm ?? DEFAULT_PATH_LENGTH_CM) *
    (component.strength ?? 1)
  const k = Math.max(0, scale)
  return [base[0] * k, base[1] * k, base[2] * k]
}

export interface BeerLambertResult {
  absorbance: RGB
  /** sRGB [0..1] */
  rgb: RGB
  color: string
}

/** Subtractive Beer-Lambert mixing: A = sum(epsilon * c * l). */
export function beerLambertMix(
  components: readonly OpticalComponent[],
  opts: { background?: string; pathLengthCm?: number } = {},
): BeerLambertResult {
  let ar = 0,
    ag = 0,
    ab = 0
  for (const component of components) {
    const a = componentAbsorbance({
      ...component,
      pathLengthCm: component.pathLengthCm ?? opts.pathLengthCm,
    })
    ar += a[0]
    ag += a[1]
    ab += a[2]
  }
  const background = hexToRgb(opts.background ?? '#ffffff')
  const linR = background[0] === 0 ? 0 : srgbToLinear(background[0]) * Math.pow(10, -ar)
  const linG = background[1] === 0 ? 0 : srgbToLinear(background[1]) * Math.pow(10, -ag)
  const linB = background[2] === 0 ? 0 : srgbToLinear(background[2]) * Math.pow(10, -ab)
  const rgb: RGB = [linearToSrgb(linR), linearToSrgb(linG), linearToSrgb(linB)]
  return { absorbance: [ar, ag, ab], rgb, color: rgbToHex(rgb) }
}

/** Backwards-friendly alias used by renderer code/tests. */
export const mixBeerLambert = beerLambertMix

export const CU2_BLUE = SOLUTE_OPTICAL['Cu2+'].color
export const FE3_YELLOW = SOLUTE_OPTICAL['Fe3+'].color
export const PHENOLPHTHALEIN_PINK = '#f23a8a'
export const PHENOLPHTHALEIN_RANGE: [number, number] = [8.0, 9.8]

/** Continuous phenolphthalein intensity: 0 below pH 8.0, 1 above pH 9.8. */
export function phenolphthaleinIntensity(ph: number): number {
  return smoothstep(PHENOLPHTHALEIN_RANGE[0], PHENOLPHTHALEIN_RANGE[1], ph)
}

export function phenolphthaleinColor(ph: number, clearColor = CLEAR_WATER_COLOR): string {
  const t = phenolphthaleinIntensity(ph)
  const clear = hexToRgb(clearColor)
  const pink = hexToRgb(PHENOLPHTHALEIN_PINK)
  return rgbToHex(mixRgb(clear, pink, t))
}

const METHYL = { low: '#f43232', mid: '#ff9800', high: '#f7d325' }
const LITMUS = { low: '#ef4453', mid: '#9652cc', high: '#354cf3' }
const UNIVERSAL = [
  '#de3446',
  '#ff4c39',
  '#ff713c',
  '#ffae42',
  '#ffc441',
  '#f6df46',
  '#add83c',
  '#59ca68',
  '#16bba0',
  '#17bcdc',
  '#298aea',
  '#415cee',
  '#674ade',
  '#8725ae',
  '#6b1985',
]

export function universalPhColor(ph: number): string {
  const t = clamp(ph, 0, 14)
  const i = Math.floor(t)
  const f = t - i
  const a = hexToRgb(UNIVERSAL[Math.min(14, i)])
  const b = hexToRgb(UNIVERSAL[Math.min(14, i + 1)])
  return rgbToHex(mixRgb(a, b, f))
}

/** Continuous indicator colour for the four teaching indicators. */
export function indicatorColor(kind: string, ph: number): string {
  if (kind === 'phenol' || kind === 'phenolphthalein') return phenolphthaleinColor(ph)
  if (kind === 'methyl') {
    if (ph <= 3.1) return METHYL.low
    if (ph < 4.4) return rgbToHex(mixRgb(hexToRgb(METHYL.low), hexToRgb(METHYL.mid), smoothstep(3.1, 4.4, ph)))
    return METHYL.high
  }
  if (kind === 'litmus') {
    if (ph <= 5) return LITMUS.low
    if (ph < 8) return rgbToHex(mixRgb(hexToRgb(LITMUS.low), hexToRgb(LITMUS.mid), smoothstep(5, 8, ph)))
    return rgbToHex(mixRgb(hexToRgb(LITMUS.mid), hexToRgb(LITMUS.high), smoothstep(8, 9, ph)))
  }
  if (kind === 'universal') return universalPhColor(ph)
  return CLEAR_WATER_COLOR
}

export function indicatorIntensity(kind: string, ph: number): number {
  if (kind === 'phenol' || kind === 'phenolphthalein') return phenolphthaleinIntensity(ph)
  if (kind === 'methyl') return ph < 4.4 ? 1 : 0.85
  return 0.75
}

/** Turbidity remaining after settling: settlingProgress 1 leaves clear supernatant. */
export function effectiveTurbidity(turbidity: number, settlingProgress = 0): number {
  const t = clamp01(turbidity)
  const settled = clamp01(settlingProgress)
  return t * Math.pow(1 - settled, 1.35)
}

/** Scattering/absorption -> alpha. Base opacity keeps pure water transparent (~0.12). */
export function liquidOpacity(input: {
  absorbance?: RGB
  turbidity?: number
  settlingProgress?: number
  base?: number
  max?: number
}): number {
  const base = clamp01(input.base ?? 0.12)
  const max = clamp(Math.max(base, input.max ?? 0.88), 0, 0.96)
  const a = input.absorbance ?? [0, 0, 0]
  const maxA = Math.max(a[0], a[1], a[2], 0)
  const absorbed = 1 - Math.exp(-0.72 * maxA)
  const scattered = 1 - Math.exp(-1.7 * effectiveTurbidity(input.turbidity ?? 0, input.settlingProgress ?? 0))
  const combined = 1 - (1 - absorbed) * (1 - scattered)
  return clamp(base + (max - base) * combined, 0, max)
}

export interface LiquidOpticalInput {
  components?: readonly OpticalComponent[]
  turbidity?: number
  settlingProgress?: number
  indicator?: { kind: string; ph: number; strength?: number }
  /** Clear solvent/base colour seen through the liquid. */
  baseColor?: string
  pathLengthCm?: number
  baseOpacity?: number
  maxOpacity?: number
  scatterColor?: string
}

export interface LiquidOptical {
  color: string
  rgb: RGB
  opacity: number
  absorbance: RGB
  turbidity: number
  phenolphthalein: number
  indicatorColor?: string
}

export function computeLiquidOptical(input: LiquidOpticalInput): LiquidOptical {
  const baseColor = input.baseColor ?? CLEAR_WATER_COLOR
  const components = input.components ?? []
  const beer = beerLambertMix(components, {
    background: baseColor,
    pathLengthCm: input.pathLengthCm,
  })
  let lin: RGB = [srgbToLinear(beer.rgb[0]), srgbToLinear(beer.rgb[1]), srgbToLinear(beer.rgb[2])]
  let indicatorTint: string | undefined
  let phenol = 0
  if (input.indicator) {
    const kind = input.indicator.kind
    phenol = kind === 'phenol' || kind === 'phenolphthalein' ? phenolphthaleinIntensity(input.indicator.ph) : 0
    const strength = clamp01(input.indicator.strength ?? 1) * indicatorIntensity(kind, input.indicator.ph)
    if (strength > 0) {
      indicatorTint = indicatorColor(kind, input.indicator.ph)
      const tint = hexToRgb(indicatorTint).map(srgbToLinear) as RGB
      const k = clamp01(strength)
      lin = [lin[0] * (1 - k) + tint[0] * k, lin[1] * (1 - k) + tint[1] * k, lin[2] * (1 - k) + tint[2] * k]
    }
  }
  const turbidity = effectiveTurbidity(input.turbidity ?? 0, input.settlingProgress ?? 0)
  let rgb: RGB = [linearToSrgb(lin[0]), linearToSrgb(lin[1]), linearToSrgb(lin[2])]
  if (turbidity > 0) {
    const scatter = hexToRgb(input.scatterColor ?? '#eef4f7')
    const k = Math.min(0.92, turbidity * 0.85)
    rgb = mixRgb(rgb, scatter, k)
  }
  const transmittance = absorbanceFromColor(rgb)
  const opacity = liquidOpacity({
    absorbance: transmittance,
    turbidity: input.turbidity ?? 0,
    settlingProgress: input.settlingProgress ?? 0,
    base: input.baseOpacity,
    max: input.maxOpacity,
  })
  return {
    color: rgbToHex(rgb),
    rgb,
    opacity,
    absorbance: beer.absorbance,
    turbidity,
    phenolphthalein: phenol,
    indicatorColor: indicatorTint,
  }
}
