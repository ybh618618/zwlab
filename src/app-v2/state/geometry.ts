import type { WorldState, WorldVessel } from '../../core-sim'
import { getApparatus } from '../../core-sim'

/** Camera / pan / zoom transform shared by the DOM hit layer and the WebGL bench. */
export interface BenchView {
  x: number
  y: number
  zoom: number
}

export const DEFAULT_VIEW: BenchView = { x: 0, y: 0, zoom: 1 }

/**
 * Screen-space box for a vessel. `left`/`top` are the bottom-center anchor in pixels relative
 * to the canvas center (+x right, +y down), matching the legacy DeskScene `here(v)` convention:
 *   left = (v.x + view.x) * zoom, top = (v.y + view.y) * zoom.
 * The apparatus occupies [left - width/2, left + width/2] x [top - height, top].
 */
export interface VesselBox {
  left: number
  top: number
  width: number
  height: number
  scale: number
  right: number
  bottom: number
}

const FALLBACK_DIMS = { width: 130, height: 120 }

export function vesselDims(v: Pick<WorldVessel, 'key'>): { width: number; height: number } {
  const spec = getApparatus(v.key)
  return spec ? { width: spec.width, height: spec.height } : FALLBACK_DIMS
}

export function vesselBox(v: Pick<WorldVessel, 'key' | 'x' | 'y'>, view: BenchView = DEFAULT_VIEW): VesselBox {
  const zoom = Number.isFinite(view.zoom) && view.zoom > 0 ? view.zoom : 1
  const vx = Number.isFinite(view.x) ? view.x : 0
  const vy = Number.isFinite(view.y) ? view.y : 0
  const dims = vesselDims(v)
  const left = (v.x + vx) * zoom
  const top = (v.y + vy) * zoom
  const width = dims.width * zoom
  const height = dims.height * zoom
  return { left, top, width, height, scale: zoom, right: left + width / 2, bottom: top }
}

export interface BenchBounds { minX: number; maxX: number; minY: number; maxY: number }

/** World-unit bounding box of all vessels (before pan/zoom). */
export function benchBounds(world: Pick<WorldState, 'vessels'>): BenchBounds | null {
  if (!world.vessels.length) return null
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const v of world.vessels) {
    const dims = vesselDims(v)
    minX = Math.min(minX, v.x - dims.width / 2)
    maxX = Math.max(maxX, v.x + dims.width / 2)
    minY = Math.min(minY, v.y - dims.height)
    maxY = Math.max(maxY, v.y)
  }
  return { minX, maxX, minY, maxY }
}

/** Compute a view that fits the whole bench into a viewport of `width` x `height` CSS pixels. */
export function fitView(world: Pick<WorldState, 'vessels'>, viewport: { width: number; height: number }, padding = 56): BenchView {
  const bounds = benchBounds(world)
  if (!bounds) return { ...DEFAULT_VIEW }
  const contentW = Math.max(80, bounds.maxX - bounds.minX)
  const contentH = Math.max(80, bounds.maxY - bounds.minY)
  const availW = Math.max(120, viewport.width - padding * 2)
  const availH = Math.max(120, viewport.height - padding * 2)
  const zoom = Math.max(0.25, Math.min(1.1, Math.min(availW / contentW, availH / contentH)))
  return {
    x: -(bounds.minX + bounds.maxX) / 2,
    y: -(bounds.minY + bounds.maxY) / 2,
    zoom: Math.round(zoom * 100) / 100,
  }
}

export interface FreeSpotOptions {
  minX?: number
  maxX?: number
  minY?: number
  maxY?: number
  gap?: number
}

/**
 * Find a free bottom-center anchor inside the visible bench region for a new apparatus.
 * Scans rows from the front (larger y) to the back; falls back to a staggered slot when full.
 */
export function findFreeSpot(world: Pick<WorldState, 'vessels'>, key: string, opts: FreeSpotOptions = {}): { x: number; y: number } {
  const minX = opts.minX ?? -330
  const maxX = opts.maxX ?? 300
  const minY = opts.minY ?? 20
  const maxY = opts.maxY ?? 130
  const gap = opts.gap ?? 22
  const dims = vesselDims({ key })
  const boxes = world.vessels.map((v) => {
    const d = vesselDims(v)
    return { left: v.x - d.width / 2, right: v.x + d.width / 2, top: v.y - d.height, bottom: v.y }
  })
  const fits = (x: number, y: number) => {
    if (x - dims.width / 2 < minX || x + dims.width / 2 > maxX) return false
    if (y > maxY) return false
    const top = y - dims.height
    const bottom = y
    return !boxes.some((b) => x - dims.width / 2 < b.right + gap && x + dims.width / 2 > b.left - gap && top < b.bottom + gap && bottom > b.top - gap)
  }
  const stepX = 24
  for (let y = maxY; y >= minY; y -= stepX) {
    for (let x = minX + dims.width / 2; x <= maxX - dims.width / 2; x += stepX) {
      if (fits(x, y)) return { x: Math.round(x), y: Math.round(y) }
    }
  }
  // Fallback: deterministic staggered slot so repeated additions still land on the bench.
  const slot = world.vessels.length
  return {
    x: Math.round(minX + dims.width / 2 + ((slot * 47) % Math.max(1, maxX - minX - dims.width))),
    y: Math.round(maxY - ((slot * 13) % Math.max(1, maxY - minY))),
  }
}

export function clampView(view: BenchView): BenchView {
  return {
    x: Number.isFinite(view.x) ? view.x : 0,
    y: Number.isFinite(view.y) ? view.y : 0,
    zoom: Number.isFinite(view.zoom) ? Math.max(0.2, Math.min(2.5, view.zoom)) : 1,
  }
}

export function sceneToWorld(px: number, py: number, view: BenchView = DEFAULT_VIEW): { x: number; y: number } {
  const zoom = view.zoom > 0 ? view.zoom : 1
  return { x: px / zoom - view.x, y: py / zoom - view.y }
}

export function worldToScene(x: number, y: number, view: BenchView = DEFAULT_VIEW): { left: number; top: number } {
  const zoom = view.zoom > 0 ? view.zoom : 1
  return { left: (x + view.x) * zoom, top: (y + view.y) * zoom }
}