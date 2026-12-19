import { cloneLab } from './queries'
import { commit, replace, resetExperiment, undo } from './history'
import { shiftSelection } from './lab'
import { get, set, useLab } from './runtime'
import type { Keyframe } from './types'

/** Ordered UI command queue; lets actions be queued before the store is ready. */
export const commandQueue: { pending: Array<() => void>; running: boolean } = {
  pending: [],
  running: false,
}
export function enqueueCommand(fn: () => void) {
  commandQueue.pending.push(fn)
  if (!commandQueue.running) flushCommands()
}
export function flushCommands() {
  commandQueue.running = true
  try {
    while (commandQueue.pending.length) {
      const fn = commandQueue.pending.shift()!
      try {
        fn()
      } catch (error) {
        console.error('command failed', error)
      }
    }
  } finally {
    commandQueue.running = false
  }
}

let lastNudgeAt = 0
let nudging = false
useLab.subscribe((s, prev) => {
  if (s.lab !== prev.lab && !nudging) lastNudgeAt = 0
})

/** Arrow-key micro adjustments: multi-select + holder linkage + merged into one undo step. */
export function nudgeSelection(dx: number, dy: number, ids?: number[]) {
  const state = get()
  if (state.incident) return false
  const targetIds = ids?.length
    ? ids
    : state.selection.length
      ? state.selection
      : state.lab.selected
        ? [state.lab.selected]
        : []
  if (!targetIds.length) return false
  const now = Date.now()
  const merge = now - lastNudgeAt < 700
  nudging = true
  try {
    const ok = commit((l) => shiftSelection(l, targetIds, dx, dy), !merge)
    if (ok) lastNudgeAt = Date.now()
    return ok
  } finally {
    nudging = false
  }
}

export function canUndo() {
  return get().past.length > 0 && !get().incident
}
export function canRedo() {
  return get().future.length > 0 && !get().incident
}

export function captureKeyframe(label?: string): Keyframe {
  const { lab, keyframes } = get()
  const keyframe: Keyframe = {
    label: label || `快照 ${keyframes.length + 1}`,
    atMs: get().simTimeMs || 0,
    lab: cloneLab(lab),
  }
  set({ keyframes: [...keyframes, keyframe] })
  return keyframe
}
export function restoreKeyframe(index: number) {
  const keyframe = get().keyframes[index]
  if (!keyframe || get().incident) return false
  commit(() => cloneLab(keyframe.lab))
  return true
}
export function clearKeyframes() {
  set({ keyframes: [] })
}

export { resetExperiment, undo, replace }
export function redo() {
  undo(false)
}
export function historyStatus() {
  const { past, future } = get()
  return { past: past.length, future: future.length, canUndo: past.length > 0, canRedo: future.length > 0 }
}
