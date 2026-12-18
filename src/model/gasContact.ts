import { rules } from './chemistry'
import { findMatchingRule, gases, solids, valveOpen, type Vessel } from './engine'

const ignitionRules = rules.filter((rule) => rule.trigger === '点燃')

export function isLitLamp(v: Vessel) {
  return v.on && (v.key === 'lamp' || v.key === 'burner')
}

export function isFlameSource(v: Vessel) {
  return isLitLamp(v) || (v.key === 'matchstick' && v.on)
}
export function isHoldingSolid(v: Vessel) {
  return ['tweezers', 'tongs'].includes(v.key) && solids(v).length > 0
}
export const heldPoint = (v: Vessel) => (v.key === 'tongs' ? { x: 45.5, y: 199 } : { x: 20, y: 172 })

// Contact selects a supported entry from the existing virtual catalog.
function matchGas(v: Vessel, enforceContainerRules: boolean) {
  const contents = gases(v)
  return findMatchingRule(
    v,
    '点燃',
    ignitionRules,
    (rule) =>
      (!enforceContainerRules || !rule.ignition?.singleGas || contents.length === 1) &&
      contents.some((gas) => Object.hasOwn(rule.lhs, gas)),
  )
}
export function containerIgnition(v: Vessel) {
  if (!v.cap || v.sealed || v.key === 'gasBag') return
  return matchGas(v, true)
}
const ambientRules = new Map(
  ignitionRules.flatMap((rule) =>
    rule.ignition?.ambientSolid ? [[rule.ignition.ambientSolid, rule] as const] : [],
  ),
)
export function heldIgnition(v: Vessel) {
  if (!isHoldingSolid(v)) return
  const solid = solids(v).find((id) => ambientRules.has(id))
  return solid ? ambientRules.get(solid) : undefined
}

export function hasGasIgnition(v: Vessel) {
  return !!matchGas(v, false)
}

export function canIgniteContents(v: Vessel) {
  return !!containerIgnition(v)
}

// The reusable source contributes a virtual sample, just as it does in the connected mode.
export function jetContactSample(source: Vessel, target: Vessel) {
  if (source.key !== 'gasBag' || !source.on || source.to || !valveOpen(source, 'outlet')) return
  if (target.id === source.id || !target.cap || target.sealed || target.key === 'gasBag') return
  const contents = gases(source)
  if (!contents.length) return
  const mix = { ...target.mix }
  if (containerIgnition(target)) return { mix }
  for (const gas of contents) mix[gas] = (mix[gas] || 0) + source.mix[gas]
  const sample = { ...target, mix }
  return hasGasIgnition(sample) ? sample : undefined
}
