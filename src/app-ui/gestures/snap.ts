import { devices } from '../../model/apparatus'
import { role, type Vessel } from '../../model/engine'
import type { Lab } from '../state/schema'

export type SnapCandidate = { x: number; y: number; kind: 'rack' | 'heat' | 'port'; id?: number; label?: string }

/** Magnetic snap for vessel drag: rack slots, heat source positions and port connection points. */
export function magnetSnap(
  lab: Pick<Lab, 'items'>,
  moving: Vessel,
  x: number,
  y: number,
  threshold = 18,
): { x: number; y: number; snapped?: SnapCandidate } {
  let best: { d: number; x: number; y: number; snap: SnapCandidate } | undefined
  const consider = (cx: number, cy: number, snap: SnapCandidate) => {
    const d = Math.hypot(cx - x, cy - y)
    if (d <= threshold && (!best || d < best.d)) best = { d, x: cx, y: cy, snap }
  }
  for (const item of lab.items) {
    if (item.id === moving.id) continue
    if (item.key === 'rack' && moving.key === 'tube') {
      for (let i = 0; i < 3; i++) {
        const occupied = lab.items.some((t) => t.id !== moving.id && t.holder === item.id && t.slot === i)
        if (occupied) continue
        consider(item.x + (i - 1) * 68, item.y - 24, { x: item.x + (i - 1) * 68, y: item.y - 24, kind: 'rack', id: item.id, label: `${i + 1} 号位` })
      }
    }
    if (role(moving) === 'heat' && item.cap > 0 && item.key !== 'gasBag') {
      const heatY = item.y + (devices[moving.key]?.height ?? 100) - 10
      consider(item.x, heatY, { x: item.x, y: heatY, kind: 'heat', id: item.id, label: item.name })
    }
    if (role(moving) === 'heat' && item.heatSource === moving.id) {
      consider(item.x, item.y + (devices[moving.key]?.height ?? 100) - 10, { x: item.x, y: item.y + (devices[moving.key]?.height ?? 100) - 10, kind: 'heat', id: item.id, label: item.name })
    }
    if ((moving.cap > 0 || moving.key === 'gasBag') && item.cap > 0 && item.id !== moving.id) {
      if (Math.abs(item.x - x) < threshold && Math.abs(item.y - y) < threshold) {
        consider(item.x, item.y, { x: item.x, y: item.y, kind: 'port', id: item.id, label: item.name })
      }
    }
  }
  return best ? { x: best.x, y: best.y, snapped: best.snap } : { x, y }
}

/** Nearest compatible receiver for tube/hose dragging. */
export function nearestPort(lab: Pick<Lab, 'items'>, x: number, y: number, exclude: number, radius = 42): number {
  let best: { d: number; id: number } | undefined
  for (const item of lab.items) {
    if (item.id === exclude || (!item.cap && item.key !== 'gasBag')) continue
    const d = Math.hypot(item.x - x, item.y - y)
    if (d <= radius && (!best || d < best.d)) best = { d, id: item.id }
  }
  return best?.id ?? 0
}
