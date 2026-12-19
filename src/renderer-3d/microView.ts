import * as T from 'three'
import { ResourceTracker } from './resources'

export type IonKind =
  | 'H+'
  | 'OH-'
  | 'Na+'
  | 'K+'
  | 'Ca2+'
  | 'Cu2+'
  | 'Fe2+'
  | 'Fe3+'
  | 'Ag+'
  | 'Ba2+'
  | 'Al3+'
  | 'NH4+'
  | 'Cl-'
  | 'SO4^2-'
  | 'CO3^2-'
  | 'NO3-'
  | 'CH3COO-'
  | 'MnO4-'
  | 'H2O'
  | 'CO2'
  | 'H2'
  | 'O2'
  | 'Cl2'
  | 'NH3'
  | 'NO2'

export interface IonSpec {
  kind: IonKind
  charge: number
  color: string
  radius: number
  label: string
  phase?: 'aq' | 'gas' | 'solvent'
}

export const ION_SPECS: Record<IonKind, IonSpec> = {
  'H+': { kind: 'H+', charge: 1, color: '#ff6b35', radius: 0.65, label: 'H⁺', phase: 'aq' },
  'OH-': { kind: 'OH-', charge: -1, color: '#2b9cf0', radius: 0.85, label: 'OH⁻', phase: 'aq' },
  'Na+': { kind: 'Na+', charge: 1, color: '#9b74e6', radius: 0.96, label: 'Na⁺', phase: 'aq' },
  'K+': { kind: 'K+', charge: 1, color: '#b46be8', radius: 1.08, label: 'K⁺', phase: 'aq' },
  'Ca2+': { kind: 'Ca2+', charge: 2, color: '#e69b4e', radius: 1.04, label: 'Ca²⁺', phase: 'aq' },
  'Cu2+': { kind: 'Cu2+', charge: 2, color: '#1b98e0', radius: 1.06, label: 'Cu²⁺', phase: 'aq' },
  'Fe2+': { kind: 'Fe2+', charge: 2, color: '#58c28c', radius: 1.04, label: 'Fe²⁺', phase: 'aq' },
  'Fe3+': { kind: 'Fe3+', charge: 3, color: '#d89b2c', radius: 1.0, label: 'Fe³⁺', phase: 'aq' },
  'Ag+': { kind: 'Ag+', charge: 1, color: '#d8dde2', radius: 1.15, label: 'Ag⁺', phase: 'aq' },
  'Ba2+': { kind: 'Ba2+', charge: 2, color: '#a6c64c', radius: 1.18, label: 'Ba²⁺', phase: 'aq' },
  'Al3+': { kind: 'Al3+', charge: 3, color: '#c0cbd6', radius: 0.92, label: 'Al³⁺', phase: 'aq' },
  'NH4+': { kind: 'NH4+', charge: 1, color: '#6b9ce8', radius: 1.05, label: 'NH₄⁺', phase: 'aq' },
  'Cl-': { kind: 'Cl-', charge: -1, color: '#5cc46a', radius: 1.05, label: 'Cl⁻', phase: 'aq' },
  'SO4^2-': { kind: 'SO4^2-', charge: -2, color: '#e8c43e', radius: 1.24, label: 'SO₄²⁻', phase: 'aq' },
  'CO3^2-': { kind: 'CO3^2-', charge: -2, color: '#a8b6c4', radius: 1.2, label: 'CO₃²⁻', phase: 'aq' },
  'NO3-': { kind: 'NO3-', charge: -1, color: '#4b93e6', radius: 1.1, label: 'NO₃⁻', phase: 'aq' },
  'CH3COO-': { kind: 'CH3COO-', charge: -1, color: '#d48ab8', radius: 1.22, label: 'CH₃COO⁻', phase: 'aq' },
  'MnO4-': { kind: 'MnO4-', charge: -1, color: '#a626b8', radius: 1.26, label: 'MnO₄⁻', phase: 'aq' },
  H2O: { kind: 'H2O', charge: 0, color: '#d9f2ff', radius: 0.7, label: 'H₂O', phase: 'solvent' },
  CO2: { kind: 'CO2', charge: 0, color: '#9aa7b4', radius: 0.88, label: 'CO₂(g)', phase: 'gas' },
  H2: { kind: 'H2', charge: 0, color: '#f0f7ff', radius: 0.56, label: 'H₂(g)', phase: 'gas' },
  O2: { kind: 'O2', charge: 0, color: '#7dd3fc', radius: 0.76, label: 'O₂(g)', phase: 'gas' },
  Cl2: { kind: 'Cl2', charge: 0, color: '#b9dd3c', radius: 0.96, label: 'Cl₂(g)', phase: 'gas' },
  NH3: { kind: 'NH3', charge: 0, color: '#86efac', radius: 0.82, label: 'NH₃(g)', phase: 'gas' },
  NO2: { kind: 'NO2', charge: 0, color: '#b84b32', radius: 0.92, label: 'NO₂(g)', phase: 'gas' },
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
  kind: string
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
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

export interface MicroSolidInput {
  speciesId: string
  mmol: number
  color?: string
}

export interface MicroVesselInput {
  species?: Record<string, number>
  solids?: MicroSolidInput[]
  gasMmol?: Record<string, number>
  ph?: number
  temperatureC?: number
}

export interface MicroSimulationOptions {
  seed?: number
  width?: number
  height?: number
  temperatureC?: number
  ions?: MicroIonCount[]
  solids?: MicroSolidInput[]
  hydration?: boolean
  vessel?: MicroVesselInput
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

/** Map common chemical formula / ionic species IDs to discrete ion species for MicroView. */
const FORMULA_TO_IONS: Record<string, [IonKind, number][]> = {
  HCl: [['H+', 1], ['Cl-', 1]],
  'HCl:conc': [['H+', 1], ['Cl-', 1]],
  HNO3: [['H+', 1], ['NO3-', 1]],
  'HNO3:conc': [['H+', 1], ['NO3-', 1]],
  H2SO4: [['H+', 2], ['SO4^2-', 1]],
  'H2SO4:conc': [['H+', 2], ['SO4^2-', 1]],
  CH3COOH: [['H+', 1], ['CH3COO-', 1]],
  NaOH: [['Na+', 1], ['OH-', 1]],
  KOH: [['K+', 1], ['OH-', 1]],
  'Ca(OH)2': [['Ca2+', 1], ['OH-', 2]],
  'Ba(OH)2': [['Ba2+', 1], ['OH-', 2]],
  'NH3·H2O': [['NH4+', 1], ['OH-', 1]],
  NH3H2O: [['NH4+', 1], ['OH-', 1]],
  NaCl: [['Na+', 1], ['Cl-', 1]],
  KCl: [['K+', 1], ['Cl-', 1]],
  CaCl2: [['Ca2+', 1], ['Cl-', 2]],
  BaCl2: [['Ba2+', 1], ['Cl-', 2]],
  CuCl2: [['Cu2+', 1], ['Cl-', 2]],
  FeCl2: [['Fe2+', 1], ['Cl-', 2]],
  FeCl3: [['Fe3+', 1], ['Cl-', 3]],
  AlCl3: [['Al3+', 1], ['Cl-', 3]],
  NH4Cl: [['NH4+', 1], ['Cl-', 1]],
  AgNO3: [['Ag+', 1], ['NO3-', 1]],
  NaNO3: [['Na+', 1], ['NO3-', 1]],
  KNO3: [['K+', 1], ['NO3-', 1]],
  'Cu(NO3)2': [['Cu2+', 1], ['NO3-', 2]],
  CuSO4: [['Cu2+', 1], ['SO4^2-', 1]],
  FeSO4: [['Fe2+', 1], ['SO4^2-', 1]],
  Na2SO4: [['Na+', 2], ['SO4^2-', 1]],
  K2SO4: [['K+', 2], ['SO4^2-', 1]],
  Na2CO3: [['Na+', 2], ['CO3^2-', 1]],
  NaHCO3: [['Na+', 1], ['CO3^2-', 1]],
  K2CO3: [['K+', 2], ['CO3^2-', 1]],
  CH3COONa: [['Na+', 1], ['CH3COO-', 1]],
  KMnO4: [['K+', 1], ['MnO4-', 1]],
  NaMnO4: [['Na+', 1], ['MnO4-', 1]],
}

const PRECIP_PAIRS: { a: IonKind; b: IonKind; kind: string; color: string }[] = [
  { a: 'Ag+', b: 'Cl-', kind: 'AgCl', color: '#f2f3f5' },
  { a: 'Ba2+', b: 'SO4^2-', kind: 'BaSO4', color: '#f0f2f4' },
  { a: 'Ca2+', b: 'CO3^2-', kind: 'CaCO3', color: '#ecebe4' },
  { a: 'Cu2+', b: 'OH-', kind: 'Cu(OH)2', color: '#3aa6c9' },
  { a: 'Fe3+', b: 'OH-', kind: 'Fe(OH)3', color: '#a84f2b' },
  { a: 'Fe2+', b: 'OH-', kind: 'Fe(OH)2', color: '#7ea882' },
  { a: 'Al3+', b: 'OH-', kind: 'Al(OH)3', color: '#edf0f2' },
]

const SOLID_COLORS_MAP: Record<string, string> = {
  AgCl: '#f2f3f5',
  BaSO4: '#f0f2f4',
  CaCO3: '#ecebe4',
  'Cu(OH)2': '#3aa6c9',
  'Fe(OH)3': '#a84f2b',
  'Fe(OH)2': '#7ea882',
  'Al(OH)3': '#edf0f2',
  Cu: '#b87333',
  Fe: '#7f8790',
  Ag: '#d8dde2',
  CuO: '#22252a',
  S: '#e6d24c',
}

const GAS_KEYS: IonKind[] = ['CO2', 'H2', 'O2', 'Cl2', 'NH3', 'NO2']

/** Convert live vessel species / solids / gases / pH into capped MicroView counts. */
export function ionsFromVessel(input: MicroVesselInput): {
  ions: MicroIonCount[]
  solids: MicroSolidInput[]
  gases: MicroIonCount[]
} {
  const tally = new Map<IonKind, number>()
  const add = (kind: IonKind, mmol: number) => {
    if (!(mmol > 0)) return
    tally.set(kind, (tally.get(kind) ?? 0) + mmol)
  }
  const species = input.species ?? {}
  for (const [rawId, mmol] of Object.entries(species)) {
    if (!(mmol > 0)) continue
    const base = rawId.split(':')[0]
    if (rawId in ION_SPECS) {
      add(rawId as IonKind, mmol)
    } else if (base in ION_SPECS) {
      add(base as IonKind, mmol)
    } else if (FORMULA_TO_IONS[rawId]) {
      for (const [ion, coeff] of FORMULA_TO_IONS[rawId]) add(ion, mmol * coeff)
    } else if (FORMULA_TO_IONS[base]) {
      for (const [ion, coeff] of FORMULA_TO_IONS[base]) add(ion, mmol * coeff)
    }
  }
  // Emphasize acidity/alkalinity from pH if available.
  if (input.ph != null && Number.isFinite(input.ph)) {
    if (input.ph < 6.2) add('H+', Math.max(0.5, (7 - input.ph) * 0.45))
    else if (input.ph > 7.8) add('OH-', Math.max(0.5, (input.ph - 7) * 0.45))
  }
  const aqEntries = [...tally.entries()].filter(([k]) => ION_SPECS[k].phase !== 'gas')
  const totalMmol = aqEntries.reduce((s, [, v]) => s + v, 0)
  const maxAq = 36
  const ions: MicroIonCount[] = []
  if (totalMmol > 0) {
    for (const [kind, val] of aqEntries) {
      const scaled = Math.round((val / totalMmol) * maxAq)
      const count = Math.max(1, Math.min(10, scaled))
      ions.push({ kind, count })
    }
  }
  const gasMap = input.gasMmol ?? {}
  const gases: MicroIonCount[] = []
  for (const gKey of GAS_KEYS) {
    const val = gasMap[gKey] ?? 0
    if (val > 0) {
      gases.push({ kind: gKey, count: Math.max(1, Math.min(5, Math.ceil(Math.log1p(val * 3)))) })
    }
  }
  const solids = (input.solids ?? []).filter((s) => s.mmol > 0).slice(0, 12)
  return { ions, solids, gases }
}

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
  setTemperature(temperatureC: number): void
  syncVessel(input: MicroVesselInput): void
  presentKinds(): IonKind[]
  reset(): void
}

export function createMicroSimulation(options: MicroSimulationOptions = {}): MicroSimulation {
  const width = options.width ?? 100
  const height = options.height ?? 70
  let temperatureC = options.vessel?.temperatureC ?? options.temperatureC ?? 25
  const seed = options.seed ?? 20250308
  const hydration = options.hydration ?? true
  let initialCounts: MicroIonCount[] = options.vessel
    ? (() => {
        const mapped = ionsFromVessel(options.vessel)
        return [...mapped.ions, ...mapped.gases]
      })()
    : (options.ions ?? DEFAULT_IONS)
  let initialSolids: MicroSolidInput[] = options.vessel?.solids ?? options.solids ?? []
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

  const speedFactorFor = (temp: number) => 0.75 + Math.min(1.6, Math.max(0.2, (temp - 5) / 30))

  const spawnIon = (kind: IonKind): MicroIon => {
    const spec = ION_SPECS[kind]
    const speedFactor = speedFactorFor(state.temperatureC)
    const isGas = spec.phase === 'gas'
    const angle = random() * Math.PI * 2
    const speed =
      (kind === 'H+' || kind === 'OH-' || isGas ? 22 : 11) * speedFactor * (0.6 + random() * 0.8)
    const ion: MicroIon = {
      id: nextId++,
      kind,
      x: 8 + random() * (width - 16),
      y: isGas ? height * 0.68 + random() * (height * 0.22) : 8 + random() * (height - 16),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed + (isGas ? 6 : 0),
      hydration: hydration && spec.charge !== 0 ? 4 + Math.floor(random() * 3) : 0,
      radius: spec.radius,
      color: spec.color,
      alive: true,
    }
    state.ions.push(ion)
    return ion
  }

  const spawnSolidCluster = (solid: MicroSolidInput) => {
    const count = Math.max(1, Math.min(6, Math.ceil(Math.log1p(solid.mmol * 4))))
    const base = solid.speciesId.split(':')[0]
    const col = solid.color ?? SOLID_COLORS_MAP[solid.speciesId] ?? SOLID_COLORS_MAP[base] ?? '#e6e8ea'
    for (let i = 0; i < count; i++) {
      const size = 1.0 + random() * 0.45
      state.precipitates.push({
        id: nextId++,
        kind: base,
        x: 12 + random() * (width - 24),
        y: size + 2.5 + random() * 6,
        vx: 0,
        vy: 0,
        size,
        color: col,
        age: 1,
        settled: true,
      })
    }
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
    for (const solid of initialSolids) spawnSolidCluster(solid)
  }
  reset()

  const step = (dtSeconds: number): MicroEvent[] => {
    const dt = Math.min(0.05, Math.max(0, dtSeconds))
    const events: MicroEvent[] = []
    state.time += dt
    const speedFactor = speedFactorFor(state.temperatureC)
    const margin = 5
    for (const ion of state.ions) {
      if (!ion.alive) continue
      const isGas = ION_SPECS[ion.kind].phase === 'gas'
      // Deterministic thermal kick (Brownian motion scaled by temperature).
      const kick = (ion.kind === 'H+' || ion.kind === 'OH-' || isGas ? 26 : 14) * speedFactor
      ion.vx += (random() - 0.5) * kick * dt * 6
      ion.vy += ((random() - 0.5) * kick + (isGas ? 4 : 0)) * dt * 6
      const maxSpeed = (ion.kind === 'H+' || ion.kind === 'OH-' || isGas ? 46 : 26) * speedFactor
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
      const minY = isGas ? height * 0.58 : margin
      if (ion.y < minY) {
        ion.y = minY
        ion.vy = Math.abs(ion.vy)
      } else if (ion.y > height - margin) {
        ion.y = height - margin
        ion.vy = -Math.abs(ion.vy)
      }
    }
    // Ion collisions: precipitation pairs + H+ + OH- -> H2O.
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
        const precip = PRECIP_PAIRS.find(
          (p) => (a.kind === p.a && b.kind === p.b) || (a.kind === p.b && b.kind === p.a),
        )
        if (precip) {
          a.alive = false
          b.alive = false
          consumed.add(a.id)
          consumed.add(b.id)
          const x = (a.x + b.x) / 2
          const y = (a.y + b.y) / 2
          state.precipitates.push({
            id: nextId++,
            kind: precip.kind,
            x,
            y,
            vx: (random() - 0.5) * 4,
            vy: -6 - random() * 5,
            size: 1.15,
            color: precip.color,
            age: 0,
            settled: false,
          })
          state.reactions.precipitation += 1
          const event: MicroEvent = { type: 'precipitation', at: state.time, species: precip.kind, x, y }
          events.push(event)
          state.events.push(event)
          break
        }
        if ((a.kind === 'H+' && b.kind === 'OH-') || (a.kind === 'OH-' && b.kind === 'H+')) {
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
        const event: MicroEvent = { type: 'precipitation', at: state.time, species: p.kind + '(s)', x: p.x, y: p.y }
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
    setTemperature(nextTemp) {
      temperatureC = nextTemp
      state.temperatureC = nextTemp
    },
    syncVessel(input) {
      if (input.temperatureC != null) {
        temperatureC = input.temperatureC
        state.temperatureC = input.temperatureC
      }
      const mapped = ionsFromVessel(input)
      initialCounts = [...mapped.ions, ...mapped.gases]
      initialSolids = mapped.solids
      reset()
    },
    presentKinds() {
      const kinds = new Set<IonKind>()
      for (const ion of state.ions) if (ion.alive) kinds.add(ion.kind)
      return [...kinds]
    },
    reset,
  }
}

export interface MicroViewStats {
  ions: number
  precipitates: number
  precipitation: number
  neutralization: number
  presentKinds: IonKind[]
}

export interface MicroViewOptions extends MicroSimulationOptions {
  width?: number
  height?: number
  running?: boolean
  onStats?: (stats: MicroViewStats) => void
}

export interface MicroViewHandle {
  canvas: HTMLCanvasElement
  simulation: MicroSimulation
  step(dtSeconds: number): void
  setRunning(running: boolean): void
  setTemperature(tempC: number): void
  syncVessel(input: MicroVesselInput): void
  resize(width?: number, height?: number): void
  render(): void
  stats(): MicroViewStats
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
  const maxIons = 64
  const maxWaters = 480
  const maxPrecipitates = 96
  const sphereGeometry = tracker.trackGeometry(new T.SphereGeometry(1, 16, 12))
  const ionMaterial = tracker.trackMaterial(
    new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.22 }),
  )
  const waterMaterial = tracker.trackMaterial(
    new T.MeshStandardMaterial({ color: 0x9fdcff, roughness: 0.2, metalness: 0.05, transparent: true, opacity: 0.65 }),
  )
  const precipitateMaterial = tracker.trackMaterial(
    new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.02 }),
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
    const half = Math.max(width / 2, (height / 2) * aspect) * 1.12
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
      dummy.scale.set(p.size, p.size * (p.settled ? 0.72 : 1), p.size)
      dummy.rotation.set(0, 0, p.x * 0.05)
      dummy.updateMatrix()
      precipitateMesh.setMatrixAt(precipCount, dummy.matrix)
      precipitateMesh.setColorAt(precipCount, color.set(p.color || '#f1f3f5'))
      precipCount++
    }
    precipitateMesh.count = precipCount
    precipitateMesh.instanceMatrix.needsUpdate = true
    if (precipitateMesh.instanceColor) precipitateMesh.instanceColor.needsUpdate = true
    container.position.set(0, 0, -5)
    container.scale.set(width / 2 - 2, height / 2 - 2, 1)
    liquid.scale.set(width / 2 - 2, height / 2 - 2, 1)
  }

  const getStats = (): MicroViewStats => ({
    ions: simulation.state.ions.filter((ion) => ion.alive).length,
    precipitates: simulation.state.precipitates.length,
    precipitation: simulation.state.reactions.precipitation,
    neutralization: simulation.state.reactions.neutralization,
    presentKinds: simulation.presentKinds(),
  })
  const report = () => {
    options.onStats?.(getStats())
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
    setTemperature(tempC) {
      simulation.setTemperature(tempC)
    },
    syncVessel(input) {
      simulation.syncVessel(input)
      render()
      report()
    },
    resize,
    render,
    stats: getStats,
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
