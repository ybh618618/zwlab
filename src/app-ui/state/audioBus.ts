import { playSound } from '../../model/audio'
import { objectPoint, reactionSounds, spatial, vesselSize } from '../../model/audio/scenes'
import type { Cue } from '../../model/audio/mixer'
import type { Sound } from '../../model/audio/patches'
import type { Effect } from '../../model/phenomena'
import type { Vessel } from '../../model/engine'
import { batchState } from './batch'
import { get } from './runtime'

export function benchSound(sound: Sound | Cue, v?: Vessel, point?: { x: number; y: number }) {
  const cue = typeof sound === 'string' ? { kind: sound } : sound
  const { view, viewport } = get()
  const position = point ?? (v && objectPoint(v))
  const located: Cue = {
    ...(v ? { size: vesselSize(v) } : {}),
    ...(position && spatial(position, view, viewport)),
    ...cue,
  }
  if (batchState.audio) batchState.audio.push(located)
  else playSound(located)
}

export function soundReaction(effect: Effect | undefined, v: Vessel, offset = 0) {
  for (const cue of reactionSounds(effect, v.vol > 0)) {
    benchSound(
      { ...cue, delay: offset + (cue.delay ?? 0), ...(cue.kind === 'gas-pulse' ? { size: 0 } : {}) },
      v,
    )
  }
}
