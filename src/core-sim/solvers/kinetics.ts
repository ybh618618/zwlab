// Reaction kinetics: simplified Arrhenius, parallel rules, reversible van't Hoff drive, heat and coating.
import type { Phase, ReactionRuleV2, SimEvent, SpeciesSpec, VesselChemState } from '../types'
import { SPECIES } from '../catalog/species'
import { RULES_V2, getRule } from '../catalog/rules'

export interface KineticsContext {
  temperatureC: number
  trigger?: string
  catalysts?: string[]
  medium?: Phase | 'any'
  availableMedia?: ReadonlySet<Phase>
  concentrationsM?: Record<string, number>
  surfaceAreaFactor?: number
  acidConcM?: number
  pressureKPa?: number
  light?: boolean
  electrolysis?: boolean
}

export interface KineticsStepOptions {
  timeMs?: number
  ruleIds?: string[]
  trigger?: string
  catalyst?: string[]
  medium?: Phase | 'any'
  acidConcM?: number
  temperatureC?: number
  rateScale?: number
  light?: boolean
  electrolysis?: boolean
}

const IGNITION_TEMPERATURES = new Set(['加热', '高温', '点燃', '工业条件'])

function hasSolidReactant(rule: ReactionRuleV2): boolean {
  return Object.keys(rule.lhs).some((id) => SPECIES[id]?.phase === 's')
}

/** Simplified Arrhenius plus concentration, catalyst, surface and trigger factors. Returns s^-1-like rate constant. */
export function effectiveRate(rule: ReactionRuleV2, ctx: KineticsContext): number {
  const actualT = ctx.temperatureC ?? 25
  const trigger = ctx.trigger
  if (rule.requiresIgnition) {
    const triggered = trigger === '点燃' || actualT >= 400
    if (!triggered) return 0
  }
  if (rule.requiresLight && trigger !== '光照' && !ctx.light) return 0
  if (rule.requiresElectrolysis && trigger !== '通电' && !ctx.electrolysis) return 0
  let T = actualT
  if (rule.minTempC !== undefined && actualT < rule.minTempC) {
    if (trigger && IGNITION_TEMPERATURES.has(trigger) && trigger === '点燃' && rule.requiresIgnition) T = Math.max(actualT, 300)
    else return 0
  }
  if (rule.maxTempC !== undefined && actualT > rule.maxTempC) return 0
  if (rule.minAcidConcM !== undefined && (ctx.acidConcM ?? 0) < rule.minAcidConcM) {
    let ok = false
    if (ctx.acidConcM === undefined && ctx.concentrationsM) {
      for (const id of Object.keys(rule.lhs)) {
        if ((ACID_SPECIES.has(id) || id.includes('conc')) && (ctx.concentrationsM[id] ?? 0) >= rule.minAcidConcM) {
          ok = true
          break
        }
      }
    }
    if (!ok) return 0
  }
  if (rule.catalyst && rule.catalyst.length) {
    const present = ctx.catalysts ?? []
    if (!rule.catalyst.some((c) => present.includes(c))) return 0
    // allow an explicit catalyst list on the context to also boost uncatalysed alternatives
  }
  if (rule.medium && rule.medium !== 'any') {
    const media = ctx.availableMedia
    if (media && media.size > 0) {
      const compatible =
        media.has(rule.medium) ||
        (rule.medium === 'l' && (media.has('aq') || media.has('org')))
      if (!compatible) return 0
    } else if (ctx.medium && ctx.medium !== 'any') {
      const compatible =
        ctx.medium === rule.medium ||
        (rule.medium === 'l' && (ctx.medium === 'aq' || ctx.medium === 'org')) ||
        (rule.medium === 'aq' && ctx.medium === 'l') ||
        (rule.medium === 'org' && ctx.medium === 'l')
      if (!compatible) return 0
    }
  }
  const exponent = rule.activationFactor * ((T + 273.15 - 298.15) / 298.15)
  const arrhenius = Math.exp(Math.max(-50, Math.min(50, exponent)))
  let concFactor = 1
  if (ctx.concentrationsM) {
    let idx = 0
    for (const [id, coeff] of Object.entries(rule.lhs)) {
      if (id === 'H2O') continue // liquid water solvent activity = 1
      const spec = SPECIES[id]
      if (!spec || spec.phase === 's') continue
      const c = Math.max(0, ctx.concentrationsM[id] ?? 0)
      const order = spec.phase === 'g' ? 1 : Math.min(coeff, 2)
      concFactor *= Math.pow(Math.max(c, 1e-6), order)
      idx++
      if (idx > 8) break
    }
    concFactor = Math.min(concFactor, 1e8)
  }
  const surface = hasSolidReactant(rule) ? Math.max(0.01, ctx.surfaceAreaFactor ?? 1) : 1
  let rate = rule.baseRate * arrhenius * concFactor * surface
  if (!Number.isFinite(rate) || rate < 0) rate = 0
  return rate
}

export function equilibriumConstantAt(rule: ReactionRuleV2, tempC: number): number | undefined {
  if (!rule.reversible) return undefined
  const T = tempC + 273.15
  const dH = rule.reversible.deltaH_kJ * 1000
  const logK = rule.reversible.logK25 - (dH / (2.302585 * 8.314)) * (1 / T - 1 / 298.15)
  return Math.pow(10, logK)
}

function activityOf(vessel: VesselChemState, id: string): number {
  if (id === 'H2O') return 1
  let c = 0
  if (vessel.aqueous && vessel.aqueous.volumeMl > 0) c += (vessel.aqueous.species[id] ?? 0) / vessel.aqueous.volumeMl
  if (vessel.organic && vessel.organic.volumeMl > 0) c += (vessel.organic.species[id] ?? 0) / vessel.organic.volumeMl
  if (c > 0) return c
  const spec = SPECIES[id]
  if (!spec) return 0
  if (spec.phase === 'g') {
    const head = vessel.headspaceMl && vessel.headspaceMl > 0 ? vessel.headspaceMl : 100
    return (vessel.gasMmol[id] ?? 0) / head
  }
  if (spec.phase === 's') {
    const has =
      vessel.solids.some((s) => s.speciesId === id && s.mmol > 1e-12) ||
      (vessel.dryResidue ?? []).some((s) => s.speciesId === id && s.mmol > 1e-12)
    return has ? 1 : 0
  }
  // pure liquid / solvent-like species
  return 1
}

export function reactionQuotient(rule: ReactionRuleV2, vessel: VesselChemState): number {
  let q = 1
  for (const [id, n] of Object.entries(rule.rhs)) {
    const a = activityOf(vessel, id)
    if (a <= 0) return 0
    q *= Math.pow(a, n)
    if (!Number.isFinite(q)) return Infinity
  }
  for (const [id, n] of Object.entries(rule.lhs)) {
    const a = activityOf(vessel, id)
    if (a <= 0) return Infinity
    q /= Math.pow(a, n)
    if (!Number.isFinite(q)) return q > 0 ? Infinity : 0
  }
  return q
}

export function speciesAvailableMmol(vessel: VesselChemState, id: string): number {
  let total = 0
  if (vessel.aqueous) total += vessel.aqueous.species[id] ?? 0
  if (vessel.organic) total += vessel.organic.species[id] ?? 0
  for (const s of vessel.solids) if (s.speciesId === id) total += s.mmol
  total += vessel.gasMmol[id] ?? 0
  if (id === 'O2' && (vessel.airMmol ?? 0) > 0) {
    total += (vessel.airMmol ?? 0) * 0.21
  }
  if (vessel.dryResidue) for (const s of vessel.dryResidue) if (s.speciesId === id) total += s.mmol
  if (id === 'H2O' && vessel.aqueous) {
    total = Math.max(total, vessel.aqueous.volumeMl * 55.5)
  }
  return total
}

function collectPresentIds(vessel: VesselChemState): Set<string> {
  const set = new Set<string>()
  if (vessel.aqueous) for (const [id, m] of Object.entries(vessel.aqueous.species)) if (m > 1e-12) set.add(id)
  if (vessel.organic) for (const [id, m] of Object.entries(vessel.organic.species)) if (m > 1e-12) set.add(id)
  for (const s of vessel.solids) if (s.mmol > 1e-12) set.add(s.speciesId)
  for (const [id, m] of Object.entries(vessel.gasMmol)) if (m > 1e-12) set.add(id)
  if (vessel.dryResidue) for (const s of vessel.dryResidue) if (s.mmol > 1e-12) set.add(s.speciesId)
  return set
}

export function speciesConcentrations(vessel: VesselChemState): Record<string, number> {
  const out: Record<string, number> = {}
  if (vessel.aqueous && vessel.aqueous.volumeMl > 0) {
    for (const [id, mmol] of Object.entries(vessel.aqueous.species)) {
      if (mmol > 0) out[id] = (out[id] ?? 0) + mmol / vessel.aqueous.volumeMl
    }
    if (out.H2O === undefined) out.H2O = 55.5
  }
  if (vessel.organic && vessel.organic.volumeMl > 0) {
    for (const [id, mmol] of Object.entries(vessel.organic.species)) {
      if (mmol > 0) out[id] = (out[id] ?? 0) + mmol / vessel.organic.volumeMl
    }
  }
  const head = vessel.headspaceMl && vessel.headspaceMl > 0 ? vessel.headspaceMl : 100
  for (const [id, mmol] of Object.entries(vessel.gasMmol)) if (mmol > 0) out[id] = (out[id] ?? 0) + mmol / head
  if ((vessel.airMmol ?? 0) > 0) out.O2 = (out.O2 ?? 0) + ((vessel.airMmol ?? 0) * 0.21) / head
  return out
}

const ACID_SPECIES = new Set([
  'HCl', 'HCl:conc', 'H2SO4', 'H2SO4:conc', 'HNO3', 'HNO3:conc', 'HBr', 'H3PO4', 'H2CO3', 'H2SO3',
  'H2S:aq', 'HClO', 'CH3COOH', 'HCOOH', 'C6H5COOH', 'H2SiO3:aq',
])

function vesselMedia(vessel: VesselChemState): Set<Phase> {
  const media = new Set<Phase>()
  if (vessel.aqueous && vessel.aqueous.volumeMl > 0) media.add('aq')
  if (vessel.organic && vessel.organic.volumeMl > 0) media.add('org')
  if (vessel.solids.length) media.add('s')
  if (Object.keys(vessel.gasMmol).length || (vessel.airMmol ?? 0) > 0) media.add('g')
  return media
}

function vesselMedium(vessel: VesselChemState): Phase | 'any' {
  const hasAq = !!vessel.aqueous && vessel.aqueous.volumeMl > 0
  const hasOrg = !!vessel.organic && vessel.organic.volumeMl > 0
  if (hasAq && hasOrg) return 'l'
  if (hasOrg) return 'org'
  if (hasAq) return 'aq'
  if (vessel.solids.length) return 's'
  if (Object.keys(vessel.gasMmol).length) return 'g'
  return 'any'
}

function solidSurfaceFactor(vessel: VesselChemState, rule: ReactionRuleV2): number {
  const solidIds = Object.keys(rule.lhs).filter((id) => SPECIES[id]?.phase === 's')
  if (!solidIds.length) return 1
  let sum = 0
  let count = 0
  for (const entry of vessel.solids) {
    if (solidIds.includes(entry.speciesId)) {
      sum += Math.max(0.01, entry.surfaceAreaFactor)
      count++
    }
  }
  return count > 0 ? sum / count : 0.01
}

function maxAcidConc(vessel: VesselChemState): number {
  const conc = speciesConcentrations(vessel)
  let max = 0
  for (const [id, c] of Object.entries(conc)) if (ACID_SPECIES.has(id) && c > max) max = c
  return max
}

function contextForRule(vessel: VesselChemState, rule: ReactionRuleV2, opts: KineticsStepOptions): KineticsContext {
  const present = collectPresentIds(vessel)
  const media = opts.medium === undefined ? vesselMedia(vessel) : undefined
  return {
    temperatureC: opts.temperatureC ?? vessel.temperatureC ?? 25,
    trigger: opts.trigger,
    catalysts: [...present, ...(opts.catalyst ?? [])],
    medium: opts.medium ?? vesselMedium(vessel),
    availableMedia: media && media.size > 0 ? media : undefined,
    concentrationsM: speciesConcentrations(vessel),
    surfaceAreaFactor: solidSurfaceFactor(vessel, rule),
    acidConcM: opts.acidConcM ?? maxAcidConc(vessel),
    pressureKPa: vessel.pressureKPa,
    light: opts.light,
    electrolysis: opts.electrolysis,
  }
}

function ruleAcidConcOk(vessel: VesselChemState, rule: ReactionRuleV2, opts: KineticsStepOptions): boolean {
  const threshold = rule.minAcidConcM
  if (threshold === undefined) return true
  if (opts.acidConcM !== undefined) return opts.acidConcM >= threshold
  const conc = speciesConcentrations(vessel)
  const acidIds = Object.keys(rule.lhs).filter((id) => ACID_SPECIES.has(id) || id.includes('conc'))
  if (!acidIds.length) return true
  return acidIds.some((id) => (conc[id] ?? 0) >= threshold)
}

const sideSignature = (side: Record<string, number>): string =>
  Object.entries(side)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, n]) => id + ':' + n)
    .join('+')

const OPPOSITE_PARTNER = new Map<string, ReactionRuleV2>()
{
  const bySignature = new Map<string, ReactionRuleV2>()
  for (const r of RULES_V2) {
    if (r.reversible) continue
    const sig = sideSignature(r.lhs) + '=>' + sideSignature(r.rhs)
    bySignature.set(sig, r)
  }
  for (const r of RULES_V2) {
    if (r.reversible) continue
    const reverseSig = sideSignature(r.rhs) + '=>' + sideSignature(r.lhs)
    const partner = bySignature.get(reverseSig)
    if (partner && partner.id !== r.id) OPPOSITE_PARTNER.set(r.id, partner)
  }
}

function suppressedByOpposite(rule: ReactionRuleV2, vessel: VesselChemState, opts: KineticsStepOptions): boolean {
  if (rule.reversible) return false
  const partner = OPPOSITE_PARTNER.get(rule.id)
  if (!partner) return false
  if (rule.deltaH_kJPerMol >= 0) return false
  const T = opts.temperatureC ?? vessel.temperatureC ?? 25
  return partner.minTempC !== undefined && T >= partner.minTempC
}

/** Rules whose reactants are present and whose trigger/temperature/catalyst conditions are met. */
export function findEligibleRules(vessel: VesselChemState, opts: KineticsStepOptions = {}): ReactionRuleV2[] {
  let candidates = RULES_V2
  if (opts.ruleIds && opts.ruleIds.length) {
    candidates = opts.ruleIds.map((id) => getRule(id)).filter((r): r is ReactionRuleV2 => !!r)
  }
  const eligible: ReactionRuleV2[] = []
  for (const rule of candidates) {
    let ok = true
    for (const [id, coeff] of Object.entries(rule.lhs)) {
      if (!SPECIES[id]) {
        ok = false
        break
      }
      if (speciesAvailableMmol(vessel, id) / coeff <= 1e-9) {
        ok = false
        break
      }
    }
    if (!ok) continue
    if (!ruleAcidConcOk(vessel, rule, opts)) continue
    if (suppressedByOpposite(rule, vessel, opts)) continue
    const ctx = contextForRule(vessel, rule, opts)
    if (effectiveRate(rule, ctx) <= 0) continue
    eligible.push(rule)
  }
  return eligible
}

function heatCapacityJK(vessel: VesselChemState): number {
  let c = 60
  if (vessel.aqueous) c += vessel.aqueous.volumeMl * 4.18
  if (vessel.organic) c += vessel.organic.volumeMl * 2.0
  for (const s of vessel.solids) {
    const mm = SPECIES[s.speciesId]?.molarMass ?? 50
    c += (s.mmol / 1000) * mm * 0.5
  }
  return Math.max(30, c)
}

function consumeSpecies(vessel: VesselChemState, id: string, mmol: number): number {
  let remain = mmol
  const takeRecord = (rec: Record<string, number>) => {
    const have = rec[id] ?? 0
    const t = Math.min(have, remain)
    if (t > 0) {
      const left = have - t
      if (left <= 1e-12) delete rec[id]
      else rec[id] = left
      remain -= t
    }
  }
  if (vessel.aqueous) takeRecord(vessel.aqueous.species)
  if (remain > 1e-12 && vessel.organic) takeRecord(vessel.organic.species)
  if (remain > 1e-12) {
    for (const s of vessel.solids) {
      if (s.speciesId !== id || s.mmol <= 0) continue
      const t = Math.min(s.mmol, remain)
      s.mmol -= t
      remain -= t
      if (remain <= 1e-12) break
    }
    vessel.solids = vessel.solids.filter((s) => s.mmol > 1e-12)
  }
  if (remain > 1e-12) takeRecord(vessel.gasMmol)
  if (remain > 1e-12 && id === 'O2' && (vessel.airMmol ?? 0) > 0) {
    const airAvailO2 = (vessel.airMmol ?? 0) * 0.21
    const fromAir = Math.min(airAvailO2, remain)
    if (fromAir > 0) {
      const airConsumed = fromAir / 0.21
      vessel.airMmol = Math.max(0, (vessel.airMmol ?? 0) - airConsumed)
      vessel.gasMmol.N2 = (vessel.gasMmol.N2 ?? 0) + airConsumed * 0.79
      remain -= fromAir
    }
  }
  if (remain > 1e-12 && vessel.dryResidue) {
    for (const s of vessel.dryResidue) {
      if (s.speciesId !== id || s.mmol <= 0) continue
      const t = Math.min(s.mmol, remain)
      s.mmol -= t
      remain -= t
      if (remain <= 1e-12) break
    }
  }
  if (remain > 1e-9 && id === 'H2O' && vessel.aqueous) {
    vessel.aqueous.volumeMl = Math.max(0.01, vessel.aqueous.volumeMl - remain * 18.015 / 1000)
    remain = 0
  }
  return mmol - remain
}

function addCoatingSolid(vessel: VesselChemState, id: string, mmol: number, onId: string): void {
  const existing = vessel.solids.find((s) => s.speciesId === id && s.coatingOn === onId)
  if (existing) {
    existing.mmol += mmol
    return
  }
  vessel.solids.push({
    speciesId: id,
    mmol,
    morphology: 'coating',
    surfaceAreaFactor: 0.5,
    settlingProgress: 0,
    coatingOn: onId,
  })
}

function produceSpecies(
  vessel: VesselChemState,
  id: string,
  mmol: number,
  rule: ReactionRuleV2,
  allowCoating: boolean,
): { gas: boolean; solid: boolean; coating: boolean } {
  const spec: SpeciesSpec | undefined = SPECIES[id]
  if (!spec || !(mmol > 0)) return { gas: false, solid: false, coating: false }
  if (spec.phase === 'g') {
    vessel.gasMmol[id] = (vessel.gasMmol[id] ?? 0) + mmol
    return { gas: true, solid: false, coating: false }
  }
  if (spec.phase === 's') {
    if (allowCoating && rule.observationHints?.coating) {
      const solidReactant = Object.keys(rule.lhs).find(
        (rid) => SPECIES[rid]?.phase === 's' && vessel.solids.some((s) => s.speciesId === rid && s.mmol > 1e-12),
      )
      if (solidReactant) {
        addCoatingSolid(vessel, id, mmol, solidReactant)
        const host = vessel.solids.find((s) => s.speciesId === solidReactant && !s.coatingOn)
        if (host) host.surfaceAreaFactor = Math.max(0.05, host.surfaceAreaFactor * 0.995)
        return { gas: false, solid: true, coating: true }
      }
      // Silver-mirror or coating reactions with no solid reactant deposit onto the vessel wall.
      addCoatingSolid(vessel, id, mmol, 'wall')
      return { gas: false, solid: true, coating: true }
    }
    const existing = vessel.solids.find((s) => s.speciesId === id && !s.coatingOn)
    if (existing) existing.mmol += mmol
    else {
      vessel.solids.push({
        speciesId: id,
        mmol,
        morphology: spec.solidMorphology ?? 'floc',
        surfaceAreaFactor: 1,
        settlingProgress: 0,
      })
    }
    return { gas: false, solid: true, coating: false }
  }
  // liquid / aqueous / organic
  const goesOrganic = spec.phase === 'org' || (spec.phase === 'l' && spec.waterMiscible === false)
  if (goesOrganic) {
    if (!vessel.organic) {
      vessel.organic = { solvent: 'organic', volumeMl: 0, density: spec.density ?? 1, species: {} }
    }
    vessel.organic.species[id] = (vessel.organic.species[id] ?? 0) + mmol
    const d = spec.density ?? 1
    const addVol = (mmol * spec.molarMass) / (1000 * d)
    const oldVol = vessel.organic.volumeMl
    vessel.organic.volumeMl = oldVol + addVol
    if (vessel.organic.volumeMl > 0) {
      vessel.organic.density = oldVol > 1e-9 ? (oldVol * vessel.organic.density + addVol * d) / vessel.organic.volumeMl : d
    }
    return { gas: false, solid: false, coating: false }
  }
  if (!vessel.aqueous) {
    // Dry reaction: never magically conjure 10 mL of water!
    if (id === 'H2O') {
      if ((vessel.temperatureC ?? 25) >= 100) {
        vessel.gasMmol['H2O:g'] = (vessel.gasMmol['H2O:g'] ?? 0) + mmol
        return { gas: true, solid: false, coating: false }
      }
      const volMl = Math.max(1e-6, (mmol * 18.015) / 1000)
      vessel.aqueous = { solvent: 'water', volumeMl: volMl, density: 1, species: { H2O: mmol } }
      return { gas: false, solid: false, coating: false }
    }
    // Non-water aqueous species formed in a dry vessel (e.g. Cu + Cl2 -> CuCl2, 2Na + Cl2 -> 2NaCl) precipitate as solid smoke.
    const solidId = SPECIES[id + ':s'] ? id + ':s' : id
    const existing = vessel.solids.find((s) => s.speciesId === solidId && !s.coatingOn)
    if (existing) existing.mmol += mmol
    else {
      vessel.solids.push({
        speciesId: solidId,
        mmol,
        morphology: SPECIES[solidId]?.solidMorphology ?? 'powder',
        surfaceAreaFactor: 1,
        settlingProgress: 0,
      })
    }
    return { gas: false, solid: true, coating: false }
  }
  if (id === 'H2O') {
    vessel.aqueous.volumeMl += (mmol * 18.015) / 1000
  }
  vessel.aqueous.species[id] = (vessel.aqueous.species[id] ?? 0) + mmol
  return { gas: false, solid: false, coating: false }
}

function applyExtent(
  vessel: VesselChemState,
  rule: ReactionRuleV2,
  consumeSide: Record<string, number>,
  produceSide: Record<string, number>,
  extentMmol: number,
  allowCoating: boolean,
): { gas: Record<string, number>; solid: Record<string, number>; coating: boolean } {
  for (const [id, coeff] of Object.entries(consumeSide)) consumeSpecies(vessel, id, extentMmol * coeff)
  const gas: Record<string, number> = {}
  const solid: Record<string, number> = {}
  let coating = false
  for (const [id, coeff] of Object.entries(produceSide)) {
    const res = produceSpecies(vessel, id, extentMmol * coeff, rule, allowCoating)
    if (res.gas) gas[id] = (gas[id] ?? 0) + extentMmol * coeff
    if (res.solid) solid[id] = (solid[id] ?? 0) + extentMmol * coeff
    if (res.coating) coating = true
  }
  return { gas, solid, coating }
}

interface RuleTotals {
  extent: number
  deltaH_kJ: number
  deltaT: number
  gas: Record<string, number>
  solid: Record<string, number>
  coating: boolean
  completed: boolean
  equation: string
}

/** Advance reaction kinetics by dtSeconds, mutating the vessel and returning progress events. */
export function stepKinetics(
  vessel: VesselChemState,
  dtSeconds: number,
  opts: KineticsStepOptions = {},
): { events: SimEvent[]; extent: Record<string, number> } {
  const events: SimEvent[] = []
  const extent: Record<string, number> = {}
  const dt = Math.max(0, dtSeconds)
  if (!(dt > 0)) return { events, extent }
  const atMs = opts.timeMs ?? 0
  const rateScale = opts.rateScale ?? 1
  const nSub = Math.min(50, Math.max(1, Math.ceil(dt / 0.1)))
  const subDt = dt / nSub
  const totals = new Map<string, RuleTotals>()

  for (let sub = 0; sub < nSub; sub++) {
    const eligible = findEligibleRules(vessel, { ...opts, rateScale: undefined })
    if (!eligible.length) break
    const withRates = eligible
      .map((rule) => ({ rule, rate: effectiveRate(rule, contextForRule(vessel, rule, opts)) }))
      .filter((x) => x.rate > 0)
      .sort((a, b) => b.rate - a.rate || a.rule.id.localeCompare(b.rule.id))
    if (!withRates.length) break
    const seenReversiblePairs = new Set<string>()
    let any = false
    for (const { rule, rate } of withRates) {
      if (rule.reversible) {
        const pairKey = [sideSignature(rule.lhs), sideSignature(rule.rhs)].sort().join('<=>')
        if (seenReversiblePairs.has(pairKey)) continue
        seenReversiblePairs.add(pairKey)
      }
      const tempC = opts.temperatureC ?? vessel.temperatureC ?? 25
      let consumeSide: Record<string, number> = rule.lhs
      let produceSide: Record<string, number> = rule.rhs
      let drive = 1
      let reverse = false
      if (rule.reversible) {
        const K = equilibriumConstantAt(rule, tempC) ?? 1
        const Q = reactionQuotient(rule, vessel)
        if (Q > 0 && Number.isFinite(Q)) {
          if (Q >= K) {
            drive = -Math.min(1, Q / K - 1)
            reverse = true
            consumeSide = rule.rhs
            produceSide = rule.lhs
          } else {
            drive = Math.min(1, 1 - Q / K)
          }
        }
      }
      if (reverse && !rule.reversible) continue
      const absDrive = Math.abs(drive)
      if (!(absDrive > 1e-9)) continue
      // recompute limiting amount with current composition
      let limiting = Infinity
      for (const [id, coeff] of Object.entries(consumeSide)) {
        const avail = speciesAvailableMmol(vessel, id)
        limiting = Math.min(limiting, avail / coeff)
      }
      if (!(limiting > 1e-9)) continue
      const frac = 1 - Math.exp(-rate * absDrive * subDt * rateScale)
      let amount = limiting * frac
      if (!(amount > 1e-12)) continue
      if (amount > limiting) amount = limiting
      // consume exactly what is available (guards against cached estimates)
      const before = vessel.temperatureC
      const cap = heatCapacityJK(vessel)
      const applied = applyExtent(vessel, rule, consumeSide, produceSide, amount, !reverse)
      const deltaH_kJ = (reverse ? -1 : 1) * (amount / 1000) * rule.deltaH_kJPerMol
      const deltaT = (-deltaH_kJ * 1000) / cap
      vessel.temperatureC = Math.max(-273.15, Math.min(3500, before + deltaT))
      any = true
      const signedExtent = reverse ? -amount : amount
      const key = rule.id
      const prev = totals.get(key) ?? {
        extent: 0,
        deltaH_kJ: 0,
        deltaT: 0,
        gas: {},
        solid: {},
        coating: false,
        completed: false,
        equation: rule.equation ?? '',
      }
      prev.extent += signedExtent
      prev.deltaH_kJ += deltaH_kJ
      prev.deltaT += deltaT
      for (const [g, m] of Object.entries(applied.gas)) prev.gas[g] = (prev.gas[g] ?? 0) + m
      for (const [s, m] of Object.entries(applied.solid)) prev.solid[s] = (prev.solid[s] ?? 0) + m
      if (applied.coating) prev.coating = true
      totals.set(key, prev)
    }
    if (!any) break
  }

  for (const [ruleId, t] of totals) {
    if (!(Math.abs(t.extent) > 1e-12)) continue
    extent[ruleId] = t.extent
    // check if a limiting reactant is exhausted for completion emission
    const rule = getRule(ruleId)
    let completed = false
    if (rule) {
      completed = Object.entries(rule.lhs).some(
        ([id, coeff]) => speciesAvailableMmol(vessel, id) / coeff <= 1e-9,
      )
      if (t.extent < 0) completed = false
    }
    events.push({
      type: 'reaction-progress',
      atMs,
      ruleId,
      amountMmol: Math.abs(t.extent),
      severity: 'info',
      message: t.equation,
      data: { extentMmol: t.extent, deltaH_kJ: t.deltaH_kJ, deltaT: t.deltaT, temperatureC: vessel.temperatureC },
    })
    if (completed) {
      events.push({
        type: 'reaction-complete',
        atMs,
        ruleId,
        amountMmol: Math.abs(t.extent),
        severity: 'info',
        message: '反应完成：' + t.equation,
        data: { extentMmol: t.extent },
      })
    }
    for (const [gasId, mmol] of Object.entries(t.gas)) {
      events.push({
        type: 'gas-evolve',
        atMs,
        ruleId,
        amountMmol: mmol,
        severity: 'info',
        message: (SPECIES[gasId]?.name ?? gasId) + ' 生成',
        data: { species: gasId },
      })
    }
    for (const [solidId, mmol] of Object.entries(t.solid)) {
      events.push({
        type: t.coating ? 'reaction-progress' : 'precipitation',
        atMs,
        ruleId,
        amountMmol: mmol,
        severity: 'info',
        message: (SPECIES[solidId]?.name ?? solidId) + (t.coating ? ' 镀层生成' : ' 沉淀生成'),
        data: { species: solidId, coating: t.coating },
      })
    }
    if (Math.abs(t.deltaT) > 1e-6) {
      events.push({
        type: 'temperature-change',
        atMs,
        ruleId,
        severity: 'info',
        message: (t.deltaT > 0 ? '放热升温 ' : '吸热降温 ') + Math.abs(t.deltaT).toFixed(2) + ' °C',
        data: { deltaT: t.deltaT, deltaH_kJ: t.deltaH_kJ, temperatureC: vessel.temperatureC },
      })
    }
  }
  return { events, extent }
}
