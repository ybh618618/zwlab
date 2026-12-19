import * as T from 'three'
import { ResourceTracker } from './resources'

export type IonKind = 'Ag+' | 'Cl-' | 'Na+' | 'NO3-' | 'H+' | 'OH-' | 'H2O'

export interface IonSpec {
  kind: IonKind
  charge: 1 | -1 | 0
  color: string
  radius: number
  label: string
}

export const ION_SPECS: Record<IonKind, IonSpec> = {
  'Ag+': { kind: 'Ag+', charge: 1, color: '#d8dde2', radius: 1.15, label: 'Ag⁺' },
  'Cl-': { kind: 'Cl-', charge: -1, color: '#5cc46a', radius: 1.05, label: 'Cl⁻' },
  'Na+': { kind: 'Na+', charge: 1, color: '#9b74e6', radius: 0.95, label: 'Na⁺' },
  'NO3-': { kind: 'NO3-', charge: -1, color: '#4b93e6', radius: 1.1, label: 'NO₃⁻' },
  'H+': { kind: 'H+', charge: 1, color: '#ff7a3d', radius: 0.62, label: 'H⁺' },
  'OH-': { kind: 'OH-', charge: -1, color: '#3f9bf0', radius: 0.85, label: 'OH⁻' },
  'H2O': { kind: 'H2O', charge: 0, color: '#d9f2ff', radius: 0.7, label: 'H₂O' },
}

export interface MicroIon {
  id: number
  kind: IonKind
  x: number
  y: number
  vx: number
  vy: number
  hydration: number
  radius: number
  color: string
  alive: boolean
}

export interface MicroPrecipitate {
  id: number
  kind: 'AgCl'
  x: number
  y: number
  vx: number
  vy: number
  size: number
  age: number
  settled: boolean
}

export interface MicroEvent {
  type: 'precipitation' | 'neutralization' | 'collision' | 'water'
  at: number
  species?: string
  x: number
  y: number
}

export interface MicroIonCount {
  kind: IonKind
  count: number
}

export interface MicroSimulationOptions {
  seed?: number
  width?: number
  height?: number
  temperatureC?: number
  ions?: MicroIonCount[]
  hydration?: boolean
}

export interface MicroSimulationState {
  ions: MicroIon[]
  precipitates: MicroPrecipitate[]
  events: MicroEvent[]
  reactions: { precipitation: number; neutralization: number; water: number }
  time: number
  width: number
  height: number
  temperatureC: number
}

const DEFAULT_IONS: MicroIonCount[] = [
  { kind: 'Ag+', count: 3 },
  { kind: 'Cl-', count: 3 },
  { kind: 'H+', count: 3 },
  { kind: 'OH-', count: 3 },
  { kind: 'Na+', count: 1 },
  { kind: 'NO3-', count: 1 },
]

function mulberry32(seed: number): () => number {
  let state = seed >>> 0 || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export interface MicroSimulation {
  state: MicroSimulationState
  step(dtSeconds: number): MicroEvent[]
  consumeEvents(): MicroEvent[]
  addIon(kind: IonKind): MicroIon
  reset(): void
}

export function createMicroSimulation(options: MicroSimulationOptions = {}): MicroSimulation {
  const width = options.width ?? 100
  const height = options.height ?? 70
  const temperatureC = options.temperatureC ?? 25
  const seed = options.seed ?? 20250308
  const hydration = options.hydration ?? true
  const initialCounts = options.ions ?? DEFAULT_IONS
  let random = mulberry32(seed)
  let nextId = 1
  let lastEvents: MicroEvent[] = []

  const state: MicroSimulationState = {
    ions: [],
    precipitates: [],
    events: [],
    reactions: { precipitation: 0, neutralization: 0, water: 0 },
    time: 0,
    width,
    height,
    temperatureC,
  }

  const speedFactor = 0.75 + Math.min(1.5, Math.max(0.2, (temperatureC - 5) / 30))

  const spawnIon = (kind: IonKind): MicroIon => {
    const spec = ION_SPECS[kind]
    const angle = random() * Math.PI * 2
    const speed = (kind === 'H+' || kind === 'OH-' ? 22 : 11) * speedFactor * (0.6 + random() * 0.8)
    const ion: MicroIon = {
      id: nextId++,
      kind,
      x: 8 + random() * (width - 16),
      y: 8 + random() * (height - 16),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      hydration: hydration && spec.charge !== 0 ? 4 + Math.floor(random() * 3) : 0,
      radius: spec.radius,
      color: spec.color,
      alive: true,
    }
    state.ions.push(ion)
    return ion
  }

  const reset = () => {
    random = mulberry32(seed)
    nextId = 1
    state.ions = []
    state.precipitates = []
    state.events = []
    lastEvents = []
    state.reactions = { precipitation: 0, neutralization: 0, water: 0 }
    state.time = 0
    state.temperatureC = temperatureC
    for (const entry of initialCounts) {
      for (let i = 0; i < entry.count; i++) spawnIon(entry.kind)
    }
  }
  reset()

  const step = (dtSeconds: number): MicroEvent[] => {
    const dt = Math.min(0.05, Math.max(0, dtSeconds))
    const events: MicroEvent[] = []
    state.time += dt
    const margin = 5
    for (const ion of state.ions) {
      if (!ion.alive) continue
      // Deterministic thermal kick (Brownian motion).
      const kick = (ion.kind === 'H+' || ion.kind === 'OH-' ? 26 : 14) * speedFactor
      ion.vx += (random() - 0.5) * kick * dt * 6
      ion.vy += (random() - 0.5) * kick * dt * 6
      const maxSpeed = (ion.kind === 'H+' || ion.kind === 'OH-' ? 46 : 26) * speedFactor
      const speed = Math.hypot(ion.vx, ion.vy)
      if (speed > maxSpeed) {
        ion.vx = (ion.vx / speed) * maxSpeed
        ion.vy = (ion.vy / speed) * maxSpeed
      }
      ion.x += ion.vx * dt
      ion.y += ion.vy * dt
      if (ion.x < margin) {
        ion.x = margin
        ion.vx = Math.abs(ion.vx)
      } else if (ion.x > width - margin) {
        ion.x = width - margin
        ion.vx = -Math.abs(ion.vx)
      }
      if (ion.y < margin) {
        ion.y = margin
        ion.vy = Math.abs(ion.vy)
      } else if (ion.y > height - margin) {
        ion.y = height - margin
        ion.vy = -Math.abs(ion.vy)
      }
    }
    // Ion collisions: Ag+ + Cl- -> AgCl(s); H+ + OH- -> H2O.
    const consumed = new Set<number>()
    for (let i = 0; i < state.ions.length; i++) {
      const a = state.ions[i]
      if (!a.alive || consumed.has(a.id)) continue
      for (let j = i + 1; j < state.ions.length; j++) {
        const b = state.ions[j]
        if (!b.alive || consumed.has(b.id)) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const dist = Math.hypot(dx, dy)
        const contact = a.radius + b.radius + 1.4
        if (dist > contact) continue
        const pair = [a.kind, b.kind]
        if (pair.includes('Ag+') && pair.includes('Cl-')) {
          a.alive = false
          b.alive = false
          consumed.add(a.id)
          consumed.add(b.id)
          const x = (a.x + b.x) / 2
          const y = (a.y + b.y) / 2
          state.precipitates.push({
            id: nextId++,
            kind: 'AgCl',
            x,
            y,
            vx: (random() - 0.5) * 4,
            vy: -6 - random() * 5,
            size: 1.1,
            age: 0,
            settled: false,
          })
          state.reactions.precipitation += 1
          const event: MicroEvent = { type: 'precipitation', at: state.time, species: 'AgCl', x, y }
          events.push(event)
          state.events.push(event)
          break
        }
        if (pair.includes('H+') && pair.includes('OH-')) {
          a.alive = false
          b.alive = false
          consumed.add(a.id)
          consumed.add(b.id)
          const x = (a.x + b.x) / 2
          const y = (a.y + b.y) / 2
          state.reactions.neutralization += 1
          state.reactions.water += 1
          const event: MicroEvent = { type: 'neutralization', at: state.time, species: 'H2O', x, y }
          events.push(event)
          state.events.push(event)
          break
        }
      }
    }
    if (consumed.size) state.ions = state.ions.filter((ion) => ion.alive)
    for (const p of state.precipitates) {
      if (p.settled) continue
      p.age += dt
      p.vy -= 26 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.y <= p.size + 2.5) {
        p.y = p.size + 2.5
        p.vx = 0
        p.vy = 0
        p.settled = true
        const event: MicroEvent = { type: 'precipitation', at: state.time, species: 'AgCl(s)', x: p.x, y: p.y }
        events.push(event)
        state.events.push(event)
      }
    }
    lastEvents = events
    return events
  }

  return {
    state,
    step,
    consumeEvents() {
      const out = lastEvents
      lastEvents = []
      return out
    },
    addIon(kind) {
      return spawnIon(kind)
    },
    reset,
  }
}

export interface MicroViewOptions extends MicroSimulationOptions {
  width?: number
  height?: number
  running?: boolean
  onStats?: (stats: { ions: number; precipitates: number; precipitation: number; neutralization: number }) => void
}

export interface MicroViewHandle {
  canvas: HTMLCanvasElement
  simulation: MicroSimulation
  step(dtSeconds: number): void
  setRunning(running: boolean): void
  resize(width?: number, height?: number): void
  render(): void
  stats(): { ions: number; precipitates: number; precipitation: number; neutralization: number }
  dispose(): void
}

export function createMicroView(canvas: HTMLCanvasElement, options: MicroViewOptions = {}): MicroViewHandle {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) throw new Error('WebGL 2 unavailable')
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = T.NeutralToneMapping
  renderer.outputColorSpace = T.SRGBColorSpace
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-50, 50, 35, -35, 0.1, 200)
  camera.position.set(0, 0, 60)
  const tracker = new ResourceTracker()
  const lights = new T.Group()
  const key = new T.DirectionalLight(0xffffff, 2.2)
  key.position.set(30, 50, 80)
  lights.add(key, new T.HemisphereLight(0xffffff, 0x5c6b7a, 1.4))
  scene.add(lights)
  const maxIons = 48
  const maxWaters = 480
  const maxPrecipitates = 64
  const sphereGeometry = tracker.trackGeometry(new T.SphereGeometry(1, 16, 12))
  const ionMaterial = tracker.trackMaterial(
    new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.25 }),
  )
  const waterMaterial = tracker.trackMaterial(
    new T.MeshStandardMaterial({ color: 0x9fdcff, roughness: 0.2, metalness: 0.05, transparent: true, opacity: 0.72 }),
  )
  const precipitateMaterial = tracker.trackMaterial(
    new T.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 0.82, metalness: 0.02 }),
  )
  const ionMesh = new T.InstancedMesh(sphereGeometry, ionMaterial, maxIons)
  ionMesh.count = 0
  ionMesh.frustumCulled = false
  const waterMesh = new T.InstancedMesh(sphereGeometry, waterMaterial, maxWaters)
  waterMesh.count = 0
  waterMesh.frustumCulled = false
  const precipitateMesh = new T.InstancedMesh(sphereGeometry, precipitateMaterial, maxPrecipitates)
  precipitateMesh.count = 0
  precipitateMesh.frustumCulled = false
  const containerGeometry = tracker.trackGeometry(new T.RingGeometry(0.96, 1, 64))
  const containerMaterial = tracker.trackMaterial(
    new T.MeshBasicMaterial({ color: 0x8bb6d6, transparent: true, opacity: 0.6, side: T.DoubleSide }),
  )
  const container = new T.Mesh(containerGeometry, containerMaterial)
  scene.add(container)
  const liquidGeometry = tracker.trackGeometry(new T.CircleGeometry(0.96, 64))
  const liquidMaterial = tracker.trackMaterial(
    new T.MeshBasicMaterial({ color: 0xa9dcf5, transparent: true, opacity: 0.14, depthWrite: false }),
  )
  const liquid = new T.Mesh(liquidGeometry, liquidMaterial)
  liquid.position.z = -4
  scene.add(liquid)
  scene.add(ionMesh, waterMesh, precipitateMesh)

  const simulation = createMicroSimulation(options)
  const width = options.width ?? 100
  const height = options.height ?? 70
  const dummy = new T.Object3D()
  const color = new T.Color()
  let running = options.running ?? true
  let frame = 0
  let lastTime = 0
  let disposed = false

  const resize = (nextW?: number, nextH?: number) => {
    const w = nextW ?? (canvas.clientWidth || canvas.width || 360)
    const h = nextH ?? (canvas.clientHeight || canvas.height || 260)
    if (nextW && nextH) {
      canvas.style.width = w + 'px'
      canvas.style.height = h + 'px'
    }
    const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2)
    renderer.setPixelRatio(dpr)
    renderer.setSize(w, h, false)
    const aspect = w / Math.max(1, h)
    const half = Math.max(width / 2, height / 2 * aspect) * 1.12
    camera.left = -half
    camera.right = half
    camera.top = half / aspect
    camera.bottom = -half / aspect
    camera.updateProjectionMatrix()
  }
  resize()

  const syncScene = () => {
    const ions = simulation.state.ions
    let ionCount = 0
    for (const ion of ions) {
      if (!ion.alive || ionCount >= maxIons) continue
      dummy.position.set(ion.x - width / 2, ion.y - height / 2, 0)
      dummy.scale.setScalar(ion.radius)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      ionMesh.setMatrixAt(ionCount, dummy.matrix)
      ionMesh.setColorAt(ionCount, color.set(ion.color))
      ionCount++
    }
    ionMesh.count = ionCount
    ionMesh.instanceMatrix.needsUpdate = true
    if (ionMesh.instanceColor) ionMesh.instanceColor.needsUpdate = true
    let waterCount = 0
    for (const ion of ions) {
      if (!ion.alive) continue
      for (let k = 0; k < ion.hydration && waterCount < maxWaters; k++) {
        const angle = simulation.state.time * 1.8 + (k / Math.max(1, ion.hydration)) * Math.PI * 2 + ion.id
        const radius = ion.radius * 1.75
        dummy.position.set(
          ion.x - width / 2 + Math.cos(angle) * radius,
          ion.y - height / 2 + Math.sin(angle) * radius,
          (k % 2 ? 1 : -1) * 0.6,
        )
        dummy.scale.setScalar(0.32)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        waterMesh.setMatrixAt(waterCount++, dummy.matrix)
      }
    }
    waterMesh.count = waterCount
    waterMesh.instanceMatrix.needsUpdate = true
    let precipCount = 0
    for (const p of simulation.state.precipitates) {
      if (precipCount >= maxPrecipitates) break
      dummy.position.set(p.x - width / 2, p.y - height / 2, p.settled ? -1 : 0.4)
      dummy.scale.set(p.size, p.size * (p.settled ? 0.7 : 1), p.size)
      dummy.rotation.set(0, 0, p.x * 0.05)
      dummy.updateMatrix()
      precipitateMesh.setMatrixAt(precipCount++, dummy.matrix)
    }
    precipitateMesh.count = precipCount
    precipitateMesh.instanceMatrix.needsUpdate = true
    container.position.set(0, 0, -5)
    container.scale.set(width / 2 - 2, height / 2 - 2, 1)
    liquid.scale.set(width / 2 - 2, height / 2 - 2, 1)
  }

  const report = () => {
    options.onStats?.({
      ions: simulation.state.ions.filter((ion) => ion.alive).length,
      precipitates: simulation.state.precipitates.length,
      precipitation: simulation.state.reactions.precipitation,
      neutralization: simulation.state.reactions.neutralization,
    })
  }
  const render = () => {
    syncScene()
    renderer.render(scene, camera)
  }
  const tick = (now: number) => {
    frame = 0
    if (disposed) return
    const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60
    lastTime = now
    simulation.step(dt)
    render()
    report()
    if (running) schedule()
  }
  const schedule = () => {
    if (frame || disposed || typeof requestAnimationFrame === 'undefined') return
    frame = requestAnimationFrame(tick)
  }
  render()
  if (running) schedule()

  return {
    canvas,
    simulation,
    step(dtSeconds) {
      simulation.step(dtSeconds)
      render()
      report()
    },
    setRunning(next) {
      running = next
      lastTime = 0
      if (running) schedule()
      else if (frame && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(frame)
        frame = 0
      }
    },
    resize,
    render,
    stats() {
      return {
        ions: simulation.state.ions.filter((ion) => ion.alive).length,
        precipitates: simulation.state.precipitates.length,
        precipitation: simulation.state.reactions.precipitation,
        neutralization: simulation.state.reactions.neutralization,
      }
    },
    dispose() {
      disposed = true
      if (frame && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(frame)
      scene.remove(ionMesh, waterMesh, precipitateMesh, container, liquid, lights)
      ionMesh.dispose()
      waterMesh.dispose()
      precipitateMesh.dispose()
      tracker.releaseGeometry(sphereGeometry)
      tracker.releaseMaterial(ionMaterial)
      tracker.releaseMaterial(waterMaterial)
      tracker.releaseMaterial(precipitateMaterial)
      tracker.releaseGeometry(containerGeometry)
      tracker.releaseMaterial(containerMaterial)
      tracker.releaseGeometry(liquidGeometry)
      tracker.releaseMaterial(liquidMaterial)
      renderer.dispose()
    },
  }
}

export interface MountedMicroView extends MicroViewHandle {
  container: HTMLElement
  destroy(): void
}

export function mountMicroView(container: HTMLElement, options: MicroViewOptions = {}): MountedMicroView {
  const canvas = document.createElement('canvas')
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  container.appendChild(canvas)
  const view = createMicroView(canvas, options)
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => view.resize()) : null
  observer?.observe(container)
  return Object.assign(view, {
    container,
    destroy() {
      observer?.disconnect()
      view.dispose()
      canvas.remove()
    },
  })
}
