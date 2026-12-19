import { canReceiveGas, acceptsGas, valveOpen, gases } from '../../model/engine'
import type { Lab, LabVessel } from './schema'

export const byId = (l: Lab, id = l.selected) => l.items.find((v) => v.id === id)

/** Whether a gas bag is connected and ready to deliver gas. */
export function gasFlowReady(l: Pick<Lab, 'items'>, bag: LabVessel) {
  const dest = l.items.find((v) => v.id === bag.to)
  return (
    bag.key === 'gasBag' &&
    !!dest &&
    canReceiveGas(dest) &&
    acceptsGas(dest) &&
    valveOpen(bag, 'outlet') &&
    gases(bag).length > 0
  )
}

export function cloneLab<T>(lab: T): T {
  return JSON.parse(JSON.stringify(lab)) as T
}
