import * as T from 'three'
import type { RendererVessel } from './types'
import { createUnits, lights } from './units'
import { getSharedRenderer, sharedRendererSource, type SharedRendererHost } from './sharedRenderer'

export const THUMBNAIL_SIZE = 144
/** Keep only a small LRU cache of data URLs; GPU render targets are released after each batch. */
export const THUMBNAIL_CACHE_LIMIT = 48
export const MIN_VISIBLE_THUMBNAIL_PIXELS = 16
export const THUMBNAIL_ALPHA_THRESHOLD = 20

/** Returns false when a WebGL readback buffer is effectively blank/transparent. */
export function hasVisibleThumbnailPixels(
  rgba: Uint8Array | Uint8ClampedArray,
  minPixels = MIN_VISIBLE_THUMBNAIL_PIXELS,
  alphaThreshold = THUMBNAIL_ALPHA_THRESHOLD,
): boolean {
  let visible = 0
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] > alphaThreshold && ++visible >= minPixels) return true
  }
  return false
}

type ThumbScene = {
  scene: T.Scene
  assets: ReturnType<typeof createUnits>
  camera: T.OrthographicCamera
  bounds: T.Box3
  part: T.Box3
  center: T.Vector3
  extent: T.Vector3
}

type Job = { vessel: RendererVessel; listeners: Set<(url: string) => void> }
const cache = new Map<string, string>()
const queue = new Map<string, Job>()
let sceneInfo: ThumbScene | undefined
let renderTarget: T.WebGLRenderTarget | undefined
let pixels = new Uint8Array(THUMBNAIL_SIZE * THUMBNAIL_SIZE * 4)
let scratchCanvas: HTMLCanvasElement | undefined
let scratchContext: CanvasRenderingContext2D | null | undefined
let host: SharedRendererHost | undefined
let contextLost = false
let unavailable = false
let pending = 0
let initialized = false
let renderedCount = 0
let failedCount = 0
const contextCleanup: (() => void)[] = []

function buildScene(): ThumbScene {
  const scene = new T.Scene()
  lights(scene)
  const rim = new T.DirectionalLight(0xffffff, 1.8)
  rim.position.set(80, -40, 300)
  scene.add(rim)
  const assets = createUnits(scene)
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1200)
  return {
    scene,
    assets,
    camera,
    bounds: new T.Box3(),
    part: new T.Box3(),
    center: new T.Vector3(),
    extent: new T.Vector3(),
  }
}

function disposeScene() {
  sceneInfo?.assets.dispose()
  sceneInfo = undefined
}

function disposeTarget() {
  if (renderTarget) {
    renderTarget.dispose()
    renderTarget = undefined
  }
}

function ensureTarget(): T.WebGLRenderTarget | undefined {
  if (renderTarget) return renderTarget
  const renderer = host?.renderer
  if (!renderer) return undefined
  renderTarget = new T.WebGLRenderTarget(THUMBNAIL_SIZE, THUMBNAIL_SIZE, {
    type: T.UnsignedByteType,
    format: T.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  })
  renderTarget.texture.colorSpace = T.SRGBColorSpace
  pixels = new Uint8Array(THUMBNAIL_SIZE * THUMBNAIL_SIZE * 4)
  return renderTarget
}

function detachContextListeners() {
  for (const off of contextCleanup.splice(0)) off()
}

function attachContextListeners(next: SharedRendererHost) {
  detachContextListeners()
  const canvas = next.canvas
  const lost = (event: Event) => {
    event.preventDefault()
    contextLost = true
    disposeTarget()
  }
  const restored = () => {
    contextLost = false
    disposeTarget()
    // Rebuild the thumbnail scene/material cache after GL context restoration.
    disposeScene()
    sceneInfo = undefined
    scheduleFlush()
  }
  canvas.addEventListener('webglcontextlost', lost as EventListener)
  canvas.addEventListener('webglcontextrestored', restored)
  contextCleanup.push(() => {
    canvas.removeEventListener('webglcontextlost', lost as EventListener)
    canvas.removeEventListener('webglcontextrestored', restored)
  })
  contextLost = typeof next.renderer.getContext().isContextLost === 'function' && next.renderer.getContext().isContextLost()
}

function ensureRenderer(): boolean {
  const next = getSharedRenderer()
  if (!next) {
    unavailable = true
    return false
  }
  if (next !== host) {
    detachContextListeners()
    disposeTarget()
    host = next
    attachContextListeners(next)
    if (next.renderer.toneMapping !== T.NeutralToneMapping) next.renderer.toneMapping = T.NeutralToneMapping
  }
  return true
}

function touchCache(key: string, url: string) {
  if (cache.has(key)) cache.delete(key)
  cache.set(key, url)
  while (cache.size > THUMBNAIL_CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
}

function renderThumbnail(vessel: RendererVessel): string | undefined {
  const target = ensureTarget()
  const currentHost = host
  if (!target || !currentHost || currentHost.renderer.getContext().isContextLost()) return undefined
  if (!sceneInfo) sceneInfo = buildScene()
  const { scene, assets, camera, bounds, part, center, extent } = sceneInfo
  const model = assets.addUnit(vessel, true)
  try {
    const angle = [
      'rod',
      'pipette',
      'thermo',
      'spoon',
      'matchstick',
      'splint',
      'flame',
      'dropper',
    ].includes(vessel.key)
      ? 22
      : 0
    model.show({ vessel, left: 0, top: 0, scale: 1, angle }, true, 0)
    model.root.updateMatrixWorld(true)
    bounds.makeEmpty()
    model.root.traverseVisible((o) => {
      if (!(o instanceof T.Mesh)) return
      if (o instanceof T.InstancedMesh) {
        if (!o.count) return
        o.computeBoundingBox()
      }
      o.geometry.computeBoundingBox()
      const box = o instanceof T.InstancedMesh ? o.boundingBox : o.geometry.boundingBox
      if (box && !box.isEmpty()) bounds.union(part.copy(box).applyMatrix4(o.matrixWorld))
    })
    if (bounds.isEmpty()) return undefined
    bounds.getCenter(center)
    bounds.getSize(extent)
    const frame = Math.max(extent.x, extent.y) * 0.56
    camera.left = camera.bottom = -frame
    camera.right = camera.top = frame
    camera.position.set(center.x, center.y, 700)
    camera.updateProjectionMatrix()
    const renderer = currentHost.renderer
    const previousTarget = renderer.getRenderTarget()
    const previousColor = new T.Color()
    renderer.getClearColor(previousColor)
    const previousAlpha = renderer.getClearAlpha()
    try {
      renderer.setRenderTarget(target)
      renderer.setClearColor(0x000000, 0)
      renderer.clear(true, true, true)
      renderer.render(scene, camera)
      renderer.readRenderTargetPixels(target, 0, 0, THUMBNAIL_SIZE, THUMBNAIL_SIZE, pixels)
    } finally {
      renderer.setRenderTarget(previousTarget)
      renderer.setClearColor(previousColor, previousAlpha)
    }
    if (!hasVisibleThumbnailPixels(pixels)) return undefined
    if (!scratchCanvas) {
      scratchCanvas = document.createElement('canvas')
      scratchCanvas.width = THUMBNAIL_SIZE
      scratchCanvas.height = THUMBNAIL_SIZE
      scratchContext = scratchCanvas.getContext('2d')
    }
    if (!scratchContext) return undefined
    const image = scratchContext.createImageData(THUMBNAIL_SIZE, THUMBNAIL_SIZE)
    const rowBytes = THUMBNAIL_SIZE * 4
    for (let y = 0; y < THUMBNAIL_SIZE; y++) {
      const src = (THUMBNAIL_SIZE - 1 - y) * rowBytes
      image.data.set(pixels.subarray(src, src + rowBytes), y * rowBytes)
    }
    scratchContext.putImageData(image, 0, 0)
    return scratchCanvas.toDataURL('image/png')
  } finally {
    model.dispose()
  }
}

function flush() {
  pending = 0
  if (!queue.size) {
    disposeTarget()
    return
  }
  if (contextLost) return // wait for webglcontextrestored
  if (!initialized) {
    initialized = true
    ensureRenderer()
  } else {
    ensureRenderer()
  }
  if (unavailable && !host) {
    queue.clear()
    return
  }
  if (!host || contextLost) return
  const frameStart = typeof performance !== 'undefined' ? performance.now() : 0
  let count = 0
  const entries = [...queue]
  for (const [key, job] of entries) {
    if (!queue.has(key)) continue
    if (host.renderer.getContext().isContextLost()) {
      contextLost = true
      disposeTarget()
      // Put the job back so it can render after the context is restored.
      queue.set(key, job)
      return
    }
    queue.delete(key)
    try {
      const url = renderThumbnail(job.vessel)
      if (url) {
        renderedCount++
        touchCache(key, url)
        for (const listener of job.listeners) listener(url)
      } else {
        failedCount++
      }
    } catch {
      failedCount++
      /* Keep the SVG fallback usable if snapshot rendering fails. */
    }
    if (++count >= 4 || (frameStart && performance.now() - frameStart >= 10)) break
  }
  if (queue.size) scheduleFlush()
  else disposeTarget()
}

function scheduleFlush() {
  if (pending || contextLost || (typeof requestAnimationFrame === 'undefined')) return
  pending = requestAnimationFrame(flush)
}

export function cachedThumbnail(key: string) {
  const found = cache.get(key)
  if (found !== undefined) {
    // Refresh LRU order.
    cache.delete(key)
    cache.set(key, found)
  }
  return found
}

export function requestThumbnail(key: string, vessel: RendererVessel, listener: (url: string) => void) {
  const ready = cachedThumbnail(key)
  if (ready) {
    listener(ready)
    return
  }
  if (unavailable && !host) return
  let job = queue.get(key)
  if (!job) {
    job = { vessel, listeners: new Set() }
    queue.set(key, job)
  }
  const listeners = job.listeners
  listeners.add(listener)
  if (!contextLost) scheduleFlush()
  return () => {
    listeners.delete(listener)
    if (!listeners.size && queue.get(key)?.listeners === listeners) queue.delete(key)
  }
}

export function clearThumbnailCache() {
  cache.clear()
}

export function disposeThumbnails() {
  if (pending && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(pending)
  pending = 0
  detachContextListeners()
  disposeTarget()
  disposeScene()
  scratchCanvas?.remove()
  scratchCanvas = undefined
  scratchContext = undefined
  host = undefined
  queue.clear()
  initialized = false
  unavailable = false
  contextLost = false
  renderedCount = 0
  failedCount = 0
}

export function thumbnailStats() {
  return {
    cacheSize: cache.size,
    cacheLimit: THUMBNAIL_CACHE_LIMIT,
    queueSize: queue.size,
    sharedSource: sharedRendererSource(),
    contextLost,
    renderTargetActive: !!renderTarget,
    rendered: renderedCount,
    failed: failedCount,
  }
}
