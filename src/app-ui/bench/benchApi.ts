import type { BenchSceneHandle } from '../../renderer-3d/benchScene'

let api: BenchSceneHandle | null = null

export function setBenchApi(next: BenchSceneHandle | null) {
  api = next
}
export function getBenchApi() {
  return api
}
export function setBenchCobaltGlass(on: boolean) {
  try {
    api?.setCobaltGlass(on)
  } catch {
    /* renderer unavailable */
  }
}
export function setBenchFumeHood(on: boolean) {
  try {
    api?.setFumeHood(on)
  } catch {
    /* renderer unavailable */
  }
}
export function toggleBenchCamera() {
  try {
    return api?.toggleCameraMode()
  } catch {
    return undefined
  }
}
export function getBenchCamera() {
  try {
    return api?.getCameraMode() ?? 'perspective'
  } catch {
    return 'perspective'
  }
}
export function resetBenchView() {
  try {
    api?.resetView()
  } catch {
    /* ignore */
  }
}
