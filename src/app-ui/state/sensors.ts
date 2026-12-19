import { chemicals as db, indicators, round } from '../../model/chemistry'
import { gases, ids, liquids, pH, type Vessel } from '../../model/engine'
import type { Lab } from './schema'
import type { SensorPoint } from './types'

/** Estimate headspace pressure (kPa) from ideal gas approximation; 101.3 kPa default. */
export function vesselPressureKPa(v: Vessel): number | undefined {
  if (v.key === 'gasBag') {
    return gases(v).length ? round(101.3 + Math.min(500, gases(v).reduce((n, s) => n + (v.mix[s] || 0), 0) * 0.25), 1) : 101.3
  }
  if (!v.cap) return undefined
  const headspaceMl = Math.max(1, v.cap - v.vol)
  const nGasMol = gases(v).reduce((n, s) => n + (v.mix[s] || 0), 0) / 1000
  const extra = (nGasMol * 8.314 * (v.temp + 273.15)) / (headspaceMl / 1000) / 1000
  return round(Math.max(0.1, 101.3 + extra), 1)
}

const ionStrength: Record<string, number> = {
  HCl: 1,
  'HCl:conc': 1,
  HNO3: 1,
  'HNO3:conc': 1,
  H2SO4: 2,
  'H2SO4:conc': 2,
  NaOH: 1,
  KOH: 1,
  'Ca(OH)2': 2,
  'Ba(OH)2': 2,
  NaCl: 1,
  KCl: 1,
  CuSO4: 1,
  Na2CO3: 1,
  AgNO3: 1,
  FeCl3: 3,
  NH4Cl: 1,
}

/** Qualitative conductivity proxy in mS/cm (teaching indicator only). */
export function vesselConductivity(v: Vessel): number {
  if (!v.vol) return 0
  let total = 0
  for (const s of liquids(v)) {
    const c = (v.mix[s] || 0) / v.vol
    const factor = ionStrength[s] ?? 0
    if (factor) total += c * factor * 12
  }
  return round(Math.min(200, total), 2)
}

/** Qualitative cell voltage proxy (V): zero unless two different reactive metal electrodes or electrolysis vessel. */
export function vesselVoltage(v: Vessel): number {
  if (!v.vol) return 0
  const hasMetal = ids(v).some((s) => ['Zn', 'Cu', 'Fe', 'Mg', 'Al', 'Ag'].includes(s))
  if (v.key === 'electro') return hasMetal ? 1.1 : 0
  return hasMetal ? 0.76 : 0
}

export function sampleVessel(v: Vessel, t: number): SensorPoint {
  return {
    t,
    temperatureC: round(v.temp, 2),
    ph: pH(v) ?? undefined,
    pressureKPa: vesselPressureKPa(v),
    conductivity: vesselConductivity(v),
    voltage: vesselVoltage(v),
  }
}

export function sampleLab(lab: Lab): SensorPoint[] {
  const t = round((lab.timeMs || 0) / 1000, 3)
  const samples: SensorPoint[] = []
  for (const v of lab.items) {
    if (!v.cap && v.key !== 'gasBag') continue
    const s = sampleVessel(v, t)
    if ((v as Vessel).key) samples.push(s)
  }
  return samples
}

/** Average / aggregate sample across the bench for the compact multi-channel plotter. */
export function benchSensorSample(lab: Lab): SensorPoint {
  const t = round((lab.timeMs || 0) / 1000, 3)
  const vessels = lab.items.filter((v) => v.cap > 0)
  if (!vessels.length) return { t }
  const pick = <K extends keyof SensorPoint>(key: K, fn: (vals: number[]) => number) => {
    const vals = vessels
      .map((v) => sampleVessel(v, t)[key] as number | undefined)
      .filter((n): n is number => typeof n === 'number')
    return vals.length ? fn(vals) : undefined
  }
  return {
    t,
    temperatureC: pick('temperatureC', (a) => round(a.reduce((x, y) => x + y, 0) / a.length, 2)),
    ph: pick('ph', (a) => round(a.reduce((x, y) => x + y, 0) / a.length, 2)),
    pressureKPa: pick('pressureKPa', (a) => round(a.reduce((x, y) => x + y, 0) / a.length, 1)),
    conductivity: pick('conductivity', (a) => round(a.reduce((x, y) => x + y, 0) / a.length, 2)),
    voltage: pick('voltage', (a) => round(Math.max(...a), 2)),
  }
}

export { db, indicators }
