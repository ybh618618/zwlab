import { role } from '../../model/engine'
import { benchSensorSample } from './sensors'
import { commit } from './history'
import { tickGasBags, tickHeating, tickStopcocks } from './lab'
import { get, set } from './runtime'
import type { LabVessel } from './schema'

export const SIM_STEP_MS = 50
export const MAX_STEPS_PER_FRAME = 8
const HEAT_PERIOD_MS = 610
const GAS_PERIOD_MS = 740
const STOPCOCK_PERIOD_MS = 250
const SENSOR_PERIOD_MS = 500
const PUBLISH_PERIOD_MS = 500

let accumulator = 0
let heatAccumulator = 0
let gasAccumulator = 0
let stopcockAccumulator = 0
let sensorAccumulator = 0
let clockMs = 0
let lastPublished = 0

export function resetSimulationAccumulators() {
  accumulator = 0
  heatAccumulator = 0
  gasAccumulator = 0
  stopcockAccumulator = 0
  sensorAccumulator = 0
  clockMs = 0
  lastPublished = 0
  if (get().simTimeMs !== 0) set({ simTimeMs: 0 })
}

/** Keep the local fixed-step clock in sync with resets/replacements of the UI store clock. */
function syncClock() {
  const ui = get().simTimeMs
  if (ui < lastPublished) {
    clockMs = ui
    lastPublished = ui
    accumulator = heatAccumulator = gasAccumulator = stopcockAccumulator = sensorAccumulator = 0
  } else if (ui > lastPublished) {
    lastPublished = ui
    clockMs = Math.max(clockMs, ui)
  }
}

function publish(force = false) {
  if (!force && clockMs - lastPublished < PUBLISH_PERIOD_MS) return
  if (get().simTimeMs === clockMs) return
  lastPublished = clockMs
  set({ simTimeMs: clockMs })
}

/** Advance the simulation by one fixed step (50 ms of simulated time). */
export function stepSimulation(dtMs = SIM_STEP_MS) {
  const state = get()
  if (state.dialog || state.incident || state.paused || state.timeScale <= 0) return
  syncClock()
  clockMs += dtMs
  const activeClock = state.lab.items.some((item) => role(item) === 'timer' && item.on)
  // Only commit the lab when a saved relative clock is actually running; idle time is memory-only.
  if (activeClock) {
    commit((l) => {
      l.timeMs = clockMs
      for (const item of l.items) {
        if (role(item) === 'timer' && item.on) {
          const v = item as LabVessel
          v.elapsed = Math.max(0, (v.elapsed || 0) + dtMs)
        }
      }
    }, false)
  }
  heatAccumulator += dtMs
  if (heatAccumulator >= HEAT_PERIOD_MS) {
    heatAccumulator -= HEAT_PERIOD_MS
    tickHeating()
  }
  gasAccumulator += dtMs
  if (gasAccumulator >= GAS_PERIOD_MS) {
    gasAccumulator -= GAS_PERIOD_MS
    tickGasBags()
  }
  stopcockAccumulator += dtMs
  if (stopcockAccumulator >= STOPCOCK_PERIOD_MS) {
    stopcockAccumulator -= STOPCOCK_PERIOD_MS
    tickStopcocks(STOPCOCK_PERIOD_MS)
  }
  sensorAccumulator += dtMs
  if (sensorAccumulator >= SENSOR_PERIOD_MS) {
    sensorAccumulator -= SENSOR_PERIOD_MS
    if (get().sensorRecording) recordSensorSample()
  }
}

/** Accumulator driven fixed-step pump; capped to avoid death spirals under heavy frames. */
export function pumpSimulation(realDtMs: number) {
  const { dialog, incident, paused, timeScale } = get()
  if (dialog || incident || paused || !(timeScale > 0)) return 0
  syncClock()
  accumulator += Math.min(Math.max(0, realDtMs), 500) * timeScale
  let steps = 0
  while (accumulator >= SIM_STEP_MS && steps < MAX_STEPS_PER_FRAME) {
    stepSimulation(SIM_STEP_MS)
    accumulator -= SIM_STEP_MS
    steps++
    if (get().incident || get().dialog) break
  }
  if (steps === MAX_STEPS_PER_FRAME) accumulator = 0
  if (steps > 0) publish(steps >= 2 || clockMs - lastPublished >= PUBLISH_PERIOD_MS)
  return steps
}

export function recordSensorSample() {
  const state = get()
  const tol = 0
  const t = Math.round((clockMs || state.simTimeMs) / 100) / 10 + tol
  const point = { ...benchSensorSample(state.lab), t }
  set((s) => ({
    sensorSamples: [...s.sensorSamples.slice(-499), point],
  }))
}

export function clearSensorSamples() {
  set({ sensorSamples: [] })
}

/** Fast-forward the fixed-step simulation until reactions/heating settle or the cap is reached. */
export function jumpToEquilibrium(maxSteps = 160) {
  const wasPaused = get().paused
  set({ paused: false })
  try {
    syncClock()
    for (let i = 0; i < maxSteps; i++) {
      if (get().incident || get().dialog) break
      stepSimulation(SIM_STEP_MS)
    }
  } finally {
    publish(true)
    if (wasPaused) set({ paused: true })
  }
  return clockMs
}

let started = false
let raf = 0
let lastFrame = 0

export function startSimulationLoop() {
  if (started || typeof requestAnimationFrame === 'undefined') return () => {}
  started = true
  lastFrame = 0
  const frame = (now: number) => {
    const dt = lastFrame ? now - lastFrame : 16
    lastFrame = now
    pumpSimulation(dt)
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  return () => {
    started = false
    cancelAnimationFrame(raf)
  }
}
