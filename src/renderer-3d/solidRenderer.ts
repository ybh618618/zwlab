import * as T from 'three'
import { ResourceTracker } from './resources'

export type SolidMorphology =
  | 'powder'
  | 'crystal'
  | 'floc'
  | 'granule'
  | 'strip'
  | 'foil'
  | 'block'
  | 'coating'

export const SOLID_MORPHOLOGIES: SolidMorphology[] = [
  'powder',
  'crystal',
  'floc',
  'granule',
  'strip',
  'foil',
  'block',
  'coating',
]

export const SOLID_MORPHOLOGY_CAPS: Record<SolidMorphology, number> = {
  powder: 96,
  crystal: 32,
  floc: 96,
  granule: 64,
  strip: 12,
  foil: 8,
  block: 8,
  coating: 4,
}

export const SOLID_COLORS: Record<string, string> = {
  Cu: '#b87333',
  Fe: '#7f8790',
  'Fe:piece': '#7f8790',
  Ag: '#d8dde2',
  Au: '#d4af37',
  Mg: '#c8ccd2',
  Al: '#c5cbd1',
  Zn: '#9aa5ad',
  C: '#33363a',
  S: '#e6d24c',
  P: '#c98a3c',
  Na: '#d5d8de',
  K: '#c9ccd2',
  Ca: '#c8cdd2',
  CuO: '#22252a',
  Cu2O: '#b84a2b',
  MnO2: '#2f3237',
  CuOH2: '#3aa6c9',
  AgCl: '#f2f3f5',
  BaSO4: '#f1f2f4',
  CaCO3: '#ecebe4',
  I2: '#5b2a86',
  NaCl: '#f4f6f8',
  KMnO4: '#5b2a86',
}

const MORPHOLOGY_COLORS: Record<SolidMorphology, string> = {
  powder: '#e9ecf0',
  crystal: '#cfe6f2',
  floc: '#f0f1e8',
  granule: '#dfe3e6',
  strip: '#b9c0c6',
  foil: '#c9cfd4',
  block: '#b6bcc2',
  coating: '#c98a54',
}

export interface SolidInput {
  speciesId: string
  mmol: number
  morphology?: SolidMorphology
  color?: string
  settlingProgress?: number
  coatingOn?: string
  surfaceAreaFactor?: number
}

export interface SolidPlanOptions {
  /** Footprint radius (vessel inner radius units). */
  radius?: number
  /** Pile height per layer. */
  layerHeight?: number
  /** Liquid column height above vessel floor for suspended precipitates. */
  liquidHeight?: number
  /** Default settling progress (0 = suspended, 1 = fully settled on floor). */
  settlingProgress?: number
  maxPerMorphology?: Partial<Record<SolidMorphology, number>>
  maxTotal?: number
  scales?: Record<string, number>
}

export interface SolidInstance {
  morphology: SolidMorphology
  speciesId: string
  color: string
  position: [number, number, number]
  rotation: [number, number, number]
  scale: number
}

export interface SolidGroupPlan {
  morphology: SolidMorphology
  count: number
  instances: SolidInstance[]
}

export interface SolidPlan {
  groups: SolidGroupPlan[]
  instances: SolidInstance[]
  total: number
  /** Net estimate of settled solid volume factor for tests/UI. */
  speciesCount: Record<string, number>
}

export function hashString(text: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export function solidColor(speciesId: string, explicit?: string, morphology?: SolidMorphology): string {
  if (explicit) return explicit
  if (SOLID_COLORS[speciesId]) return SOLID_COLORS[speciesId]
  const base = speciesId.split(':')[0]
  if (SOLID_COLORS[base]) return SOLID_COLORS[base]
  if (morphology) return MORPHOLOGY_COLORS[morphology]
  return '#e6e8ea'
}

/** Deterministic instance count per solid, grouped by morphology. */
export function instanceCountFor(solid: SolidInput, cap = SOLID_MORPHOLOGY_CAPS[solid.morphology ?? 'powder']): number {
  const morphology = solid.morphology ?? 'powder'
  const mmol = Math.max(0, Number.isFinite(solid.mmol) ? solid.mmol : 0)
  let count: number
  switch (morphology) {
    case 'powder':
      count = 6 + 10 * Math.log1p(mmol * 4)
      break
    case 'floc':
      count = 10 + 12 * Math.log1p(mmol * 4)
      break
    case 'granule':
      count = 4 + 6 * Math.log1p(mmol * 4)
      break
    case 'crystal':
      count = 2 + 6 * Math.log1p(mmol * 3)
      break
    case 'strip':
      count = 1 + Math.log1p(mmol * 2)
      break
    case 'foil':
      count = 1 + Math.log1p(mmol)
      break
    case 'block':
      count = 1 + Math.log1p(mmol * 0.5)
      break
    case 'coating':
      count = 1
      break
  }
  return Math.max(1, Math.min(cap, Math.ceil(count)))
}

export function groupSolidsByMorphology(
  solids: readonly SolidInput[],
): Map<SolidMorphology, SolidInput[]> {
  const groups = new Map<SolidMorphology, SolidInput[]>()
  for (const solid of solids) {
    if (!(solid.mmol > 0)) continue
    if (solid.coatingOn || solid.morphology === 'coating') continue
    const morphology = solid.morphology ?? 'powder'
    const list = groups.get(morphology)
    if (list) list.push(solid)
    else groups.set(morphology, [solid])
  }
  return groups
}

export function planSolidInstances(
  solids: readonly SolidInput[],
  opts: SolidPlanOptions = {},
): SolidPlan {
  const radius = Math.max(0.5, opts.radius ?? 1)
  const layerHeight = Math.max(0.1, opts.layerHeight ?? Math.max(0.35, radius * 0.12))
  const maxTotal = Math.max(1, Math.floor(opts.maxTotal ?? 512))
  const groups = groupSolidsByMorphology(solids)
  const requests: { morphology: SolidMorphology; solid: SolidInput; count: number }[] = []
  for (const morphology of SOLID_MORPHOLOGIES) {
    const list = groups.get(morphology)
    if (!list) continue
    const cap = Math.min(
      SOLID_MORPHOLOGY_CAPS[morphology],
      Math.max(1, Math.floor(opts.maxPerMorphology?.[morphology] ?? SOLID_MORPHOLOGY_CAPS[morphology])),
    )
    let remaining = cap
    for (let i = 0; i < list.length; i++) {
      const solid = list[i]
      const desired = instanceCountFor(solid, cap)
      let count = i === list.length - 1 ? Math.min(desired, remaining) : Math.min(desired, Math.max(1, Math.floor(remaining / (list.length - i))))
      if (remaining <= 0) count = 0
      if (count > 0) {
        requests.push({ morphology, solid, count })
        remaining -= count
      }
    }
  }
  let total = requests.reduce((sum, r) => sum + r.count, 0)
  if (total > maxTotal) {
    // Trim the largest groups deterministically so all species keep at least one instance.
    let overflow = total - maxTotal
    while (overflow > 0) {
      const sorted = [...requests].filter((r) => r.count > 1).sort((a, b) => b.count - a.count || a.solid.speciesId.localeCompare(b.solid.speciesId))
      if (!sorted.length) break
      const target = sorted[0]
      const cut = Math.min(overflow, Math.max(1, Math.floor((target.count - 1) * 0.5)))
      target.count -= cut
      overflow -= cut
    }
    total = requests.reduce((sum, r) => sum + r.count, 0)
  }
  const byMorph = new Map<SolidMorphology, SolidInstance[]>()
  const speciesCount: Record<string, number> = {}
  for (const req of requests) {
    const list = byMorph.get(req.morphology) ?? []
    byMorph.set(req.morphology, list)
    const random = seededRandom(hashString(req.solid.speciesId) ^ hashString(req.morphology))
    const color = solidColor(req.solid.speciesId, req.solid.color, req.morphology)
    const big = req.morphology === 'strip' || req.morphology === 'foil' || req.morphology === 'block' || req.morphology === 'crystal'
    const baseScale = big
      ? radius * (req.morphology === 'foil' || req.morphology === 'block' ? 0.22 : 0.16)
      : radius * 0.075
    const growth = Math.max(0, opts.scales?.[req.solid.speciesId] ?? 1)
    const isDenseMetal =
      req.morphology === 'strip' || req.morphology === 'foil' || req.morphology === 'block'
    const rawSettle = isDenseMetal
      ? 1
      : (req.solid.settlingProgress ?? opts.settlingProgress ?? 1)
    const settle = Math.min(1, Math.max(0, Number.isFinite(rawSettle) ? rawSettle : 1))
    const suspendHeight = Math.max(0, (opts.liquidHeight ?? radius * 2.1) * (1 - settle))
    const start = list.length
    for (let i = 0; i < req.count; i++) {
      const globalIndex = start + i
      const angle = globalIndex * 2.399963229728653 + random() * 0.35
      const radial = Math.sqrt((globalIndex + 0.5) / Math.max(1, req.count))
      const r = Math.min(1, radial) * radius * (0.82 + random() * 0.16)
      const pile = Math.max(0, 1 - radial) * radius * 0.35 * settle
      const jitter = (random() - 0.5) * layerHeight * 0.45
      const layer = Math.floor(i / Math.max(1, Math.ceil(req.count / 4))) * layerHeight * 0.35
      const floatY = suspendHeight * (0.12 + random() * 0.85)
      const scaleJitter = 0.72 + random() * 0.55
      const instance: SolidInstance = {
        morphology: req.morphology,
        speciesId: req.solid.speciesId,
        color,
        position: [
          Math.cos(angle) * r,
          layer + pile * 0.25 + floatY + jitter + baseScale * growth * 0.45,
          Math.sin(angle) * r,
        ],
        rotation: [
          random() * Math.PI,
          random() * Math.PI * 2,
          random() * Math.PI,
        ],
        scale: baseScale * scaleJitter * growth,
      }
      list.push(instance)
      speciesCount[req.solid.speciesId] = (speciesCount[req.solid.speciesId] ?? 0) + 1
    }
  }
  const groupPlans: SolidGroupPlan[] = []
  const instances: SolidInstance[] = []
  for (const morphology of SOLID_MORPHOLOGIES) {
    const list = byMorph.get(morphology)
    if (!list?.length) continue
    groupPlans.push({ morphology, count: list.length, instances: list })
    instances.push(...list)
  }
  return { groups: groupPlans, instances, total: instances.length, speciesCount }
}

/** Frame-rate independent exponential smoothing used for growth/dissolution. */
export function approach(current: number, target: number, dt: number, speed = 7): number {
  if (!(dt > 0)) return current
  const k = 1 - Math.exp(-Math.max(0, speed) * dt)
  const next = current + (target - current) * k
  return Math.abs(target - next) < 1e-4 ? target : next
}

export interface CoatingSpec {
  substrateId: string
  coatingId: string
  coverage: number
  substrateMorphology?: SolidMorphology
}

export function coatingCoverage(mmol: number): number {
  if (!(mmol > 0)) return 0
  return 1 - Math.exp(-mmol / 0.25)
}

/** A coating solid entry stores the deposited metal in speciesId and substrate in coatingOn. */
export function coatingFromSolid(solid: SolidInput, opts: { substrateMorphology?: SolidMorphology } = {}): CoatingSpec | null {
  if (!solid.coatingOn) return null
  return {
    substrateId: solid.coatingOn,
    coatingId: solid.speciesId,
    coverage: coatingCoverage(solid.mmol),
    substrateMorphology: opts.substrateMorphology,
  }
}

export function blendCoatingColor(
  substrateHex: string,
  coatingHex: string,
  coverage: number,
  noise = 0.5,
): [number, number, number] {
  const a = new T.Color(substrateHex)
  const b = new T.Color(coatingHex)
  const mask = Math.min(1, Math.max(0, coverage * 1.35 - noise * 0.35))
  const mixed = a.clone().lerp(b, mask)
  return [mixed.r, mixed.g, mixed.b]
}

export interface SolidGeometryTemplates {
  get(morphology: SolidMorphology): T.BufferGeometry
  dispose(): void
  counts: { geometries: number; disposed: number }
}

export function createSolidGeometryTemplates(tracker?: ResourceTracker): SolidGeometryTemplates {
  const local = tracker ?? new ResourceTracker()
  const geometries = new Map<SolidMorphology, T.BufferGeometry>()
  const build = (morphology: SolidMorphology): T.BufferGeometry => {
    switch (morphology) {
      case 'powder':
        return new T.IcosahedronGeometry(1, 0)
      case 'granule':
        return new T.DodecahedronGeometry(1, 0)
      case 'crystal':
        return new T.OctahedronGeometry(1, 0)
      case 'floc':
        return new T.IcosahedronGeometry(1, 1)
      case 'strip':
        return new T.BoxGeometry(2.2, 0.32, 0.52)
      case 'foil':
        return new T.BoxGeometry(1.6, 0.1, 1.2)
      case 'block':
        return new T.BoxGeometry(1.1, 0.9, 1.0)
      case 'coating':
        return new T.BoxGeometry(1.1, 0.9, 1.0)
    }
  }
  const get = (morphology: SolidMorphology) => {
    let geometry = geometries.get(morphology)
    if (!geometry) {
      geometry = local.trackGeometry(build(morphology))
      geometries.set(morphology, geometry)
    }
    return geometry
  }
  return {
    get,
    dispose() {
      for (const geometry of geometries.values()) local.releaseGeometry(geometry)
      geometries.clear()
    },
    counts: {
      get geometries() {
        return geometries.size
      },
      get disposed() {
        return local.disposed().geometries
      },
    },
  }
}

export interface CoatingMaterialHandle {
  material: T.MeshStandardMaterial
  uniforms: {
    uSubstrateColor: { value: T.Color }
    uCoatingColor: { value: T.Color }
    uCoverage: { value: number }
  }
  setCoverage(coverage: number): void
  dispose(): void
}

/** Substrate metal + electroplated coating blended by a procedural mask shader. */
export function createCoatingMaterial(
  substrateColor: string,
  coatingColor: string,
  tracker?: ResourceTracker,
): CoatingMaterialHandle {
  const material = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0.7 })
  const uniforms = {
    uSubstrateColor: { value: new T.Color(substrateColor) },
    uCoatingColor: { value: new T.Color(coatingColor) },
    uCoverage: { value: 0 },
  }
  material.userData.coatingUniforms = uniforms
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSubstrateColor = uniforms.uSubstrateColor
    shader.uniforms.uCoatingColor = uniforms.uCoatingColor
    shader.uniforms.uCoverage = uniforms.uCoverage
    shader.vertexShader =
      'varying vec3 vCoatingPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vCoatingPos = position;',
      )
    shader.fragmentShader =
      [
        'uniform vec3 uSubstrateColor;',
        'uniform vec3 uCoatingColor;',
        'uniform float uCoverage;',
        'varying vec3 vCoatingPos;',
        shader.fragmentShader,
      ].join('\n').replace(
        '#include <color_fragment>',
        [
          '#include <color_fragment>',
          '  float coatNoise = sin(vCoatingPos.x * 11.0) * sin(vCoatingPos.y * 13.0) * 0.5 + 0.5;',
          '  float coatMask = clamp(uCoverage * 1.35 - coatNoise * 0.35, 0.0, 1.0);',
          '  vec3 coatSubstrate = uSubstrateColor;',
          '  vec3 coatLayer = uCoatingColor * (0.85 + 0.3 * coatNoise);',
          '  diffuseColor.rgb = mix(coatSubstrate, coatLayer, coatMask);',
        ].join('\n'),
      )
  }
  material.customProgramCacheKey = () => 'nblab-coating-v1'
  if (tracker) tracker.trackMaterial(material)
  const handle: CoatingMaterialHandle = {
    material,
    uniforms,
    setCoverage(coverage: number) {
      uniforms.uCoverage.value = Math.min(1, Math.max(0, Number.isFinite(coverage) ? coverage : 0))
      material.userData.coverage = uniforms.uCoverage.value
    },
    dispose() {
      if (tracker) tracker.releaseMaterial(material)
      else material.dispose()
    },
  }
  return handle
}

export interface SolidRendererOptions {
  templates?: SolidGeometryTemplates
  tracker?: ResourceTracker
  radius?: number
  capacity?: number
  maxTotal?: number
}

export interface SolidRendererStats {
  groups: number
  instances: number
  countByMorphology: Record<string, number>
  geometries: number
  materials: number
  disposed: { geometries: number; materials: number }
}

export interface SolidRendererHandle {
  group: T.Group
  update(
    solids: readonly SolidInput[],
    dt?: number,
    opts?: { radius?: number; liquidHeight?: number; settlingProgress?: number },
  ): SolidPlan
  updateCoatings(coatings: readonly CoatingSpec[], dt?: number, radius?: number): void
  setProgress(speciesId: string, value: number): void
  clear(): void
  stats(): SolidRendererStats
  dispose(): void
}

function makeMorphologyMaterial(morphology: SolidMorphology): T.MeshStandardMaterial {
  switch (morphology) {
    case 'powder':
      return new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.03 })
    case 'floc':
      return new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.68,
        metalness: 0.0,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      })
    case 'crystal':
      return new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.14, metalness: 0.18 })
    case 'granule':
      return new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66, metalness: 0.08 })
    case 'strip':
      return new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.84 })
    case 'foil':
      return new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.9 })
    case 'block':
      return new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.45 })
    case 'coating':
      return new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.26, metalness: 0.82 })
  }
}

export function createSolidRenderer(opts: SolidRendererOptions = {}): SolidRendererHandle {
  const tracker = opts.tracker ?? new ResourceTracker()
  const ownTemplates = !opts.templates
  const templates = opts.templates ?? createSolidGeometryTemplates(tracker)
  const group = new T.Group()
  const morphMaterials = new Map<SolidMorphology, T.MeshStandardMaterial>()
  const materialFor = (morphology: SolidMorphology) => {
    let mat = morphMaterials.get(morphology)
    if (!mat) {
      mat = tracker.trackMaterial(makeMorphologyMaterial(morphology))
      morphMaterials.set(morphology, mat)
    }
    return mat
  }
  const meshes = new Map<SolidMorphology, { mesh: T.InstancedMesh; capacity: number }>()
  const progress = new Map<string, number>()
  const lastSolids = new Map<string, SolidInput>()
  const coatings: {
    mesh: T.Mesh
    handle: CoatingMaterialHandle
    coverage: number
    target: number
    geometry: T.BufferGeometry | null
  }[] = []
  const dummy = new T.Object3D()
  const color = new T.Color()
  const ownedMaterials: CoatingMaterialHandle[] = []
  let activeRadius = opts.radius ?? 1

  const ensureMesh = (morphology: SolidMorphology, needed: number) => {
    let entry = meshes.get(morphology)
    const capacity = Math.max(needed, opts.capacity ?? SOLID_MORPHOLOGY_CAPS[morphology])
    if (entry && entry.capacity >= needed) return entry
    if (entry) {
      group.remove(entry.mesh)
      entry.mesh.dispose()
      entry.mesh.count = 0
    }
    const mesh = new T.InstancedMesh(templates.get(morphology), materialFor(morphology), capacity)
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count = 0
    mesh.renderOrder = morphology === 'floc' ? 4 : 1
    group.add(mesh)
    entry = { mesh, capacity }
    meshes.set(morphology, entry)
    return entry
  }

  const update = (
    solids: readonly SolidInput[],
    dt = 1 / 60,
    updateOpts: { radius?: number; liquidHeight?: number; settlingProgress?: number } = {},
  ): SolidPlan => {
    if (updateOpts.radius != null && updateOpts.radius > 0) activeRadius = updateOpts.radius
    const active = new Map<string, SolidInput>()
    const coatingInputs: SolidInput[] = []
    for (const solid of solids) {
      if (!(solid.mmol > 0)) continue
      if (solid.coatingOn || solid.morphology === 'coating') {
        // Wall coatings (e.g. silver mirror) are rendered directly on the inner glass wall in units.ts.
        if (solid.coatingOn !== 'wall') coatingInputs.push(solid)
        continue
      }
      active.set(solid.speciesId, solid)
    }
    for (const id of active.keys()) progress.set(id, approach(progress.get(id) ?? 0, 1, Math.min(0.25, Math.max(0, dt))))
    for (const [id, previous] of [...lastSolids]) {
      if (active.has(id)) continue
      const value = approach(progress.get(id) ?? 0, 0, Math.min(0.25, Math.max(0, dt)))
      if (value <= 0.02) progress.delete(id)
      else {
        progress.set(id, value)
        active.set(id, { ...previous, mmol: previous.mmol })
      }
    }
    const scales: Record<string, number> = {}
    for (const [id, value] of progress) scales[id] = value
    const plan = planSolidInstances([...active.values()], {
      radius: activeRadius,
      liquidHeight: updateOpts.liquidHeight,
      settlingProgress: updateOpts.settlingProgress,
      maxPerMorphology: opts.capacity
        ? Object.fromEntries(SOLID_MORPHOLOGIES.map((m) => [m, Math.min(opts.capacity!, SOLID_MORPHOLOGY_CAPS[m])]))
        : undefined,
      maxTotal: opts.maxTotal,
      scales,
    })
    const present = new Set(plan.groups.map((g) => g.morphology))
    for (const [morphology, entry] of meshes) {
      if (!present.has(morphology)) entry.mesh.count = 0
    }
    for (const solid of active.values()) lastSolids.set(solid.speciesId, solid)
    for (const id of [...lastSolids.keys()]) {
      if (!progress.has(id)) lastSolids.delete(id)
    }
    for (const groupPlan of plan.groups) {
      const entry = ensureMesh(groupPlan.morphology, groupPlan.count)
      entry.mesh.count = groupPlan.count
      for (let i = 0; i < groupPlan.count; i++) {
        const instance = groupPlan.instances[i]
        dummy.position.set(instance.position[0], instance.position[1], instance.position[2])
        dummy.rotation.set(instance.rotation[0], instance.rotation[1], instance.rotation[2])
        dummy.scale.setScalar(instance.scale)
        dummy.updateMatrix()
        entry.mesh.setMatrixAt(i, dummy.matrix)
        entry.mesh.setColorAt(i, color.set(instance.color))
      }
      entry.mesh.instanceMatrix.needsUpdate = true
      if (entry.mesh.instanceColor) entry.mesh.instanceColor.needsUpdate = true
    }
    const derivedCoatings = coatingInputs.flatMap((solid) => {
      const substrate = active.get(solid.coatingOn!)
      const spec = coatingFromSolid(solid, { substrateMorphology: substrate?.morphology })
      return spec ? [spec] : []
    })
    if (derivedCoatings.length || coatings.length) updateCoatings(derivedCoatings, dt, activeRadius)
    return plan
  }

  const updateCoatings = (specs: readonly CoatingSpec[], dt = 1 / 60, radiusOverride?: number) => {
    const r = radiusOverride != null && radiusOverride > 0 ? radiusOverride : activeRadius
    const limited = specs.slice(0, 4)
    for (let i = 0; i < limited.length; i++) {
      const spec = limited[i]
      let entry = coatings[i]
      if (!entry) {
        const handle = createCoatingMaterial(
          solidColor(spec.substrateId, undefined, 'block'),
          solidColor(spec.coatingId, undefined, 'coating'),
          tracker,
        )
        ownedMaterials.push(handle)
        const mesh = new T.Mesh(templates.get(spec.substrateMorphology ?? 'strip'), handle.material)
        mesh.visible = false
        mesh.renderOrder = 2
        group.add(mesh)
        entry = { mesh, handle, coverage: 0, target: spec.coverage, geometry: null }
        coatings[i] = entry
      }
      const substrateColor = solidColor(spec.substrateId, undefined, 'block')
      const coatingColor = solidColor(spec.coatingId, undefined, 'coating')
      entry.handle.uniforms.uSubstrateColor.value.set(substrateColor)
      entry.handle.uniforms.uCoatingColor.value.set(coatingColor)
      const target = Math.min(1, Math.max(0, spec.coverage))
      entry.target = target
      entry.coverage = approach(entry.coverage, target, Math.min(0.25, Math.max(0, dt)), 6)
      entry.handle.setCoverage(entry.coverage)
      const geometry = templates.get(spec.substrateMorphology ?? 'strip')
      if (entry.geometry !== geometry) {
        entry.mesh.geometry = geometry
        entry.geometry = geometry
      }
      const scale = Math.max(1.2, r * 0.34)
      entry.mesh.scale.setScalar(scale * (0.85 + entry.coverage * 0.15))
      entry.mesh.position.set((i % 2) * scale * 1.4 - (limited.length > 1 ? scale * 0.7 : 0), scale * 0.52, 0)
      entry.mesh.rotation.set(0.18, 0.45 * (i + 1), 0.72)
      entry.mesh.visible = true
    }
    for (let i = limited.length; i < coatings.length; i++) {
      const entry = coatings[i]
      entry.target = 0
      entry.coverage = approach(entry.coverage, 0, Math.min(0.25, Math.max(0, dt)), 6)
      entry.handle.setCoverage(entry.coverage)
      entry.mesh.visible = entry.coverage > 0.02
    }
  }

  return {
    group,
    update,
    updateCoatings,
    setProgress(speciesId: string, value: number) {
      progress.set(speciesId, Math.min(1, Math.max(0, value)))
    },
    clear() {
      progress.clear()
      lastSolids.clear()
      for (const entry of meshes.values()) entry.mesh.count = 0
      for (const entry of coatings) entry.mesh.visible = false
    },
    stats(): SolidRendererStats {
      const countByMorphology: Record<string, number> = {}
      let instances = 0
      for (const [morphology, entry] of meshes) {
        countByMorphology[morphology] = entry.mesh.count
        instances += entry.mesh.count
      }
      return {
        groups: [...meshes.values()].filter((entry) => entry.mesh.count > 0).length,
        instances,
        countByMorphology,
        geometries: tracker.counts().geometries,
        materials: tracker.counts().materials,
        disposed: { geometries: tracker.disposed().geometries, materials: tracker.disposed().materials },
      }
    },
    dispose() {
      group.removeFromParent()
      for (const entry of meshes.values()) {
        entry.mesh.dispose()
        entry.mesh.count = 0
      }
      meshes.clear()
      for (const handle of ownedMaterials) handle.dispose()
      for (const entry of coatings) {
        entry.mesh.removeFromParent()
      }
      coatings.length = 0
      ownedMaterials.length = 0
      if (ownTemplates) templates.dispose()
      for (const mat of morphMaterials.values()) tracker.releaseMaterial(mat)
      morphMaterials.clear()
    },
  }
}
