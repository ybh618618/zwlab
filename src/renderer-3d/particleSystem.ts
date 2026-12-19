import * as T from 'three'
import { makeShardLayer, type ShatterPose, type ShardView } from './shards'
import { ResourceTracker } from './resources'
import { clamp01, hexToRgb, rgbToHex, linearToSrgb, srgbToLinear } from './optical'

export const MAX_PARTICLES = 4000

export type EmitterKind =
  | 'bubble'
  | 'boil'
  | 'flame'
  | 'mist'
  | 'smoke'
  | 'vapor'
  | 'stream'
  | 'droplet'
  | 'splash'
  | 'shard'
  | 'shockwave'
  | 'spark'
  | 'ember'

export const KIND_PRIORITY: Record<EmitterKind, number> = {
  shard: 95,
  shockwave: 92,
  splash: 88,
  stream: 82,
  droplet: 80,
  flame: 74,
  spark: 68,
  ember: 66,
  boil: 64,
  bubble: 56,
  smoke: 50,
  vapor: 46,
  mist: 36,
}

export const FLAME_COLORS: Record<string, { color: string; label: string }> = {
  Li: { color: '#d92b4b', label: '紫红' },
  Na: { color: '#f5c518', label: '黄' },
  K: { color: '#9b59d0', label: '浅紫' },
  Ca: { color: '#e07a2f', label: '砖红' },
  Sr: { color: '#e0132b', label: '洋红' },
  Ba: { color: '#b6d43a', label: '黄绿' },
  Cu: { color: '#2fbf71', label: '绿' },
  Rb: { color: '#b03ab5', label: '紫红' },
  Cs: { color: '#6f7fe8', label: '蓝紫' },
  Fe: { color: '#e8c84a', label: '金黄' },
  Mn: { color: '#9fd14a', label: '黄绿' },
  Zn: { color: '#bfe0f0', label: '蓝白' },
  Pb: { color: '#8fa3d8', label: '蓝白' },
}

const FLAME_ELEMENTS = Object.keys(FLAME_COLORS).sort((a, b) => b.length - a.length)

export function flameElementOf(speciesId: string): string | undefined {
  const raw = speciesId.split(':')[0]
  for (const element of FLAME_ELEMENTS) {
    if (raw === element || raw.startsWith(element)) return element
  }
  for (const element of FLAME_ELEMENTS) {
    if (raw.includes(element)) return element
  }
  return undefined
}

/** Cobalt blue glass transmission matrix (absorbs yellow ~570-600nm). */
const COBALT_MATRIX: [number, number, number][] = [
  [0.38, 0.14, 0.06],
  [0.06, 0.16, 0.1],
  [0.04, 0.12, 1.0],
]

export function cobaltGlassFilter(hex: string): string {
  const c = hexToRgb(hex).map(srgbToLinear) as [number, number, number]
  const out = COBALT_MATRIX.map((row) => linearToSrgb(row[0] * c[0] + row[1] * c[1] + row[2] * c[2]))
  return rgbToHex([out[0], out[1], out[2]])
}

export function flameColorFor(speciesId: string, opts: { cobaltGlass?: boolean; fallback?: string } = {}): string {
  const element = flameElementOf(speciesId)
  const base = element ? FLAME_COLORS[element].color : (opts.fallback ?? '#ffb347')
  return opts.cobaltGlass ? cobaltGlassFilter(base) : base
}

export function flameLabelFor(speciesId: string): string {
  const element = flameElementOf(speciesId)
  return element ? FLAME_COLORS[element].label : '未知'
}

export interface EmitterRequest {
  id: string
  vesselId: number | string
  kind: EmitterKind
  count: number
  /** Vessel-level priority; higher is served first. */
  priority?: number
  origin?: [number, number, number]
  target?: [number, number, number]
  color?: string
  element?: string
  spread?: number
  speed?: number
  size?: number
  seed?: number
  fumeHood?: boolean
}

export interface AllocationEntry {
  id: string
  vesselId: number | string
  kind: EmitterKind
  requested: number
  granted: number
  start: number
}

export interface AllocationPlan {
  entries: AllocationEntry[]
  total: number
  dropped: number
  capacity: number
}

/**
 * Priority-budgeted particle allocation. Requests are grouped by vessel, vessels
 * are served by descending priority, and within a vessel by emitter kind weight.
 */
export function allocateParticles(
  requests: readonly EmitterRequest[],
  capacity = MAX_PARTICLES,
): AllocationPlan {
  const cap = Math.max(0, Math.floor(capacity))
  const valid = requests
    .map((request, index) => ({
      request,
      index,
      requested: Math.max(0, Math.floor(Number.isFinite(request.count) ? request.count : 0)),
    }))
    .filter((entry) => entry.requested > 0)
  let requestedTotal = 0
  for (const entry of valid) requestedTotal += entry.requested
  const vesselRank = new Map<string, { priority: number; first: number }>()
  for (const entry of valid) {
    const key = String(entry.request.vesselId)
    const priority = entry.request.priority ?? 0
    const existing = vesselRank.get(key)
    if (!existing) vesselRank.set(key, { priority, first: entry.index })
    else {
      existing.priority = Math.max(existing.priority, priority)
      existing.first = Math.min(existing.first, entry.index)
    }
  }
  const sorted = [...valid].sort((a, b) => {
    const va = vesselRank.get(String(a.request.vesselId))!
    const vb = vesselRank.get(String(b.request.vesselId))!
    if (vb.priority !== va.priority) return vb.priority - va.priority
    if (va.first !== vb.first) return va.first - vb.first
    const ka = KIND_PRIORITY[a.request.kind] ?? 0
    const kb = KIND_PRIORITY[b.request.kind] ?? 0
    if (kb !== ka) return kb - ka
    return a.index - b.index
  })
  let remaining = cap
  const entries: AllocationEntry[] = []
  let start = 0
  let grantedTotal = 0
  for (const entry of sorted) {
    if (remaining <= 0) break
    const granted = Math.min(entry.requested, remaining)
    entries.push({
      id: entry.request.id,
      vesselId: entry.request.vesselId,
      kind: entry.request.kind,
      requested: entry.requested,
      granted,
      start,
    })
    start += granted
    grantedTotal += granted
    remaining -= granted
  }
  return {
    entries,
    total: grantedTotal,
    dropped: Math.max(0, requestedTotal - grantedTotal),
    capacity: cap,
  }
}

export class ParticlePool {
  constructor(readonly capacity = MAX_PARTICLES) {}
  allocate(requests: readonly EmitterRequest[]): AllocationPlan {
    return allocateParticles(requests, this.capacity)
  }
}

/** Quadratic pour arc between source and receiving vessel. */
export function pourStreamPoint(
  from: [number, number, number],
  to: [number, number, number],
  t: number,
  arc = 18,
): [number, number, number] {
  const k = clamp01(t)
  const cx = (from[0] + to[0]) / 2
  const cy = Math.max(from[1], to[1]) + arc
  const cz = (from[2] + to[2]) / 2
  const a = (1 - k) * (1 - k)
  const b = 2 * (1 - k) * k
  const c = k * k
  return [a * from[0] + b * cx + c * to[0], a * from[1] + b * cy + c * to[1], a * from[2] + b * cz + c * to[2]]
}

/** Reverse stream for suck-back (liquid drawn from receiver back into source). */
export function suckBackRequest(
  id: string,
  vesselId: number | string,
  from: [number, number, number],
  to: [number, number, number],
  opts: { count?: number; color?: string; priority?: number } = {},
): EmitterRequest {
  return {
    id,
    vesselId,
    kind: 'stream',
    count: opts.count ?? 26,
    priority: opts.priority ?? 0,
    origin: from,
    target: to,
    color: opts.color ?? '#bfe8ff',
    spread: 6,
    speed: 0.8,
  }
}

/** Overflow stream emitted from a tilted vessel rim. */
export function overflowStreamRequest(
  id: string,
  vesselId: number | string,
  rim: [number, number, number],
  target: [number, number, number],
  opts: { count?: number; color?: string; priority?: number } = {},
): EmitterRequest {
  return {
    id,
    vesselId,
    kind: 'stream',
    count: opts.count ?? 24,
    priority: opts.priority ?? 2,
    origin: rim,
    target,
    color: opts.color ?? '#bfe8ff',
    spread: 4,
    speed: 1,
  }
}

/** Fume hood draws mist/vapour sideways rather than straight up. */
export const FUME_HOOD_BIAS: [number, number, number] = [-52, 22, -28]
export function applyFumeHoodBias(
  velocity: [number, number, number],
  enabled: boolean,
  strength = 1,
): [number, number, number] {
  if (!enabled) return velocity
  return [
    velocity[0] + FUME_HOOD_BIAS[0] * strength,
    velocity[1] + FUME_HOOD_BIAS[1] * strength,
    velocity[2] + FUME_HOOD_BIAS[2] * strength,
  ]
}

const PARTICLE_VERTEX = [
  'uniform float uTime;',
  'uniform float uSizeScale;',
  'attribute vec3 aVelocity;',
  'attribute vec3 aAccel;',
  'attribute vec3 aColor;',
  'attribute vec4 aData;', // birth, life, size, drag
  'attribute vec2 aMeta;', // kind (0 normal, 1 flame), opacity
  'varying vec3 vColor;',
  'varying float vAlpha;',
  'varying vec2 vMeta;',
  'void main() {',
  '  float age = uTime - aData.x;',
  '  float life = aData.y;',
  '  if (life <= 0.0 || age < 0.0 || age > life) {',
  '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
  '    gl_PointSize = 0.0;',
  '    vAlpha = 0.0;',
  '    vColor = vec3(0.0);',
  '    vMeta = vec2(0.0);',
  '    return;',
  '  }',
  '  float drag = aData.w;',
  '  vec3 travel;',
  '  if (drag > 0.0001) travel = aVelocity * ((1.0 - exp(-drag * age)) / drag);',
  '  else travel = aVelocity * age;',
  '  vec3 p = position + travel + 0.5 * aAccel * age * age;',
  '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
  '  gl_Position = projectionMatrix * mv;',
  '  float k = age / life;',
  '  vAlpha = (1.0 - k) * smoothstep(0.0, 0.06, k);',
  '  vColor = aColor;',
  '  vMeta = aMeta;',
  '  gl_PointSize = aData.z * uSizeScale * (950.0 / max(420.0, -mv.z));',
  '}',
].join('\n')

const PARTICLE_FRAGMENT = [
  'uniform float uCobaltGlass;',
  'varying vec3 vColor;',
  'varying float vAlpha;',
  'varying vec2 vMeta;',
  'void main() {',
  '  vec2 c = gl_PointCoord - 0.5;',
  '  float d = length(c);',
  '  if (d > 0.5) discard;',
  '  float soft = smoothstep(0.5, 0.1, d);',
  '  vec3 col = vColor;',
  '  if (uCobaltGlass > 0.5 && vMeta.x > 0.5) {',
  '    col = vec3(col.r * 0.38 + col.g * 0.14 + col.b * 0.06, col.r * 0.06 + col.g * 0.16 + col.b * 0.10, col.r * 0.04 + col.g * 0.12 + col.b * 1.0);',
  '  }',
  '  gl_FragColor = vec4(col, clamp(vAlpha * vMeta.y * soft, 0.0, 0.95));',
  '  #include <colorspace_fragment>',
  '}',
].join('\n')

export interface ParticleFrameOptions {
  dt?: number
  time?: number
  now?: number
  cobaltGlass?: boolean
  fumeHood?: boolean
}

export interface ParticleSystemOptions {
  capacity?: number
  tracker?: ResourceTracker
}

export interface ParticleSystemStats {
  capacity: number
  active: number
  requested: number
  granted: number
  dropped: number
  cobaltGlass: boolean
  shardLayers: number
  tracked: { geometries: number; materials: number }
  disposed: { geometries: number; materials: number }
}

export interface ParticleSystemHandle {
  points: T.Points
  shockwaveGroup: T.Group
  update(emitters: readonly EmitterRequest[], opts?: ParticleFrameOptions): AllocationPlan
  setCobaltGlass(on: boolean): void
  spawnShardBurst(pose: ShatterPose, view: ShardView): void
  dispose(): void
  stats(): ParticleSystemStats
}

function randomOf(seed: number): () => number {
  let state = seed >>> 0 || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function hashText(text: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}

export function createParticleSystem(opts: ParticleSystemOptions = {}): ParticleSystemHandle {
  const capacity = Math.max(1, Math.min(MAX_PARTICLES, Math.floor(opts.capacity ?? MAX_PARTICLES)))
  const tracker = opts.tracker ?? new ResourceTracker()
  const positions = new Float32Array(capacity * 3)
  const velocities = new Float32Array(capacity * 3)
  const accels = new Float32Array(capacity * 3)
  const colors = new Float32Array(capacity * 3)
  const data = new Float32Array(capacity * 4)
  const meta = new Float32Array(capacity * 2)
  const geometry = tracker.trackGeometry(new T.BufferGeometry())
  const posAttr = new T.BufferAttribute(positions, 3)
  posAttr.setUsage(T.DynamicDrawUsage)
  const velAttr = new T.BufferAttribute(velocities, 3)
  velAttr.setUsage(T.DynamicDrawUsage)
  const accAttr = new T.BufferAttribute(accels, 3)
  accAttr.setUsage(T.DynamicDrawUsage)
  const colAttr = new T.BufferAttribute(colors, 3)
  colAttr.setUsage(T.DynamicDrawUsage)
  const dataAttr = new T.BufferAttribute(data, 4)
  dataAttr.setUsage(T.DynamicDrawUsage)
  const metaAttr = new T.BufferAttribute(meta, 2)
  metaAttr.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', posAttr)
  geometry.setAttribute('aVelocity', velAttr)
  geometry.setAttribute('aAccel', accAttr)
  geometry.setAttribute('aColor', colAttr)
  geometry.setAttribute('aData', dataAttr)
  geometry.setAttribute('aMeta', metaAttr)
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 100, 0), 5000)
  const material = tracker.trackMaterial(
    new T.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSizeScale: { value: 1.25 },
        uCobaltGlass: { value: 0 },
      },
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: T.NormalBlending,
    }),
  )
  const points = new T.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 6
  let cursor = 0
  let time = 0
  let cobaltGlass = false
  let lastPlan: AllocationPlan = { entries: [], total: 0, dropped: 0, capacity }
  let lastRequested = 0
  const shardLayers: {
    layer: ReturnType<typeof makeShardLayer>
    view: ShardView
    pose: ShatterPose
  }[] = []
  const shockwaveGroup = new T.Group()
  shockwaveGroup.name = 'shockwaves'
  const ringGeometry = tracker.trackGeometry(new T.RingGeometry(0.84, 1, 48))
  const shockwaves: { mesh: T.Mesh; material: T.MeshBasicMaterial; start: number; duration: number }[] = []

  const writeParticle = (index: number, p: {
    origin: [number, number, number]
    velocity: [number, number, number]
    accel: [number, number, number]
    color: [number, number, number]
    birth: number
    life: number
    size: number
    drag: number
    kind: number
    alpha: number
  }) => {
    const i3 = index * 3
    positions[i3] = p.origin[0]
    positions[i3 + 1] = p.origin[1]
    positions[i3 + 2] = p.origin[2]
    velocities[i3] = p.velocity[0]
    velocities[i3 + 1] = p.velocity[1]
    velocities[i3 + 2] = p.velocity[2]
    accels[i3] = p.accel[0]
    accels[i3 + 1] = p.accel[1]
    accels[i3 + 2] = p.accel[2]
    colors[i3] = p.color[0]
    colors[i3 + 1] = p.color[1]
    colors[i3 + 2] = p.color[2]
    const i4 = index * 4
    data[i4] = p.birth
    data[i4 + 1] = p.life
    data[i4 + 2] = p.size
    data[i4 + 3] = p.drag
    const i2 = index * 2
    meta[i2] = p.kind
    meta[i2 + 1] = p.alpha
  }

  const colorVec = (hex: string): [number, number, number] => {
    const c = new T.Color(hex)
    return [c.r, c.g, c.b]
  }

  const spawnEmitter = (
    entry: AllocationEntry,
    request: EmitterRequest,
    frameTime: number,
    nowMs: number,
  ) => {
    const random = randomOf(hashText(entry.id) ^ Math.floor(frameTime * 1000) ^ entry.start)
    const origin = request.origin ?? [0, 60, 0]
    const target = request.target ?? [origin[0] - (request.vesselId ? 40 : -40), 20, origin[2] + 10]
    const spread = request.spread ?? 18
    const speed = request.speed ?? 1
    const baseSize = request.size ?? 8
    const kind = request.kind
    for (let n = 0; n < entry.granted; n++) {
      const slot = cursor % capacity
      cursor = (cursor + 1) % capacity
      let life = 0.8
      let velocity: [number, number, number] = [0, 30, 0]
      let accel: [number, number, number] = [0, 0, 0]
      let position: [number, number, number] = [origin[0], origin[1], origin[2]]
      let color = request.color ?? '#bfe8ff'
      let size = baseSize
      let drag = 0
      let kindCode = 0
      let alpha = 0.8
      if (kind === 'bubble' || kind === 'boil') {
        const r = Math.sqrt(random()) * spread
        const a = random() * Math.PI * 2
        position = [origin[0] + Math.cos(a) * r, origin[1] + random() * 6, origin[2] + Math.sin(a) * r]
        life = kind === 'boil' ? 0.45 + random() * 0.45 : 0.65 + random() * 0.9
        velocity = [(random() - 0.5) * 5, (kind === 'boil' ? 55 : 34) * speed * (0.7 + random() * 0.6), (random() - 0.5) * 5]
        accel = [0, kind === 'boil' ? 30 : 14, 0]
        color = request.color ?? '#d6f2ff'
        size = baseSize * (kind === 'boil' ? 1.1 : 1) * (0.6 + random() * 0.8)
        alpha = 0.72
      } else if (kind === 'flame' || kind === 'spark') {
        const r = Math.sqrt(random()) * spread * (kind === 'spark' ? 1.6 : 0.7)
        const a = random() * Math.PI * 2
        position = [origin[0] + Math.cos(a) * r, origin[1] + random() * 3, origin[2] + Math.sin(a) * r]
        const elementColor = request.element ? flameColorFor(request.element, { cobaltGlass: false }) : undefined
        color = request.color ?? elementColor ?? flameColorFor('Na')
        if (!request.color && !request.element) color = '#ffb347'
        const base = colorVec(color)
        const heat = 0.82 + random() * 0.35
        color = rgbToHex([Math.min(1, base[0] * heat + 0.08), Math.min(1, base[1] * heat + 0.04), Math.min(1, base[2] * heat)])
        life = 0.26 + random() * (kind === 'spark' ? 0.5 : 0.34)
        velocity = [(random() - 0.5) * spread * 0.8, (kind === 'spark' ? 70 : 58) * speed * (0.65 + random() * 0.6), (random() - 0.5) * spread * 0.8]
        accel = [0, 22, 0]
        size = baseSize * (kind === 'spark' ? 0.55 : 1) * (0.55 + random() * 0.8)
        kindCode = 1
        alpha = kind === 'spark' ? 0.95 : 0.8
      } else if (kind === 'ember') {
        const r = Math.sqrt(random()) * spread * 0.45
        const a = random() * Math.PI * 2
        position = [origin[0] + Math.cos(a) * r, origin[1] + random() * 2, origin[2] + Math.sin(a) * r]
        color = request.color ?? (random() > 0.35 ? '#ff6a1a' : '#ffcf56')
        life = 0.28 + random() * 0.35
        velocity = [(random() - 0.5) * 14, 18 + random() * 28, (random() - 0.5) * 14]
        accel = [0, 8, 0]
        size = baseSize * (0.45 + random() * 0.5)
        kindCode = 1
        alpha = 0.96
      } else if (kind === 'mist' || kind === 'vapor' || kind === 'smoke') {
        const r = Math.sqrt(random()) * spread * (kind === 'smoke' ? 0.55 : 0.6)
        const a = random() * Math.PI * 2
        position = [origin[0] + Math.cos(a) * r, origin[1] + random() * 10, origin[2] + Math.sin(a) * r]
        life = kind === 'smoke' ? 2.1 + random() * 1.8 : kind === 'mist' ? 1.6 + random() * 1.6 : 1.1 + random() * 1.1
        velocity = applyFumeHoodBias(
          [(random() - 0.5) * (kind === 'smoke' ? 16 : 12), (kind === 'smoke' ? 22 : 16) * speed * (0.5 + random() * 0.7), (random() - 0.5) * 12],
          !!request.fumeHood,
          kind === 'mist' ? 1 : kind === 'smoke' ? 0.85 : 0.7,
        )
        accel = [-6, kind === 'smoke' ? 6 : 2, -3]
        color = request.color ?? (kind === 'smoke' ? '#f0f2f5' : kind === 'mist' ? '#ffffff' : '#f4fbff')
        size = baseSize * (kind === 'smoke' ? 2.4 + random() * 1.6 : 1.8 + random() * 1.4)
        drag = kind === 'smoke' ? 0.38 : 0.5
        alpha = kind === 'smoke' ? 0.68 : kind === 'mist' ? 0.42 : 0.5
      } else if (kind === 'stream' || kind === 'droplet') {
        const t = random()
        const p = pourStreamPoint(origin, target, t, kind === 'stream' ? 22 : 14)
        position = p
        const toward: [number, number, number] = [target[0] - origin[0], target[1] - origin[1], target[2] - origin[2]]
        life = kind === 'stream' ? 0.35 + random() * 0.25 : 0.5 + random() * 0.4
        velocity = [toward[0] * (kind === 'stream' ? 1.2 : 0.7), (kind === 'stream' ? -25 : -10) + random() * 8, toward[2] * (kind === 'stream' ? 1.2 : 0.7)]
        accel = [0, -120, 0]
        color = request.color ?? '#8fd0ef'
        size = baseSize * (kind === 'stream' ? 0.75 : 0.9) * (0.7 + random() * 0.5)
        alpha = 0.82
      } else if (kind === 'splash') {
        const a = random() * Math.PI * 2
        const r = random() * spread * 0.4
        position = [origin[0] + Math.cos(a) * r, origin[1] + random() * 4, origin[2] + Math.sin(a) * r]
        const out = 25 + random() * 45
        life = 0.4 + random() * 0.45
        velocity = [Math.cos(a) * out, 45 + random() * 45, Math.sin(a) * out]
        accel = [0, -170, 0]
        color = request.color ?? '#bfe8ff'
        size = baseSize * (0.55 + random() * 0.6)
        alpha = 0.85
      } else if (kind === 'shard') {
        const a = random() * Math.PI * 2
        const out = 22 + random() * 42
        position = [origin[0] + (random() - 0.5) * spread * 0.5, origin[1] + random() * spread * 0.5, origin[2]]
        life = 0.55 + random() * 0.55
        velocity = [Math.cos(a) * out, 35 + random() * 50, Math.sin(a) * out * 0.6]
        accel = [0, -210, 0]
        color = request.color ?? '#c8eef8'
        size = baseSize * (0.45 + random() * 0.55)
        alpha = 0.9
      } else if (kind === 'shockwave') {
        const a = (n / Math.max(1, entry.granted)) * Math.PI * 2
        position = [origin[0] + Math.cos(a) * 4, origin[1], origin[2] + Math.sin(a) * 4]
        const out = 90 * speed
        life = 0.35 + random() * 0.15
        velocity = [Math.cos(a) * out, 6 * random(), Math.sin(a) * out]
        accel = [0, 0, 0]
        color = request.color ?? '#e6f6ff'
        size = baseSize * 1.2
        drag = 2.4
        alpha = 0.6
      }
      writeParticle(slot, {
        origin: position,
        velocity,
        accel,
        color: colorVec(color),
        birth: frameTime,
        life,
        size,
        drag,
        kind: kindCode,
        alpha,
      })
    }
    if (kind === 'shockwave') {
      const waveMaterial = tracker.trackMaterial(
        new T.MeshBasicMaterial({
          color: request.color ?? 0xe8f6ff,
          transparent: true,
          opacity: 0.62,
          side: T.DoubleSide,
          depthWrite: false,
        }),
      )
      const mesh = new T.Mesh(ringGeometry, waveMaterial)
      mesh.position.set(origin[0], origin[1], origin[2])
      mesh.rotation.x = -Math.PI * 0.15
      mesh.renderOrder = 7
      shockwaveGroup.add(mesh)
      shockwaves.push({ mesh, material: waveMaterial, start: nowMs, duration: 0.55 })
    }
  }

  const update = (emitters: readonly EmitterRequest[], frameOpts: ParticleFrameOptions = {}): AllocationPlan => {
    const dt = frameOpts.dt ?? 1 / 60
    time = frameOpts.time ?? time + dt
    if (frameOpts.cobaltGlass !== undefined) cobaltGlass = frameOpts.cobaltGlass
    material.uniforms.uTime.value = time
    material.uniforms.uCobaltGlass.value = cobaltGlass ? 1 : 0
    const fumeHood = frameOpts.fumeHood ?? false
    const requests = emitters.map((e) =>
      e.fumeHood === undefined && (e.kind === 'mist' || e.kind === 'vapor' || e.kind === 'smoke')
        ? { ...e, fumeHood }
        : e,
    )
    const plan = allocateParticles(requests, capacity)
    lastPlan = plan
    lastRequested = plan.total + plan.dropped
    const now = frameOpts.now ?? (typeof performance !== 'undefined' ? performance.now() : time * 1000)
    for (const entry of plan.entries) {
      const request = requests.find((r) => r.id === entry.id)
      if (request) spawnEmitter(entry, request, time, now)
    }
    posAttr.needsUpdate = true
    velAttr.needsUpdate = true
    accAttr.needsUpdate = true
    colAttr.needsUpdate = true
    dataAttr.needsUpdate = true
    metaAttr.needsUpdate = true
    for (const [i, wave] of [...shockwaves.entries()].reverse()) {
      const k = (now - wave.start) / (wave.duration * 1000)
      if (k >= 1) {
        wave.mesh.removeFromParent()
        tracker.releaseMaterial(wave.material)
        shockwaves.splice(i, 1)
        continue
      }
      const radius = 10 + k * 110
      wave.mesh.scale.set(radius, radius, radius)
      wave.material.opacity = 0.62 * (1 - k)
    }
    for (const [i, layer] of [...shardLayers.entries()].reverse()) {
      const result = layer.layer.step(now, layer.view)
      if (!result.active && !result.pending) {
        layer.layer.dispose()
        shardLayers.splice(i, 1)
      }
    }
    return plan
  }

  const countActive = () => {
    let active = 0
    for (let i = 0; i < capacity; i++) {
      const birth = data[i * 4]
      const life = data[i * 4 + 1]
      if (life > 0 && time >= birth && time <= birth + life) active++
    }
    return active
  }

  return {
    points,
    shockwaveGroup,
    update,
    setCobaltGlass(on: boolean) {
      cobaltGlass = on
      material.uniforms.uCobaltGlass.value = on ? 1 : 0
    },
    spawnShardBurst(pose: ShatterPose, view: ShardView) {
      const parent = points.parent
      if (!parent) return
      const layer = makeShardLayer(parent as T.Scene, pose)
      shardLayers.push({ layer, view, pose })
    },
    dispose() {
      points.removeFromParent()
      shockwaveGroup.removeFromParent()
      for (const wave of shockwaves) {
        wave.mesh.removeFromParent()
        tracker.releaseMaterial(wave.material)
      }
      shockwaves.length = 0
      for (const layer of shardLayers) layer.layer.dispose()
      shardLayers.length = 0
      tracker.releaseGeometry(geometry)
      tracker.releaseGeometry(ringGeometry)
      tracker.releaseMaterial(material)
    },
    stats(): ParticleSystemStats {
      return {
        capacity,
        active: countActive(),
        requested: lastRequested,
        granted: lastPlan.total,
        dropped: lastPlan.dropped,
        cobaltGlass,
        shardLayers: shardLayers.length,
        tracked: { geometries: tracker.counts().geometries, materials: tracker.counts().materials },
        disposed: { geometries: tracker.disposed().geometries, materials: tracker.disposed().materials },
      }
    },
  }
}
