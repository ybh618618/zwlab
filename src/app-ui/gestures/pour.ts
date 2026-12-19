/** Continuous pour tilt → flow-rate mapping used by the bench pour controls. */
export function tiltToFlow(tilt: number): number {
  const t = Math.max(0, Math.min(1, tilt))
  return Math.round((0.15 + 0.85 * t) * 100) / 100
}

export function pourRatePerSecond(volumeMl: number, tilt: number, mode = '倾倒') {
  const base = mode === '滴加' ? 1 : mode === '移取' ? 4 : 8
  return Math.max(0.05, volumeMl * 0.08 * tiltToFlow(tilt) * (base / 8))
}

export function tiltFromDelta(dyPx: number, trackHeight: number) {
  return Math.max(0, Math.min(1, dyPx / Math.max(1, trackHeight)))
}

/** Flow multiplier for a continuous pour angle (0..1); default full-open preserves legacy amounts. */
export function pourFlowFactor(tilt: number) {
  return tilt <= 0.02 ? 1 : tiltToFlow(tilt)
}
