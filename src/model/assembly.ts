import { devices } from './apparatus'
import { role, type Vessel } from './engine'

export function carriedBy(items: Vessel[], item: Vessel, ancestor: number): boolean {
  let id = item.holder
  const seen = new Set([item.id])
  while (id) {
    if (id === ancestor) return true
    if (seen.has(id)) return false
    seen.add(id)
    id = items.find((v) => v.id === id)?.holder
  }
  return false
}
export function canMount(item: Vessel, base: Vessel) {
  if (item.id === base.id) return false
  if (item.key === 'paper') return base.key === 'funnel'
  if (item.key === 'funnel') return ['beaker', 'flask', 'suction', 'evap'].includes(base.key) && !base.sealed
  if (item.key === 'mesh') return base.key === 'tripod' || base.key === 'ring'
  if (['clip', 'ring'].includes(item.key)) return base.key === 'stand'
  if (base.key === 'clip') return ['tube', 'sideTube'].includes(item.key)
  return !!item.cap && item.key !== 'gasBag' && ['stand', 'base', 'clamp'].includes(role(base))
}
export function mountPoint(item: Vessel, base: Vessel) {
  const h = devices[base.key]?.height ?? 0
  if (item.key === 'paper') return { x: base.x, y: base.y - h + 83 }
  if (item.key === 'funnel') return { x: base.x, y: base.y - h + 48 }
  if (item.key === 'mesh') return { x: base.x, y: base.y - h + 58 }
  if (base.key === 'clip') return { x: base.x + 38, y: base.y + 49 }
  if (base.key === 'stand') return { x: base.x + 30, y: base.y - (item.key === 'clip' ? 176 : 118) }
  if (['mesh', 'ring'].includes(base.key)) return { x: base.x, y: base.y - h + 24 }
  return { x: base.x, y: base.y - (role(base) === 'base' ? h - 25 : 0) }
}
export const fittedFilter = (items: Vessel[], receiver: Vessel) =>
  items.find(
    (f) =>
      f.key === 'funnel' &&
      f.holder === receiver.id &&
      items.some((p) => p.key === 'paper' && p.holder === f.id),
  )
export function heatInPlace(target: Vessel, source: Vessel) {
  return (
    role(source) === 'heat' &&
    Math.abs(target.x - source.x) < 72 &&
    Math.abs(source.y - (devices[source.key]?.height ?? 0) - target.y) < 50
  )
}
