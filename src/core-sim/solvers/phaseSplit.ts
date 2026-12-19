// Liquid-liquid phase separation, extraction and draining (pure TS).
import type { SimEvent, VesselChemState } from '../types'
import { SPECIES } from '../catalog/species'

function organicFormOf(id: string): string {
  if (SPECIES[id]?.phase === 'org') return id
  if (id.endsWith(':aq')) {
    const candidate = id.replace(/:aq$/, ':CCl4')
    if (SPECIES[candidate]) return candidate
  }
  const ccl4 = id + ':CCl4'
  if (SPECIES[ccl4]) return ccl4
  return id
}

function aqueousFormOf(id: string): string {
  if (id.endsWith(':aq')) return id
  if (id.endsWith(':CCl4')) {
    const candidate = id.replace(/:CCl4$/, ':aq')
    if (SPECIES[candidate]) return candidate
  }
  if (SPECIES[id]?.phase === 'aq') return id
  const aq = id + ':aq'
  if (SPECIES[aq]) return aq
  return id
}

function distribute(
  vessel: VesselChemState,
  aqId: string,
  orgId: string,
  kd: number,
  events: SimEvent[],
  atMs: number,
): void {
  const aq = vessel.aqueous
  const org = vessel.organic
  if (!aq || !org) return
  const Vaq = aq.volumeMl
  const Vorg = org.volumeMl
  if (!(Vaq > 0) || !(Vorg > 0)) return
  const nAq0 = aq.species[aqId] ?? 0
  const nOrg0 = org.species[orgId] ?? 0
  const total = nAq0 + nOrg0
  if (!(total > 1e-12)) return
  const k = Math.max(0, kd)
  const nAq = total * Vaq / (Vaq + k * Vorg)
  const nOrg = total - nAq
  if (Math.abs(nAq - nAq0) <= 1e-12 && Math.abs(nOrg - nOrg0) <= 1e-12) return
  if (nAq > 1e-12) aq.species[aqId] = nAq
  else delete aq.species[aqId]
  if (nOrg > 1e-12) org.species[orgId] = nOrg
  else delete org.species[orgId]
  const cAq = nAq / Vaq
  const cOrg = nOrg / Vorg
  events.push({
    type: 'extraction',
    atMs,
    severity: 'info',
    message: (SPECIES[aqId]?.name ?? aqId) + ' 在两相间分配 (KD=' + k + ')',
    amountMmol: Math.abs(nOrg - nOrg0),
    data: {
      species: aqId,
      organicSpecies: orgId,
      kd: k,
      aqueousMmol: nAq,
      organicMmol: nOrg,
      aqueousConcM: cAq,
      organicConcM: cOrg,
      ratio: cAq > 0 ? cOrg / cAq : Number.POSITIVE_INFINITY,
      organicDensity: org.density,
    },
  })
}

export interface PhaseSplitOptions {
  shake?: boolean
  timeMs?: number
}

function ensureOrganic(vessel: VesselChemState): void {
  if (!vessel.organic) vessel.organic = { solvent: 'organic', volumeMl: 0, density: 1, species: {} }
}

/** Settle / shake two liquid phases, extract solutes by KD and merge miscible liquids. */
export function stepPhaseSplit(vessel: VesselChemState, opts: PhaseSplitOptions = {}): SimEvent[] {
  const events: SimEvent[] = []
  const atMs = opts.timeMs ?? 0
  if (vessel.aqueous) {
    for (const [id, mmol] of Object.entries(vessel.aqueous.species)) {
      const spec = SPECIES[id]
      if (!spec || spec.phase !== 'org' || mmol <= 0) continue
      ensureOrganic(vessel)
      const org = vessel.organic!
      org.species[id] = (org.species[id] ?? 0) + mmol
      delete vessel.aqueous.species[id]
      org.density = spec.density ?? org.density ?? 1
      org.volumeMl = Math.max(org.volumeMl, (mmol * spec.molarMass) / (1000 * (spec.density ?? 1)))
    }
  }
  if (opts.shake && vessel.aqueous && vessel.organic) {
    // water-miscible solutes leave the organic layer
    for (const [id, mmol] of Object.entries(vessel.organic.species)) {
      const spec = SPECIES[id]
      if (spec?.waterMiscible && spec.phase !== 'org' && id !== 'H2O') {
        vessel.aqueous.species[id] = (vessel.aqueous.species[id] ?? 0) + mmol
        delete vessel.organic.species[id]
      }
    }
    const pairs = new Set<string>()
    for (const id of Object.keys(vessel.aqueous.species)) {
      if (SPECIES[id]?.partitionKD !== undefined || id.endsWith(':aq')) pairs.add(aqueousFormOf(id))
    }
    for (const id of Object.keys(vessel.organic.species)) {
      if (SPECIES[id]?.partitionKD !== undefined || id.endsWith(':CCl4')) pairs.add(aqueousFormOf(id))
    }
    for (const aqId of pairs) {
      const orgId = organicFormOf(aqId)
      const kd = SPECIES[aqId]?.partitionKD ?? SPECIES[orgId]?.partitionKD
      if (kd === undefined && !aqId.endsWith(':aq')) continue
      distribute(vessel, aqId, orgId, kd ?? 1, events, atMs)
    }
    if (vessel.aqueous) {
      // update aqueous density from solute content when not provided
      if (!(vessel.aqueous.density > 0)) vessel.aqueous.density = 1
    }
    if (vessel.organic) {
      const totalOrg = Object.values(vessel.organic.species).reduce((s, n) => s + n, 0)
      if (totalOrg <= 1e-12) {
        if (vessel.aqueous) vessel.aqueous.volumeMl += vessel.organic.volumeMl
        vessel.organic = undefined
        events.push({
          type: 'phase-split',
          atMs,
          severity: 'info',
          message: '有机物全部溶于水，不出现分层',
          data: { merged: true, reason: '互溶' },
        })
      }
    }
  }
  if (vessel.aqueous && vessel.organic) {
    const org = vessel.organic
    let miscVol = 0
    let immiscVol = 0
    for (const [id, mmol] of Object.entries(org.species)) {
      const spec = SPECIES[id]
      if (!spec) continue
      const vol = (mmol * spec.molarMass) / (1000 * (spec.density ?? 1))
      if (spec.waterMiscible) miscVol += vol
      else immiscVol += vol
    }
    if (miscVol > 1e-9 && immiscVol < miscVol * 0.1) {
      for (const [id, mmol] of Object.entries(org.species)) {
        vessel.aqueous.species[id] = (vessel.aqueous.species[id] ?? 0) + mmol
      }
      vessel.aqueous.volumeMl += org.volumeMl
      vessel.organic = undefined
      if (opts.shake) {
        events.push({
          type: 'phase-split',
          atMs,
          severity: 'info',
          message: '有机物与水互溶，不出现分层',
          data: { merged: true, reason: '互溶' },
        })
      }
    } else {
      let mass = 0
      let vol = 0
      for (const [id, mmol] of Object.entries(org.species)) {
        const spec = SPECIES[id]
        if (!spec) continue
        const v = (mmol * spec.molarMass) / (1000 * (spec.density ?? 1))
        vol += v
        mass += v * (spec.density ?? 1)
      }
      if (vol > 0) org.density = mass / vol
      if (!(org.volumeMl > 0)) org.volumeMl = vol
      if (opts.shake) {
        const orgOnTop = org.density < vessel.aqueous.density
        events.push({
          type: 'phase-split',
          atMs,
          severity: 'info',
          message: orgOnTop ? '液体分层：下层为水相、上层为有机相' : '液体分层：下层为有机相、上层为水相',
          data: {
            layers: 2,
            organicVolumeMl: org.volumeMl,
            aqueousVolumeMl: vessel.aqueous.volumeMl,
            organicDensity: org.density,
            aqueousDensity: vessel.aqueous.density,
            organicOnTop: orgOnTop,
          },
        })
      }
    }
  }
  return events
}

/** Extract a single species from water into the organic phase using partition coefficient KD. */
export function extractIntoOrganic(vessel: VesselChemState, speciesId: string, kd?: number): SimEvent[] {
  const events: SimEvent[] = []
  if (!vessel.aqueous || !vessel.organic) return events
  if (!(vessel.organic.volumeMl > 0) || !(vessel.aqueous.volumeMl > 0)) return events
  const aqId = aqueousFormOf(speciesId)
  const orgId = organicFormOf(aqId)
  const effective = kd ?? SPECIES[aqId]?.partitionKD ?? SPECIES[orgId]?.partitionKD
  if (effective === undefined) return events
  distribute(vessel, aqId, orgId, effective, events, 0)
  return events
}

/** Drain a volume from one liquid phase (sequential separation). */
export function drainPhase(vessel: VesselChemState, phase: 'organic' | 'aqueous', volumeMl: number): SimEvent[] {
  const events: SimEvent[] = []
  const key = phase === 'organic' ? 'organic' : 'aqueous'
  const layer = vessel[key]
  if (!layer || !(layer.volumeMl > 0) || !(volumeMl > 0)) return events
  const frac = Math.min(1, volumeMl / layer.volumeMl)
  const removed: Record<string, number> = {}
  for (const [id, mmol] of Object.entries(layer.species)) {
    const take = mmol * frac
    if (take > 1e-15) removed[id] = take
    const left = mmol - take
    if (left <= 1e-12) delete layer.species[id]
    else layer.species[id] = left
  }
  const removedVol = layer.volumeMl * frac
  layer.volumeMl -= removedVol
  events.push({
    type: 'flow',
    atMs: 0,
    severity: 'info',
    message: '放出' + (phase === 'organic' ? '有机相' : '水相') + ' ' + removedVol.toFixed(2) + ' mL',
    amountMmol: Object.values(removed).reduce((s, n) => s + n, 0),
    data: { phase, volumeMl: removedVol, species: removed, density: layer.density, remainingVolumeMl: Math.max(0, layer.volumeMl) },
  })
  if (layer.volumeMl <= 1e-9) {
    if (phase === 'organic') vessel.organic = undefined
    else vessel.aqueous = undefined
  }
  return events
}
