import type { Command, ComplianceRecord, SimEvent, StepOutput, StopcockState, VesselChemState, WorldState, WorldVessel } from './types'
import { getApparatus, isHeatSourceKey, portTemplates } from './catalog/apparatus'
import { getSpecies } from './catalog/species'
import { chemicals as legacyChemicals, rules as legacyRules, type Rule as LegacyRule } from './catalog/legacyChemistry'
import { molar as legacyMolar } from './catalog/elements'
import {
  addEdge, removeEdge, syncGraphPorts, validateConnection, validateDistillation, filtrationDiagnosis,
} from './graph/index'
import {
  ATM_KPA, airForHeadspace, applySuckBack, applySplintTest, flameColorsInVessel,
  gasMolesMmol, gasPressure, headspaceMlOf, speciesMolarMass, stepGasNetwork,
} from './solvers/gasNetwork'
import { diagnoseAction, stepExposure } from './compliance/index'
import { recordSensorSamples } from './sensors/index'
import { stepKinetics } from './solvers/kinetics'
import { equilibrateVessel } from './solvers/equilibrium'
import { stepPhaseSplit } from './solvers/phaseSplit'
import { evaluateTask } from './tasks/index'

type Flags = Record<string, unknown>

const flags = (vessel: WorldVessel): Flags => {
  if (!vessel.legacy) vessel.legacy = {}
  return vessel.legacy
}

const flagNumber = (vessel: WorldVessel, key: string, fallback = 0): number => {
  const value = vessel.legacy?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}
const flagBool = (vessel: WorldVessel, key: string): boolean => vessel.legacy?.[key] === true

const clone = <T>(value: T): T => structuredClone(value)

export const SPECIES_ALIASES: Record<string, string> = {
  water: 'H2O', 水: 'H2O', ethanol: 'C2H5OH', 乙醇: 'C2H5OH', C2H6O: 'C2H5OH',
  'hydrochloric acid': 'HCl', 盐酸: 'HCl', 'sulfuric acid': 'H2SO4', 硫酸: 'H2SO4',
  'acetic acid': 'CH3COOH', 乙酸: 'CH3COOH', 醋酸: 'CH3COOH', 酒精: 'C2H5OH',
  boilingChips: 'boilingChips', 沸石: 'boilingChips', 碎瓷片: 'boilingChips', 瓷片: 'boilingChips',
  boiling_chips: 'boilingChips', 'anti-bumping': 'boilingChips',
}

export function normalizeSpeciesId(id: string): string {
  const trimmed = id.trim()
  return SPECIES_ALIASES[trimmed] ?? trimmed
}

const GAS_SPECIES = new Set([
  'O2', 'H2', 'CO2', 'N2', 'CO', 'Cl2', 'SO2', 'NH3', 'NO', 'NO2', 'N2O4', 'HCl:g', 'H2S', 'SO3', 'O3',
  'He', 'Ar', 'H2O:g', 'CH4', 'C2H4', 'C2H2', 'F2', 'HF', 'HCN', 'Br2:g', 'I2:g',
])
const ORGANIC_SOLVENTS = new Set([
  'CCl4', '四氯化碳', 'CHCl3', 'CH2Cl2', 'C6H6', '苯', 'C7H8', '甲苯', '环己烷', 'C6H12',
  '乙酸乙酯', 'CH3COOC2H5', '乙醚', 'C2H5OC2H5', '汽油', '煤油', '石油醚', '溴苯', '硝基苯',
  '植物油', '己烷', 'C6H14', '丙酮', 'CH3COCH3', '乙醇?',
])
const BOILING_CHIPS = new Set(['boilingChips', '沸石', '碎瓷片', '瓷片', '沸石/碎瓷片'])
const HYDRATE_RE = /·/

export function classifySpecies(idInput: string): 'aq' | 'org' | 's' | 'g' | 'water' {
  const id = normalizeSpeciesId(idInput)
  if (id === 'H2O') return 'water'
  if (id === 'boilingChips') return 's'
  // The core-sim species catalogue is authoritative for phase (including plugin species);
  // water-miscible pure liquids (ethanol, acetic acid, H2O2 solution) go to the aqueous phase,
  // while non-miscible liquids and :CCl4 solutions form the organic phase.
  const spec = getSpecies(id)
  if (spec) {
    if (spec.phase === 'g') return 'g'
    if (spec.phase === 's') return 's'
    if (spec.phase === 'org') return 'org'
    if (spec.phase === 'aq') return 'aq'
    if (spec.phase === 'l') return spec.waterMiscible ? 'aq' : 'org'
  }
  const legacy = (legacyChemicals as Record<string, { phase?: string } | undefined>)[id]
  if (legacy?.phase) {
    const phase = legacy.phase
    if (phase === 'g') return 'g'
    if (phase === 's') return 's'
    if (phase === 'l') return 'org'
    return 'aq'
  }
  if (id.endsWith(':g') || GAS_SPECIES.has(id)) return 'g'
  if (id.endsWith(':s') || HYDRATE_RE.test(id)) return 's'
  if (ORGANIC_SOLVENTS.has(id) || id.endsWith(':org')) return 'org'
  return 'aq'
}

export function speciesMassG(id: string, mmol: number): number {
  const normalized = normalizeSpeciesId(id)
  if (normalized === 'H2O' || normalized === 'H2O:g') return (mmol * 18.015) / 1000
  try {
    const mass = legacyMolar(normalized)
    if (mass > 0) return (mmol * mass) / 1000
  } catch { /* fall through */ }
  return (mmol * speciesMolarMass(normalized)) / 1000
}

export function liquidVolume(vessel: WorldVessel): number {
  return (vessel.chem.aqueous?.volumeMl ?? 0) + (vessel.chem.organic?.volumeMl ?? 0)
}

function ensureAqueous(vessel: WorldVessel, volumeMl = 0): NonNullable<VesselChemState['aqueous']> {
  if (!vessel.chem.aqueous) vessel.chem.aqueous = { solvent: 'water', volumeMl: 0, density: 1, species: {} }
  if (volumeMl > 0) vessel.chem.aqueous.volumeMl += volumeMl
  return vessel.chem.aqueous
}

function ensureOrganic(vessel: WorldVessel, volumeMl = 0): NonNullable<VesselChemState['organic']> {
  if (!vessel.chem.organic) vessel.chem.organic = { solvent: 'organic', volumeMl: 0, density: 1.6, species: {} }
  if (volumeMl > 0) vessel.chem.organic.volumeMl += volumeMl
  return vessel.chem.organic
}

export function syncHeadspace(vessel: WorldVessel): void {
  const headspace = Math.max(0, vessel.capMl - liquidVolume(vessel))
  vessel.chem.headspaceMl = headspace
  if (!vessel.sealed) {
    const air = airForHeadspace(headspace, vessel.chem.temperatureC)
    if (vessel.chem.airMmol === undefined || vessel.chem.airMmol > air) vessel.chem.airMmol = air
  }
  if (vessel.chem.organic && vessel.chem.organic.volumeMl <= 1e-9 && Object.keys(vessel.chem.organic.species).length === 0) delete vessel.chem.organic
  if (vessel.chem.aqueous && vessel.chem.aqueous.volumeMl <= 1e-9 && Object.keys(vessel.chem.aqueous.species).length === 0) delete vessel.chem.aqueous
}

export function waterMmol(vessel: WorldVessel): number {
  const aq = vessel.chem.aqueous
  if (!aq) return 0
  return (aq.volumeMl / 0.018) + (aq.species.H2O ?? 0)
}

function addWater(vessel: WorldVessel, deltaMmol: number): void {
  if (Math.abs(deltaMmol) <= 1e-12) return
  if (deltaMmol > 0) {
    ensureAqueous(vessel, deltaMmol * 0.018)
  } else {
    let remove = -deltaMmol
    const aq = vessel.chem.aqueous
    if (!aq) return
    const stored = aq.species.H2O ?? 0
    const fromStored = Math.min(stored, remove)
    if (fromStored > 0) {
      aq.species.H2O = stored - fromStored
      if (aq.species.H2O <= 1e-9) delete aq.species.H2O
      remove -= fromStored
    }
    if (remove > 0) aq.volumeMl = Math.max(0, aq.volumeMl - remove * 0.018)
  }
  syncHeadspace(vessel)
}

/** Add or remove species across phases; returns the actually changed amount (mmol). */
export function addSpeciesMmol(vessel: WorldVessel, speciesIdInput: string, deltaMmol: number, phaseOverride?: 'aq' | 'org' | 's' | 'g'): number {
  if (!Number.isFinite(deltaMmol) || Math.abs(deltaMmol) <= 1e-12) return 0
  const speciesId = normalizeSpeciesId(speciesIdInput)
  if (speciesId === 'H2O') {
    addWater(vessel, deltaMmol)
    return deltaMmol
  }
  if (BOILING_CHIPS.has(speciesId)) {
    if (deltaMmol > 0) flags(vessel).boilingChips = true
    return deltaMmol
  }
  const phase = phaseOverride ?? classifySpecies(speciesId)
  if (phase === 'g') {
    const current = vessel.chem.gasMmol[speciesId] ?? 0
    const next = Math.max(0, current + deltaMmol)
    if (next <= 1e-9) delete vessel.chem.gasMmol[speciesId]
    else vessel.chem.gasMmol[speciesId] = next
    return next - current
  }
  if (phase === 's') {
    if (deltaMmol > 0) {
      const existing = vessel.chem.solids.find((s) => s.speciesId === speciesId)
      if (existing) existing.mmol += deltaMmol
      else vessel.chem.solids.push({ speciesId, mmol: deltaMmol, morphology: HYDRATE_RE.test(speciesId) ? 'crystal' : 'powder', surfaceAreaFactor: 1, settlingProgress: 0 })
      return deltaMmol
    }
    let remove = -deltaMmol
    let removed = 0
    for (const solid of vessel.chem.solids) {
      if (solid.speciesId !== speciesId || remove <= 0) continue
      const take = Math.min(solid.mmol, remove)
      solid.mmol -= take
      remove -= take
      removed += take
    }
    vessel.chem.solids = vessel.chem.solids.filter((s) => s.mmol > 1e-9)
    return -removed
  }
  const phaseState = phase === 'org' ? ensureOrganic(vessel) : ensureAqueous(vessel)
  const current = phaseState.species[speciesId] ?? 0
  const next = Math.max(0, current + deltaMmol)
  if (next <= 1e-9) delete phaseState.species[speciesId]
  else phaseState.species[speciesId] = next
  return next - current
}

export function availableMmol(vessel: WorldVessel, speciesIdInput: string): number {
  const speciesId = normalizeSpeciesId(speciesIdInput)
  if (speciesId === 'H2O') return waterMmol(vessel)
  let total = (vessel.chem.aqueous?.species[speciesId] ?? 0) + (vessel.chem.organic?.species[speciesId] ?? 0) + (vessel.chem.gasMmol[speciesId] ?? 0)
  for (const solid of vessel.chem.solids) if (solid.speciesId === speciesId) total += solid.mmol
  return total
}

export function vesselSpeciesSet(vessel: WorldVessel): Set<string> {
  const set = new Set<string>()
  for (const id of Object.keys(vessel.chem.aqueous?.species ?? {})) if ((vessel.chem.aqueous?.species[id] ?? 0) > 1e-7) set.add(id)
  for (const id of Object.keys(vessel.chem.organic?.species ?? {})) if ((vessel.chem.organic?.species[id] ?? 0) > 1e-7) set.add(id)
  for (const id of Object.keys(vessel.chem.gasMmol)) if ((vessel.chem.gasMmol[id] ?? 0) > 1e-7) set.add(id)
  for (const solid of vessel.chem.solids) if (solid.mmol > 1e-7) set.add(solid.speciesId)
  if (waterMmol(vessel) > 1e-7) set.add('H2O')
  return set
}

export function grossMassG(vessel: WorldVessel): number {
  let mass = getApparatus(vessel.key)?.tareMassG ?? 0
  const aq = vessel.chem.aqueous
  if (aq) {
    mass += aq.volumeMl * (aq.density || 1)
    for (const [id, mmol] of Object.entries(aq.species)) if (id !== 'H2O') mass += speciesMassG(id, mmol)
  }
  const org = vessel.chem.organic
  if (org) {
    mass += org.volumeMl * (org.density || 1)
    for (const [id, mmol] of Object.entries(org.species)) mass += speciesMassG(id, mmol)
  }
  for (const solid of vessel.chem.solids) mass += speciesMassG(solid.speciesId, solid.mmol)
  for (const [id, mmol] of Object.entries(vessel.chem.gasMmol)) mass += speciesMassG(id, mmol)
  return mass
}

export function netMassG(vessel: WorldVessel, tareG?: number): number {
  const storedTare = flagNumber(vessel, 'tareG', NaN)
  const tare = tareG ?? (Number.isFinite(storedTare) ? storedTare : getApparatus(vessel.key)?.tareMassG ?? 0)
  return Math.max(0, grossMassG(vessel) - tare)
}

// ---------------- Reaction chemistry (legacy catalog fallback) ----------------
const triggerPriority = (r: LegacyRule) =>
  Object.keys(r.lhs).length * 5 + (r.cat ? 10 : 0) - (r.lhs.H2O ? 3 : 0) - (r.lhs.H2O && Object.keys(r.lhs).length === 2 ? 4 : 0)

const RULES_BY_TRIGGER: Record<string, LegacyRule[]> = {}
for (const rule of legacyRules) {
  const trigger = rule.trigger ?? '常温'
  ;(RULES_BY_TRIGGER[trigger] ??= []).push(rule)
}
for (const list of Object.values(RULES_BY_TRIGGER)) list.sort((a, b) => triggerPriority(b) - triggerPriority(a))

function ruleMatches(vessel: WorldVessel, rule: LegacyRule, speciesSet: Set<string>): boolean {
  if (rule.cat && availableMmol(vessel, rule.cat) <= 1e-6) return false
  if (rule.constraints?.surfaceLimit?.blockedBy.some((id) => availableMmol(vessel, id) > 1e-6)) return false
  return Object.keys(rule.lhs).every((id) => speciesSet.has(id) && availableMmol(vessel, id) > 1e-6)
}

function reactionExtent(vessel: WorldVessel, rule: LegacyRule, speciesSet: Set<string>, dtSeconds: number, tempFactor: number): number {
  if (!ruleMatches(vessel, rule, speciesSet)) return 0
  let limit = Infinity
  let solidFactor = 1
  let hasSolid = false
  for (const [id, coefficient] of Object.entries(rule.lhs)) {
    if (id === 'H2O') continue
    limit = Math.min(limit, availableMmol(vessel, id) / coefficient)
    const solid = vessel.chem.solids.find((s) => s.speciesId === id)
    if (solid) {
      hasSolid = true
      solidFactor = Math.min(solidFactor, Math.max(0.1, solid.surfaceAreaFactor))
    }
  }
  if (!Number.isFinite(limit) || limit <= 1e-7) return 0
  const surfaceLimit = rule.constraints?.surfaceLimit?.fraction ?? 1
  const blockedLimit = limit * (hasSolid ? surfaceLimit : 1)
  const rate = 2.4 * (hasSolid ? solidFactor : 1) * tempFactor * (vessel.chem.aqueous ? 1 : 0.5)
  const fraction = 1 - Math.exp(-rate * Math.max(0, dtSeconds))
  return Math.max(0, blockedLimit * fraction)
}

function applyLegacyRule(vessel: WorldVessel, rule: LegacyRule, extent: number, state: WorldState, events: SimEvent[], dtSeconds: number): void {
  if (extent <= 1e-7) return
  for (const [id, coefficient] of Object.entries(rule.lhs)) addSpeciesMmol(vessel, id, -extent * coefficient)
  for (const [id, coefficient] of Object.entries(rule.rhs)) addSpeciesMmol(vessel, id, extent * coefficient)
  if (rule.effects?.heat) {
    const vol = Math.max(1, liquidVolume(vessel))
    vessel.chem.temperatureC = Math.min(100, vessel.chem.temperatureC + Math.min(50, (14 * extent) / vol))
  }
  const now = state.timeMs
  const eventBucket = Math.floor(now / 600)
  const bucketKey = `ruleEventBucket:${rule.id}`
  const lastBucket = flagNumber(vessel, bucketKey, -1)
  const gasProducts = Object.keys(rule.rhs).filter((id) => classifySpecies(id) === 'g')
  const solidProducts = Object.keys(rule.rhs).filter((id) => classifySpecies(id) === 's')
  if (lastBucket !== eventBucket) {
    flags(vessel)[bucketKey] = eventBucket
    events.push({
      type: 'reaction-progress', atMs: now, vesselId: vessel.id, ruleId: `legacy-${rule.id}`, severity: 'info',
      message: `${vessel.name}：${rule.eq}${rule.trigger !== '常温' ? `（${rule.trigger}）` : ''}`,
      amountMmol: extent, data: { legacyRuleId: rule.id, trigger: rule.trigger, equation: rule.eq },
    })
  }
  if (gasProducts.length) {
    for (const gasId of gasProducts) {
      events.push({ type: 'gas-evolve', atMs: now, vesselId: vessel.id, severity: 'info', message: `${vessel.name} 产生 ${gasId}`, data: { species: normalizeSpeciesId(gasId), extent } })
    }
  }
  if (solidProducts.length) {
    for (const solidId of solidProducts) {
      events.push({ type: 'precipitation', atMs: now, vesselId: vessel.id, severity: 'info', message: `${vessel.name} 析出 ${solidId}`, data: { species: normalizeSpeciesId(solidId), extent } })
    }
  }
  const consumedSolids = Object.keys(rule.lhs).filter((id) => vessel.chem.solids.some((s) => s.speciesId === id) || classifySpecies(id) === 's')
  if (consumedSolids.length && lastBucket !== eventBucket) {
    events.push({ type: 'dissolution', atMs: now, vesselId: vessel.id, severity: 'info', message: `${vessel.name} 固体参与反应`, data: { extent } })
  }
  void dtSeconds
}

function runChemistry(state: WorldState, vessel: WorldVessel, dtSeconds: number, events: SimEvent[]): boolean {
  if (flagBool(vessel, 'cracked')) return false
  // Primary path: core-chem kinetics + ionic equilibrium (stable semantic rules, charge balance, precipitation).
  try {
    if (vesselSpeciesSet(vessel).size === 0) return false
    const trigger = flagBool(vessel, 'ignited') ? '点燃' : flagBool(vessel, 'electrolyzing') ? '通电' : vessel.heat?.active || vessel.chem.temperatureC >= 60 ? '加热' : '常温'
    const kin = stepKinetics(vessel.chem, dtSeconds, { timeMs: state.timeMs, trigger, temperatureC: vessel.chem.temperatureC })
    const eq = equilibrateVessel(vessel.chem, { dtSeconds, timeMs: state.timeMs })
    for (const event of [...kin.events, ...eq.events]) {
      events.push({ ...event, atMs: state.timeMs, vesselId: event.vesselId ?? vessel.id })
    }
    syncHeadspace(vessel)
    return Object.keys(kin.extent).length > 0 || kin.events.length > 0 || eq.events.length > 0
  } catch {
    // Fallback: legacy rule snapshot (kept for malformed third-party species or if chem-core throws).
  }
  const speciesSet = vesselSpeciesSet(vessel)
  if (speciesSet.size === 0) return false
  const triggers: string[] = ['常温']
  const heated = !!vessel.heat?.active || vessel.chem.temperatureC >= 70
  if (heated) triggers.push('加热')
  if (vessel.chem.temperatureC >= 350) triggers.push('高温')
  if (flagBool(vessel, 'ignited')) triggers.push('点燃')
  if (flagBool(vessel, 'electrolyzing')) triggers.push('通电')
  let reacted = false
  for (const trigger of triggers) {
    const candidates = RULES_BY_TRIGGER[trigger]
    if (!candidates) continue
    const ran = new Set<number>()
    const maxIterations = trigger === '常温' ? 6 : 2
    const tempFactor = trigger === '加热' ? 1.8 : trigger === '高温' ? 3 : trigger === '常温' ? 1 : 2.2
    for (let iteration = 0; iteration < maxIterations; iteration++) {
      let applied = false
      for (const rule of candidates) {
        if (ran.has(rule.id)) continue
        const extent = reactionExtent(vessel, rule, speciesSet, dtSeconds, tempFactor)
        if (extent <= 1e-6) continue
        applyLegacyRule(vessel, rule, extent, state, events, dtSeconds)
        ran.add(rule.id)
        applied = true
        reacted = true
        // Refresh species set and continue scanning candidates.
        for (const id of Object.keys(vessel.chem.aqueous?.species ?? {})) if ((vessel.chem.aqueous?.species[id] ?? 0) > 1e-7) speciesSet.add(id)
        for (const solid of vessel.chem.solids) if (solid.mmol > 1e-7) speciesSet.add(solid.speciesId)
        for (const id of Object.keys(vessel.chem.gasMmol)) speciesSet.add(id)
        break
      }
      if (!applied || trigger !== '常温') break
    }
  }
  syncHeadspace(vessel)
  return reacted
}

// ---------------- Distillation / Raoult ----------------
export const VOLATILE_BOILING_POINTS: Record<string, number> = {
  H2O: 100, 'H2O:g': 100, C2H5OH: 78.37, CH3OH: 64.7, CH3COOH: 118.1, C6H6: 80.1,
  CCl4: 76.72, CHCl3: 61.2, CH2Cl2: 39.6, Br2: 58.76, I2: 184.3, Hg: 356.7,
  CH3COCH3: 56.1, 丙酮: 56.1, 乙酸乙酯: 77.1, CH3COOC2H5: 77.1, 苯: 80.1, 甲苯: 110.6,
  C7H8: 110.6, 乙醇: 78.37, 乙酸: 118.1, 水: 100,
}
const VAPOR_ENTHALPY: Record<string, number> = { H2O: 40.7, C2H5OH: 38.6, CH3OH: 35.2, CH3COOH: 52.0, C6H6: 30.7, CCl4: 30.0, Br2: 29.9, I2: 41.6, CH3COCH3: 29.1 }
const MOLAR_VOLUME_ML: Record<string, number> = { H2O: 18.015, C2H5OH: 58.4, CH3OH: 40.5, CH3COOH: 57.2, C6H6: 88.9, CCl4: 96.7, CHCl3: 80.1, Br2: 48.9, I2: 116.0, CH3COCH3: 73.4 }

function vaporPressureKPa(id: string, tempC: number): number {
  const bp = VOLATILE_BOILING_POINTS[id]
  if (bp === undefined) return 0
  const enthalpy = (VAPOR_ENTHALPY[id] ?? 40.7) * 1000
  const T = tempC + 273.15
  const Tb = bp + 273.15
  return ATM_KPA * Math.exp(-(enthalpy / 8.314462618) * (1 / T - 1 / Tb))
}

function volatileSpeciesOf(vessel: WorldVessel): Record<string, number> {
  const aq = vessel.chem.aqueous
  const out: Record<string, number> = {}
  if (!aq) return out
  for (const [id, mmol] of Object.entries(aq.species)) {
    if (mmol <= 1e-9) continue
    const normalized = normalizeSpeciesId(id)
    if (normalized === 'H2O') {
      out.H2O = (out.H2O ?? 0) + mmol
    } else if (VOLATILE_BOILING_POINTS[normalized] !== undefined) {
      out[normalized] = (out[normalized] ?? 0) + mmol
    }
  }
  if (aq.volumeMl > 0) out.H2O = (out.H2O ?? 0) + aq.volumeMl / 0.018
  return out
}

function totalAqueousMmol(vessel: WorldVessel): number {
  const aq = vessel.chem.aqueous
  if (!aq) return 0
  let total = aq.volumeMl / 0.018
  for (const mmol of Object.values(aq.species)) total += Math.max(0, mmol)
  return total
}

export interface RaoultResult { temperatureC: number; vapor: Record<string, number>; volatile: Record<string, number> }

/** Raoult-law vapor composition at the bubble point (ethanol-water gives ethanol enrichment). */
export function raoultVaporComposition(vessel: WorldVessel, tempC?: number): RaoultResult {
  const volatile = volatileSpeciesOf(vessel)
  const volatileIds = Object.keys(volatile)
  if (volatileIds.length === 0) return { temperatureC: vessel.chem.temperatureC, vapor: {}, volatile }
  const total = Math.max(1e-9, totalAqueousMmol(vessel))
  const x: Record<string, number> = {}
  for (const id of volatileIds) x[id] = volatile[id] / total
  if (tempC !== undefined) {
    const partials: Record<string, number> = {}
    let sum = 0
    for (const id of volatileIds) { partials[id] = x[id] * vaporPressureKPa(id, tempC); sum += partials[id] }
    const vapor: Record<string, number> = {}
    if (sum > 0) for (const id of volatileIds) vapor[id] = partials[id] / sum
    return { temperatureC: tempC, vapor, volatile }
  }
  const maxBp = Math.max(...volatileIds.map((id) => VOLATILE_BOILING_POINTS[id] ?? 100), 100)
  let lo = 0
  let hi = maxBp + 40
  const pressureAt = (t: number) => volatileIds.reduce((sum, id) => sum + x[id] * vaporPressureKPa(id, t), 0)
  if (pressureAt(lo) > ATM_KPA) { hi = lo } else {
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2
      if (pressureAt(mid) < ATM_KPA) lo = mid
      else hi = mid
    }
  }
  const bubble = (lo + hi) / 2
  const partials: Record<string, number> = {}
  let sum = 0
  for (const id of volatileIds) { partials[id] = x[id] * vaporPressureKPa(id, bubble); sum += partials[id] }
  const vapor: Record<string, number> = {}
  if (sum > 0) for (const id of volatileIds) vapor[id] = partials[id] / sum
  return { temperatureC: bubble, vapor, volatile }
}

export function bubblePointC(vessel: WorldVessel): number {
  return raoultVaporComposition(vessel).temperatureC
}

/** Liquid volume of one mmol of a substance in mL (e.g. water 0.018, ethanol 0.058). */
export function molarVaporVolumeMl(id: string): number {
  if (MOLAR_VOLUME_ML[id] !== undefined) return MOLAR_VOLUME_ML[id] / 1000
  const mass = speciesMolarMass(id)
  return mass > 0 ? mass / 1000 : 0.0224
}

/** Batch distillation cut of volumeMl from vessel.aqueous into a receiver via Raoult vapor composition. */
export function distillCut(from: WorldVessel, volumeMl: number, receiver?: WorldVessel): { fromAqueous: boolean; collectedMl: number; distillate: Record<string, number>; vaporAt: number } {
  const aq = from.chem.aqueous
  if (!aq || aq.volumeMl <= 1e-9) return { fromAqueous: false, collectedMl: 0, distillate: {}, vaporAt: from.chem.temperatureC }
  const target = Math.min(volumeMl, aq.volumeMl)
  let collected = 0
  const distilled: Record<string, number> = {}
  let lastTemp = from.chem.temperatureC
  let safety = 0
  while (collected < target - 1e-9 && safety++ < 6000) {
    const raoult = raoultVaporComposition(from)
    const ids = Object.keys(raoult.vapor)
    if (ids.length === 0) break
    lastTemp = raoult.temperatureC
    let avgMolarVolume = 0
    for (const id of ids) avgMolarVolume += raoult.vapor[id] * molarVaporVolumeMl(id)
    if (avgMolarVolume <= 1e-9) break
    const remainingMl = target - collected
    const chunkMl = Math.min(remainingMl, Math.max(0.01, remainingMl / 40))
    const chunkMmol = chunkMl / avgMolarVolume
    let scale = 1
    for (const id of ids) {
      const available = id === 'H2O' ? waterMmol(from) : (aq.species[id] ?? 0)
      if (available <= 0) { scale = 0; break }
      scale = Math.min(scale, available / (chunkMmol * raoult.vapor[id]))
    }
    if (scale <= 1e-6) break
    const amountTotal = chunkMmol * scale
    const volumeBefore = aq.volumeMl
    let stepVolume = 0
    let waterVolume = 0
    for (const id of ids) {
      const amount = amountTotal * raoult.vapor[id]
      if (amount <= 0) continue
      const partVolume = amount * molarVaporVolumeMl(id)
      stepVolume += partVolume
      if (id === 'H2O') waterVolume += partVolume
      if (id === 'H2O') addSpeciesMmol(from, 'H2O', -amount)
      else addSpeciesMmol(from, id, -amount)
      distilled[id] = (distilled[id] ?? 0) + amount
      if (receiver) {
        const rx = ensureAqueous(receiver, 0)
        if (id !== 'H2O') rx.species[id] = (rx.species[id] ?? 0) + amount
      }
    }
    const currentAq = from.chem.aqueous
    if (currentAq) currentAq.volumeMl = Math.max(0, volumeBefore - stepVolume)
    if (receiver) {
      const rx = ensureAqueous(receiver, 0)
      rx.volumeMl += stepVolume
      syncHeadspace(receiver)
    }
    syncHeadspace(from)
    collected += stepVolume
    void waterVolume
  }
  return { fromAqueous: true, collectedMl: Math.min(collected, target), distillate: distilled, vaporAt: lastTemp }
}

// ---------------- Thermal stress ----------------
export type CrackReason = 'no-mesh' | 'reflux-condensation' | 'bumping' | 'dry-boil' | 'suck-back' | 'overpressure' | 'gas-explosion'

function meshUnder(state: WorldState, vessel: WorldVessel): boolean {
  if (vessel.heat?.hasMesh === true) return true
  const seen = new Set<number>([vessel.id])
  const queue = [vessel.id]
  while (queue.length) {
    const current = queue.shift()!
    for (const edge of state.graph.edges) {
      if (edge.kind !== 'mount') continue
      if (edge.from.vesselId !== current && edge.to.vesselId !== current) continue
      const otherId = edge.from.vesselId === current ? edge.to.vesselId : edge.from.vesselId
      if (seen.has(otherId)) continue
      seen.add(otherId)
      const other = state.vessels.find((v) => v.id === otherId)
      if (!other) continue
      if (other.key === 'mesh') return true
      queue.push(otherId)
    }
  }
  return false
}

function heatSourceVessel(state: WorldState, vessel: WorldVessel): WorldVessel | undefined {
  if (vessel.heat?.sourceId !== undefined) {
    const source = state.vessels.find((v) => v.id === vessel.heat!.sourceId)
    if (source) return source
  }
  for (const edge of state.graph.edges) {
    if (edge.kind !== 'mount') continue
    if (edge.from.vesselId !== vessel.id && edge.to.vesselId !== vessel.id) continue
    const otherId = edge.from.vesselId === vessel.id ? edge.to.vesselId : edge.from.vesselId
    const other = state.vessels.find((v) => v.id === otherId)
    if (other && isHeatSourceKey(other.key)) return other
  }
  return undefined
}

function findPaperOnFunnel(state: WorldState, funnel: WorldVessel): WorldVessel | undefined {
  for (const edge of state.graph.edges) {
    if (edge.kind !== 'mount') continue
    if (edge.from.vesselId !== funnel.id && edge.to.vesselId !== funnel.id) continue
    const otherId = edge.from.vesselId === funnel.id ? edge.to.vesselId : edge.from.vesselId
    const other = state.vessels.find((v) => v.id === otherId)
    if (other?.key === 'paper') return other
  }
  return state.vessels.find((v) => v.key === 'paper' && (v.legacy?.holder === funnel.id || v.holder === funnel.id))
}

function crackVessel(vessel: WorldVessel, reason: CrackReason, state: WorldState, events: SimEvent[], message?: string): void {
  if (flagBool(vessel, 'cracked')) return
  flags(vessel).cracked = true
  flags(vessel).crackReason = reason
  vessel.stale = true
  if (vessel.heat) vessel.heat.active = false
  if (vessel.stopcock && vessel.stopcock !== 'closed') vessel.stopcock = 'closed'
  if (vessel.on) vessel.on = false
  events.push({
    type: 'vessel-crack', atMs: state.timeMs, vesselId: vessel.id, severity: 'danger',
    message: message ?? `${vessel.name} 因${reason === 'no-mesh' ? '未垫陶土网直接受热' : reason === 'reflux-condensation' ? '管口向上导致冷凝回流' : reason === 'dry-boil' ? '蒸干后持续受热' : reason === 'bumping' ? '暴沸' : '骤冷'}而裂损`,
    data: { reason, glassCrack: true },
  })
}

const DRY_BURN_EXEMPT = new Set(['crucible', 'evap', 'combust'])

export function isMouthUp(vessel: WorldVessel): boolean {
  return Math.abs(vessel.angle) < Math.PI / 4
}

function thermalStep(state: WorldState, vessel: WorldVessel, dtSeconds: number, events: SimEvent[], ambientC = 25): void {
  const heat = vessel.heat
  const source = heatSourceVessel(state, vessel)
  const sourceKey = heat?.sourceKey ?? source?.key
  const sourceSpec = sourceKey ? getApparatus(sourceKey) : undefined
  const active = !!heat?.active && !flagBool(vessel, 'cracked')
  const spec = getApparatus(vessel.key)
  let changed = false
  if (active) {
    const targetC = heat?.targetC ?? sourceSpec?.heatSource?.maxC ?? source?.heat?.targetC ?? 100
    const k = sourceKey === 'hotplate' ? 0.35 : sourceKey === 'bath' ? 0.6 : sourceKey === 'burner' ? 1.4 : 1.2
    if (vessel.chem.temperatureC < targetC) {
      const next = Math.min(targetC, vessel.chem.temperatureC + (targetC - vessel.chem.temperatureC) * (1 - Math.exp(-k * dtSeconds)))
      vessel.chem.temperatureC = next
      changed = true
    }
  } else if (vessel.chem.temperatureC > ambientC + 0.01) {
    const next = vessel.chem.temperatureC + (ambientC - vessel.chem.temperatureC) * (1 - Math.exp(-0.35 * dtSeconds))
    vessel.chem.temperatureC = Math.max(ambientC, next)
    changed = true
  }
  if (changed) {
    const bucket = Math.floor(vessel.chem.temperatureC / 10)
    if (flagNumber(vessel, 'tempBucket', -999) !== bucket) {
      flags(vessel).tempBucket = bucket
      events.push({ type: 'temperature-change', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：${vessel.chem.temperatureC.toFixed(1)} °C`, data: { temperatureC: vessel.chem.temperatureC } })
    }
  }
  if (liquidVolume(vessel) > 0.02) flags(vessel).hadLiquid = true
  if (flagBool(vessel, 'cracked')) return
  if (active) {
    // 1. Flat-bottom glassware over an open flame without a wire gauze cracks after 4 s.
    const openFlame = !!sourceSpec?.heatSource?.openFlame && !meshUnder(state, vessel)
    if (spec?.needsMesh && openFlame) {
      const exposure = flagNumber(vessel, 'noMeshHeatS') + dtSeconds
      flags(vessel).noMeshHeatS = exposure
      if (exposure >= 4) crackVessel(vessel, 'no-mesh', state, events, `${vessel.name} 未垫陶土网直接加热，受热不均炸裂`)
    }
    // 2. Test tube with water/hydrate heated mouth-up: reflux condensate cracks it.
    const hydrate = vessel.chem.solids.some((s) => HYDRATE_RE.test(s.speciesId) || /结晶水/.test(s.speciesId))
    const hasWaterForReflux = waterMmol(vessel) > 1e-3 || (vessel.chem.gasMmol['H2O:g'] ?? 0) > 1e-6
    if (vessel.key === 'tube' && isMouthUp(vessel) && vessel.chem.temperatureC >= 98 && (hydrate || hasWaterForReflux)) {
      const exposure = flagNumber(vessel, 'refluxS') + dtSeconds
      flags(vessel).refluxS = exposure
      if (exposure >= 0.5) crackVessel(vessel, 'reflux-condensation', state, events, `${vessel.name} 管口向上加热，冷凝水回流使试管炸裂`)
    }
    // Boiling pushes solvent vapour out of open vessels; this can empty the vessel (dry-boil).
    const liquidForEvap = liquidVolume(vessel)
    if (liquidForEvap > 0 && vessel.chem.aqueous && vessel.chem.aqueous.volumeMl > 0) {
      const bubbleEvap = bubblePointC(vessel)
      if (vessel.chem.temperatureC >= bubbleEvap - 0.5) {
        const aqEvap = vessel.chem.aqueous
        const evap = Math.min(aqEvap.volumeMl, 0.6 * dtSeconds)
        aqEvap.volumeMl = Math.max(0, aqEvap.volumeMl - evap)
        if (aqEvap.volumeMl <= 1e-9 && Object.keys(aqEvap.species).length === 0 && vessel.chem.aqueous === aqEvap) delete vessel.chem.aqueous
        else syncHeadspace(vessel)
      }
    }
    // 3. Bumping: round/distillation flask boiling without boiling chips.
    const liquid = liquidVolume(vessel)
    if ((vessel.key === 'round' || vessel.key === 'distill') && liquid > 0.01) {
      const bubble = bubblePointC(vessel)
      const chips = flagBool(vessel, 'boilingChips') || vessel.chem.solids.some((s) => BOILING_CHIPS.has(s.speciesId))
      if (vessel.chem.temperatureC >= bubble - 0.5) {
        if (!flagBool(vessel, 'boiled')) {
          flags(vessel).boiled = true
          events.push({ type: 'phase-boil', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：液体沸腾（沸点约 ${bubble.toFixed(1)} °C）`, data: { bubblePointC: bubble } })
        }
        if (!chips) {
          const exposure = flagNumber(vessel, 'bumpingS') + dtSeconds
          flags(vessel).bumpingS = exposure
          if (exposure >= 0.35 && !flagBool(vessel, 'bumped')) {
            flags(vessel).bumped = true
            // Violent bumping expels part of the liquid.
            const aq = vessel.chem.aqueous
            if (aq) {
              const factor = 0.85
              aq.volumeMl *= factor
              for (const id of Object.keys(aq.species)) { aq.species[id] *= factor; if (aq.species[id] <= 1e-9) delete aq.species[id] }
            }
            syncHeadspace(vessel)
            events.push({ type: 'phase-boil', atMs: state.timeMs, vesselId: vessel.id, severity: 'danger', message: `${vessel.name}：未加沸石/碎瓷片，暴沸导致液体冲出`, data: { bumping: true } })
            events.push({ type: 'spill', atMs: state.timeMs, vesselId: vessel.id, severity: 'warning', message: `${vessel.name} 暴沸冲料`, data: { bumping: true } })
            crackVessel(vessel, 'bumping', state, events, `${vessel.name} 暴沸导致玻璃裂损`)
          }
        }
      }
    }
    // 4. Dry heating: liquid fully evaporated and heating continues for 3 s.
    const dryExempt = DRY_BURN_EXEMPT.has(vessel.key) || (vessel.key === 'tube' && flagBool(vessel, 'hardGlass'))
    if (flagBool(vessel, 'hadLiquid') && liquidVolume(vessel) <= 0.01 && vessel.chem.temperatureC >= 120 && !dryExempt) {
      const exposure = flagNumber(vessel, 'dryHeatS') + dtSeconds
      flags(vessel).dryHeatS = exposure
      if (exposure >= 3) crackVessel(vessel, 'dry-boil', state, events, `${vessel.name} 蒸干后持续加热，玻璃炸裂`)
    }
  }
  // 5. Sealed vessel overpressure explosion.
  if (vessel.sealed && gasPressure(vessel) > 260 && !flagBool(vessel, 'cracked')) {
    crackVessel(vessel, 'overpressure', state, events, `${vessel.name} 密封加热导致内部压强过高而炸裂`)
    events.push({ type: 'explosion', atMs: state.timeMs, vesselId: vessel.id, severity: 'danger', message: `${vessel.name} 超压爆炸`, data: { reason: 'overpressure', pressureKPa: gasPressure(vessel) } })
  }
}

// ---------------- Sensors / world creation ----------------
export function createWorld(name = '自由实验'): WorldState {
  return {
    schemaVersion: 2,
    name: name.slice(0, 120),
    timeMs: 0,
    timeScale: 1,
    sequence: 0,
    vessels: [],
    graph: { ports: {}, edges: [] },
    selectedId: 0,
    fumeHood: false,
    exposure: { concentrationPpm: 0, toxicMmol: 0, fumeHood: false, shieldedVessels: [] },
    compliance: [],
    sensors: { running: false, channels: [], samples: {}, capacity: 2000 },
  }
}

export function createVessel(key: string, id: number, x = 0, y = 0): WorldVessel {
  const spec = getApparatus(key)
  if (!spec) throw new Error(`未知器材：${key}`)
  if (!Number.isInteger(id) || id <= 0) throw new Error('器材编号必须为正整数')
  const capMl = spec.cap
  const temperatureC = 25
  const headspace = capMl
  const vessel: WorldVessel = {
    id, key, name: spec.name, x, y, angle: 0, capMl, sealed: false,
    chem: {
      temperatureC, pressureKPa: ATM_KPA, solids: [], gasMmol: {}, indicators: {},
      airMmol: airForHeadspace(headspace, temperatureC), headspaceMl: headspace,
    },
  }
  if (key === 'wash') {
    vessel.chem.aqueous = { solvent: 'water', volumeMl: 500, density: 1, species: {} }
    vessel.chem.airMmol = airForHeadspace(0, temperatureC)
    vessel.chem.headspaceMl = 0
  }
  return vessel
}

function normalizeVessel(raw: WorldVessel): WorldVessel {
  const key = raw.key
  const spec = getApparatus(key)
  if (!spec) throw new Error(`未知器材：${key}`)
  const base = createVessel(key, raw.id, raw.x, raw.y)
  const merged: WorldVessel = { ...base, ...clone(raw), chem: { ...base.chem, ...clone(raw.chem) } }
  merged.chem.solids ??= []
  merged.chem.gasMmol ??= {}
  merged.chem.indicators ??= {}
  merged.capMl = Number.isFinite(merged.capMl) ? Math.max(0, merged.capMl) : spec.cap
  merged.x = Number.isFinite(merged.x) ? merged.x : 0
  merged.y = Number.isFinite(merged.y) ? merged.y : 0
  merged.angle = Number.isFinite(merged.angle) ? merged.angle : 0
  syncHeadspace(merged)
  return merged
}

// ---------------- Filter helpers ----------------
function resolveReceiver(state: WorldState, funnel: WorldVessel, to: WorldVessel): WorldVessel {
  if (to.id !== funnel.id) return to
  const edge = state.graph.edges.find((e) => (e.kind === 'mount' || e.kind === 'liquid-drop') && ((e.from.vesselId === funnel.id && e.to.vesselId !== funnel.id) || (e.to.vesselId === funnel.id && e.from.vesselId !== funnel.id)))
  if (edge) {
    const otherId = edge.from.vesselId === funnel.id ? edge.to.vesselId : edge.from.vesselId
    const other = state.vessels.find((v) => v.id === otherId)
    if (other && other.key !== 'paper') return other
  }
  if (funnel.holder !== undefined) {
    const holder = state.vessels.find((v) => v.id === funnel.holder)
    if (holder) return holder
  }
  return to
}

function findFunnelForFilter(state: WorldState, toId: number): WorldVessel | undefined {
  const to = state.vessels.find((v) => v.id === toId)
  if (to?.key === 'funnel') return to
  return state.vessels.find((v) => v.key === 'funnel')
}

function performFilter(state: WorldState, fromId: number, toId: number, events: SimEvent[], partialVolumeMl?: number): void {
  const diagnosis = filtrationDiagnosis(state, fromId, toId)
  if (!diagnosis.ok) throw new Error(`过滤被拒绝：${diagnosis.reasons.join('；')}`)
  const from = state.vessels.find((v) => v.id === fromId)!
  const toRaw = state.vessels.find((v) => v.id === toId)!
  const funnel = findFunnelForFilter(state, toId)!
  const receiver = resolveReceiver(state, funnel, toRaw)
  const paper = findPaperOnFunnel(state, funnel) ?? funnel
  const liquidPhase = from.chem.aqueous && from.chem.aqueous.volumeMl > 0 ? from.chem.aqueous : from.chem.organic && from.chem.organic.volumeMl > 0 ? from.chem.organic : undefined
  const fraction = liquidPhase && partialVolumeMl !== undefined ? Math.min(1, Math.max(0, partialVolumeMl / liquidPhase.volumeMl)) : 1
  let movedVolume = 0
  if (liquidPhase) {
    const targetPhase = liquidPhase.solvent === 'organic' ? ensureOrganic(receiver, 0) : ensureAqueous(receiver, 0)
    movedVolume = liquidPhase.volumeMl * fraction
    const movedSpecies: Record<string, number> = {}
    for (const [id, mmol] of Object.entries(liquidPhase.species)) {
      const moved = mmol * fraction
      movedSpecies[id] = moved
      const next = mmol - moved
      if (next <= 1e-9) delete liquidPhase.species[id]
      else liquidPhase.species[id] = next
      targetPhase.species[id] = (targetPhase.species[id] ?? 0) + moved
    }
    liquidPhase.volumeMl = Math.max(0, liquidPhase.volumeMl - movedVolume)
    targetPhase.volumeMl += movedVolume
    // Solids stay on the filter paper (not in the filtrate).
    const remainingSolids: typeof from.chem.solids = []
    for (const solid of from.chem.solids) {
      const retained = solid.mmol * (partialVolumeMl !== undefined ? Math.max(fraction, 0) : 1)
      const left = solid.mmol - retained
      if (retained > 1e-9) {
        const existing = paper.chem.solids.find((s) => s.speciesId === solid.speciesId)
        if (existing) existing.mmol += retained
        else paper.chem.solids.push({ ...solid, mmol: retained, settlingProgress: 0, surfaceAreaFactor: solid.surfaceAreaFactor })
      }
      if (left > 1e-9) remainingSolids.push({ ...solid, mmol: left })
    }
    from.chem.solids = remainingSolids
    syncHeadspace(from)
    syncHeadspace(receiver)
  }
  flags(paper).filtered = true
  events.push({ type: 'flow', atMs: state.timeMs, vesselId: from.id, targetVesselId: receiver.id, severity: 'info', message: `过滤：${from.name} → ${receiver.name}，不溶物截留在${paper.name}上 ${movedVolume.toFixed(1)} mL`, data: { filter: true, paperId: paper.id, funnelId: funnel.id, volumeMl: movedVolume } })
}

// ---------------- Command helpers ----------------
export interface ApplyMeta { atMs?: number; allowNoCompliance?: boolean }
export interface CommandResult { state: WorldState; events: SimEvent[] }

function requireVessel(state: WorldState, id: unknown, label = '容器'): WorldVessel {
  if (typeof id !== 'number') throw new Error(`缺少${label}编号`)
  const vessel = state.vessels.find((v) => v.id === id)
  if (!vessel) throw new Error(`${label}不存在`)
  return vessel
}

function addComplianceRecords(state: WorldState, records: ComplianceRecord[], events: SimEvent[]): void {
  if (!records.length) return
  state.compliance.push(...records)
  if (state.compliance.length > 1000) state.compliance.splice(0, state.compliance.length - 1000)
  for (const record of records) {
    events.push({ type: 'compliance-violation', atMs: record.atMs, vesselId: record.vesselId, severity: record.severity, message: `${record.title}：${record.detail}`, data: { code: record.code, penalty: record.penalty } })
  }
}

function addSpeciesCommand(state: WorldState, cmd: Extract<Command, { type: 'add-species' }>, events: SimEvent[]): void {
  const vessel = requireVessel(state, cmd.vesselId)
  if (vessel.sealed) throw new Error(`${vessel.name} 已密封，请先打开容器`)
  if (flagBool(vessel, 'cracked')) throw new Error(`${vessel.name} 已破损，无法继续添加试剂`)
  const speciesId = normalizeSpeciesId(cmd.speciesId)
  let mmol = cmd.mmol
  if (mmol === undefined && cmd.concentrationM !== undefined && cmd.volumeMl !== undefined) mmol = cmd.concentrationM * cmd.volumeMl
  const spec = classifySpecies(speciesId)
  if (speciesId === 'H2O' && mmol === undefined && cmd.volumeMl !== undefined) mmol = cmd.volumeMl / 0.018
  if (mmol === undefined && cmd.volumeMl !== undefined && spec === 'org') mmol = (cmd.volumeMl * 1.6) / Math.max(1, speciesMolarMass(speciesId)) * 1000 * 0.1
  if (mmol === undefined) throw new Error('缺少物质的量或浓度/体积')
  if (!Number.isFinite(mmol) || mmol < 0) throw new Error('物质的量无效')
  if (speciesId === 'boilingChips') {
    flags(vessel).boilingChips = true
    events.push({ type: 'notice', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `向${vessel.name}加入沸石/碎瓷片，防止暴沸` })
    return
  }
  let addedMmol = 0
  if (spec === 'water') {
    if (cmd.volumeMl !== undefined) {
      ensureAqueous(vessel, cmd.volumeMl)
      syncHeadspace(vessel)
      addedMmol = cmd.volumeMl / 0.018
    } else {
      addedMmol = addSpeciesMmol(vessel, 'H2O', mmol)
    }
  } else if (spec === 'org') {
    const organic = ensureOrganic(vessel, 0)
    if (cmd.volumeMl !== undefined) organic.volumeMl += cmd.volumeMl
    if (cmd.mmol !== undefined || cmd.concentrationM !== undefined) {
      const amount = mmol
      if (amount > 0) organic.species[speciesId] = (organic.species[speciesId] ?? 0) + amount
    } else if (cmd.volumeMl !== undefined) {
      organic.species[speciesId] = (organic.species[speciesId] ?? 0) + (cmd.volumeMl * (organic.density || 1.6) / Math.max(1, speciesMolarMass(speciesId))) * 1000
    }
    addedMmol = mmol
    syncHeadspace(vessel)
  } else if (spec === 'aq') {
    if (cmd.volumeMl !== undefined) {
      ensureAqueous(vessel, cmd.volumeMl)
      syncHeadspace(vessel)
    }
    addedMmol = addSpeciesMmol(vessel, speciesId, mmol, 'aq')
  } else {
    addedMmol = addSpeciesMmol(vessel, speciesId, mmol)
  }
  // Heat of dilution when concentrated sulfuric acid meets water.
  const aq = vessel.chem.aqueous
  if (aq) {
    const concAcid = aq.species['H2SO4:conc'] ?? 0
    const diluteAcid = aq.species.H2SO4 ?? 0
    if (concAcid > 1e-6 && aq.volumeMl > 0) {
      vessel.chem.temperatureC = Math.min(140, vessel.chem.temperatureC + Math.max(1, Math.min(55, (12 * concAcid) / Math.max(1, aq.volumeMl * 3))))
    } else if (diluteAcid > 1e-6 && aq.volumeMl > 0) {
      vessel.chem.temperatureC = Math.min(100, vessel.chem.temperatureC + Math.min(30, (4 * diluteAcid) / Math.max(1, aq.volumeMl * 3)))
    }
  }
  events.push({ type: 'flow', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `向${vessel.name}加入 ${mmol.toFixed(2)} mmol ${speciesId}${Math.abs(addedMmol - mmol) > 0.01 ? `（实际 ${addedMmol.toFixed(2)} mmol）` : ''}`, amountMmol: mmol, data: { add: true, species: speciesId } })
  runChemistry(state, vessel, 0.15, events)
}

function transferLiquid(source: WorldVessel, target: WorldVessel, volumeMl: number, prefer: 'aqueous' | 'organic' = 'aqueous'): number {
  const phase = prefer === 'organic' ? source.chem.organic : source.chem.aqueous ?? source.chem.organic
  if (!phase || phase.volumeMl <= 0) return 0
  const take = Math.min(volumeMl, phase.volumeMl)
  if (take <= 1e-12) return 0
  const fraction = take / phase.volumeMl
  const targetPhase = phase.solvent === 'organic' ? ensureOrganic(target, 0) : ensureAqueous(target, 0)
  const free = Math.max(0, target.capMl - liquidVolume(target))
  const actualTake = Math.min(take, free)
  const actualFraction = phase.volumeMl > 0 ? actualTake / phase.volumeMl : 0
  const movedSpecies: Record<string, number> = {}
  for (const [id, mmol] of Object.entries(phase.species)) {
    const moved = mmol * actualFraction
    movedSpecies[id] = moved
    const next = mmol - moved
    if (next <= 1e-9) delete phase.species[id]
    else phase.species[id] = next
    if (moved > 0) targetPhase.species[id] = (targetPhase.species[id] ?? 0) + moved
  }
  phase.volumeMl = Math.max(0, phase.volumeMl - actualTake)
  targetPhase.volumeMl += actualTake
  void fraction
  syncHeadspace(source)
  syncHeadspace(target)
  return actualTake
}

function pourCommand(state: WorldState, cmd: Extract<Command, { type: 'pour' }>, events: SimEvent[]): void {
  const source = requireVessel(state, cmd.fromId, 'source')
  let target = requireVessel(state, cmd.toId, 'target')
  if (flagBool(source, 'cracked')) throw new Error(`${source.name} 已破损，无法倾倒`)
  if (source.key === 'long') throw new Error('长颈漏斗仅用于加液，不能从长颈漏斗中吸出/倒出液体')
  if (cmd.mode === 'gas') {
    const total = gasMolesMmol(source.chem)
    if (total <= 1e-9) throw new Error(`${source.name} 中没有气体`)
    const fraction = Math.min(1, cmd.volumeMl > 0 ? cmd.volumeMl / Math.max(1, headspaceMlOf(source)) : 1)
    for (const id of Object.keys(source.chem.gasMmol)) {
      const moved = source.chem.gasMmol[id] * fraction
      source.chem.gasMmol[id] -= moved
      if (source.chem.gasMmol[id] <= 1e-9) delete source.chem.gasMmol[id]
      target.chem.gasMmol[id] = (target.chem.gasMmol[id] ?? 0) + moved
    }
    events.push({ type: 'flow', atMs: state.timeMs, vesselId: source.id, targetVesselId: target.id, message: `${source.name} → ${target.name}：导气`, data: { gas: true } })
    return
  }
  if (cmd.mode === 'filter') { performFilter(state, source.id, target.id, events, cmd.volumeMl); return }
  if (cmd.mode === 'distill') { distillCommand(state, { type: 'distill', fromId: source.id, toId: target.id, volumeMl: cmd.volumeMl }, events); return }
  if (target.key === 'long') {
    // Pouring into a long-neck funnel routes liquid into the reactor below it; the stem must be sealed.
    const outgoing = state.graph.edges.find((e) => (e.kind === 'liquid-drop' || e.kind === 'gas-tube') && e.from.vesselId === target.id)
    const reactor = outgoing ? state.vessels.find((v) => v.id === outgoing.to.vesselId) : undefined
    if (!reactor) throw new Error('长颈漏斗未连接反应容器')
    const sealedOk = outgoing?.submerged === true || (reactor.chem.aqueous?.volumeMl ?? 0) > 0 || (reactor.chem.organic?.volumeMl ?? 0) > 0
    if (!sealedOk && cmd.volumeMl > 0) throw new Error('长颈漏斗下端未伸入液面，尚未形成液封')
    target = reactor
  }
  if (flagBool(target, 'cracked')) throw new Error(`${target.name} 已破损，无法接收液体`)
  if (source.chem.aqueous || source.chem.organic) {
    const moved = transferLiquid(source, target, cmd.volumeMl)
    if (moved <= 1e-9) throw new Error(`${source.name} 中没有可倾倒的液体，或${target.name}容量不足`)
    // If target is a volumetric flask, it should not exceed its mark/capacity.
    if (liquidVolume(target) > target.capMl + 1e-6) throw new Error(`${target.name} 容量不足`)
    // Dilution heat on mixing.
    const aq = target.chem.aqueous
    if (aq) {
      const concAcid = aq.species['H2SO4:conc'] ?? 0
      const diluteAcid = aq.species.H2SO4 ?? 0
      if (concAcid > 1e-6) target.chem.temperatureC = Math.min(140, target.chem.temperatureC + Math.max(1, Math.min(55, (12 * concAcid) / Math.max(1, aq.volumeMl * 3))))
      else if (diluteAcid > 1e-6) target.chem.temperatureC = Math.min(100, target.chem.temperatureC + Math.min(30, (4 * diluteAcid) / Math.max(1, aq.volumeMl * 3)))
    }
    events.push({ type: 'flow', atMs: state.timeMs, vesselId: source.id, targetVesselId: target.id, severity: 'info', message: `${source.name} → ${target.name}：${cmd.mode === 'transfer' ? '移取' : '倾倒'} ${moved.toFixed(2)} mL`, data: { volumeMl: moved } })
    runChemistry(state, target, 0.15, events)
    if (source.chem.aqueous && source.chem.aqueous.volumeMl <= 1e-9 && Object.keys(source.chem.aqueous.species).length === 0) delete source.chem.aqueous
  } else {
    throw new Error(`${source.name} 中没有液体`)
  }
}

function setStopcockRate(state: WorldState, vessel: WorldVessel, dtSeconds: number, events: SimEvent[]): void {
  const stopcock = vessel.stopcock
  if (!stopcock || stopcock === 'closed') return
  if (flagBool(vessel, 'cracked')) { vessel.stopcock = 'closed'; return }
  const rateMlPerSecond = stopcock === 'half-drop' ? 0.05 : stopcock === 'slow' ? 0.5 : stopcock === 'fast' ? 2 : 5
  const targetEdge = state.graph.edges.find((edge) => (edge.kind === 'liquid-drop' || edge.kind === 'gas-tube') && edge.from.vesselId === vessel.id)
  if (!targetEdge) return
  const target = state.vessels.find((v) => v.id === targetEdge.to.vesselId)
  if (!target || flagBool(target, 'cracked')) return
  const requested = rateMlPerSecond * dtSeconds
  const sourcePhase = vessel.chem.aqueous ?? vessel.chem.organic
  if (!sourcePhase || sourcePhase.volumeMl <= 1e-12) { vessel.stopcock = 'closed'; return }
  if (stopcock === 'half-drop') {
    // A half drop is discrete: one 0.025 mL increment per second.
    const accumulated = flagNumber(vessel, 'dropAccumulatorS') + dtSeconds
    if (accumulated < 1) { flags(vessel).dropAccumulatorS = accumulated; return }
    flags(vessel).dropAccumulatorS = accumulated - 1
    const take = Math.min(0.025, sourcePhase.volumeMl, Math.max(0, target.capMl - liquidVolume(target)))
    if (take <= 0) return
    transferLiquid(vessel, target, take, sourcePhase.solvent === 'organic' ? 'organic' : 'aqueous')
    flags(vessel).titratedMl = flagNumber(vessel, 'titratedMl') + take
    events.push({ type: 'flow', atMs: state.timeMs, vesselId: vessel.id, targetVesselId: target.id, amountMmol: take, message: `${vessel.name} → ${target.name}：半滴（${take.toFixed(3)} mL）`, data: { stopcock: true, state: stopcock, volumeMl: take } })
    return
  }
  const take = Math.min(requested, sourcePhase.volumeMl, Math.max(0, target.capMl - liquidVolume(target)))
  if (take <= 1e-9) { if (target.capMl - liquidVolume(target) <= 1e-9) { events.push({ type: 'notice', atMs: state.timeMs, vesselId: vessel.id, severity: 'warning', message: `${target.name} 已满，停止滴加` }); vessel.stopcock = 'closed' } return }
  const moved = transferLiquid(vessel, target, take, sourcePhase.solvent === 'organic' ? 'organic' : 'aqueous')
  flags(vessel).titratedMl = flagNumber(vessel, 'titratedMl') + moved
  events.push({ type: 'flow', atMs: state.timeMs, vesselId: vessel.id, targetVesselId: target.id, amountMmol: moved, message: `${vessel.name} → ${target.name}：旋塞${stopcock === 'slow' ? '慢滴' : stopcock === 'fast' ? '快滴' : '连续流'}（${moved.toFixed(3)} mL）`, data: { stopcock: true, state: stopcock, volumeMl: moved } })
  runChemistry(state, target, dtSeconds, events)
}

function distillCommand(state: WorldState, cmd: Extract<Command, { type: 'distill' }>, events: SimEvent[]): void {
  const from = requireVessel(state, cmd.fromId, '蒸馏烧瓶')
  const to = requireVessel(state, cmd.toId, '接收瓶')
  if (from.key !== 'distill') throw new Error('蒸馏需要蒸馏烧瓶')
  if (flagBool(from, 'cracked') || flagBool(to, 'cracked')) throw new Error('玻璃仪器已破损，无法蒸馏')
  const topology = validateDistillation(state, from.id, to.id)
  const claimedComplete = cmd.hasCondenser === true && cmd.coolantIn === true && cmd.coolantOut === true && cmd.thermometer === true
  const simplified = !topology.complete && claimedComplete && topology.ok
  if (!topology.complete && !simplified) throw new Error(topology.reason ?? '蒸馏装置不完整')
  if (!from.heat?.active) throw new Error('蒸馏需要启动热源加热')
  if (simplified) {
    events.push({ type: 'notice', atMs: state.timeMs, vesselId: from.id, severity: 'warning', message: '简化蒸馏流程：拓扑校验未完全通过（仅按命令声明的器材执行）', data: { simplified: true } })
  }
  if (!from.chem.aqueous || from.chem.aqueous.volumeMl <= 1e-9) throw new Error(`${from.name} 中没有可蒸馏的液体`)
  const room = to.capMl - liquidVolume(to)
  const targetMl = Math.min(cmd.volumeMl, from.chem.aqueous.volumeMl, room)
  if (targetMl <= 1e-9) throw new Error(`${to.name} 容量不足`)
  const result = distillCut(from, targetMl, to)
  const receiver = to
  syncHeadspace(from)
  syncHeadspace(receiver)
  events.push({ type: 'flow', atMs: state.timeMs, vesselId: from.id, targetVesselId: to.id, severity: 'info', message: `蒸馏：${from.name} → ${to.name} ${result.collectedMl.toFixed(2)} mL，蒸气温度约 ${result.vaporAt.toFixed(1)} °C`, data: { distill: true, volumeMl: result.collectedMl, vapor: result.distillate, vaporAt: result.vaporAt } })
  events.push({ type: 'phase-boil', atMs: state.timeMs, vesselId: from.id, severity: 'info', message: `${from.name} 沸腾，蒸气经冷凝后进入${to.name}`, data: { vaporAt: result.vaporAt } })
}

// ---------------- Exposure / step ----------------
function applyComplianceFor(state: WorldState, action: Command, events: SimEvent[]): void {
  const records = diagnoseAction(state, action)
  addComplianceRecords(state, records, events)
}

export function applyCommand(stateInput: WorldState, command: Command, meta: ApplyMeta = {}): CommandResult {
  const state = clone(stateInput)
  const events: SimEvent[] = []
  if (meta.atMs !== undefined) state.timeMs = Math.max(state.timeMs, meta.atMs)
  if (!meta.allowNoCompliance) applyComplianceFor(state, command, events)
  switch (command.type) {
    case 'add-vessel': {
      const vessel = normalizeVessel(command.vessel)
      if (state.vessels.some((v) => v.id === vessel.id)) throw new Error(`器材编号重复：${vessel.id}`)
      if (state.vessels.length >= 200) throw new Error('器材数量已达上限')
      state.vessels.push(vessel)
      state.graph = syncGraphPorts(state.vessels, { ...state.graph, ports: { ...state.graph.ports, [vessel.id]: portTemplates(vessel.key) } })
      state.sequence = Math.max(state.sequence, vessel.id)
      state.selectedId = vessel.id
      events.push({ type: 'notice', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `放置 ${vessel.name}` })
      break
    }
    case 'remove-vessel': {
      const vessel = requireVessel(state, command.vesselId)
      state.vessels = state.vessels.filter((v) => v.id !== vessel.id)
      state.graph = syncGraphPorts(state.vessels, { ports: state.graph.ports, edges: state.graph.edges.filter((edge) => edge.from.vesselId !== vessel.id && edge.to.vesselId !== vessel.id) })
      for (const other of state.vessels) if (other.holder === vessel.id) delete other.holder
      state.exposure.shieldedVessels = state.exposure.shieldedVessels.filter((id) => id !== vessel.id)
      if (state.selectedId === vessel.id) state.selectedId = state.vessels[0]?.id ?? 0
      events.push({ type: 'notice', atMs: state.timeMs, severity: 'info', message: `移除 ${vessel.name}` })
      break
    }
    case 'move-vessel': {
      const vessel = requireVessel(state, command.vesselId)
      if (!Number.isFinite(command.x) || !Number.isFinite(command.y)) throw new Error('移动坐标无效')
      const dx = command.x - vessel.x
      const dy = command.y - vessel.y
      const moving = new Set<number>([vessel.id])
      if (command.group !== false) {
        // Include everything mounted to / held by the moved vessel (stand linkage).
        let changed = true
        while (changed) {
          changed = false
          for (const edge of state.graph.edges) {
            if (edge.kind !== 'mount') continue
            if (moving.has(edge.from.vesselId) && !moving.has(edge.to.vesselId)) { moving.add(edge.to.vesselId); changed = true }
            if (moving.has(edge.to.vesselId) && !moving.has(edge.from.vesselId)) { moving.add(edge.from.vesselId); changed = true }
          }
          for (const other of state.vessels) if (other.holder !== undefined && moving.has(other.holder) && !moving.has(other.id)) { moving.add(other.id); changed = true }
        }
      }
      for (const target of state.vessels) if (moving.has(target.id)) { target.x += dx; target.y += dy }
      events.push({ type: 'notice', atMs: state.timeMs, severity: 'info', message: `移动 ${vessel.name}${moving.size > 1 ? ` 及 ${moving.size - 1} 件联动器材` : ''}` })
      break
    }
    case 'add-species': addSpeciesCommand(state, command, events); break
    case 'pour': pourCommand(state, command, events); break
    case 'set-stopcock': {
      const vessel = requireVessel(state, command.vesselId)
      const allowed: StopcockState[] = ['closed', 'half-drop', 'slow', 'fast', 'stream']
      if (!allowed.includes(command.state)) throw new Error('旋塞开度无效')
      if (flagBool(vessel, 'cracked')) throw new Error('仪器已破损，无法操作旋塞')
      vessel.stopcock = command.state
      events.push({ type: 'stopcock', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：${command.state === 'closed' ? '关闭旋塞' : command.state === 'half-drop' ? '半滴' : command.state === 'slow' ? '慢滴' : command.state === 'fast' ? '快滴' : '连续流'}`, data: { state: command.state } })
      break
    }
    case 'connect-port': {
      const check = validateConnection(state, command.edge)
      if (!check.ok) throw new Error(check.reason ?? '连接无效')
      state.graph = addEdge(state.graph, command.edge)
      events.push({ type: 'notice', atMs: state.timeMs, severity: 'info', message: `连接 ${command.edge.kind}：${command.edge.from.vesselId} ↔ ${command.edge.to.vesselId}` })
      break
    }
    case 'disconnect-port': {
      if (!state.graph.edges.some((e) => e.id === command.edgeId)) throw new Error('连接不存在')
      state.graph = removeEdge(state.graph, command.edgeId)
      events.push({ type: 'notice', atMs: state.timeMs, severity: 'info', message: `断开连接 ${command.edgeId}` })
      break
    }
    case 'toggle-heat': {
      const vessel = requireVessel(state, command.vesselId)
      if (flagBool(vessel, 'cracked')) throw new Error('仪器已破损，无法加热')
      if (isHeatSourceKey(vessel.key)) {
        // Target is the heat source itself (lamp/burner/hotplate/bath).
        vessel.on = command.active
        if (vessel.heat) vessel.heat.active = command.active
        for (const other of state.vessels) {
          if (other.heat?.sourceId === vessel.id) {
            other.heat.active = command.active
            if (command.powerW !== undefined) other.heat.powerW = command.powerW
            if (command.targetC !== undefined) other.heat.targetC = command.targetC
            if (command.hasMesh !== undefined) other.heat.hasMesh = command.hasMesh
          }
        }
      } else {
        const source = heatSourceVessel(state, vessel)
        if (command.active && !source && !vessel.heat?.sourceKey && command.powerW === undefined) {
          // Allow a bare power value to act as a built-in hotplate; otherwise require an attached source.
          throw new Error('请先将热源（酒精灯/电热板等）放置在容器下方')
        }
        const sourceSpec = source ? getApparatus(source.key) : undefined
        const previous = vessel.heat
        vessel.heat = {
          active: command.active,
          sourceKey: source?.key ?? previous?.sourceKey,
          sourceId: source?.id ?? previous?.sourceId,
          powerW: command.powerW ?? previous?.powerW ?? sourceSpec?.heatSource?.powerW,
          targetC: command.targetC ?? previous?.targetC ?? (source?.key === 'hotplate' ? 150 : source?.key === 'bath' ? 90 : sourceSpec?.heatSource?.maxC),
          hasMesh: command.hasMesh ?? previous?.hasMesh ?? meshUnder(state, vessel),
          elapsedS: command.active ? 0 : previous?.elapsedS ?? 0,
        }
        if (source) source.on = command.active
        if (command.targetC !== undefined && !sourceSpec?.heatSource?.adjustable && sourceSpec?.heatSource) {
          vessel.heat.targetC = Math.min(vessel.heat.targetC ?? 800, sourceSpec.heatSource.maxC)
        }
      }
      events.push({ type: 'heating', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${command.active ? '开始加热' : '停止加热'}：${vessel.name}`, data: { active: command.active, targetC: vessel.heat?.targetC } })
      break
    }
    case 'set-time-scale': {
      if (!Number.isFinite(command.timeScale)) throw new Error('时间流速无效')
      state.timeScale = Math.max(0, Math.min(64, command.timeScale))
      events.push({ type: 'notice', atMs: state.timeMs, severity: 'info', message: `时间流速：×${state.timeScale}` })
      break
    }
    case 'fast-forward': {
      const result = runUntilEquilibrium(state, command.maxSeconds ?? 60)
      state.vessels = result.state.vessels
      state.graph = result.state.graph
      state.timeMs = result.state.timeMs
      state.exposure = result.state.exposure
      state.sensors = result.state.sensors
      state.compliance = result.state.compliance
      events.push(...result.events)
      break
    }
    case 'advance': {
      const advanced = stepWorld(state, command.dtMs, command.timeScale ?? state.timeScale, events)
      Object.assign(state, advanced)
      break
    }
    case 'set-fume-hood': {
      state.fumeHood = command.on
      state.exposure.fumeHood = command.on
      events.push({ type: 'notice', atMs: state.timeMs, severity: 'info', message: command.on ? '通风橱已开启' : '通风橱已关闭' })
      break
    }
    case 'seal-vessel': {
      const vessel = requireVessel(state, command.vesselId)
      vessel.sealed = command.sealed
      if (!command.sealed) syncHeadspace(vessel)
      events.push({ type: 'notice', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：${command.sealed ? '盖紧' : '打开'}` })
      break
    }
    case 'clear-vessel': {
      const vessel = requireVessel(state, command.vesselId)
      const preserved = { sealed: vessel.sealed, probe: vessel.probe, legacy: vessel.legacy ? { ...vessel.legacy, cracked: vendorCracked(vessel), tareG: vessel.legacy.tareG } : undefined }
      const fresh = createVessel(vessel.key, vessel.id, vessel.x, vessel.y)
      fresh.name = vessel.name
      fresh.angle = vessel.angle
      fresh.holder = vessel.holder
      fresh.sealed = preserved.sealed
      fresh.probe = preserved.probe
      fresh.legacy = preserved.legacy
      state.vessels = state.vessels.map((v) => (v.id === vessel.id ? fresh : v))
      events.push({ type: 'notice', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `清空 ${vessel.name}` })
      break
    }
    case 'filter': {
      if (command.hasFunnel === false || command.hasFilterPaper === false) throw new Error('过滤被拒绝：需要漏斗和已折叠润湿的滤纸')
      performFilter(state, command.fromId, command.toId, events)
      break
    }
    case 'distill': distillCommand(state, command, events); break
    case 'weigh': {
      const vessel = requireVessel(state, command.vesselId)
      const gross = grossMassG(vessel)
      const tare = command.tareG ?? (typeof vessel.legacy?.tareG === 'number' ? vessel.legacy.tareG : getApparatus(vessel.key)?.tareMassG ?? 0)
      const net = Math.round((gross - tare) * 1000) / 1000
      flags(vessel).weighedMassG = net
      flags(vessel).grossMassG = gross
      state.metadata = { ...(state.metadata ?? {}), lastWeighing: { vesselId: vessel.id, grossG: gross, tareG: tare, netG: net, atMs: state.timeMs } }
      events.push({ type: 'notice', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `称量 ${vessel.name}：净质量 ${net.toFixed(3)} g（毛重 ${gross.toFixed(3)} g）`, data: { grossG: gross, tareG: tare, netG: net } })
      break
    }
    case 'tare': {
      const vessel = requireVessel(state, command.vesselId)
      const gross = grossMassG(vessel)
      flags(vessel).tareG = gross
      events.push({ type: 'notice', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `去皮：${vessel.name} 皮重 ${gross.toFixed(3)} g`, data: { tareG: gross } })
      break
    }
    case 'shake-separatory': {
      const vessel = requireVessel(state, command.vesselId)
      if (!vessel.chem.aqueous || !vessel.chem.organic || vessel.chem.organic.volumeMl <= 0) throw new Error('分液漏斗中需要同时有水相和有机溶剂才能振荡萃取')
      try {
        const split = stepPhaseSplit(vessel.chem, { shake: true, timeMs: state.timeMs })
        if (split.length > 0) {
          events.push(...split.map((event) => ({ ...event, vesselId: event.vesselId ?? vessel.id })))
          break
        }
      } catch { /* fall back to the built-in KD table below */ }
      const kdPairs: Array<[string, string, number]> = [['I2:aq', 'I2:CCl4', 85], ['Br2:aq', 'Br2:CCl4', 30], ['Cl2:aq', 'Cl2', 20], ['I2', 'I2:CCl4', 85], ['Br2', 'Br2:CCl4', 30]]
      const vA = vessel.chem.aqueous.volumeMl
      const vO = vessel.chem.organic.volumeMl
      let extracted = 0
      for (const [aqId, orgId, kd] of kdPairs) {
        if (aqId === orgId && (vessel.chem.aqueous.species[aqId] ?? 0) <= 1e-9) continue
        const inA = vessel.chem.aqueous.species[aqId] ?? 0
        const inO = aqId === orgId ? vessel.chem.organic.species[aqId] ?? 0 : 0
        const total = inA + inO
        if (total <= 1e-9) continue
        const orgShare = (kd * vO) / (vA + kd * vO)
        const targetO = total * orgShare
        vessel.chem.aqueous.species[aqId] = Math.max(0, total - targetO)
        if (vessel.chem.aqueous.species[aqId] <= 1e-9) delete vessel.chem.aqueous.species[aqId]
        vessel.chem.organic.species[orgId] = (vessel.chem.organic.species[orgId] ?? 0) + targetO
        extracted += targetO - inO
      }
      events.push({ type: 'extraction', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：振荡萃取，溶质按分配系数进入有机层`, data: { extractedMmol: extracted } })
      events.push({ type: 'phase-split', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：静置分层，下层为水相、上层为有机相`, data: { aqueousMl: vA, organicMl: vO } })
      break
    }
    case 'drain-phase': {
      const vessel = requireVessel(state, command.vesselId)
      const phase = command.phase === 'organic' ? vessel.chem.organic : vessel.chem.aqueous
      if (!phase || phase.volumeMl <= 1e-9) throw new Error(`没有可放出的${command.phase === 'organic' ? '有机' : '水'}相`)
      const take = Math.min(command.volumeMl ?? phase.volumeMl, phase.volumeMl)
      const fraction = take / phase.volumeMl
      const target = command.toId !== undefined ? requireVessel(state, command.toId, '接收容器') : undefined
      if (target) {
        const room = Math.max(0, target.capMl - liquidVolume(target))
        if (room + 1e-9 < take) throw new Error(`${target.name} 容量不足`)
      }
      const targetPhase = target ? (command.phase === 'organic' ? ensureOrganic(target, 0) : ensureAqueous(target, 0)) : undefined
      for (const [id, mmol] of Object.entries(phase.species)) {
        const moved = mmol * fraction
        const left = mmol - moved
        if (left <= 1e-9) delete phase.species[id]
        else phase.species[id] = left
        if (targetPhase && moved > 0) targetPhase.species[id] = (targetPhase.species[id] ?? 0) + moved
      }
      phase.volumeMl = Math.max(0, phase.volumeMl - take)
      if (targetPhase) targetPhase.volumeMl += take
      syncHeadspace(vessel)
      if (target) syncHeadspace(target)
      events.push({ type: 'flow', atMs: state.timeMs, vesselId: vessel.id, targetVesselId: target?.id, severity: 'info', message: `放出${vessel.name}的${command.phase === 'organic' ? '有机' : '水'}相 ${take.toFixed(2)} mL${target ? `至${target.name}` : ''}`, data: { drainPhase: command.phase, volumeMl: take } })
      break
    }
    case 'add-indicator': {
      const vessel = requireVessel(state, command.vesselId)
      if (!command.indicator) throw new Error('缺少指示剂名称')
      vessel.chem.indicators[command.indicator] = (vessel.chem.indicators[command.indicator] ?? 0) + (command.mmol ?? 1)
      events.push({ type: 'flow', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `向${vessel.name}加入指示剂 ${command.indicator}`, data: { indicator: command.indicator } })
      break
    }
    case 'set-sensor': {
      const vessel = requireVessel(state, command.vesselId)
      const kinds = ['temperature', 'ph', 'pressure', 'conductivity', 'voltage'] as const
      if (!(kinds as readonly string[]).includes(command.kind)) throw new Error(`未知传感器：${command.kind}`)
      const kind = command.kind as (typeof kinds)[number]
      vessel.probe = { kind, active: command.active }
      const channel = `${kind}:${vessel.id}`
      if (command.active) {
        if (!state.sensors.channels.includes(channel)) state.sensors.channels.push(channel)
        state.sensors.running = true
      } else if (!state.vessels.some((v) => v.id !== vessel.id && v.probe?.active)) {
        state.sensors.running = false
      }
      events.push({ type: 'notice', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：${command.active ? '接入' : '移除'}${kind} 传感器` })
      break
    }
    case 'fill-to-mark': {
      const vessel = requireVessel(state, command.vesselId)
      if (vessel.key !== 'vol') throw new Error('只有容量瓶可以定容至刻度线')
      if (flagBool(vessel, 'cracked')) throw new Error('容量瓶已破损')
      const aq = ensureAqueous(vessel)
      const added = Math.max(0, vessel.capMl - aq.volumeMl)
      aq.volumeMl = vessel.capMl
      syncHeadspace(vessel)
      events.push({ type: 'flow', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：加水定容至刻度线（${vessel.capMl} mL，加入 ${added.toFixed(2)} mL）`, data: { fillToMark: true, volumeMl: vessel.capMl } })
      break
    }
    case 'grind': {
      const vessel = requireVessel(state, command.vesselId)
      if (vessel.key !== 'mortar') throw new Error('只能在研钵中研磨固体')
      if (vessel.chem.solids.length === 0) throw new Error('研钵中没有固体')
      const strokes = command.strokes && command.strokes > 0 ? command.strokes : 1
      let factor = 0
      for (const solid of vessel.chem.solids) {
        solid.surfaceAreaFactor = Math.min(8, solid.surfaceAreaFactor + 0.6 * strokes)
        solid.morphology = 'powder'
        factor = Math.max(factor, solid.surfaceAreaFactor)
      }
      flags(vessel).grindStrokes = flagNumber(vessel, 'grindStrokes') + strokes
      events.push({ type: 'dissolution', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：研磨 ${strokes} 次，固体比表面因子提高到 ${factor.toFixed(1)}`, data: { grind: true, surfaceAreaFactor: factor } })
      break
    }
    case 'prepare-filter': {
      const funnel = requireVessel(state, command.vesselId)
      if (funnel.key !== 'funnel') throw new Error('请选择漏斗进行滤纸准备')
      const paper = findPaperOnFunnel(state, funnel)
      if (!paper) throw new Error('过滤准备失败：漏斗中没有滤纸（请先将滤纸放在漏斗上）')
      const mountEdge = state.graph.edges.find((edge) => edge.kind === 'mount' && ((edge.from.vesselId === funnel.id && edge.to.vesselId !== paper.id) || (edge.to.vesselId === funnel.id && edge.from.vesselId !== paper.id)))
      if (!mountEdge && funnel.holder === undefined && !state.graph.edges.some((e) => (e.kind === 'liquid-drop') && e.from.vesselId === funnel.id)) {
        throw new Error('过滤准备失败：漏斗下端未贴紧接收容器内壁（请先将漏斗安装在接收容器上）')
      }
      const rod = state.vessels.find((v) => v.key === 'rod')
      if (!rod) throw new Error('过滤准备失败：缺少玻璃棒引流')
      flags(paper).folded = true
      flags(paper).wet = true
      flags(funnel).folded = true
      flags(funnel).wet = true
      flags(funnel).touchingWall = true
      flags(funnel).rodGuided = true
      flags(funnel).rodId = rod.id
      events.push({ type: 'notice', atMs: state.timeMs, vesselId: funnel.id, severity: 'info', message: `${funnel.name}：滤纸已折叠、润湿贴壁，漏斗下端贴壁并用玻璃棒引流`, data: { folded: true, wet: true, touchingWall: true, rodGuided: true } })
      break
    }
    case 'flame-test': {
      const vessel = requireVessel(state, command.vesselId)
      const colors = flameColorsInVessel(vessel)
      const text = colors.length ? colors.map((c) => `${c.color}`).join('、') : '不明显'
      flags(vessel).reading = `焰色反应：${text}`
      events.push({ type: 'notice', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：焰色反应 ${text}`, data: { flameColors: colors } })
      break
    }
    case 'splint-test': {
      const result = applySplintTest(state, command.vesselId, { events })
      if (result.result === 'relight' || result.result === 'extinguish' || result.result === 'pop' || result.result === 'explosion') {
        // Events already pushed by applySplintTest on its own clone; apply state back.
      }
      // applySplintTest returns a new state; merge vessel changes into this state.
      state.vessels = result.state.vessels
      break
    }
    case 'ignite': {
      const vessel = requireVessel(state, command.vesselId)
      if (!hasIgnitableFuel(vessel)) throw new Error('没有可点燃的物质')
      flags(vessel).ignited = true
      runChemistry(state, vessel, 0.2, events)
      events.push({ type: 'notice', atMs: state.timeMs, vesselId: vessel.id, severity: 'info', message: `${vessel.name}：点燃` })
      break
    }
    case 'reset': {
      Object.assign(state, createWorld(state.name))
      events.push({ type: 'notice', atMs: state.timeMs, severity: 'info', message: '实验台已重置' })
      break
    }
    default: {
      const exhaustive: never = command
      throw new Error(`未知命令：${JSON.stringify(exhaustive)}`)
    }
  }
  if (state.vessels.length > 0) {
    // Ensure graph ports stay in sync with the vessel list after structural edits.
    state.graph = syncGraphPorts(state.vessels, state.graph)
  }
  return { state, events }
}

function vendorCracked(vessel: WorldVessel): boolean {
  return flagBool(vessel, 'cracked')
}

function hasIgnitableFuel(vessel: WorldVessel): boolean {
  const fuel = ['H2', 'CO', 'CH4', 'C2H5OH', 'S', 'C', 'Mg', 'P', 'Na', 'K', 'Fe']
  return fuel.some((id) => availableMmol(vessel, id) > 1e-6)
}

// ---------------- StepWorld ----------------
function simulateStep(stateInput: WorldState, dtMs: number, timeScale: number, events: SimEvent[]): WorldState {
  const state = clone(stateInput)
  if (!Number.isFinite(dtMs) || dtMs <= 0) return state
  const scale = Number.isFinite(timeScale) ? Math.max(0, Math.min(64, timeScale)) : state.timeScale
  state.timeScale = scale
  const dtSeconds = (dtMs / 1000) * scale
  state.timeMs += dtMs * scale
  const stepStart = events.length
  const stepEvents: SimEvent[] = []
  const pushStepEvents = () => { for (const event of stepEvents) events.push(event) }
  if (scale <= 0) return state
  // 1. Thermal stress, heating, cooling, bumps and dry-boil.
  for (const vessel of state.vessels) thermalStep(state, vessel, dtSeconds, stepEvents)
  // Pre-existing accidents close every stopcock before any titration flow happens.
  const preAccident = stepEvents.some((event) => ['explosion', 'vessel-crack', 'glass-crack'].includes(event.type)) || state.vessels.some((v) => flagBool(v, 'cracked'))
  if (preAccident) {
    let closedAny = false
    for (const vessel of state.vessels) if (vessel.stopcock && vessel.stopcock !== 'closed') { vessel.stopcock = 'closed'; closedAny = true }
    if (closedAny) stepEvents.push({ type: 'notice', atMs: state.timeMs, severity: 'danger', message: '事故/爆炸后滴定立即停止，本次流入体积不计' })
  }
  // 2. Stopcock continuous flow.
  const preFlow = preAccident ? undefined : clone(state.vessels)
  const preFlowEventCount = stepEvents.length
  if (!preAccident) {
    for (const vessel of state.vessels) {
      if (vessel.stopcock && vessel.stopcock !== 'closed') setStopcockRate(state, vessel, dtSeconds, stepEvents)
    }
  }
  // 3. Chemistry.
  for (const vessel of state.vessels) runChemistry(state, vessel, dtSeconds, stepEvents)
  // 4. Gas network physics.
  state.vessels = stepGasNetwork({ ...state, vessels: state.vessels, graph: state.graph }, dtSeconds, stepEvents).vessels
  // 5. Suck-back detection.
  applySuckBack(state, stepEvents)
  // 6. Reversible exposure.
  const exposed = stepExposure(state, dtSeconds, stepEvents)
  state.exposure = exposed.exposure
  // 7. Sensors.
  state.sensors = recordSensorSamples({ ...state, vessels: state.vessels, graph: state.graph }, dtSeconds, stepEvents).sensors
  // 8. If an accident happened after titration flow started, cancel this step's titration volume and stop all stopcocks.
  const accidentNow = stepEvents.slice(preFlowEventCount).some((event) => ['explosion', 'vessel-crack', 'glass-crack'].includes(event.type))
  if (accidentNow) {
    if (preFlow) {
      const crackedFlags = new Map<number, Record<string, unknown> | undefined>()
      for (const vessel of state.vessels) if (flagBool(vessel, 'cracked')) crackedFlags.set(vessel.id, clone(vessel.legacy))
      state.vessels = preFlow
      for (const vessel of state.vessels) {
        if (crackedFlags.has(vessel.id)) {
          vessel.legacy = crackedFlags.get(vessel.id)
          vessel.stale = true
        } else if (flagBool(vessel, 'cracked')) {
          // keep non-titration damage detected before flow (should not normally occur here)
        }
      }
    }
    for (const vessel of state.vessels) if (vessel.stopcock && vessel.stopcock !== 'closed') vessel.stopcock = 'closed'
    // Drop this step's titration flow events (volume must not be recorded on an accident).
    for (let i = stepEvents.length - 1; i >= preFlowEventCount; i--) {
      const ev = stepEvents[i]
      if (ev.type === 'flow' && ev.data?.stopcock === true) stepEvents.splice(i, 1)
    }
    stepEvents.push({ type: 'notice', atMs: state.timeMs, severity: 'danger', message: '事故/爆炸后滴定立即停止，本次流入体积不计' })
  }
  // 9. Pressure sync.
  for (const vessel of state.vessels) {
    if (vessel.sealed || vessel.key === 'gasBag') vessel.chem.pressureKPa = Math.min(99999, gasPressure(vessel))
    else vessel.chem.pressureKPa = ATM_KPA
  }
  void stepStart
  pushStepEvents()
  return state
}

/** Fixed-step world update (immutable). Pushes events into the provided array when present. */
export function stepWorld(stateInput: WorldState, dtMs = 50, timeScale = 1, events?: SimEvent[]): WorldState {
  const sink = events ?? []
  return simulateStep(stateInput, dtMs, timeScale, sink)
}

export function stepWorldWithEvents(state: WorldState, dtMs = 50, timeScale = 1): StepOutput {
  const events: SimEvent[] = []
  const next = stepWorld(state, dtMs, timeScale, events)
  return { state: next, events, commandsApplied: 0 }
}

/** Run fixed steps until no meaningful event remains or maxSeconds (simulated) elapses. */
export function runUntilEquilibrium(stateInput: WorldState, maxSeconds = 60): StepOutput {
  let state = clone(stateInput)
  const events: SimEvent[] = []
  const maxSteps = Math.min(4000, Math.max(1, Math.ceil(maxSeconds / 0.5)))
  let quiet = 0
  for (let step = 0; step < maxSteps; step++) {
    const stepEvents: SimEvent[] = []
    state = stepWorld(state, 50, 10, stepEvents)
    events.push(...stepEvents)
    const meaningful = stepEvents.some((event) =>
      ['reaction-progress', 'gas-flow', 'flow', 'phase-boil', 'extraction', 'precipitation', 'dissolution', 'explosion', 'vessel-crack', 'suck-back-alert', 'stopcock'].includes(event.type) &&
      (event.type !== 'reaction-progress' || (event.amountMmol ?? 0) > 1e-4),
    )
    if (meaningful) quiet = 0
    else quiet++
    const reacting = state.vessels.some((v) => v.stopcock && v.stopcock !== 'closed')
    if (quiet >= 4 && !reacting) break
  }
  return { state, events, commandsApplied: 0 }
}

export interface DispatchResult extends StepOutput {}

export function dispatchCommands(stateInput: WorldState, commands: readonly Command[], meta?: ApplyMeta): DispatchResult {
  let state = clone(stateInput)
  const events: SimEvent[] = []
  let applied = 0
  for (const command of commands) {
    const result = applyCommand(state, command, meta)
    state = result.state
    events.push(...result.events)
    applied++
  }
  return { state, events, commandsApplied: applied }
}

/** Remove the filter paper from a funnel; residue solids stay on the paper for drying/washing. */
export function removeFilterPaper(stateInput: WorldState, funnelId: number): WorldState {
  const state = clone(stateInput)
  const funnel = state.vessels.find((v) => v.id === funnelId)
  if (!funnel) throw new Error('找不到漏斗')
  const paper = findPaperOnFunnel(state, funnel)
  if (!paper) throw new Error('漏斗上没有滤纸')
  state.graph = removeEdge(state.graph, state.graph.edges.find((e) => e.kind === 'mount' && ((e.from.vesselId === paper.id && e.to.vesselId === funnel.id) || (e.from.vesselId === funnel.id && e.to.vesselId === paper.id)))?.id ?? '')
  delete paper.holder
  paper.x = funnel.x + 120
  paper.y = funnel.y
  flags(paper).removed = true
  return state
}

/** Take the residue-bearing paper out and dry it (water removed, solids preserved). */
export function dryFilterResidue(stateInput: WorldState, paperId: number): WorldState {
  const state = clone(stateInput)
  const paper = state.vessels.find((v) => v.id === paperId)
  if (!paper) throw new Error('找不到滤纸')
  const aq = paper.chem.aqueous
  if (aq && aq.volumeMl > 0) {
    aq.volumeMl = 0
    for (const id of Object.keys(aq.species)) { if (id === 'H2O') delete aq.species[id] }
  }
  paper.chem.gasMmol = {}
  flags(paper).dry = true
  syncHeadspace(paper)
  return state
}

/** Grind solids in a mortar (increases surfaceAreaFactor, speeding dissolution/reaction). */
export function grindMortar(vessel: WorldVessel, strokes = 1): WorldVessel {
  const next = clone(vessel)
  if (next.key !== 'mortar') throw new Error('只能在研钵中研磨')
  for (const solid of next.chem.solids) {
    solid.surfaceAreaFactor = Math.min(8, solid.surfaceAreaFactor + 0.6 * Math.max(1, strokes))
    solid.morphology = 'powder'
  }
  return next
}

/** Raise/lower a clamp (clip/tongs/ring/buretClamp/mesh) and the vessels mounted on it, keeping the stand fixed. */
export function setClampHeight(stateInput: WorldState, clampId: number, deltaY: number): WorldState {
  const state = clone(stateInput)
  const clamp = state.vessels.find((v) => v.id === clampId)
  if (!clamp) throw new Error('找不到夹具')
  if (!['clip', 'tongs', 'ring', 'buretClamp', 'mesh'].includes(clamp.key)) throw new Error('该器材不是可调高度的夹具/支撑件')
  if (!Number.isFinite(deltaY)) throw new Error('高度调节量无效')
  const moving = new Set<number>([clamp.id])
  let changed = true
  while (changed) {
    changed = false
    for (const edge of state.graph.edges) {
      if (edge.kind !== 'mount') continue
      const a = moving.has(edge.from.vesselId)
      const b = moving.has(edge.to.vesselId)
      if (a === b) continue
      const otherId = a ? edge.to.vesselId : edge.from.vesselId
      if (moving.has(otherId)) continue
      const other = state.vessels.find((v) => v.id === otherId)
      if (!other) continue
      // Do not drag the stand/tripod/bath that the clamp is mounted on.
      if (['stand', 'tripod', 'bath', 'hotplate', 'lamp', 'burner'].includes(other.key)) continue
      moving.add(otherId)
      changed = true
    }
  }
  for (const vessel of state.vessels) if (moving.has(vessel.id)) vessel.y += deltaY
  flags(clamp).clampHeightY = flagNumber(clamp, 'clampHeightY') + deltaY
  return state
}

export class SimEventBus {
  private listeners = new Set<(event: SimEvent) => void>()
  private recent: SimEvent[] = []
  readonly capacity: number
  constructor(capacity = 2000) { this.capacity = Math.max(1, capacity) }
  on(listener: (event: SimEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  off(listener: (event: SimEvent) => void): void { this.listeners.delete(listener) }
  emit(event: SimEvent): void {
    this.recent.push(event)
    if (this.recent.length > this.capacity) this.recent.splice(0, this.recent.length - this.capacity)
    for (const listener of [...this.listeners]) listener(event)
  }
  emitAll(events: readonly SimEvent[]): void { for (const event of events) this.emit(event) }
  get history(): readonly SimEvent[] { return this.recent }
  clear(): void { this.recent = [] }
}

/** Convenience: apply commands and publish all produced events to a bus. */
export function applyAndPublish(bus: SimEventBus, state: WorldState, command: Command, meta?: ApplyMeta): CommandResult {
  const result = applyCommand(state, command, meta)
  bus.emitAll(result.events)
  return result
}

/** Evaluate a semantic task against the world (re-export convenience). */
export function checkWorldTask(task: Parameters<typeof evaluateTask>[0], state: WorldState, history?: Parameters<typeof evaluateTask>[2]): boolean {
  return evaluateTask(task, state, history)
}
