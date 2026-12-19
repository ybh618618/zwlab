import { canFitGasTube, isGasTube, valveOpen, type Vessel } from '../../model/engine'
import type { Lab } from '../state/schema'

export function linkCandidates(lab: Pick<Lab, 'items'>, source: Vessel): Vessel[] {
  return lab.items.filter(
    (v) =>
      v.id !== source.id &&
      (canFitGasTube(v, 1, source.key === 'gasBag') || v.key === 'gasBag') &&
      v.id !== source.to,
  )
}

export function connectedPorts(lab: Pick<Lab, 'items'>, id: number) {
  const v = lab.items.find((item) => item.id === id)
  if (!v) return []
  const ports: { vesselId: number; end: 0 | 1; role: 'source' | 'target' }[] = []
  if (v.to) ports.push({ vesselId: v.to, end: 1, role: 'source' })
  if (isGasTube(v))
    (v.hoseEnds || []).forEach((end, i) => {
      if (end.target) ports.push({ vesselId: end.target, end: i as 0 | 1, role: i === 0 ? 'source' : 'target' })
    })
  return ports
}

export function canDeliverGas(v: Vessel) {
  return v.key === 'gasBag' ? valveOpen(v, 'outlet') : v.cap > 0
}
