import { chemicals, indicators } from './chemistry'
import { hasBottleCap, insert, make, solidPiece, type Vessel } from './engine'
import { liquid, stockConcentration } from './phenomena'
import { isLightSensitive } from '../app-ui/search/lexicon'

/** Explicit defaults for liquids whose practical concentration matters (mol/L). */
export const stockMolarity: Record<string, number> = {
  Br2: 0.1,
  H2O2: 0.1,
}
export const reagentMolarity = (s: string) => stockMolarity[s] ?? stockConcentration(s)

export const reagentContainer = (s: string) =>
  chemicals[s]?.phase === 'g'
    ? 'gasBag'
    : chemicals[s]?.phase === 's'
      ? 'wide'
      : indicators[s]
        ? 'dripBottle'
        : isLightSensitive(s)
          ? 'amber'
          : 'bottle'
export const stockContainer = (s: string, gasJar = false) =>
  gasJar && chemicals[s]?.phase === 'g' ? 'jar' : reagentContainer(s)

export function loadStock(v: Vessel, s: string) {
  v.name = (indicators[s] || chemicals[s].name) + (v.key === 'gasBag' ? '气囊' : '')
  v.stock = s
  if (indicators[s]) insert(v, 'H2O', 10)
  const amount = liquid(s)
    ? Math.min(120, v.cap)
    : chemicals[s]?.phase === 's'
      ? solidPiece(s)
        ? 12
        : 25
      : 1
  insert(v, s, amount, reagentMolarity(s))
}

// Same device and stock state as when taking an item off the shelf; no lab mutation.
export function shelfSample(key: string, reagent?: string, gasJar = false) {
  const v = make(reagent ? stockContainer(reagent, gasJar) : key, 0, 0, 0)
  v.sealed = hasBottleCap(v) && (v.key !== 'jar' || !!reagent)
  if (reagent) loadStock(v, reagent)
  return v
}
