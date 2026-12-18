import * as T from 'three'
import type { Vessel } from '../engine'
import { createUnits, lights } from './units'

function createThumbnailRenderer() {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) return
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setSize(144, 144, false)
  renderer.toneMapping = T.NeutralToneMapping
  const scene = new T.Scene()
  lights(scene)
  const rim = new T.DirectionalLight(0xffffff, 1.8)
  rim.position.set(80, -40, 300)
  scene.add(rim)
  const assets = createUnits(scene)
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1200)
  const bounds = new T.Box3(),
    part = new T.Box3(),
    center = new T.Vector3(),
    extent = new T.Vector3()
  return (vessel: Vessel) => {
    if (context.isContextLost()) return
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
      if (bounds.isEmpty()) return
      bounds.getCenter(center)
      bounds.getSize(extent)
      const frame = Math.max(extent.x, extent.y) * 0.59
      camera.left = camera.bottom = -frame
      camera.right = camera.top = frame
      camera.position.set(center.x, center.y, 700)
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
      return canvas.toDataURL('image/png')
    } finally {
      model.dispose()
    }
  }
}

type Job = { vessel: Vessel; listeners: Set<(url: string) => void> }
const cache = new Map<string, string>()
const queue = new Map<string, Job>()
let render: ReturnType<typeof createThumbnailRenderer>,
  initialized = false,
  pending = 0

function flush() {
  pending = 0
  if (!queue.size) return
  if (!initialized) {
    initialized = true
    try {
      render = createThumbnailRenderer()
    } catch {
      /* Leave the SVG fallback visible. */
    }
  }
  if (!render) {
    queue.clear()
    return
  }
  // A single scratch WebGL canvas for the entire shelf; cards only hold static snapshots.
  const frameStart = performance.now()
  let count = 0
  for (const [key, job] of queue) {
    queue.delete(key)
    try {
      const url = render(job.vessel)
      if (url) {
        cache.set(key, url)
        for (const listener of job.listeners) listener(url)
      }
    } catch {
      /* Keep the fallback usable if snapshot rendering fails. */
    }
    if (++count >= 4 || performance.now() - frameStart >= 10) break
  }
  if (queue.size) pending = requestAnimationFrame(flush)
}

export function cachedThumbnail(key: string) {
  return cache.get(key)
}
export function requestThumbnail(key: string, vessel: Vessel, listener: (url: string) => void) {
  const ready = cache.get(key)
  if (ready) {
    listener(ready)
    return
  }
  if (initialized && !render) return
  let job = queue.get(key)
  if (!job) {
    job = { vessel, listeners: new Set() }
    queue.set(key, job)
  }
  const listeners = job.listeners
  listeners.add(listener)
  if (!pending) pending = requestAnimationFrame(flush)
  return () => {
    listeners.delete(listener)
    if (!listeners.size && queue.get(key)?.listeners === listeners) queue.delete(key)
  }
}
