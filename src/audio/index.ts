import { create } from 'zustand'
import { LabMixer, type Bed, type Cue } from './mixer'
import { clamp } from './patches'

export {
  createAudioDirector,
  cueForEvent,
  cuesForEvent,
  computeWorldBeds,
  syncWorldBeds,
  playLabFoley,
  type AudioDirector,
  type SpatialContext,
  type LabFoleyAction,
} from './director'
export type { Bed, Cue, Position } from './mixer'
export type { Sound, LoopKind, PatchOptions } from './patches'

const enabledKey = 'zhiwei.sound.1'
const volumeKey = 'zhiwei.sound.volume.1'
const bedsKey = 'zhiwei.sound.beds.1'
const defaultVolume = 72
function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* session only */
  }
}
const storedVolume = Number(read(volumeKey) ?? defaultVolume)
export const useSound = create(() => ({
  enabled: read(enabledKey) !== 'off',
  volume: Number.isFinite(storedVolume) ? clamp(storedVolume, 0, 100) : defaultVolume,
  continuous: read(bedsKey) !== 'off',
}))
let ctx: AudioContext | undefined,
  mixer: LabMixer | undefined,
  unlocking = false
let beds: Bed[] = [],
  pageActive = true
let pending: { cue: Cue; queued: number }[] = []
const visible = () => pageActive && typeof document !== 'undefined' && !document.hidden
const audible = () => {
  const { enabled, volume } = useSound.getState()
  return enabled && volume > 0 && visible()
}
function apply(immediate = false) {
  const { volume, continuous } = useSound.getState()
  const active = audible()
  mixer?.level(active ? volume / 100 : 0, immediate)
  if (!active) {
    pending = []
    mixer?.silence()
  } else if (ctx?.state === 'running') mixer?.ambience(continuous ? beds : [])
}
function unlock() {
  if (!audible() || unlocking || ctx?.state === 'running') return
  try {
    if (!ctx || ctx.state === 'closed') {
      const Audio =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Audio) return
      const context = new Audio({ latencyHint: 'interactive' })
      ctx = context
      mixer = new LabMixer(context)
      apply(true)
      context.addEventListener('statechange', () => {
        if (ctx === context && ctx.state === 'running') apply()
      })
    }
    const ready = () => {
      unlocking = false
      const queued = pending
      pending = []
      apply()
      if (audible() && ctx?.state === 'running') {
        const now = performance.now()
        for (const item of queued) if (now - item.queued < 180) mixer?.play(item.cue)
      }
    }
    if (ctx.state === 'running') ready()
    else {
      unlocking = true
      // Resume can stay pending while the browser denies audio; allow another gesture to retry.
      const context = ctx
      void context.resume().then(ready, () => {
        unlocking = false
        pending = []
      })
      queueMicrotask(() => {
        unlocking = false
      })
    }
  } catch {
    unlocking = false
    pending = []
  }
}
export function installSound() {
  const gesture = (event: Event) => {
    if (!event.isTrusted) return
    unlock()
  }
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'click'])
    window.addEventListener(type, gesture, true)
  document.addEventListener('visibilitychange', () => apply())
  window.addEventListener('pagehide', () => {
    pageActive = false
    apply()
  })
  window.addEventListener('pageshow', () => {
    pageActive = true
    apply()
  })
}
export function getSoundSettings(): { enabled: boolean; volume: number; continuous: boolean } {
  const { enabled, volume, continuous } = useSound.getState()
  return { enabled, volume, continuous }
}
export function switchSound() {
  const enabled = !useSound.getState().enabled
  useSound.setState({ enabled })
  write(enabledKey, enabled ? 'on' : 'off')
  apply()
  if (enabled) {
    unlock()
    playSound({ kind: 'enable' })
  }
}
export function setSoundVolume(value: number) {
  if (!Number.isFinite(value)) return
  const volume = Math.round(clamp(value, 0, 100))
  useSound.setState({ volume })
  write(volumeKey, String(volume))
  apply()
  if (volume > 0 && navigator.userActivation?.isActive) unlock()
}
export function switchContinuous() {
  const continuous = !useSound.getState().continuous
  useSound.setState({ continuous })
  write(bedsKey, continuous ? 'on' : 'off')
  apply()
}
export function playSound(cue: Cue) {
  if (!audible() || !mixer) return
  try {
    if (ctx?.state === 'running') mixer.play(cue)
    else if (ctx && ctx.state !== 'closed') {
      const now = performance.now()
      pending = pending.filter((item) => now - item.queued < 180).slice(-7)
      pending.push({ cue, queued: now })
    }
  } catch {
    /* audio permission or device unavailable */
  }
}
export function cancelSound(group: string) {
  pending = pending.filter(({ cue }) => cue.group !== group)
  mixer?.cancel(group)
}
export function setSoundBeds(next: Bed[]) {
  beds = next
  if (ctx?.state === 'running' && audible() && useSound.getState().continuous) mixer?.ambience(next)
}
export function clearSoundScene() {
  pending = []
  mixer?.silence()
}
