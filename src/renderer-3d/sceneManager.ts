import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { ResourceTracker, type ResourceCounts } from './resources'
import { publishMainRenderer } from './sharedRenderer'

export const ORBIT_LIMITS = { yaw: 30, pitch: 25 } as const // degrees
export const NARROW_FOV = 28

export interface OrbitState {
  yaw: number
  pitch: number
  zoom: number
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export function clampOrbit(state: OrbitState, limits = ORBIT_LIMITS): OrbitState {
  return {
    yaw: clamp(Number.isFinite(state.yaw) ? state.yaw : 0, -limits.yaw, limits.yaw),
    pitch: clamp(Number.isFinite(state.pitch) ? state.pitch : 0, -limits.pitch, limits.pitch),
    zoom: clamp(Number.isFinite(state.zoom) ? state.zoom : 1, 0.4, 3.2),
  }
}

export function applyOrbitDelta(
  state: OrbitState,
  dxPixels: number,
  dyPixels: number,
  sensitivity = 0.16,
  limits = ORBIT_LIMITS,
): OrbitState {
  return clampOrbit(
    {
      yaw: state.yaw + dxPixels * sensitivity,
      pitch: state.pitch + dyPixels * sensitivity,
      zoom: state.zoom,
    },
    limits,
  )
}

export function resetOrbit(): OrbitState {
  return { yaw: 0, pitch: 0, zoom: 1 }
}

// ---------------------------------------------------------------------------
// Context loss / restore state machine
// ---------------------------------------------------------------------------

export type ContextPhase = 'active' | 'lost' | 'rebuilding' | 'disposed'

export interface ContextState {
  phase: ContextPhase
  generation: number
  losses: number
  restores: number
  rebuilds: number
}

export type ContextEvent = 'lost' | 'restored' | 'rebuild-complete' | 'dispose'

export function initialContextState(): ContextState {
  return { phase: 'active', generation: 0, losses: 0, restores: 0, rebuilds: 0 }
}

/** Pure state machine used by the WebGL context-loss self-healing logic. */
export function transitionContext(state: ContextState, event: ContextEvent): ContextState {
  if (state.phase === 'disposed') return state
  switch (event) {
    case 'lost':
      if (state.phase === 'lost') return state
      return { ...state, phase: 'lost', losses: state.losses + 1 }
    case 'restored':
      if (state.phase !== 'lost') return state
      return { ...state, phase: 'rebuilding', restores: state.restores + 1 }
    case 'rebuild-complete':
      if (state.phase !== 'rebuilding') return state
      return {
        ...state,
        phase: 'active',
        generation: state.generation + 1,
        rebuilds: state.rebuilds + 1,
      }
    case 'dispose':
      return { ...state, phase: 'disposed' }
  }
}

// ---------------------------------------------------------------------------
// Material cache rebuilt after context restoration
// ---------------------------------------------------------------------------

export type MaterialFactory = () => T.Material

export class MaterialCache {
  private factories = new Map<string, MaterialFactory>()
  private materials = new Map<string, T.Material>()
  private listeners = new Set<(materials: Map<string, T.Material>) => void>()
  rebuildCount = 0

  register(key: string, factory: MaterialFactory): T.Material {
    this.factories.set(key, factory)
    const material = factory()
    this.materials.set(key, material)
    return material
  }
  get(key: string): T.Material | undefined {
    return this.materials.get(key)
  }
  has(key: string): boolean {
    return this.materials.has(key)
  }
  onRebuild(listener: (materials: Map<string, T.Material>) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  /** Dispose old GPU-backed materials and re-run every factory. */
  rebuild(): Map<string, T.Material> {
    for (const material of this.materials.values()) {
      try {
        material.dispose()
      } catch {
        /* ignore */
      }
    }
    const next = new Map<string, T.Material>()
    for (const [key, factory] of this.factories) next.set(key, factory())
    this.materials = next
    this.rebuildCount += 1
    for (const listener of this.listeners) listener(next)
    return next
  }
  dispose(): number {
    let count = 0
    for (const material of this.materials.values()) {
      try {
        material.dispose()
      } catch {
        /* ignore */
      }
      count++
    }
    this.materials.clear()
    this.factories.clear()
    this.listeners.clear()
    return count
  }
  get size() {
    return this.materials.size
  }
}

// ---------------------------------------------------------------------------
// Adaptive quality
// ---------------------------------------------------------------------------

export type QualityTier = 'low' | 'medium' | 'high'

export interface QualityInput {
  width: number
  height: number
  software?: boolean
  mobile?: boolean
  vesselCount?: number
  frameMs?: number
  dpr?: number
}

export interface QualityProfile {
  tier: QualityTier
  dpr: number
  transmissionScale: number
  particleScale: number
  maxParticles: number
  shadows: boolean
}

export function qualityProfile(input: QualityInput): QualityProfile {
  const width = Math.max(1, input.width)
  const height = Math.max(1, input.height)
  const area = width * height
  const mobile = input.mobile ?? width < 640
  const frameMs = input.frameMs ?? 16.7
  const dprCap = input.dpr ?? 2
  let tier: QualityTier = 'high'
  if ((input.software ?? false) || frameMs > 36) tier = 'low'
  else if (mobile || frameMs > 24 || (input.vesselCount ?? 0) > 24) tier = 'medium'
  const tierDpr = tier === 'low' ? 1 : tier === 'medium' ? 1.35 : 1.75
  const areaCap = Math.sqrt(3_800_000 / area)
  const dpr = Math.max(0.75, Math.min(dprCap, tierDpr, areaCap))
  return {
    tier,
    dpr,
    transmissionScale: tier === 'low' ? 0.35 : tier === 'medium' ? 0.55 : 0.72,
    particleScale: tier === 'low' ? 0.45 : tier === 'medium' ? 0.7 : 1,
    maxParticles: tier === 'low' ? 1500 : tier === 'medium' ? 2800 : 4000,
    shadows: tier !== 'low',
  }
}

export class AdaptiveQuality {
  private frameMs = 16.7
  private sinceChange = 0
  profile: QualityProfile

  constructor(private input: QualityInput, private maxTier: QualityTier = 'high') {
    this.profile = this.compute()
  }

  private compute() {
    const profile = qualityProfile(this.input)
    if (this.maxTier === 'low') return qualityProfile({ ...this.input, software: true })
    if (this.maxTier === 'medium' && profile.tier === 'high')
      return qualityProfile({ ...this.input, mobile: true, frameMs: 24 })
    return profile
  }

  setInput(input: Partial<QualityInput>) {
    this.input = { ...this.input, ...input }
    this.profile = this.compute()
  }

  /** Sample frame time; downgrade after a sustained slow period, recover slowly. */
  sample(dtMs: number): QualityProfile {
    if (!(dtMs > 0) || !Number.isFinite(dtMs)) return this.profile
    this.frameMs = this.frameMs * 0.9 + Math.min(120, dtMs) * 0.1
    this.sinceChange += 1
    if (this.sinceChange < 20) return this.profile
    const nextInput = { ...this.input, frameMs: this.frameMs }
    const next = qualityProfile(nextInput)
    if (next.tier !== this.profile.tier) {
      this.profile = this.maxTier === 'low' ? qualityProfile({ ...nextInput, software: true }) : next
      this.sinceChange = 0
    }
    return this.profile
  }
}

// ---------------------------------------------------------------------------
// Lights
// ---------------------------------------------------------------------------

export function addStudioLights(scene: T.Scene): T.Group {
  const group = new T.Group()
  group.name = 'studio-lights'
  const key = new T.DirectionalLight(0xfff5eb, 2.25)
  key.position.set(-400, 610, 640)
  const fill = new T.DirectionalLight(0xe4f3ff, 1.38)
  fill.position.set(600, 250, -360)
  const rim = new T.DirectionalLight(0xffffff, 1.2)
  rim.position.set(80, -40, 320)
  const hemi = new T.HemisphereLight(0xf7fbff, 0x718293, 1.25)
  group.add(key, fill, rim, hemi)
  scene.add(group)
  return group
}

export interface SceneManagerOptions {
  width?: number
  height?: number
  alpha?: boolean
  antialias?: boolean
  fov?: number
  perspective?: boolean
  environment?: boolean
  autoQuality?: boolean
  exposeSharedRenderer?: boolean
  vesselCount?: number
  dpr?: number
  maxTier?: QualityTier
  background?: string
}

export interface SceneManagerStats {
  context: ContextState
  camera: 'perspective' | 'orthographic'
  orbit: OrbitState
  quality: QualityProfile
  geometries: number
  textures: number
  programs: number
  tracked: ResourceCounts
  disposed: ResourceCounts
  materials: number
}

export interface SceneManagerHandle {
  canvas: HTMLCanvasElement
  renderer: T.WebGLRenderer
  scene: T.Scene
  perspectiveCamera: T.PerspectiveCamera
  orthographicCamera: T.OrthographicCamera
  get camera(): T.Camera
  tracker: ResourceTracker
  materials: MaterialCache
  software: boolean
  getCameraMode(): 'perspective' | 'orthographic'
  setCameraMode(mode: 'perspective' | 'orthographic'): void
  toggleCameraMode(): 'perspective' | 'orthographic'
  getOrbit(): OrbitState
  orbitBy(dxPixels: number, dyPixels: number): OrbitState
  setOrbit(yaw: number, pitch: number, zoom?: number): OrbitState
  resetView(): void
  setZoom(zoom: number): void
  setViewport(width: number, height: number): void
  resize(width: number, height: number): void
  setVesselCount(count: number): void
  render(scene?: T.Scene, time?: number): void
  requestRender(): void
  onContextChange(listener: (state: ContextState, event?: ContextEvent) => void): () => void
  onOrbitChange(listener: (orbit: OrbitState, mode: 'perspective' | 'orthographic') => void): () => void
  stats(): SceneManagerStats
  dispose(): void
}

export function createSceneManager(canvas: HTMLCanvasElement, options: SceneManagerOptions = {}): SceneManagerHandle {
  const context = canvas.getContext('webgl2', {
    alpha: options.alpha ?? false,
    antialias: options.antialias ?? true,
    powerPreference: 'high-performance',
  })
  if (!context) throw new Error('WebGL 2 unavailable')
  const debugInfo = context.getExtension('WEBGL_debug_renderer_info')
  const software = debugInfo
    ? /swiftshader|llvmpipe|software/i.test(String(context.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)))
    : false
  canvas.dataset.gpu = software ? 'software' : 'hardware'
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    alpha: options.alpha ?? false,
    antialias: options.antialias ?? true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = T.NeutralToneMapping
  renderer.toneMappingExposure = 1
  renderer.outputColorSpace = T.SRGBColorSpace
  const scene = new T.Scene()
  const background = new T.Color(options.background ?? '#f2f7fd')
  scene.background = background
  const lights = addStudioLights(scene)

  const tracker = new ResourceTracker()
  const materials = new MaterialCache()
  const trackerCounts = () => tracker.counts()
  const disposedCounts = () => tracker.disposed()
  let envTarget: T.WebGLRenderTarget | null = null
  const buildEnvironment = () => {
    if (software || options.environment === false) return
    try {
      const room = new RoomEnvironment()
      const pmrem = new T.PMREMGenerator(renderer)
      const target = pmrem.fromScene(room, 0, 0.1, 100)
      envTarget = tracker.trackRenderTarget(target)
      scene.environment = target.texture
      room.dispose()
      pmrem.dispose()
    } catch {
      envTarget = null
    }
  }
  buildEnvironment()

  const fov = options.fov ?? NARROW_FOV
  const perspectiveCamera = new T.PerspectiveCamera(fov, 1, 0.1, 8000)
  const orthographicCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 6000)
  let cameraMode: 'perspective' | 'orthographic' = options.perspective === false ? 'orthographic' : 'perspective'
  let orbit: OrbitState = resetOrbit()
  let viewportWidth = Math.max(1, options.width ?? canvas.clientWidth ?? 800)
  let viewportHeight = Math.max(1, options.height ?? canvas.clientHeight ?? 600)
  let vesselCount = options.vesselCount ?? 0
  let inputDpr = options.dpr ?? (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)
  const adaptive = new AdaptiveQuality(
    {
      width: viewportWidth,
      height: viewportHeight,
      software,
      vesselCount,
      dpr: inputDpr,
    },
    options.maxTier ?? 'high',
  )
  let contextState = initialContextState()
  const contextListeners = new Set<(state: ContextState, event?: ContextEvent) => void>()
  const emitContext = (event?: ContextEvent) => {
    for (const listener of contextListeners) listener(contextState, event)
  }
  const orbitListeners = new Set<(orbit: OrbitState, mode: 'perspective' | 'orthographic') => void>()
  const emitOrbit = () => {
    const snap = { ...orbit }
    for (const listener of orbitListeners) listener(snap, cameraMode)
  }
  const target = new T.Vector3(0, 0, 0)
  let lastW = 0,
    lastH = 0,
    lastDpr = 0
  const applyCamera = () => {
    if (viewportWidth < 1 || viewportHeight < 1) return
    const limits = ORBIT_LIMITS
    const yaw = T.MathUtils.degToRad(clamp(orbit.yaw, -limits.yaw, limits.yaw))
    const pitch = T.MathUtils.degToRad(clamp(orbit.pitch, -limits.pitch, limits.pitch))
    const cp = Math.cos(pitch)
    const dir = new T.Vector3(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp)
    if (cameraMode === 'perspective') {
      const distance = viewportHeight / (2 * orbit.zoom * Math.tan(T.MathUtils.degToRad(fov / 2)))
      perspectiveCamera.aspect = viewportWidth / viewportHeight
      perspectiveCamera.position.copy(target).addScaledVector(dir, distance)
      perspectiveCamera.lookAt(target)
      perspectiveCamera.updateProjectionMatrix()
    } else {
      orthographicCamera.left = -viewportWidth / (2 * orbit.zoom)
      orthographicCamera.right = viewportWidth / (2 * orbit.zoom)
      orthographicCamera.top = viewportHeight / (2 * orbit.zoom)
      orthographicCamera.bottom = -viewportHeight / (2 * orbit.zoom)
      orthographicCamera.position.copy(target).addScaledVector(dir, 2400)
      orthographicCamera.lookAt(target)
      orthographicCamera.updateProjectionMatrix()
    }
  }
  const applyViewport = () => {
    const quality = adaptive.profile
    const dpr = quality.dpr
    if (lastW !== viewportWidth || lastH !== viewportHeight || lastDpr !== dpr) {
      lastW = viewportWidth
      lastH = viewportHeight
      lastDpr = dpr
      renderer.setPixelRatio(dpr)
      renderer.setSize(viewportWidth, viewportHeight, false)
      renderer.transmissionResolutionScale = quality.transmissionScale
    }
    applyCamera()
  }
  applyViewport()

  let pending = 0
  let disposed = false
  let lastRenderAt = 0
  const render = (renderScene: T.Scene = scene, _time?: number) => {
    pending = 0
    if (disposed || contextState.phase === 'lost' || contextState.phase === 'disposed') return
    const now = typeof performance !== 'undefined' ? performance.now() : 0
    if (now > 0 && lastRenderAt > 0 && options.autoQuality !== false) {
      const before = adaptive.profile.tier
      const quality = adaptive.sample(now - lastRenderAt)
      if (quality.tier !== before) applyViewport()
    }
    lastRenderAt = now
    applyCamera()
    renderer.render(renderScene, cameraMode === 'perspective' ? perspectiveCamera : orthographicCamera)
  }
  const requestRender = () => {
    if (pending || disposed) return
    pending = requestAnimationFrame(() => render())
  }
  const onLost = (event: Event) => {
    event.preventDefault()
    const next = transitionContext(contextState, 'lost')
    if (next === contextState) return
    contextState = next
    if (pending) {
      cancelAnimationFrame(pending)
      pending = 0
    }
    emitContext('lost')
  }
  const onRestored = () => {
    const restoring = transitionContext(contextState, 'restored')
    if (restoring === contextState) return
    contextState = restoring
    emitContext('restored')
    // Self-heal: rebuild material cache and renderer state, then resume rendering.
    materials.rebuild()
    renderer.toneMapping = T.NeutralToneMapping
    renderer.toneMappingExposure = 1
    if (envTarget) {
      tracker.releaseRenderTarget(envTarget)
      scene.environment = null
      envTarget = null
    }
    buildEnvironment()
    lastW = 0
    lastH = 0
    lastDpr = 0
    applyViewport()
    contextState = transitionContext(contextState, 'rebuild-complete')
    emitContext('rebuild-complete')
    render()
  }
  canvas.addEventListener('webglcontextlost', onLost as EventListener)
  canvas.addEventListener('webglcontextrestored', onRestored)
  const unregisterShared =
    options.exposeSharedRenderer === false
      ? () => {}
      : publishMainRenderer({ renderer, canvas, isMain: true })

  return {
    canvas,
    renderer,
    scene,
    perspectiveCamera,
    orthographicCamera,
    get camera() {
      return cameraMode === 'perspective' ? perspectiveCamera : orthographicCamera
    },
    tracker,
    materials,
    software,
    getCameraMode: () => cameraMode,
    setCameraMode(mode) {
      cameraMode = mode
      applyCamera()
      emitOrbit()
      requestRender()
    },
    toggleCameraMode() {
      cameraMode = cameraMode === 'perspective' ? 'orthographic' : 'perspective'
      applyCamera()
      emitOrbit()
      requestRender()
      return cameraMode
    },
    getOrbit: () => ({ ...orbit }),
    orbitBy(dxPixels, dyPixels) {
      orbit = applyOrbitDelta(orbit, dxPixels, dyPixels)
      applyCamera()
      emitOrbit()
      requestRender()
      return { ...orbit }
    },
    setOrbit(yaw, pitch, zoom = orbit.zoom) {
      orbit = clampOrbit({ yaw, pitch, zoom })
      applyCamera()
      emitOrbit()
      requestRender()
      return { ...orbit }
    },
    resetView() {
      orbit = resetOrbit()
      applyCamera()
      emitOrbit()
      requestRender()
    },
    setZoom(zoom) {
      orbit = clampOrbit({ ...orbit, zoom })
      applyCamera()
      emitOrbit()
      requestRender()
    },
    setViewport(width, height) {
      viewportWidth = Math.max(1, Math.floor(width))
      viewportHeight = Math.max(1, Math.floor(height))
      adaptive.setInput({ width: viewportWidth, height: viewportHeight, vesselCount, software, dpr: inputDpr })
      applyViewport()
    },
    resize(width, height) {
      viewportWidth = Math.max(1, Math.floor(width))
      viewportHeight = Math.max(1, Math.floor(height))
      adaptive.setInput({ width: viewportWidth, height: viewportHeight, vesselCount, software, dpr: inputDpr })
      applyViewport()
    },
    setVesselCount(count) {
      vesselCount = Math.max(0, Math.floor(count))
      adaptive.setInput({ vesselCount })
      applyViewport()
    },
    render,
    requestRender,
    onContextChange(listener) {
      contextListeners.add(listener)
      return () => contextListeners.delete(listener)
    },
    onOrbitChange(listener) {
      orbitListeners.add(listener)
      return () => orbitListeners.delete(listener)
    },
    stats(): SceneManagerStats {
      return {
        context: { ...contextState },
        camera: cameraMode,
        orbit: { ...orbit },
        quality: { ...adaptive.profile },
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? 0,
        tracked: trackerCounts(),
        disposed: disposedCounts(),
        materials: materials.size,
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (pending) {
        cancelAnimationFrame(pending)
        pending = 0
      }
      canvas.removeEventListener('webglcontextlost', onLost as EventListener)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      unregisterShared()
      contextState = transitionContext(contextState, 'dispose')
      emitContext('dispose')
      if (envTarget) {
        tracker.releaseRenderTarget(envTarget)
        envTarget = null
      }
      scene.environment = null
      materials.dispose()
      tracker.disposeAll()
      scene.remove(lights)
      renderer.dispose()
    },
  }
}
