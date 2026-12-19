import type { SimEvent, WorldState } from '../../core-sim'
import { playSound, setSoundBeds, getSoundSettings } from '../../audio'
import {
  cuesForEvent,
  playLabFoley,
  syncWorldBeds,
  type LabFoleyAction,
  type SpatialContext,
} from '../../audio/director'
import type { Cue } from '../../audio/mixer'

export const DEFAULT_AUDIO_VIEWPORT_WIDTH = 1100

/** Build a SpatialContext from a WorldState so stereo panning matches vessel bench positions. */
export function spatialContextForWorld(
  world: Pick<WorldState, 'vessels'>,
  viewportWidth = DEFAULT_AUDIO_VIEWPORT_WIDTH,
): SpatialContext {
  return {
    vessels: world.vessels.map((v) => ({ id: v.id, x: v.x })),
    viewportWidth,
  }
}

/** Map simulation events to procedural audio cues via src/audio with optional spatial panning. */
export function eventCues(events: readonly SimEvent[], ctx?: SpatialContext): Cue[] {
  const cues: Cue[] = []
  for (const event of events) {
    try {
      const mapped = cuesForEvent(event, ctx)
      if (mapped.length) cues.push(...mapped)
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
  /** Optional spatial context for stereo bench panning. */
  ctx?: SpatialContext
  /** Optional world snapshot (used to build SpatialContext when ctx is omitted). */
  world?: Pick<WorldState, 'vessels'>
  viewportWidth?: number
}

/** Play cues for a batch of events; returns the cues that were mapped. Never throws. */
export function playEventSounds(events: readonly SimEvent[], opts: PlayEventOptions = {}): Cue[] {
  const ctx = opts.ctx ?? (opts.world ? spatialContextForWorld(opts.world, opts.viewportWidth) : undefined)
  const cues = eventCues(events, ctx)
  if (!cues.length || opts.enabled === false) return cues
  for (const cue of cues) {
    if (opts.reducedMotion && (cue.kind === 'flash' || cue.kind === 'glass-deep' || cue.kind === 'glass-shatter')) continue
    playCue(cue)
  }
  return cues
}

export interface SyncBedsOptions {
  enabled?: boolean
  paused?: boolean
  continuous?: boolean
  viewportWidth?: number
}

/** Sync continuous ambient beds from WorldState; stops beds immediately when paused, muted, or disabled. */
export function syncWorldAudioBeds(world: WorldState, opts: SyncBedsOptions = {}): void {
  try {
    const settings = getSoundSettings()
    const enabled = opts.enabled ?? settings.enabled
    const continuous = opts.continuous ?? settings.continuous
    if (!enabled || !continuous || opts.paused) {
      setSoundBeds([])
      return
    }
    syncWorldBeds(world, opts.viewportWidth ?? DEFAULT_AUDIO_VIEWPORT_WIDTH)
  } catch {
    /* ignore audio errors in headless/Node environments */
  }
}

/** Trigger crisp procedural lab interaction Foley when sound is enabled. */
export function triggerFoley(
  action: LabFoleyAction,
  vesselX?: number,
  viewportWidth = DEFAULT_AUDIO_VIEWPORT_WIDTH,
  enabled?: boolean,
): void {
  try {
    const isEnabled = enabled ?? getSoundSettings().enabled
    if (!isEnabled) return
    const pan =
      vesselX !== undefined && Number.isFinite(vesselX)
        ? Math.max(-0.85, Math.min(0.85, vesselX / Math.max(1, viewportWidth / 2)))
        : 0
    playLabFoley(action, pan)
  } catch {
    /* ignore audio errors in headless/Node environments */
  }
}

/** Stop any continuous sound beds started by the shared mixer. */
export function stopAudioBeds(): void {
  try {
    setSoundBeds([])
  } catch {
    /* ignore */
  }
}
