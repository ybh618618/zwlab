import * as T from 'three'
import { innerRadius, lathe, outerRadius, vesselProfile, wallGeometry, type Profile } from './vessels'
import { ResourceTracker, type Disposable } from './resources'

export const VOLUME_TABLE_SEGMENTS = 256
export const DEFAULT_FILL_INSET = 2.5
export const SOLVE_SEGMENTS = 128

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const clamp01 = (n: number) => (Number.isFinite(n) ? clamp(n, 0, 1) : 0)

export interface VolumeTable {
  key: string
  profile: Profile
  segments: number
  inset: number
  yMin: number
  yMax: number
  heights: Float64Array
  /** Cumulative geometric volume (profile units^3) at each height sample. */
  volumes: Float64Array
  totalVolume: number
}

export interface VolumeMark {
  fraction: number
  volumeMl: number
  y: number
  label: string
  major: boolean
}

export interface GraduationSpec {
  major: number
  minor?: number
  single?: boolean
  /** Top-down scale (0 at top, capMl at bottom above stopcock) for burettes. */
  topDown?: boolean
  /** Minimum height (vessel coords) keeping scale strictly above stopcock. */
  minY?: number
  /** Maximum height (vessel coords) for top-down zero mark. */
  maxY?: number
}

export const GRADUATION_SPECS: Record<string, GraduationSpec> = {
  beaker: { major: 0.1, minor: 0.05 },
  flask: { major: 0.2, minor: 0.1 },
  sep: { major: 0.2, minor: 0.1 },
  cylinder: { major: 0.1, minor: 0.02 },
  buret: { major: 0.1, minor: 0.02, topDown: true, minY: 70, maxY: 304 },
  rubberBuret: { major: 0.1, minor: 0.02, topDown: true, minY: 70, maxY: 304 },
  syringe: { major: 0.1, minor: 0.05 },
  vol: { major: 1, single: true },
  pipette: { major: 1, single: true },
}

export function fillBounds(profile: Profile, inset = DEFAULT_FILL_INSET) {
  const inner = profile.inner
  const yMin = inner[0][1]
  const rimTop = inner.at(-1)![1]
  const yMax = Math.max(yMin, rimTop - inset)
  return { yMin, yMax, rimTop }
}

function integrateInterval(y0: number, y1: number, r0: number, r1: number) {
  return (Math.PI * (y1 - y0) * (r0 * r0 + r0 * r1 + r1 * r1)) / 3
}

/** Exact volume of revolution of the piecewise-linear inner profile up to a height. */
export function volumeAtHeight(profile: Profile, height: number, inset = DEFAULT_FILL_INSET): number {
  const inner = profile.inner
  const { yMin, yMax } = fillBounds(profile, inset)
  const y = clamp(height, yMin, yMax)
  let total = 0
  for (let i = 1; i < inner.length - 1; i++) {
    const sy0 = inner[i][1]
    const sy1 = inner[i + 1][1]
    if (sy1 <= sy0) continue
    const a = Math.max(sy0, yMin)
    const b = Math.min(sy1, y)
    if (b <= a) {
      if (sy0 >= y) break
      continue
    }
    const r0y = inner[i][0],
      r1y = inner[i + 1][0]
    const t0 = (a - sy0) / (sy1 - sy0)
    const t1 = (b - sy0) / (sy1 - sy0)
    const r0 = r0y + (r1y - r0y) * t0
    const r1 = r0y + (r1y - r0y) * t1
    total += integrateInterval(a, b, r0, r1)
    if (y <= sy1) break
  }
  return total
}

const tableCache = new WeakMap<Profile, Map<string, VolumeTable>>()

export function volumeTableForProfile(
  profile: Profile,
  segments = VOLUME_TABLE_SEGMENTS,
  inset = DEFAULT_FILL_INSET,
  key = '',
): VolumeTable {
  const seg = Math.max(8, Math.floor(segments))
  let byProfile = tableCache.get(profile)
  if (!byProfile) {
    byProfile = new Map()
    tableCache.set(profile, byProfile)
  }
  const cacheKey = key + ':' + seg + ':' + inset.toFixed(3)
  const cached = byProfile.get(cacheKey)
  if (cached) return cached
  const { yMin, yMax } = fillBounds(profile, inset)
  const heights = new Float64Array(seg + 1)
  const volumes = new Float64Array(seg + 1)
  for (let i = 0; i <= seg; i++) {
    const h = yMin + ((yMax - yMin) * i) / seg
    heights[i] = h
    volumes[i] = volumeAtHeight(profile, h, inset)
  }
  const table: VolumeTable = {
    key,
    profile,
    segments: seg,
    inset,
    yMin,
    yMax,
    heights,
    volumes,
    totalVolume: volumes[seg],
  }
  byProfile.set(cacheKey, table)
  return table
}

export function volumeTableFor(
  key: string,
  segments = VOLUME_TABLE_SEGMENTS,
  inset = DEFAULT_FILL_INSET,
): VolumeTable {
  const profile = vesselProfile(key)
  if (!profile) throw new Error('Unknown vessel profile: ' + key)
  return volumeTableForProfile(profile, segments, inset, key)
}

/** h = f(V): invert the exact cumulative integral using the 256 segment table + Newton refinement. */
export function heightAtVolumeFraction(table: VolumeTable, fraction: number): number {
  const f = clamp01(fraction)
  if (f <= 0) return table.yMin
  if (f >= 1) return table.yMax
  const target = f * table.totalVolume
  let lo = 0
  let hi = table.segments
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (table.volumes[mid] <= target) lo = mid
    else hi = mid
  }
  let a = table.heights[lo]
  let b = table.heights[hi]
  const v0 = table.volumes[lo]
  const v1 = table.volumes[hi]
  let y = a + ((b - a) * (target - v0)) / Math.max(1e-12, v1 - v0)
  for (let i = 0; i < 5; i++) {
    const v = volumeAtHeight(table.profile, y, table.inset)
    const r = Math.max(1e-3, innerRadius(table.profile, clamp(y, table.yMin, table.yMax)))
    const deriv = Math.PI * r * r
    const next = clamp(y - (v - target) / deriv, a, b)
    if (Math.abs(next - y) < 1e-8) {
      y = next
      break
    }
    y = next
    if (v < target) a = y
    else b = y
  }
  return clamp(y, table.yMin, table.yMax)
}

export function heightForVolume(table: VolumeTable, volumeMl: number, capMl: number): number {
  if (!(capMl > 0)) return table.yMin
  return heightAtVolumeFraction(table, volumeMl / capMl)
}

export function heightForProfileVolume(
  profile: Profile,
  volumeMl: number,
  capMl: number,
  segments = VOLUME_TABLE_SEGMENTS,
): number {
  return heightForVolume(volumeTableForProfile(profile, segments), volumeMl, capMl)
}

const formatMl = (ml: number) => {
  const rounded = Math.round(ml * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/** Real calibration marks (graduations) for graduated vessels. */
export function volumeMarks(key: string, capMl: number, table?: VolumeTable): VolumeMark[] {
  const profile = vesselProfile(key)
  const spec = GRADUATION_SPECS[key]
  if (!profile || !spec || !(capMl > 0)) return []
  const tbl = table ?? volumeTableFor(key)
  const marks: VolumeMark[] = []
  if (spec.single) {
    marks.push({
      fraction: 1,
      volumeMl: capMl,
      y: heightForVolume(tbl, capMl, capMl),
      label: formatMl(capMl) + ' mL',
      major: true,
    })
    return marks
  }
  const major = spec.major
  const minor = spec.minor ?? major / 5
  const steps = Math.max(1, Math.round(1 / minor))
  const majorEvery = Math.max(1, Math.round(major / minor))
  if (spec.topDown) {
    // Burette scale: 0 near top, increasing downward to capMl strictly above stopcock (y > stopcockY ~52).
    const yBottom = spec.minY ?? Math.max(tbl.yMin + 12, 70)
    const yTop = spec.maxY ?? Math.max(yBottom + 40, tbl.yMax - 12)
    for (let i = 0; i <= steps; i++) {
      const fraction = i / steps
      const isMajor = i % majorEvery === 0
      const volumeMl = capMl * fraction
      const y = yTop - fraction * (yTop - yBottom)
      marks.push({
        fraction,
        volumeMl,
        y,
        label: isMajor ? formatMl(volumeMl) : '',
        major: isMajor,
      })
    }
    marks.sort((a, b) => a.y - b.y)
    return marks
  }
  for (let i = 1; i <= steps; i++) {
    const fraction = i / steps
    const isMajor = i % majorEvery === 0
    const volumeMl = capMl * fraction
    marks.push({
      fraction,
      volumeMl,
      y: heightAtVolumeFraction(tbl, fraction),
      label: isMajor ? formatMl(volumeMl) : '',
      major: isMajor,
    })
  }
  marks.sort((a, b) => a.y - b.y)
  return marks
}

export type Vec3 = [number, number, number]

export function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2])
  if (len < 1e-12) return [0, 1, 0]
  return [v[0] / len, v[1] / len, v[2] / len]
}

/** Local "up" direction for a body rotated with Euler (x, 0, z, 'XYZ'). */
export function normalFromTilt(tiltX = 0, tiltZ = 0): Vec3 {
  const cx = Math.cos(tiltX),
    sx = Math.sin(tiltX),
    cz = Math.cos(tiltZ),
    sz = Math.sin(tiltZ)
  return normalize3([cx * sz, cx * cz, -sx])
}

interface SliceSample {
  ys: Float64Array
  rs: Float64Array
  dy: number
  count: number
  yMin: number
  yMax: number
  maxR: number
}

function sampleSlices(profile: Profile, segments: number, inset: number): SliceSample {
  const { yMin, yMax } = fillBounds(profile, inset)
  const count = Math.max(8, Math.floor(segments))
  const dy = (yMax - yMin) / count
  const ys = new Float64Array(count)
  const rs = new Float64Array(count)
  let maxR = 0
  for (let i = 0; i < count; i++) {
    const y = yMin + (i + 0.5) * dy
    ys[i] = y
    const r = Math.max(0.05, innerRadius(profile, y))
    rs[i] = r
    if (r > maxR) maxR = r
  }
  return { ys, rs, dy, count, yMin, yMax, maxR }
}

/**
 * Geometric volume below the plane n·p = d in axis-centred vessel coordinates.
 * For a horizontal world plane, n is world-up expressed in vessel-local coords.
 */
export function volumeBelowHorizontalPlane(
  profile: Profile,
  normalLocal: Vec3,
  planeOffset: number,
  opts: { segments?: number; inset?: number } = {},
): number {
  const n = normalize3(normalLocal)
  const inset = opts.inset ?? DEFAULT_FILL_INSET
  const { yMin, yMax } = fillBounds(profile, inset)
  const rho = Math.hypot(n[0], n[2])
  if (rho < 1e-8) {
    if (n[1] <= 0) return 0
    return volumeAtHeight(profile, planeOffset / n[1], inset)
  }
  const slices = sampleSlices(profile, opts.segments ?? SOLVE_SEGMENTS, inset)
  let vol = 0
  for (let i = 0; i < slices.count; i++) {
    const y = slices.ys[i],
      r = slices.rs[i]
    const k = (planeOffset - n[1] * y) / (rho * r)
    if (k <= -1) continue
    if (k >= 1) vol += Math.PI * r * r * slices.dy
    else {
      const root = Math.sqrt(1 - k * k)
      vol += r * r * (Math.asin(k) + k * root + Math.PI / 2) * slices.dy
    }
  }
  void yMin
  void yMax
  return vol
}

export interface TiltInput {
  tiltX?: number
  tiltZ?: number
  normalLocal?: Vec3
}

export interface HorizontalSurfaceSolution {
  /** World-height plane offset relative to the body origin (includes profile.x offset). */
  planeY: number
  /** Plane offset in axis-centred geometry coordinates. */
  axisOffset: number
  /** World-up expressed in vessel local coordinates. */
  normalLocal: Vec3
  iterations: number
  converged: boolean
  targetVolumeMl: number
  geometricVolume: number
  rimLowestY: number
  overflowing: boolean
  overflowMl: number
  surfaceRadius: number
  axisHeight: number
}

/**
 * Solve for the horizontal liquid plane height so the volume below it matches
 * the requested volume. Newton iteration with bracketed fallback; handles
 * arbitrary vessel tilt and detects overflow past the lowest rim point.
 */
export function solveHorizontalSurface(
  profile: Profile,
  volumeMl: number,
  capMl: number,
  tilt: TiltInput = {},
  opts: { segments?: number; inset?: number; table?: VolumeTable; maxIterations?: number; tolerance?: number } = {},
): HorizontalSurfaceSolution {
  const inset = opts.inset ?? DEFAULT_FILL_INSET
  const normal = tilt.normalLocal ? normalize3(tilt.normalLocal) : normalFromTilt(tilt.tiltX ?? 0, tilt.tiltZ ?? 0)
  const [nx, ny, nz] = normal
  const rho = Math.hypot(nx, nz)
  const table =
    opts.table ?? volumeTableForProfile(profile, opts.segments ?? SOLVE_SEGMENTS, inset)
  const { yMin, yMax, rimTop } = fillBounds(profile, inset)
  const px = profile.x ?? 0
  const fraction = capMl > 0 ? clamp01(volumeMl / capMl) : 0
  const targetGeom = fraction * table.totalVolume
  const capExcess = capMl > 0 ? Math.max(0, volumeMl - capMl) : 0
  const topInner = profile.inner.at(-1)!
  const rimLowestAxis = ny * rimTop - rho * topInner[0]
  const rimLowestY = rimLowestAxis + nx * px
  const noVolume = !(volumeMl > 1e-6)

  let axisOffset: number
  let iterations = 0
  let converged = true
  let overflowMl = capExcess

  if (noVolume) {
    axisOffset = yMin
  } else if (rho < 1e-7) {
    axisOffset = heightAtVolumeFraction(table, fraction)
    if (axisOffset > rimLowestAxis + 1e-4) {
      const spillVol = volumeAtHeight(profile, rimLowestAxis, inset)
      overflowMl = Math.max(overflowMl, Math.max(0, targetGeom - spillVol) / Math.max(1e-9, table.totalVolume) * capMl)
      axisOffset = rimLowestAxis
    }
  } else {
    const slices = sampleSlices(profile, opts.segments ?? SOLVE_SEGMENTS, inset)
    const evaluate = (d: number) => {
      let vol = 0
      let deriv = 0
      for (let i = 0; i < slices.count; i++) {
        const y = slices.ys[i],
          r = slices.rs[i]
        const k = (d - ny * y) / (rho * r)
        if (k <= -1) continue
        if (k >= 1) {
          vol += Math.PI * r * r * slices.dy
          continue
        }
        const root = Math.sqrt(1 - k * k)
        vol += r * r * (Math.asin(k) + k * root + Math.PI / 2) * slices.dy
        deriv += ((2 * r * root) / rho) * slices.dy
      }
      return { vol, deriv }
    }
    let lo = yMin - rho * slices.maxR * 2 - 2
    let hi = yMax + rho * slices.maxR * 2 + 2
    const uprightHeight = heightAtVolumeFraction(table, fraction)
    let d = clamp(uprightHeight * ny, lo + 1e-4, hi - 1e-4)
    const maxIterations = opts.maxIterations ?? 16
    const tolerance = opts.tolerance ?? 1e-6
    converged = false
    for (let iter = 0; iter < maxIterations; iter++) {
      iterations = iter + 1
      const { vol, deriv } = evaluate(d)
      const err = vol - targetGeom
      if (Math.abs(err) <= tolerance * Math.max(1, table.totalVolume)) {
        converged = true
        break
      }
      if (err > 0) hi = d
      else lo = d
      let next: number
      if (deriv > 1e-9) next = d - err / deriv
      else next = (lo + hi) / 2
      const margin = Math.min(1e-4, (hi - lo) * 0.01)
      if (!Number.isFinite(next) || next <= lo + margin || next >= hi - margin) next = (lo + hi) / 2
      if (Math.abs(next - d) < 1e-7 * Math.max(1, yMax - yMin)) {
        d = next
        converged = true
        break
      }
      d = next
    }
    axisOffset = d
    if (axisOffset > rimLowestAxis + 1e-4) {
      const spillVol = evaluate(rimLowestAxis).vol
      const tiltExcess = Math.max(0, targetGeom - spillVol) / Math.max(1e-9, table.totalVolume) * capMl
      overflowMl = Math.max(overflowMl, tiltExcess)
      axisOffset = rimLowestAxis
    }
  }

  const axisHeight = ny > 0.05 ? axisOffset / ny : clamp(axisOffset, yMin, yMax)
  const surfaceRadius = Math.max(
    0.5,
    innerRadius(profile, clamp(axisHeight, yMin, yMax)),
  )
  return {
    planeY: axisOffset + nx * px,
    axisOffset,
    normalLocal: normal,
    iterations,
    converged,
    targetVolumeMl: volumeMl,
    geometricVolume: targetGeom,
    rimLowestY,
    overflowing: overflowMl > 1e-4,
    overflowMl,
    surfaceRadius,
    axisHeight,
  }
}

// ---------------------------------------------------------------------------
// Liquid shader / meniscus surface
// ---------------------------------------------------------------------------

export const LIQUID_VERTEX_SHADER = [
  'varying vec3 vWorldPos;',
  'varying vec3 vWorldNormal;',
  'varying vec3 vLocalPos;',
  'void main() {',
  '  vec4 wp = modelMatrix * vec4(position, 1.0);',
  '  vWorldPos = wp.xyz;',
  '  vWorldNormal = normalize(mat3(modelMatrix) * normal);',
  '  vLocalPos = position;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n')

export const LIQUID_FRAGMENT_SHADER = [
  'uniform vec3 uColor;',
  'uniform vec3 uDeepColor;',
  'uniform vec3 uPlanePoint;',
  'uniform vec3 uPlaneNormal;',
  'uniform float uLowerY;',
  'uniform float uOpacity;',
  'uniform float uMeniscus;',
  'uniform float uTime;',
  'uniform float uAgitation;',
  'uniform float uTurbidity;',
  'varying vec3 vWorldPos;',
  'varying vec3 vWorldNormal;',
  'varying vec3 vLocalPos;',
  'void main() {',
  // World-space horizontal clipping with subtle ripple when boiling/stirring.
  '  float wave = uAgitation * 1.4 * (sin(vWorldPos.x * 0.19 + uTime * 7.5) * cos(vWorldPos.z * 0.17 - uTime * 6.2));',
  '  float above = dot(vWorldPos - uPlanePoint, uPlaneNormal) - wave;',
  '  if (above > 0.0) discard;',
  '  if (vWorldPos.y < uLowerY) discard;',
  '  vec3 N = normalize(vWorldNormal);',
  '  if (!gl_FrontFacing) N = -N;',
  '  vec3 V = normalize(cameraPosition - vWorldPos);',
  '  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);',
  '  float fresnel = pow(1.0 - ndv, 2.2);',
  '  float depth = max(0.0, -above);',
  '  float band = smoothstep(0.0, max(0.001, uMeniscus), depth);',
  '  float deepMix = clamp(depth / (uMeniscus * 3.0 + 1.0), 0.0, 1.0) * 0.35;',
  '  vec3 col = mix(uColor, uDeepColor, deepMix);',
  '  float swirl = sin(vWorldPos.y * 0.14 + uTime * (1.2 + uAgitation * 4.5)) * cos(vWorldPos.x * 0.11 - uTime * (0.9 + uAgitation * 3.0));',
  '  float cloud = uTurbidity * (0.18 + 0.12 * swirl);',
  '  col = mix(col, mix(col, vec3(0.95, 0.96, 0.97), 0.55), clamp(cloud, 0.0, 0.65));',
  '  float shimmer = (0.032 + 0.045 * uAgitation) * sin((vWorldPos.y + vWorldPos.x * 0.5) * 0.12 + uTime * (1.2 + uAgitation * 5.0)) * band;',
  '  col = col * (0.86 + 0.14 * band) + vec3(fresnel * 0.30) + vec3(shimmer);',
  '  float alpha = clamp(uOpacity * (0.90 + 0.10 * band) + uTurbidity * 0.28 + fresnel * 0.12, 0.0, 0.95);',
  '  gl_FragColor = vec4(col, alpha);',
  '  #include <colorspace_fragment>',
  '}',
].join('\n')

export function createLiquidMaterial(): T.ShaderMaterial {
  return new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color('#89c6e9') },
      uDeepColor: { value: new T.Color('#3f8fb5') },
      uPlanePoint: { value: new T.Vector3(0, 1e5, 0) },
      uPlaneNormal: { value: new T.Vector3(0, 1, 0) },
      uLowerY: { value: -1e6 },
      uOpacity: { value: 0.35 },
      uMeniscus: { value: 5 },
      uTime: { value: 0 },
      uAgitation: { value: 0 },
      uTurbidity: { value: 0 },
    },
    vertexShader: LIQUID_VERTEX_SHADER,
    fragmentShader: LIQUID_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
}

export interface LiquidMaterialParams {
  color?: string
  deepColor?: string
  opacity?: number
  planeWorldY?: number
  lowerWorldY?: number
  meniscus?: number
  time?: number
  agitation?: number
  turbidity?: number
}

export function updateLiquidMaterial(material: T.ShaderMaterial, params: LiquidMaterialParams) {
  const u = material.uniforms
  if (params.color !== undefined) {
    u.uColor.value.set(params.color)
    if (params.deepColor === undefined) {
      u.uDeepColor.value.set(params.color).multiplyScalar(0.68)
    }
  }
  if (params.deepColor !== undefined) u.uDeepColor.value.set(params.deepColor)
  if (params.opacity !== undefined) u.uOpacity.value = clamp01(params.opacity)
  if (params.planeWorldY !== undefined) {
    u.uPlanePoint.value.set(0, params.planeWorldY, 0)
    u.uPlaneNormal.value.set(0, 1, 0)
  }
  if (params.lowerWorldY !== undefined) u.uLowerY.value = params.lowerWorldY
  if (params.meniscus !== undefined) u.uMeniscus.value = params.meniscus
  if (params.time !== undefined) u.uTime.value = params.time
  if (params.agitation !== undefined && u.uAgitation) u.uAgitation.value = clamp01(params.agitation)
  if (params.turbidity !== undefined && u.uTurbidity) u.uTurbidity.value = clamp01(params.turbidity)
}

/** Static inner-cavity geometry clipped in the shader (never rebuilt per volume). */
export function createLiquidGeometry(profile: Profile, segments = 40): T.BufferGeometry {
  const inner = profile.inner
  const top = inner.at(-1)![1]
  return lathe([...inner, [0, top]], segments)
}

export function createMeniscusGeometry(rings = 8, segments = 48): T.BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  const dip = 0.012
  positions.push(0, 0, 0)
  for (let i = 1; i <= rings; i++) {
    const r = i / rings
    const y = dip * r * r
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * Math.PI * 2
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r)
    }
  }
  for (let j = 0; j < segments; j++) {
    indices.push(0, 1 + j, 1 + ((j + 1) % segments))
  }
  for (let i = 1; i < rings; i++) {
    const base = 1 + (i - 1) * segments
    const next = 1 + i * segments
    for (let j = 0; j < segments; j++) {
      const j1 = (j + 1) % segments
      indices.push(base + j, next + j, next + j1)
      indices.push(base + j, next + j1, base + j1)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function createMeniscusMaterial(): T.ShaderMaterial {
  const material = new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color('#89c6e9') },
      uOpacity: { value: 0.55 },
      uTime: { value: 0 },
      uAgitation: { value: 0 },
    },
    vertexShader: [
      'uniform float uTime;',
      'uniform float uAgitation;',
      'varying vec3 vWorldPos;',
      'varying vec3 vWorldNormal;',
      'varying float vRadial;',
      'void main() {',
      '  vRadial = length(position.xz);',
      '  vec3 p = position;',
      '  float ripple = (0.004 + 0.032 * uAgitation) * sin(vRadial * 14.0 - uTime * (2.6 + 6.5 * uAgitation));',
      '  p.y += ripple * (1.0 - 0.35 * vRadial);',
      '  vec4 wp = modelMatrix * vec4(p, 1.0);',
      '  vWorldPos = wp.xyz;',
      '  vWorldNormal = normalize(mat3(modelMatrix) * normal);',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uColor;',
      'uniform float uOpacity;',
      'uniform float uTime;',
      'uniform float uAgitation;',
      'varying vec3 vWorldPos;',
      'varying vec3 vWorldNormal;',
      'varying float vRadial;',
      'void main() {',
      '  vec3 N = normalize(vWorldNormal);',
      '  if (!gl_FrontFacing) N = -N;',
      '  vec3 L = normalize(vec3(0.35, 0.9, 0.45));',
      '  vec3 V = normalize(cameraPosition - vWorldPos);',
      '  float diff = 0.55 + 0.45 * max(dot(N, L), 0.0);',
      '  float spec = pow(max(dot(reflect(-L, N), V), 0.0), 28.0);',
      '  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.0);',
      '  float ring = smoothstep(0.84, 1.0, vRadial) * 0.28;',
      '  float ripple = (0.025 + 0.05 * uAgitation) * sin(vRadial * 12.0 - uTime * (2.0 + 5.0 * uAgitation));',
      '  vec3 col = uColor * diff + vec3(0.94, 0.98, 1.0) * (spec * 0.65 + fres * 0.22 + ring + ripple);',
      '  float alpha = uOpacity * (0.58 + 0.32 * fres + 0.1 * diff) + ring * 0.25;',
      '  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
  return material
}

export interface LiquidSurfaceHandle {
  mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>
  geometry: T.BufferGeometry
  material: T.ShaderMaterial
  dispose(): void
}

export function createLiquidSurface(): LiquidSurfaceHandle {
  const geometry = createMeniscusGeometry()
  const material = createMeniscusMaterial()
  const mesh = new T.Mesh(geometry, material)
  mesh.renderOrder = 5
  mesh.visible = false
  mesh.frustumCulled = false
  return {
    mesh,
    geometry,
    material,
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}

export function updateLiquidSurface(
  surface: LiquidSurfaceHandle,
  params: {
    center: T.Vector3
    radius: number
    color: string
    opacity: number
    time?: number
    squash?: number
    agitation?: number
  },
) {
  const { mesh, material } = surface
  const squash = params.squash ?? 1
  mesh.position.copy(params.center)
  mesh.scale.set(params.radius * squash, params.radius, params.radius * squash)
  material.uniforms.uColor.value.set(params.color)
  material.uniforms.uOpacity.value = clamp01(params.opacity * 0.92)
  if (params.time !== undefined) material.uniforms.uTime.value = params.time
  if (params.agitation !== undefined && material.uniforms.uAgitation) {
    material.uniforms.uAgitation.value = clamp01(params.agitation)
  }
  mesh.visible = params.radius > 0.01
}

export interface LiquidLayerInput {
  volumeMl: number
  color: string
  opacity?: number
  kind?: 'aq' | 'org'
}

export interface VesselMeshState {
  /** Single-layer shorthand. */
  volumeMl?: number
  color?: string
  opacity?: number
  /** Multi-layer (aqueous / organic) bottom-to-top. */
  layers?: LiquidLayerInput[]
  /** 0 = sharp two-phase interface, 1 = fully emulsified (merged turbid layer). */
  emulsion?: number
  tiltX?: number
  tiltZ?: number
  normalLocal?: Vec3
  meniscus?: number
  time?: number
}

/** Blend adjacent aqueous/organic layers for shaking / emulsion / re-layering. */
export function blendEmulsion(
  layers: readonly LiquidLayerInput[],
  emulsion = 0,
): LiquidLayerInput[] {
  const k = clamp01(emulsion)
  const clean = layers.filter((layer) => layer.volumeMl > 1e-6)
  if (k <= 0 || clean.length < 2) return clean.map((layer) => ({ ...layer }))
  const total = clean.reduce((sum, layer) => sum + layer.volumeMl, 0)
  if (!(total > 0)) return []
  const mixed = clean[0].color && clean[1].color ? mixOpticalHex(clean[0].color, clean[1].color, total > 0 ? clean[1].volumeMl / total : 0.5) : clean[0].color
  const opacity = Math.min(0.9, Math.max(...clean.map((layer) => layer.opacity ?? 0.35)) + 0.25 * k)
  if (k >= 0.85) return [{ volumeMl: total, color: mixed, opacity, kind: 'aq' }]
  return clean.map((layer) => ({ ...layer, color: mixOpticalHex(layer.color, mixed, k * 0.65), opacity: Math.min(0.9, (layer.opacity ?? 0.35) + 0.15 * k) }))
}

function mixOpticalHex(a: string, b: string, t: number): string {
  const pa = new T.Color(a)
  const pb = new T.Color(b)
  return '#' + pa.lerp(pb, clamp01(t)).getHexString()
}

export interface VesselMeshOverflow {
  active: boolean
  volumeMl: number
  planeY: number
  rimLowestY: number
  axisOffset: number
}

export interface VesselMeshOptions {
  key?: string
  profile?: Profile
  capMl?: number
  segments?: number
  glass?: boolean
  marks?: boolean
  tracker?: ResourceTracker
}

export interface VesselMeshHandle {
  root: T.Group
  tilt: T.Group
  profile: Profile
  capMl: number
  tracker: ResourceTracker
  update(state: VesselMeshState): VesselMeshOverflow
  setTilt(tiltX: number, tiltZ: number): VesselMeshOverflow
  dispose(): void
}

/** Build a world-horizontal surface centre local point (in tilt-group local coords). */
function axisPoint(profile: Profile, axisHeight: number): T.Vector3 {
  return new T.Vector3(profile.x ?? 0, axisHeight, 0)
}

export function createVesselMesh(opts: VesselMeshOptions): VesselMeshHandle {
  const profile = opts.profile ?? (opts.key ? vesselProfile(opts.key) : undefined)
  if (!profile) throw new Error('createVesselMesh requires a profile or known key')
  const key = opts.key ?? ''
  const capMl = opts.capMl ?? 100
  const tracker = opts.tracker ?? new ResourceTracker()
  const created: { kind: 'geometry' | 'material'; resource: Disposable }[] = []
  const ownGeometry = <T extends T.BufferGeometry>(g: T): T => {
    tracker.trackGeometry(g)
    created.push({ kind: 'geometry', resource: g })
    return g
  }
  const ownMaterial = <T extends T.Material>(m: T): T => {
    tracker.trackMaterial(m)
    created.push({ kind: 'material', resource: m })
    return m
  }
  const root = new T.Group()
  const tilt = new T.Group()
  root.add(tilt)
  const axis = new T.Group()
  axis.position.x = profile.x ?? 0
  tilt.add(axis)

  let glassMesh: T.Mesh | undefined
  if (opts.glass !== false) {
    const glassGeometry = ownGeometry(wallGeometry(profile))
    const glassMaterial = ownMaterial(
      new T.MeshPhysicalMaterial({
        color: 0xeaf9fc,
        roughness: 0.08,
        metalness: 0.04,
        clearcoat: 0.6,
        clearcoatRoughness: 0.12,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    )
    glassMesh = new T.Mesh(glassGeometry, glassMaterial)
    glassMesh.renderOrder = 1
    axis.add(glassMesh)
  }

  let markMesh: T.LineSegments | undefined
  if (opts.marks !== false && key) {
    const marks = volumeMarks(key, capMl)
    if (marks.length) {
      const markGeometry = ownGeometry(buildVolumeMarkGeometry(profile, marks))
      const markMaterial = ownMaterial(
        new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }),
      )
      markMesh = new T.LineSegments(markGeometry, markMaterial)
      markMesh.renderOrder = 4
      axis.add(markMesh)
    }
  }

  const liquidGeometry = ownGeometry(createLiquidGeometry(profile))
  const layers = Array.from({ length: 2 }, () => {
    const material = ownMaterial(createLiquidMaterial())
    const mesh = new T.Mesh(liquidGeometry, material)
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.renderOrder = 3
    axis.add(mesh)
    return { mesh, material }
  })
  const surface = createLiquidSurface()
  tracker.trackGeometry(surface.geometry)
  tracker.trackMaterial(surface.material)
  created.push({ kind: 'geometry', resource: surface.geometry })
  created.push({ kind: 'material', resource: surface.material })
  root.add(surface.mesh)

  let lastState: VesselMeshState = {}
  let lastOverflow: VesselMeshOverflow = {
    active: false,
    volumeMl: 0,
    planeY: 0,
    rimLowestY: 0,
    axisOffset: 0,
  }

  const update = (state: VesselMeshState): VesselMeshOverflow => {
    lastState = state
    const tiltInput: TiltInput = state.normalLocal
      ? { normalLocal: state.normalLocal }
      : { tiltX: state.tiltX ?? 0, tiltZ: state.tiltZ ?? 0 }
    const rawLayers: LiquidLayerInput[] =
      state.layers && state.layers.length
        ? state.layers
        : state.volumeMl && state.volumeMl > 1e-6
          ? [{ volumeMl: state.volumeMl, color: state.color ?? '#89c6e9', opacity: state.opacity }]
          : []
    const requestedLayers = blendEmulsion(rawLayers, state.emulsion ?? 0).slice(0, 2)
    root.updateMatrixWorld(true)
    let cumulative = 0
    let previousWorldY = -1e6
    let topCenter: T.Vector3 | undefined
    let topRadius = 0
    let topColor = '#89c6e9'
    let topOpacity = 0.35
    let overflow: VesselMeshOverflow = {
      active: false,
      volumeMl: 0,
      planeY: 0,
      rimLowestY: 0,
      axisOffset: 0,
    }
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i]
      const input = requestedLayers[i]
      if (!input) {
        layer.mesh.visible = false
        continue
      }
      cumulative += input.volumeMl
      const sol = solveHorizontalSurface(profile, cumulative, capMl, tiltInput, {
        table: opts.segments ? volumeTableForProfile(profile, opts.segments) : undefined,
      })
      const centerWorld = tilt.localToWorld(axisPoint(profile, sol.axisHeight))
      const worldY = centerWorld.y
      const lowerY = i === 0 ? -1e6 : previousWorldY
      layer.mesh.visible = true
      layer.mesh.renderOrder = 3 + i
      updateLiquidMaterial(layer.material, {
        color: input.color,
        opacity: input.opacity ?? 0.35,
        planeWorldY: worldY,
        lowerWorldY: lowerY,
        meniscus: sol.surfaceRadius * 0.12,
        time: state.time,
      })
      previousWorldY = worldY
      if (i === requestedLayers.length - 1) {
        topCenter = centerWorld
        topRadius = sol.surfaceRadius
        topColor = input.color
        topOpacity = input.opacity ?? 0.35
        const squish = 1 / Math.max(0.65, sol.normalLocal[1])
        const localCenter = root.worldToLocal(centerWorld.clone())
        updateLiquidSurface(surface, {
          center: localCenter,
          radius: topRadius * squish,
          color: topColor,
          opacity: topOpacity,
          time: state.time,
        })
      }
      if (sol.overflowing || sol.overflowMl > 0) {
        overflow = {
          active: sol.overflowing,
          volumeMl: sol.overflowMl,
          planeY: sol.planeY,
          rimLowestY: sol.rimLowestY,
          axisOffset: sol.axisOffset,
        }
      }
    }
    for (let i = requestedLayers.length; i < layers.length; i++) layers[i].mesh.visible = false
    if (!requestedLayers.length) surface.mesh.visible = false
    void topCenter
    lastOverflow = overflow
    return overflow
  }

  return {
    root,
    tilt,
    profile,
    capMl,
    tracker,
    update,
    setTilt(tiltX: number, tiltZ: number) {
      return update({ ...lastState, tiltX, tiltZ, normalLocal: undefined })
    },
    dispose() {
      root.removeFromParent()
      for (const item of created) {
        if (item.kind === 'geometry') tracker.releaseGeometry(item.resource)
        else tracker.releaseMaterial(item.resource)
      }
      created.length = 0
      void glassMesh
      void markMesh
      void lastOverflow
    },
  }
}

/** Build line-segment geometry for real volume graduations etched on the OUTER glass wall. */
export function buildVolumeMarkGeometry(
  profile: Profile,
  marks: readonly VolumeMark[],
  opts: { darkTheme?: boolean } = {},
): T.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const dark = opts.darkTheme ?? false
  const majorColor: [number, number, number] = dark ? [0.92, 0.97, 1] : [0.16, 0.25, 0.36]
  const minorColor: [number, number, number] = dark ? [0.68, 0.80, 0.90] : [0.32, 0.43, 0.56]
  const single = marks.length === 1
  for (const mark of marks) {
    const r = Math.max(0.5, outerRadius(profile, mark.y) + 0.35)
    const color = mark.major ? majorColor : minorColor
    const y = mark.y
    if (single) {
      // Calibration ring (volumetric flask / pipette) wraps the full neck.
      const segments = 48
      for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * Math.PI * 2
        const a1 = ((i + 1) / segments) * Math.PI * 2
        positions.push(Math.cos(a0) * r, y, Math.sin(a0) * r)
        positions.push(Math.cos(a1) * r, y, Math.sin(a1) * r)
        colors.push(...color, ...color)
      }
      positions.push(-r * 0.22, y, r * 1.04, r * 0.22, y, r * 1.04)
      colors.push(...color, ...color)
      continue
    }
    // Graduated vessels: curved tick marks on the front (+Z) outer wall.
    const half = mark.major ? 0.19 : 0.1
    const steps = mark.major ? 6 : 3
    for (let i = 0; i < steps; i++) {
      const a0 = -half + (i / steps) * half * 2
      const a1 = -half + ((i + 1) / steps) * half * 2
      positions.push(Math.sin(a0) * r, y, Math.cos(a0) * r)
      positions.push(Math.sin(a1) * r, y, Math.cos(a1) * r)
      colors.push(...color, ...color)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return geometry
}

/** Build a curved decal strip wrapping the front outer wall from yMin..yMax for numeric labels or reagent labels. */
export function buildCurvedLabelGeometry(
  profile: Profile,
  yMin: number,
  yMax: number,
  arcRadians = 0.9,
  offset = 0.55,
  ySegments = 14,
  xSegments = 12,
): T.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (let iy = 0; iy <= ySegments; iy++) {
    const v = iy / ySegments
    const y = yMin + v * (yMax - yMin)
    const r = Math.max(1, outerRadius(profile, y) + offset)
    for (let ix = 0; ix <= xSegments; ix++) {
      const u = ix / xSegments
      const angle = (u - 0.5) * arcRadians
      positions.push(Math.sin(angle) * r, y, Math.cos(angle) * r)
      uvs.push(u, v)
    }
  }
  const stride = xSegments + 1
  for (let iy = 0; iy < ySegments; iy++) {
    for (let ix = 0; ix < xSegments; ix++) {
      const a = iy * stride + ix
      const b = a + stride
      indices.push(a, a + 1, b + 1, a, b + 1, b)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** Create a crisp etched numeric graduation CanvasTexture for a graduated vessel (returns null without DOM). */
export function createGraduationLabelTexture(
  key: string,
  capMl: number,
  marks: readonly VolumeMark[],
  yMin: number,
  yMax: number,
  darkTheme = false,
): T.CanvasTexture | null {
  if (typeof document === 'undefined' || !marks.length || yMax <= yMin) return null
  const width = 256
  const height = 512
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.clearRect(0, 0, width, height)
  const ink = darkTheme ? 'rgba(235, 246, 255, 0.92)' : 'rgba(24, 42, 64, 0.88)'
  const minorInk = darkTheme ? 'rgba(205, 226, 242, 0.65)' : 'rgba(42, 62, 86, 0.60)'
  ctx.lineCap = 'round'
  const isNarrow = key === 'buret' || key === 'rubberBuret' || key === 'pipette' || key === 'syringe'
  const fontSize = isNarrow ? 26 : 24
  ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  const topMark = marks.reduce((best, m) => (m.y > best.y ? m : best), marks[0])
  for (const mark of marks) {
    const t = (mark.y - yMin) / (yMax - yMin)
    const py = Math.round((1 - t) * (height - 28) + 14)
    ctx.strokeStyle = mark.major ? ink : minorInk
    ctx.lineWidth = mark.major ? 3.2 : 1.8
    const tickStart = isNarrow ? width * 0.14 : width * 0.24
    const tickEnd = mark.major ? (isNarrow ? width * 0.44 : width * 0.48) : (isNarrow ? width * 0.30 : width * 0.38)
    ctx.beginPath()
    ctx.moveTo(tickStart, py)
    ctx.lineTo(tickEnd, py)
    ctx.stroke()
    if (mark.major && mark.label) {
      ctx.fillStyle = ink
      const showUnit = marks.length === 1 || (!isNarrow && mark === topMark && !mark.label.includes('mL'))
      const text = showUnit ? `${mark.label} mL` : mark.label
      ctx.fillText(text, tickEnd + 8, py)
    }
  }
  if (isNarrow && marks.length > 1) {
    ctx.fillStyle = ink
    ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(`${Math.round(capMl)} mL`, width * 0.5, 16)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}
