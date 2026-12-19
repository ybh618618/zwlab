import { classifySpecies, devices } from '../core-sim'
import type { Bed, Cue, Position } from './mixer'
import { clamp, type LoopKind, type Sound } from './patches'

type Point = { x: number; y: number }
type View = Point & { zoom: number }
type Viewport = { width: number; height: number; base: number } | null

/** Minimal vessel shape needed to design audio scenes; core-sim WorldState can be projected onto it. */
export type SceneVessel = {
  id?: number
  key: string
  x: number
  y: number
  cap?: number
  vol?: number
  temp?: number
  sealed?: boolean
  on?: boolean
  to?: number
  mix?: Record<string, number>
  gasValves?: { inlet?: boolean; outlet?: boolean }
  gasRate?: number
  outletPosition?: Point
  heatSource?: number
}

export type TransferMode = '倾倒' | '滴加' | '移取' | '过滤' | '蒸馏' | '导气'

export function spatial(point: Point, view: View, viewport: Viewport): Position {
  const { width, height, base } = viewport ?? { width: 848, height: 560, base: 1 }
  const zoom = base * view.zoom
  const x = ((point.x + view.x) * zoom) / Math.max(1, width / 2)
  const y = ((point.y + view.y) * zoom) / Math.max(1, height / 2)
  return { pan: clamp(x * 0.65, -0.74, 0.74), distance: clamp((Math.hypot(x, y) - 0.31) * 0.56) }
}

export const objectPoint = (v: Pick<SceneVessel, 'key' | 'x' | 'y'>): Point => ({
  x: v.x,
  y: v.y - (devices[v.key]?.height ?? 0) * 0.45,
})

export function deviceSound(v: Pick<SceneVessel, 'key' | 'cap'>): Sound {
  if (['paper', 'ph', 'litmus', 'label'].includes(v.key)) return 'paper'
  if (['hose', 'stopper', 'gasBag', 'wash', 'dropper', 'dripBottle'].includes(v.key)) return 'rubber'
  if (['rack', 'clip', 'splint', 'match', 'matchstick', 'brush'].includes(v.key)) return 'wood'
  if (['evap', 'crucible', 'mortar', 'mesh'].includes(v.key)) return 'ceramic'
  if (
    [
      'stand',
      'ring',
      'tripod',
      'tongs',
      'tweezers',
      'spoon',
      'balance',
      'beam',
      'hotplate',
      'bath',
      'burner',
      'electro',
      'clock',
    ].includes(v.key)
  )
    return 'metal'
  return (v.cap ?? 0) >= 100 || v.key === 'lamp' ? 'glass-deep' : 'glass-light'
}

export const vesselSize = (v: Pick<SceneVessel, 'cap'>) => clamp(Math.sqrt((v.cap ?? 0) / 450), 0.08, 1)

/** Visual effect channels that the audio designer maps to procedural cues. */
export type SoundEffect = {
  kind?: string
  color?: string
  burstStyle?: 'surface' | 'opening' | 'pressure'
  bubbles?: boolean
  vigorousBubbles?: boolean
  wallDrops?: boolean
  surfaceParticle?: string
  sparksColor?: string
  flameColor?: string
  cloudColor?: string
  settlingColor?: string
  burstDelay?: number
  impact?: number
  spray?: boolean
}

export function reactionSounds(effect: SoundEffect | undefined, wet: boolean): Cue[] {
  if (!effect) return []
  const {
    burstStyle,
    bubbles,
    vigorousBubbles,
    wallDrops,
    surfaceParticle,
    sparksColor,
    flameColor,
    cloudColor,
    settlingColor,
    kind,
  } = effect
  let lead: Sound | undefined
  if (burstStyle)
    lead = burstStyle === 'surface' ? 'splash' : burstStyle === 'pressure' ? 'pressure' : 'flash'
  else if (kind === 'flame' || flameColor || sparksColor) lead = 'flame-reaction'
  else if (vigorousBubbles) lead = 'rapid-bubbles'
  else if (surfaceParticle) lead = 'surface-fizz'
  else if (bubbles) lead = wet ? 'effervescence' : 'gas-pulse'
  else if (kind === 'precipitate' || settlingColor) lead = 'settling'
  else if (kind === 'cloud' || cloudColor) lead = 'cloud'
  const cues: Cue[] = lead ? [{ kind: lead }] : []
  if (burstStyle === 'surface' && effect.burstDelay != null) {
    cues.push({ kind: 'flash', delay: effect.burstDelay / 1000, intensity: effect.impact })
    if (surfaceParticle) cues.push({ kind: 'surface-fizz', intensity: 0.55 })
  } else if (effect.spray && !burstStyle) cues.push({ kind: 'splash', delay: 0.18, intensity: 0.4 })
  if (wallDrops) cues.push({ kind: 'condensation', delay: lead ? 0.29 : 0.05, intensity: 0.48 })
  if (lead && lead !== 'settling' && settlingColor)
    cues.push({ kind: 'settling', delay: 0.27, intensity: 0.3 })
  else if (lead && lead !== 'cloud' && cloudColor) cues.push({ kind: 'cloud', delay: 0.21, intensity: 0.32 })
  return cues
}

// Transfer timing shared with the audio cue design (amount/dryness/staged tilt only affect Foley).
function transferDuration(mode: TransferMode, amount: number, dry: boolean) {
  if (mode === '滴加') return amount <= 0.05 ? 550 : 760 + Math.min(600, 190 * Math.sqrt(amount))
  if (mode === '移取') return 720 + Math.min(480, 105 * Math.sqrt(amount))
  if (mode === '过滤' || mode === '蒸馏') return 1400 + Math.min(680, 85 * Math.sqrt(amount))
  return dry ? 1190 : 1050 + Math.min(900, 105 * Math.sqrt(amount))
}
function transferPhases(mode: TransferMode) {
  const continuous = mode === '倾倒' || mode === '过滤'
  const begin = continuous ? 0.27 : 0.17
  const finish = continuous ? 0.73 : 0.79
  const runoff = mode === '过滤' || mode === '蒸馏'
  return { begin, finish, receive: begin + (runoff ? 0.11 : 0) }
}
const transferContact = (mode: TransferMode, dry: boolean) =>
  mode === '过滤' || mode === '蒸馏' ? 0.44 : mode === '滴加' ? 0.43 : dry ? 0.42 : 0.35

// The teaching catalog distinguishes powder/granules from samples picked up as pieces.
const PIECES = new Set([
  'Al',
  'Cu',
  'Mg',
  'C',
  'Na',
  'K',
  'Ca',
  'Ag',
  'Au',
  'Pb',
  'Sn',
  'Ba',
  'Si',
  'Li',
  'Ni',
  'Rb',
  'Cs',
  'Sr',
  'Ra',
  'La',
  'Ce',
  'Eu',
  'Yb',
  'Fe:piece',
])

const ids = (v: SceneVessel) => Object.keys(v.mix ?? {}).filter((s) => (v.mix![s] ?? 0) > 1e-7)
const solids = (v: SceneVessel) => ids(v).filter((s) => classifySpecies(s) === 's')
const gases = (v: SceneVessel) => ids(v).filter((s) => classifySpecies(s) === 'g')

export function transferSound(
  sample: SceneVessel,
  target: SceneVessel,
  mode: TransferMode,
  amount: number,
  stagedTilt?: number,
  titration = false,
): { cue: Cue; impact: number } {
  if (mode === '导气') return { cue: { kind: 'gas-pulse', size: target.vol ? 0.5 : 0 }, impact: 0.09 }
  const total = (stagedTilt == null ? transferDuration(mode, amount, !sample.vol) : 360) / 1000
  const phases = transferPhases(mode)
  const dry = !sample.vol
  const kind: Sound =
    mode === '滴加'
      ? target.vol
        ? 'drop'
        : 'dry-drop'
      : mode === '移取'
        ? 'suction'
        : mode === '过滤'
          ? 'filter'
          : mode === '蒸馏'
            ? 'distill'
            : dry
              ? solids(sample).some((s) => PIECES.has(s))
                ? 'solid'
                : 'grains'
              : 'pour'
  const contact = transferContact(mode, dry)
  const delay = total * (mode === '滴加' || dry ? contact : phases.begin)
  const duration = total * (mode === '滴加' || dry ? 0.39 : phases.finish - phases.begin)
  const impact = total * contact + 0.055
  const count =
    mode === '滴加'
      ? amount <= 0.050001
        ? 1
        : clamp(Math.ceil(Math.sqrt(amount) * (titration ? 3.8 : 3)), 2, 7)
      : undefined
  // Flow timing and amount affect the Foley, not the chemistry or a real-world measurement.
  const intensity = clamp(0.33 + (dry ? Math.log1p(amount) / 4 : Math.log1p(amount / 2) / 7))
  return { cue: { kind, delay, duration, count, intensity, contact: total * contact - delay }, impact }
}

// Display palettes for gases already represented in the combustion catalog.
const gasFlames = {
  H2: { label: '淡蓝色', outer: '#7eb2f0', core: '#ebf9ff' },
  CO: { label: '蓝色', outer: '#3574e4', core: '#badaff' },
  H2S: { label: '蓝紫色', outer: '#6b55d7', core: '#d6ceff' },
}
function outletFlame(bag: SceneVessel) {
  if (bag.key !== 'gasBag' || bag.to || bag.gasValves?.outlet !== true) return
  const contents = gases(bag)
  if (contents.length !== 1 || !Object.hasOwn(gasFlames, contents[0])) return
  return gasFlames[contents[0] as keyof typeof gasFlames]
}
function heatInPlace(target: SceneVessel, source: SceneVessel) {
  return (
    devices[source.key]?.role === 'heat' &&
    Math.abs(target.x - source.x) < 72 &&
    Math.abs(source.y - (devices[source.key]?.height ?? 0) - target.y) < 50
  )
}

type FlowReady = (lab: { items: SceneVessel[] }, v: SceneVessel) => boolean
export function benchBeds(
  lab: { items: SceneVessel[] },
  view: View,
  viewport: Viewport,
  ready: FlowReady,
): Bed[] {
  const items = new Map(lab.items.map((v) => [v.id, v]))
  const beds: Bed[] = []
  const add = (id: string, kind: LoopKind, point: Point, energy: number) => {
    const position = spatial(point, view, viewport)
    if (position.distance < 0.98) beds.push({ id, kind, energy, ...position })
  }
  for (const v of lab.items) {
    if (v.key === 'gasBag' && v.gasValves?.outlet === true && gases(v).length) {
      const target = v.to ? items.get(v.to) : undefined
      const point = v.outletPosition ?? { x: v.x + 75, y: v.y - 52 }
      const energy = clamp((v.gasRate ?? 1) / 2, 0.05, 1)
      if (v.on && outletFlame(v)) add(`out:${v.id}`, 'jet-bed', point, energy)
      else if (!v.to) add(`out:${v.id}`, 'gas-air', point, energy)
      else if (target && ready(lab, v))
        add(`out:${v.id}`, target.vol ? 'gas-water' : 'gas-air', objectPoint(target), energy)
    } else if (v.on && (v.key === 'lamp' || v.key === 'burner')) {
      add(`heat:${v.id}`, v.key === 'lamp' ? 'lamp-bed' : 'burner-bed', objectPoint(v), 0.6)
    }
    const heat = v.heatSource ? items.get(v.heatSource) : undefined
    if (v.vol && !v.sealed && (v.temp ?? 0) >= 85 && heat?.on && heatInPlace(v, heat))
      add(`hot:${v.id}`, 'simmer-bed', objectPoint(v), (v.temp ?? 0) >= 100 ? 0.85 : 0.44)
  }
  const weight = (b: Bed) =>
    (b.kind === 'lamp-bed' ? 0.27 : b.kind === 'gas-air' ? 0.62 : 0.83) + b.energy * 0.27 - b.distance
  return beds.sort((a, b) => weight(b) - weight(a))
}
