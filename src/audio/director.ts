import type { SimEvent, WorldState, WorldVessel } from '../core-sim/types'
import { playSound, setSoundBeds, clearSoundScene } from './index'
import type { Bed, Cue, Position } from './mixer'
import { clamp, type LoopKind } from './patches'

export interface SpatialContext {
  vessels?: ReadonlyArray<{ id: number; x: number }>
  viewportWidth?: number
}

export type LabFoleyAction =
  | 'pickup'
  | 'place'
  | 'cap-open'
  | 'cap-close'
  | 'couple'
  | 'detach'
  | 'stir'
  | 'scoop'
  | 'weigh'
  | 'drop'
  | 'pour'
  | 'ignite'
  | 'undo'
  | 'redo'
  | 'snap'

export interface AudioDirector {
  emit(event: SimEvent, ctx?: SpatialContext): void
  emitMany(events: readonly SimEvent[], ctx?: SpatialContext): void
  setBeds(beds: Bed[]): void
  clear(): void
  dispose(): void
}

const DEFAULT_VIEWPORT_WIDTH = 848

function panForX(x: number, viewportWidth = DEFAULT_VIEWPORT_WIDTH): Position {
  if (!Number.isFinite(x)) return { pan: 0, distance: 0.1 }
  const width = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : DEFAULT_VIEWPORT_WIDTH
  const half = Math.max(1, width / 2)
  const norm = x / half
  return {
    pan: clamp(norm, -0.85, 0.85),
    distance: clamp(0.05 + Math.abs(norm) * 0.22, 0.05, 0.4),
  }
}

/** Map a vessel's horizontal bench position to stereo pan [-0.85, 0.85], falling back to centered 0. */
function positionFor(event: SimEvent, ctx?: SpatialContext): Position {
  if (event.vesselId == null || !ctx?.vessels?.length) return { pan: 0, distance: 0.1 }
  const vessel = ctx.vessels.find((v) => v.id === event.vesselId)
  if (!vessel) return { pan: 0, distance: 0.1 }
  return panForX(vessel.x, ctx.viewportWidth)
}

/** Map a simulation event to its primary procedural WebAudio cue. */
export function cueForEvent(event: SimEvent, ctx?: SpatialContext): Cue | null {
  const pos = positionFor(event, ctx)
  const cue = (kind: Cue['kind'], duration: number, intensity: number, extra: Partial<Cue> = {}): Cue => ({
    kind,
    ...pos,
    duration,
    intensity,
    ...extra,
  })
  switch (event.type) {
    case 'reaction-start':
      // Silent neutralization or non-gas reactions should never bubble.
      if (event.data?.gas) return cue('effervescence', 0.55, 0.55)
      if (event.data?.sparks || event.data?.flameColor) return cue('spark-crackle', 0.65, 0.65)
      if (event.data?.precipitate) return cue('settling', 0.6, 0.45)
      return null
    case 'reaction-progress':
      if (event.data?.sparks) return cue('spark-crackle', 0.45, 0.5)
      return null
    case 'gas-evolve':
      return cue('effervescence', 0.6, 0.7, { count: 8 })
    case 'precipitation':
      return cue('settling', 0.8, 0.6)
    case 'dissolution':
      // Dry grinding stays granular; liquid dissolution uses a gentle liquid swirl.
      if (event.data?.grind) return cue('grains', 0.45, 0.5)
      return cue('dissolve', 0.55, 0.4)
    case 'phase-boil':
      return cue('steam', 0.8, 0.7)
    case 'flow': {
      if (event.data?.gas) return cue('gas-pulse', 0.35, 0.45)
      const vol = typeof event.data?.volumeMl === 'number' ? event.data.volumeMl : undefined
      if (event.data?.stopcock || event.data?.indicator || (vol != null && vol < 0.2)) {
        return cue('drop', 0.25, 0.5, { count: 1 })
      }
      return cue('pour', 0.5, 0.55)
    }
    case 'gas-flow':
      return cue('gas-pulse', 0.35, 0.4)
    case 'suck-back-alert':
      return cue('suction', 0.9, 1)
    case 'vessel-crack':
    case 'glass-crack':
      return cue('glass-shatter', 0.9, 1)
    case 'explosion':
      return cue('flash', 1, 1, { debris: Boolean(event.data?.cracked || event.data?.shatter) })
    case 'spill':
      return cue('splash', 0.6, 0.9)
    case 'phase-split':
    case 'extraction':
      return cue('pour', 0.5, 0.45)
    case 'heating':
      if (event.data?.active === true) return cue('ignite', 0.42, 0.55)
      if (event.data?.active === false) return cue('valve-close', 0.22, 0.4)
      return cue('heater', 0.5, 0.35)
    case 'stopcock':
      return cue(event.data?.state === 'closed' ? 'valve-close' : 'valve-open', 0.2, 0.45)
    case 'temperature-change':
      return null
    case 'compliance-violation':
      return cue(
        'compliance-warn',
        0.5,
        event.severity === 'danger' ? 0.85 : event.severity === 'warning' ? 0.55 : 0.35,
      )
    case 'notice': {
      const splint = event.data?.splintResult ?? event.data?.splint
      if (splint === 'pop') return cue('h2-pop', 0.22, 0.9)
      if (splint === 'relight') return cue('ignite', 0.4, 0.65)
      if (splint === 'extinguish') return cue('snuff', 0.3, 0.5)
      if (event.data?.ignite || event.data?.flameColors) return cue('ignite', 0.38, 0.55)
      return null
    }
    default:
      return null
  }
}

/** Map a simulation event to one or more procedural cues (e.g. explosion + shattering glass). */
export function cuesForEvent(event: SimEvent, ctx?: SpatialContext): Cue[] {
  const lead = cueForEvent(event, ctx)
  if (!lead) return []
  const cues: Cue[] = [lead]
  if (event.type === 'explosion' && (event.data?.cracked || event.data?.shatter)) {
    cues.push({
      kind: 'glass-shatter',
      pan: lead.pan,
      distance: lead.distance,
      delay: 0.04,
      duration: 0.95,
      intensity: 0.95,
    })
  }
  return cues
}

const liquidVolumeOf = (v: WorldVessel) =>
  (v.chem.aqueous?.volumeMl ?? 0) + (v.chem.organic?.volumeMl ?? 0)

const totalGasMmolOf = (v: WorldVessel) =>
  Object.values(v.chem.gasMmol ?? {}).reduce((sum, n) => sum + (Number.isFinite(n) && n > 0 ? n : 0), 0)

const bedWeight = (bed: Bed) => {
  const base: Record<LoopKind, number> = {
    'simmer-bed': 0.9,
    'gas-water': 0.85,
    'jet-bed': 0.82,
    'burner-bed': 0.78,
    'gas-air': 0.62,
    'fume-hood-bed': 0.55,
    'lamp-bed': 0.5,
  }
  return base[bed.kind] + bed.energy * 0.2 - bed.distance * 0.5
}

/** Compute continuous ambient sound beds directly from a core-sim WorldState. */
export function computeWorldBeds(world: WorldState, viewportWidth = DEFAULT_VIEWPORT_WIDTH): Bed[] {
  const beds: Bed[] = []
  const byId = new Map(world.vessels.map((v) => [v.id, v]))
  const push = (id: string, kind: LoopKind, pos: Position, energy: number) => {
    beds.push({ id, kind, energy: clamp(energy, 0.05, 1), ...pos })
  }

  if (world.fumeHood) {
    push('fume-hood', 'fume-hood-bed', { pan: 0, distance: 0.2 }, 0.55)
  }

  const pipedSources = new Set<number>()
  for (const edge of world.graph?.edges ?? []) {
    if (edge.kind !== 'gas-tube') continue
    const source = byId.get(edge.from.vesselId)
    const target = byId.get(edge.to.vesselId)
    if (!source || !target) continue
    const gas = totalGasMmolOf(source)
    if (gas <= 0.05) continue
    pipedSources.add(source.id)
    const targetHasLiquid = liquidVolumeOf(target) > 0.1
    push(
      `gas-pipe:${edge.id}`,
      targetHasLiquid ? 'gas-water' : 'gas-air',
      panForX(target.x, viewportWidth),
      clamp(gas / 1.5, 0.3, 1),
    )
  }

  for (const v of world.vessels) {
    const pos = panForX(v.x, viewportWidth)
    const heating = Boolean(v.on || v.heat?.active)
    if (v.key === 'lamp' && heating) {
      push(`lamp:${v.id}`, 'lamp-bed', pos, 0.55)
    } else if (v.key === 'burner' && heating) {
      push(`burner:${v.id}`, 'burner-bed', pos, 0.72)
    } else if (v.key === 'gasBag' && v.on) {
      push(`jet:${v.id}`, 'jet-bed', pos, 0.75)
    }

    const liquidVol = liquidVolumeOf(v)
    if (liquidVol > 0.1 && !v.sealed && v.chem.temperatureC >= 85) {
      const energy = clamp((v.chem.temperatureC - 80) / 25, 0.3, 1)
      push(`simmer:${v.id}`, 'simmer-bed', pos, energy)
    }

    if (!v.sealed && liquidVol > 0.1 && !pipedSources.has(v.id)) {
      const gas = totalGasMmolOf(v)
      if (gas > 0.05) {
        push(`gas:${v.id}`, 'gas-water', pos, clamp(gas / 1.5, 0.25, 0.9))
      }
    }
  }

  return beds.sort((a, b) => bedWeight(b) - bedWeight(a))
}

/** Sync continuous ambient beds from WorldState into the shared WebAudio mixer. */
export function syncWorldBeds(world: WorldState, viewportWidth = DEFAULT_VIEWPORT_WIDTH): Bed[] {
  const next = computeWorldBeds(world, viewportWidth)
  setSoundBeds(next)
  return next
}

const foleyPresets: Record<LabFoleyAction, Omit<Cue, 'pan' | 'distance'>> = {
  pickup: { kind: 'glass-light', intensity: 0.35, duration: 0.16 },
  place: { kind: 'glass-deep', intensity: 0.52, duration: 0.28 },
  'cap-open': { kind: 'cap-open', intensity: 0.65, duration: 0.24 },
  'cap-close': { kind: 'cap-close', intensity: 0.62, duration: 0.22 },
  couple: { kind: 'couple', intensity: 0.65, duration: 0.26 },
  detach: { kind: 'detach', intensity: 0.58, duration: 0.22 },
  stir: { kind: 'stir', intensity: 0.55, duration: 0.65, group: 'foley-stir' },
  scoop: { kind: 'scoop', intensity: 0.6, duration: 0.3 },
  weigh: { kind: 'weigh', intensity: 0.6, duration: 0.28 },
  drop: { kind: 'drop', intensity: 0.55, duration: 0.18, count: 1 },
  pour: { kind: 'pour', intensity: 0.6, duration: 0.52 },
  ignite: { kind: 'ignite', intensity: 0.72, duration: 0.42 },
  undo: { kind: 'undo', intensity: 0.5, duration: 0.2 },
  redo: { kind: 'redo', intensity: 0.5, duration: 0.2 },
  snap: { kind: 'metal', intensity: 0.5, duration: 0.16, size: 0.25 },
}

/** Trigger crisp procedural lab interaction Foley at the given stereo pan [-0.85, 0.85]. */
export function playLabFoley(action: LabFoleyAction, pan = 0): Cue {
  const safePan = Number.isFinite(pan) ? clamp(pan, -0.85, 0.85) : 0
  const cue: Cue = {
    ...foleyPresets[action],
    pan: safePan,
    distance: 0.08,
  }
  playSound(cue)
  return cue
}

export function createAudioDirector(): AudioDirector {
  let subscribed = true
  return {
    emit(event, ctx) {
      if (!subscribed) return
      for (const cue of cuesForEvent(event, ctx)) playSound(cue)
    },
    emitMany(events, ctx) {
      if (!subscribed) return
      for (const event of events) {
        for (const cue of cuesForEvent(event, ctx)) playSound(cue)
      }
    },
    setBeds(beds) {
      if (subscribed) setSoundBeds(beds)
    },
    clear() {
      clearSoundScene()
    },
    dispose() {
      subscribed = false
      clearSoundScene()
    },
  }
}
