import { useEffect } from 'react'
import { stopAudioBeds, syncWorldAudioBeds } from './audio'
import { actions, useV2 } from './store'

export const SIM_STEP_MS = 50

let timer: ReturnType<typeof setInterval> | undefined
let subscribers = 0

export function isSimulationRunning(): boolean {
  return timer !== undefined
}

/**
 * Start the fixed 50 ms simulation loop. Idempotent: repeated calls share one timer and return
 * independent release functions. The store's `paused` flag stops stepping without stopping the loop.
 */
export function startSimulation(intervalMs: number = SIM_STEP_MS): () => void {
  if (timer === undefined && typeof setInterval === 'function') {
    const every = Math.max(10, Number.isFinite(intervalMs) ? intervalMs : SIM_STEP_MS)
    timer = setInterval(() => {
      try {
        const s = useV2.getState()
        if (s.paused) {
          syncWorldAudioBeds(s.world, { enabled: s.sound, paused: true, continuous: s.continuousSound })
          return
        }
        s.step(SIM_STEP_MS)
        const next = useV2.getState()
        syncWorldAudioBeds(next.world, {
          enabled: next.sound,
          paused: next.paused,
          continuous: next.continuousSound,
        })
      } catch {
        /* keep the loop alive if a single step fails */
      }
    }, every)
  }
  subscribers++
  let released = false
  return () => {
    if (released) return
    released = true
    subscribers = Math.max(0, subscribers - 1)
    if (subscribers === 0) stopSimulation()
  }
}

export function stopSimulation(): void {
  if (timer !== undefined) {
    clearInterval(timer)
    timer = undefined
  }
  subscribers = 0
  stopAudioBeds()
}

/** Convenience hook for components; the app shell owns the primary loop. */
export function useSimulationLoop(enabled = true): void {
  useEffect(() => {
    if (!enabled) return
    return startSimulation()
  }, [enabled])
}

export function setPaused(paused: boolean): void {
  useV2.getState().setUi({ paused })
}

export function togglePaused(): void {
  const state = useV2.getState()
  state.setUi({ paused: !state.paused })
}

export function setTimeScale(timeScale: number): boolean {
  return actions.setTimeScale(timeScale)
}

export function fastForward(maxSeconds = 30): boolean {
  return actions.fastForward(maxSeconds)
}
