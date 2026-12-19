import type { SimEvent } from '../core-sim/types'
import { playSound, setSoundBeds, clearSoundScene } from '../model/audio'
import type { Bed, Cue } from '../model/audio/mixer'

export interface AudioDirector {
  emit(event: SimEvent): void
  emitMany(events: readonly SimEvent[]): void
  setBeds(beds: Bed[]): void
  clear(): void
  dispose(): void
}

/** Derive a stable stereo position from a vessel id for event-driven sound. */
function positionFor(event: SimEvent): { pan: number; distance: number } {
  if (event.vesselId == null) return { pan: 0, distance: 0.15 }
  const seed = Math.abs(Math.imul(event.vesselId, 2654435761)) % 1000
  return { pan: (seed / 999) * 1.2 - 0.6, distance: 0.05 + (seed % 37) / 100 }
}

/** Map simulation events to the existing procedural WebAudio mixer. */
export function cueForEvent(event: SimEvent): Cue | null {
  const pos = positionFor(event)
  const cue = (kind: Cue['kind'], duration: number, intensity: number, extra: Partial<Cue> = {}): Cue => ({
    kind,
    ...pos,
    duration,
    intensity,
    ...extra,
  })
  switch (event.type) {
    case 'reaction-start':
      return cue('effervescence', 0.5, 0.5)
    case 'gas-evolve':
      return cue('effervescence', 0.6, 0.7, { count: 8 })
    case 'precipitation':
      return cue('settling', 0.8, 0.6)
    case 'dissolution':
      return cue('grains', 0.45, 0.45)
    case 'phase-boil':
      return cue('steam', 0.8, 0.7)
    case 'flow':
    case 'gas-flow':
      return cue('gas-pulse', 0.35, 0.4)
    case 'suck-back-alert':
      return cue('suction', 0.9, 1)
    case 'vessel-crack':
    case 'glass-crack':
      return cue('glass-deep', 0.7, 1)
    case 'explosion':
      return cue('flash', 1, 1)
    case 'spill':
      return cue('splash', 0.6, 0.9)
    case 'phase-split':
    case 'extraction':
      return cue('pour', 0.5, 0.45)
    case 'heating':
      return cue('heater', 0.5, 0.35)
    case 'stopcock':
      return cue('valve-open', 0.2, 0.45)
    case 'temperature-change':
      return null
    case 'compliance-violation':
      return event.severity === 'danger' ? cue('flash', 0.6, 0.9) : cue('finish', 0.3, 0.3)
    default:
      return null
  }
}

export function createAudioDirector(): AudioDirector {
  let subscribed = true
  return {
    emit(event) {
      if (!subscribed) return
      const cue = cueForEvent(event)
      if (cue) playSound(cue)
    },
    emitMany(events) {
      if (!subscribed) return
      for (const event of events) {
        const cue = cueForEvent(event)
        if (cue) playSound(cue)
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
