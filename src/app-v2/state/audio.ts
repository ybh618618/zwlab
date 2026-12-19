import type { SimEvent } from '../../core-sim'
import { playSound } from '../../audio'
import { cueForEvent } from '../../audio/director'
import type { Cue } from '../../model/audio/mixer'

/** Map simulation events to procedural audio cues via src/audio (legacy mixer reuse). */
export function eventCues(events: readonly SimEvent[]): Cue[] {
  const cues: Cue[] = []
  for (const event of events) {
    try {
      const cue = cueForEvent(event)
      if (cue) cues.push(cue)
    } catch {
      /* audio mapping must never break simulation */
    }
  }
  return cues
}

export function playCue(cue: Cue): boolean {
  try {
    playSound(cue)
    return true
  } catch {
    return false
  }
}

export interface PlayEventOptions {
  enabled?: boolean
  /** Suppress continuous/burst cues for reduced-motion users. */
  reducedMotion?: boolean
}

/** Play cues for a batch of events; returns the cues that were mapped. Never throws. */
export function playEventSounds(events: readonly SimEvent[], opts: PlayEventOptions = {}): Cue[] {
  const cues = eventCues(events)
  if (!cues.length || opts.enabled === false) return cues
  for (const cue of cues) {
    if (opts.reducedMotion && (cue.kind === 'flash' || cue.kind === 'glass-deep')) continue
    playCue(cue)
  }
  return cues
}

/** Stop any continuous sound beds started by the shared mixer. */
export function stopAudioBeds(): void {
  try {
    // setSoundBeds([]) is exported by the shared audio module; guarded because audio is optional.
    void import('../../audio').then((mod) => {
      const setBeds = (mod as { setSoundBeds?: (beds: unknown[]) => void }).setSoundBeds
      if (typeof setBeds === 'function') setBeds([])
    }).catch(() => {})
  } catch {
    /* ignore */
  }
}
