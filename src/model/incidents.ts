import { chemicals, type Rule } from './chemistry'
import { gases, valveOpen, type Vessel } from './engine'
import { devices } from './apparatus'
import type { Effect } from './phenomena'

// Gameplay categories only: this is not a dose, ventilation, or safety model.
const hasGameplayHazard = (id: string) => chemicals[id]?.hazards?.exposure === 'toxic-gameplay'
type BlastProfile = { delay: number }
const blastProfiles: Record<'surface' | 'opening', BlastProfile> = {
  surface: { delay: 680 },
  opening: { delay: 0 },
}
const blastProfileFor: Partial<Record<NonNullable<Effect['burstStyle']>, BlastProfile>> = blastProfiles

export type Explosion = {
  vessel: Vessel
  effect: Effect
  shatters: boolean
  delay: number
}
export type Incident = {
  id: number
  explosions: Explosion[]
  gases: string[]
  reduced: boolean
  duration: number
  phase: 'playing' | 'dead' | 'protected'
  protected: boolean
}
export type Totem = 'available' | 'equipped' | 'spent'

export const surfaceBlastDelay = blastProfiles.surface.delay
export const blastDuration = 760
export const minBlastDuration = 300
export const maxBlastDuration = 3000
export const blastDurationStep = 20
export const totemDuration = 2000
export const poisoningDelay = 2 * 60 * 1000
export type GasExposure = { deadline: number; gases: string[] }
export const toxicGases = (contents: readonly string[]) => contents.filter(hasGameplayHazard)
export function explosion(vessel: Vessel, effect: Effect | undefined, delay: number): Explosion | undefined {
  const style = effect?.burstStyle
  const profile = style && blastProfileFor[style]
  if (!effect || !profile) return
  return {
    vessel,
    effect,
    shatters: devices[vessel.key]?.incident?.shatters ?? false,
    delay: Math.max(delay, effect.burstDelay ?? profile.delay),
  }
}

export function evolvedToxic(reactions: readonly Rule[]) {
  return reactions.flatMap((r) => Object.keys(r.rhs).filter(hasGameplayHazard))
}
export function canVentGas(v: Vessel) {
  const vent = devices[v.key]?.incident?.vent
  return vent ? valveOpen(v, vent) : !v.sealed
}
export function remainingToxic(v: Vessel, tracked?: ReadonlySet<string>) {
  if (!canVentGas(v)) return []
  const litOutlet = devices[v.key]?.incident?.vent === 'outlet' && v.on
  return toxicGases(gases(v)).filter(
    (id) =>
      !(litOutlet && chemicals[id].hazards?.suppressedBy === 'lit-outlet') && (!tracked || tracked.has(id)),
  )
}
export const incidentGasNames = (gases: string[]) => gases.map((s) => chemicals[s].name).join('、')
