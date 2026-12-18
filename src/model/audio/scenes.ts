import { heatInPlace } from '../assembly'
import { devices } from '../apparatus'
import { gases, solidPiece, solids, valveOpen, type Transfer, type Vessel } from '../engine'
import { outletFlame, type Effect } from '../phenomena'
import { transferContact, transferDuration, transferPhases } from '../transferView'
import type { Bed, Cue, Position } from './mixer'
import { clamp, type LoopKind, type Sound } from './patches'

type Point = { x: number; y: number }
type View = Point & { zoom: number }
type Viewport = { width: number; height: number; base: number } | null
export function spatial(point: Point, view: View, viewport: Viewport): Position {
  const { width, height, base } = viewport ?? { width: 848, height: 560, base: 1 }
  const zoom = base * view.zoom
  const x = ((point.x + view.x) * zoom) / Math.max(1, width / 2)
  const y = ((point.y + view.y) * zoom) / Math.max(1, height / 2)
  return { pan: clamp(x * 0.65, -0.74, 0.74), distance: clamp((Math.hypot(x, y) - 0.31) * 0.56) }
}
export const objectPoint = (v: Vessel): Point => ({ x: v.x, y: v.y - (devices[v.key]?.height ?? 0) * 0.45 })
export function deviceSound(v: Vessel): Sound {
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
  return v.cap >= 100 || v.key === 'lamp' ? 'glass-deep' : 'glass-light'
}
export const vesselSize = (v: Vessel) => clamp(Math.sqrt(v.cap / 450), 0.08, 1)

export function reactionSounds(effect: Effect | undefined, wet: boolean): Cue[] {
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

export function transferSound(
  sample: Vessel,
  target: Vessel,
  mode: Transfer,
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
              ? solids(sample).some(solidPiece)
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

type FlowReady = (lab: { items: Vessel[] }, v: Vessel) => boolean
export function benchBeds(lab: { items: Vessel[] }, view: View, viewport: Viewport, ready: FlowReady): Bed[] {
  const items = new Map(lab.items.map((v) => [v.id, v]))
  const beds: Bed[] = []
  const add = (id: string, kind: LoopKind, point: Point, energy: number) => {
    const position = spatial(point, view, viewport)
    if (position.distance < 0.98) beds.push({ id, kind, energy, ...position })
  }
  for (const v of lab.items) {
    if (v.key === 'gasBag' && valveOpen(v, 'outlet') && gases(v).length) {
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
    if (v.vol && !v.sealed && v.temp >= 85 && heat?.on && heatInPlace(v, heat))
      add(`hot:${v.id}`, 'simmer-bed', objectPoint(v), v.temp >= 100 ? 0.85 : 0.44)
  }
  const weight = (b: Bed) =>
    (b.kind === 'lamp-bed' ? 0.27 : b.kind === 'gas-air' ? 0.62 : 0.83) + b.energy * 0.27 - b.distance
  return beds.sort((a, b) => weight(b) - weight(a))
}
