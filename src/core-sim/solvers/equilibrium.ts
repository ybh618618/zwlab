// Acid-base, precipitation and complexation equilibrium solver (pure TS, no DOM / React / Three).
import type { LiquidPhaseState, SimEvent, SpeciesSpec, VesselChemState } from '../types'
import {
  SPECIES,
  ionChargeValue,
} from '../catalog/species'
import {
  AMPHOTERIC,
  COMPLEX_DISSOLUTIONS,
  ION_ACID_BASE,
  INDICATORS,
  KSP_TABLE,
  WATER_KW,
  WEAK_CATIONS,
  indicatorColorAt,
  type KspEntry,
} from '../catalog/ions'

export type SpeciesDb = Record<string, SpeciesSpec>
export type AcidBaseKind = 'acid' | 'base' | 'strong-acid' | 'strong-base' | 'ampholyte'

export interface AcidBaseComponent {
  totalM: number
  pKas: number[]
  /** Formal charge of the fully protonated state (0 for neutral acids, +1 for NH4+). */
  z0: number
}

export interface AcidBaseSpec {
  kind?: AcidBaseKind
  pKa?: number[]
  pKb?: number[]
}

export interface PHInput {
  strongAcidM?: number
  strongBaseM?: number
  strongCationsM?: number
  strongAnionsM?: number
  components?: AcidBaseComponent[]
  /** Analytical species concentrations (mol/L). */
  species?: Record<string, number>
  /** Species amounts (mmol) with volumeMl. */
  speciesMmol?: Record<string, number>
  volumeMl?: number
}

export interface BuiltEquilibrium {
  components: AcidBaseComponent[]
  strongCationsM: number
  strongAnionsM: number
  strongAcidM: number
  strongBaseM: number
}

export function waterKw(tempC = 25): number {
  return WATER_KW.waterKw(tempC)
}

/** Stepwise distribution fractions for H_nA -> H_{n-1}A^- -> ... (length pKa.length + 1). */
export function distributionFractions(pKa: number[], pH: number): number[] {
  const n = pKa.length
  const logW = new Array<number>(n + 1).fill(0)
  for (let i = 1; i <= n; i++) logW[i] = logW[i - 1] + (pH - pKa[i - 1])
  let max = -Infinity
  for (const v of logW) if (v > max) max = v
  let sum = 0
  const w = logW.map((v) => {
    const x = Math.pow(10, v - max)
    sum += x
    return x
  })
  return w.map((x) => (sum > 0 ? x / sum : 0))
}

export function buildComponentsFromSpecies(
  speciesM: Record<string, number>,
  tempC = 25,
  db: SpeciesDb = SPECIES,
): BuiltEquilibrium {
  const pKw = WATER_KW.pKw(tempC)
  const out: BuiltEquilibrium = {
    components: [],
    strongCationsM: 0,
    strongAnionsM: 0,
    strongAcidM: 0,
    strongBaseM: 0,
  }
  for (const [id, conc] of Object.entries(speciesM)) {
    if (!(conc > 0)) continue
    const spec = db[id] ?? SPECIES[id]
    if (!spec) continue
    if (id === 'H2O' || id === 'H2O:g' || id === 'H2O2') continue
    if (spec.pKa && spec.pKa.length) {
      out.components.push({ totalM: conc, pKas: spec.pKa, z0: 0 })
      continue
    }
    if (spec.pKb && spec.pKb.length) {
      out.components.push({ totalM: conc, pKas: [Math.max(0, pKw - spec.pKb[0])], z0: 1 })
      continue
    }
    if (spec.ions) {
      for (const [ion, count] of Object.entries(spec.ions)) {
        const total = conc * count
        if (total <= 0) continue
        if (ion === 'H+' || ion === 'OH-') continue
        const weak = WEAK_CATIONS[ion]
        const family = ION_ACID_BASE[ion]
        if (weak) {
          out.components.push({ totalM: total, pKas: [weak.pKa], z0: weak.charge })
        } else if (family) {
          out.components.push({ totalM: total, pKas: family.pKas, z0: family.z0 })
        } else if (ion.endsWith('+')) {
          out.strongCationsM += total * Math.abs(ionChargeValue(ion))
        } else if (ion.endsWith('-')) {
          out.strongAnionsM += total * Math.abs(ionChargeValue(ion))
        }
      }
    }
  }
  return out
}

export function chargeBalanceResidual(
  pH: number,
  eq: {
    components: AcidBaseComponent[]
    strongCationsM?: number
    strongAnionsM?: number
    strongAcidM?: number
    strongBaseM?: number
  },
  tempC = 25,
): number {
  const kw = WATER_KW.waterKw(tempC)
  const h = Math.pow(10, -pH)
  const oh = kw / h
  let r =
    h -
    oh +
    (eq.strongCationsM ?? 0) +
    (eq.strongBaseM ?? 0) -
    (eq.strongAnionsM ?? 0) -
    (eq.strongAcidM ?? 0)
  for (const comp of eq.components) {
    if (!(comp.totalM > 0)) continue
    const alpha = distributionFractions(comp.pKas, pH)
    let z = 0
    for (let i = 0; i < alpha.length; i++) z += alpha[i] * (comp.z0 - i)
    r += comp.totalM * z
  }
  return r
}

export function solveChargeBalance(
  eq: {
    components: AcidBaseComponent[]
    strongCationsM?: number
    strongAnionsM?: number
    strongAcidM?: number
    strongBaseM?: number
  },
  tempC = 25,
): number {
  let lo = -3
  let hi = 16
  for (let i = 0; i < 140; i++) {
    const mid = (lo + hi) / 2
    if (chargeBalanceResidual(mid, eq, tempC) > 0) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

function isAcidBaseSpec(db: SpeciesDb | AcidBaseSpec | undefined): db is AcidBaseSpec {
  return !!db && (typeof (db as AcidBaseSpec).kind === 'string' || Array.isArray((db as AcidBaseSpec).pKa) || Array.isArray((db as AcidBaseSpec).pKb))
}

function solvePHFromSpec(concM: number, tempC: number, spec: AcidBaseSpec): number {
  const pKw = WATER_KW.pKw(tempC)
  const kind: AcidBaseKind = spec.kind ?? (spec.pKa ? 'acid' : spec.pKb ? 'base' : 'strong-acid')
  const eq = { components: [] as AcidBaseComponent[], strongAcidM: 0, strongBaseM: 0, strongCationsM: 0, strongAnionsM: 0 }
  if (kind === 'strong-acid') eq.strongAcidM = concM
  else if (kind === 'strong-base') eq.strongBaseM = concM
  else if (kind === 'acid') eq.components.push({ totalM: concM, pKas: spec.pKa ?? [4.76], z0: 0 })
  else if (kind === 'base') {
    if (spec.pKb) eq.components.push({ totalM: concM, pKas: [Math.max(0, pKw - spec.pKb[0])], z0: 1 })
    else if (spec.pKa) eq.components.push({ totalM: concM, pKas: spec.pKa, z0: 1 })
    else eq.strongBaseM = concM
  } else {
    eq.components.push({ totalM: concM, pKas: spec.pKa ?? [6.35, 10.33], z0: 0 })
  }
  return solveChargeBalance(eq, tempC)
}

/**
 * Solve pH from charge conservation and log-space bisection.
 * Numeric input is a strong acid unless db describes an acid/base/ampholyte.
 */
export function solvePH(input: number | PHInput, tempC = 25, db?: SpeciesDb | AcidBaseSpec): number {
  if (typeof input === 'number') {
    if (db && !isAcidBaseSpec(db)) {
      // Species database passed without kind: treat numeric concentration as strong acid.
      return solvePHFromSpec(input, tempC, { kind: 'strong-acid' })
    }
    return solvePHFromSpec(input, tempC, isAcidBaseSpec(db) ? db : { kind: 'strong-acid' })
  }
  const built: BuiltEquilibrium = {
    components: [...(input.components ?? [])],
    strongCationsM: input.strongCationsM ?? 0,
    strongAnionsM: input.strongAnionsM ?? 0,
    strongAcidM: input.strongAcidM ?? 0,
    strongBaseM: input.strongBaseM ?? 0,
  }
  const speciesDb: SpeciesDb = db && !isAcidBaseSpec(db) ? (db as SpeciesDb) : SPECIES
  let speciesM = input.species
  if (!speciesM && input.speciesMmol && input.volumeMl && input.volumeMl > 0) {
    speciesM = {}
    for (const [id, mmol] of Object.entries(input.speciesMmol)) {
      if (mmol > 0) speciesM[id] = mmol / input.volumeMl
    }
  }
  if (speciesM) {
    const fromSpecies = buildComponentsFromSpecies(speciesM, tempC, speciesDb)
    built.components.push(...fromSpecies.components)
    built.strongCationsM += fromSpecies.strongCationsM
    built.strongAnionsM += fromSpecies.strongAnionsM
    built.strongAcidM += fromSpecies.strongAcidM
    built.strongBaseM += fromSpecies.strongBaseM
  }
  return solveChargeBalance(built, tempC)
}

export function kspAt(entry: KspEntry, tempC = 25): number {
  const dH = entry.deltaHKJ ?? 30
  const T = tempC + 273.15
  return entry.ksp25 * Math.exp(-((dH * 1000) / 8.314) * (1 / T - 1 / 298.15))
}

/** Stoichiometric ion inventory (mmol) derived from aqueous species. */
export function ionInventory(aqueous: LiquidPhaseState): Record<string, number> {
  const ions: Record<string, number> = {}
  for (const [id, mmol] of Object.entries(aqueous.species)) {
    if (!(mmol > 0)) continue
    if (id.startsWith('ion:')) {
      const ion = id.slice(4)
      ions[ion] = (ions[ion] ?? 0) + mmol
      continue
    }
    const spec = SPECIES[id]
    if (!spec?.ions) continue
    for (const [ion, count] of Object.entries(spec.ions)) {
      ions[ion] = (ions[ion] ?? 0) + mmol * count
    }
  }
  return ions
}

/** Stoichiometric ion concentrations (mol/L) without speciation. */
export function ionConcentrations(vessel: VesselChemState, volumeMl?: number): Record<string, number> {
  const aq = vessel.aqueous
  const vol = volumeMl ?? aq?.volumeMl ?? 0
  if (!aq || vol <= 0) return {}
  const inv = ionInventory(aq)
  const out: Record<string, number> = {}
  for (const [ion, mmol] of Object.entries(inv)) out[ion] = mmol / vol
  return out
}

const ION_GROUP: Record<string, string> = {
  'CO3^2-': 'CO3',
  'HCO3-': 'CO3',
  'SO4^2-': 'SO4',
  'HSO4-': 'SO4',
  'SO3^2-': 'SO3',
  'HSO3-': 'SO3',
  'S2-': 'S2',
  'HS-': 'S2',
  'NO2-': 'NO2',
  'ClO-': 'ClO',
  'CH3COO-': 'ACETATE',
  'C6H5COO-': 'BENZOATE',
  'C6H5O-': 'PHENOL',
  'HCOO-': 'FORMATE',
  'F-': 'F',
  'CN-': 'CN',
  'PO4^3-': 'PO4',
  'HPO4^2-': 'PO4',
  'H2PO4-': 'PO4',
  'SiO3^2-': 'SILICATE',
  'AlO2-': 'ALUMINATE',
  'C2O4^2-': 'OXALATE',
  'CrO4^2-': 'CHROMATE',
  'S2O3^2-': 'THIOSULFATE',
  'C6H11O7-': 'GLUCONATE',
  'C17H35COO-': 'STEARATE',
}

const GROUP_IONS: Record<string, Record<string, number>> = {
  CO3: { 'HCO3-': 1, 'CO3^2-': 2 },
  SO4: { 'HSO4-': 1, 'SO4^2-': 2 },
  SO3: { 'HSO3-': 1, 'SO3^2-': 2 },
  S2: { 'HS-': 1, 'S2-': 2 },
  NO2: { 'NO2-': 1 },
  ClO: { 'ClO-': 1 },
  ACETATE: { 'CH3COO-': 1 },
  BENZOATE: { 'C6H5COO-': 1 },
  PHENOL: { 'C6H5O-': 1 },
  FORMATE: { 'HCOO-': 1 },
  F: { 'F-': 1 },
  CN: { 'CN-': 1 },
  PO4: { 'H2PO4-': 1, 'HPO4^2-': 2, 'PO4^3-': 3 },
  SILICATE: { 'SiO3^2-': 1 },
  ALUMINATE: { 'AlO2-': 1 },
  OXALATE: { 'C2O4^2-': 1 },
  CHROMATE: { 'CrO4^2-': 1 },
  THIOSULFATE: { 'S2O3^2-': 1 },
  GLUCONATE: { 'C6H11O7-': 1 },
  STEARATE: { 'C17H35COO-': 1 },
}

const GROUP_PKAS: Record<string, number[]> = {
  CO3: [6.35, 10.33],
  SO4: [-3, 1.99],
  SO3: [1.85, 7.2],
  S2: [7.0, 12.9],
  NO2: [3.15],
  ClO: [7.53],
  ACETATE: [4.76],
  BENZOATE: [4.2],
  PHENOL: [9.95],
  FORMATE: [3.75],
  F: [3.17],
  CN: [9.21],
  PO4: [2.15, 7.2, 12.35],
  SILICATE: [9.8, 12],
  ALUMINATE: [11.2],
  OXALATE: [1.25, 4.27],
  CHROMATE: [-1, 6.5],
  THIOSULFATE: [0.6, 1.7],
  GLUCONATE: [3.86],
  STEARATE: [4.9],
}

const ACID_SPECIES_GROUP: Record<string, string> = {
  H2CO3: 'CO3',
  H2SO3: 'SO3',
  H2S: 'S2',
  'H2S:aq': 'S2',
  HClO: 'ClO',
  H2SiO3: 'SILICATE',
  'H2SiO3:aq': 'SILICATE',
  C2H2O4: 'OXALATE',
}

/** Free (speciated) ion concentrations (mol/L) at the equilibrium pH. */
export function freeIonConcentrations(
  vessel: VesselChemState,
  tempC = vessel.temperatureC ?? 25,
  pHInput?: number,
  volumeMl?: number,
): Record<string, number> {
  const aq = vessel.aqueous
  const vol = volumeMl ?? aq?.volumeMl ?? 0
  if (!aq || vol <= 0) return {}
  const speciesM: Record<string, number> = {}
  for (const [id, mmol] of Object.entries(aq.species)) if (mmol > 0) speciesM[id] = mmol / vol
  const ph = pHInput ?? solvePH({ species: speciesM }, tempC)
  const kw = WATER_KW.waterKw(tempC)
  const h = Math.pow(10, -ph)
  const out: Record<string, number> = { 'H+': h, 'OH-': kw / h }
  const familyTotals: Record<string, number> = {}
  const weakCationTotals: Record<string, number> = {}
  for (const [id, conc] of Object.entries(speciesM)) {
    if (id.startsWith('ion:')) {
      const ion = id.slice(4)
      if (ion !== 'H+' && ion !== 'OH-') out[ion] = (out[ion] ?? 0) + conc
      continue
    }
    const spec = SPECIES[id]
    if (!spec) continue
    if (spec.ions) {
      for (const [ion, count] of Object.entries(spec.ions)) {
        if (ion === 'H+' || ion === 'OH-') continue
        const amount = conc * count
        if (WEAK_CATIONS[ion]) weakCationTotals[ion] = (weakCationTotals[ion] ?? 0) + amount
        else if (ION_GROUP[ion]) familyTotals[ION_GROUP[ion]] = (familyTotals[ION_GROUP[ion]] ?? 0) + amount
        else if (ion.endsWith('+') || ion.endsWith('-')) out[ion] = (out[ion] ?? 0) + amount
      }
    } else if (spec.pKa && spec.pKa.length) {
      const group = ACID_SPECIES_GROUP[id]
      if (group) familyTotals[group] = (familyTotals[group] ?? 0) + conc
    }
  }
  for (const [ion, total] of Object.entries(weakCationTotals)) {
    const wc = WEAK_CATIONS[ion]
    const alpha = distributionFractions([wc.pKa], ph)
    out[ion] = (out[ion] ?? 0) + total * alpha[0]
  }
  for (const [group, total] of Object.entries(familyTotals)) {
    const pKas = GROUP_PKAS[group] ?? [7]
    const alpha = distributionFractions(pKas, ph)
    for (const [ion, idx] of Object.entries(GROUP_IONS[group] ?? {})) {
      out[ion] = (out[ion] ?? 0) + total * (alpha[idx] ?? 0)
    }
  }
  return out
}

const ALL_ION_SPECIES = Object.values(SPECIES)
  .filter((s) => s.ions && (s.phase === 'aq' || s.phase === 'l') && s.id !== 'H2O')
  .map((s) => s.id)

const COMMON_SPECTATORS = [
  'NaCl', 'KCl', 'NaNO3', 'KNO3', 'Na2SO4', 'K2SO4', 'CaCl2', 'Ca(NO3)2', 'MgCl2', 'BaCl2',
  'NH4Cl', 'NH4NO3', 'NaBr', 'NaI', 'KBr', 'KI', 'Na2CO3', 'NaHCO3', 'NaOH', 'HCl', 'HNO3', 'H2SO4',
  'Na2S', 'Na2SO3', 'NaHSO4', 'Na2S2O3', 'CH3COONa', 'CH3COOH', 'CuSO4', 'CuCl2', 'Cu(NO3)2',
  'ZnSO4', 'ZnCl2', 'FeSO4', 'FeCl2', 'FeCl3', 'Fe2(SO4)3', 'Fe(NO3)3', 'AlCl3', 'Al2(SO4)3',
  'AgNO3', 'Pb(NO3)2', 'K2CrO4', 'K2Cr2O7', 'KMnO4', 'KSCN', 'Ca(OH)2', 'Ba(OH)2', 'NaClO',
  'Ca(ClO)2', 'NaAlO2', 'Na2ZnO2', 'Na2SiO3', 'KAl(SO4)2', 'Ag(NH3)2OH', 'Cu(NH3)4SO4',
]

function buildSpeciesFromIons(aq: LiquidPhaseState, ionPool: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  const pool: Record<string, number> = {}
  for (const [k, v] of Object.entries(ionPool)) if (v > 1e-12) pool[k] = v
  for (const [id, mmol] of Object.entries(aq.species)) {
    const spec = SPECIES[id]
    if (!(mmol > 0)) continue
    if (!spec?.ions) {
      if (id !== 'H2O') out[id] = (out[id] ?? 0) + mmol
    }
  }
  const preferred = Object.keys(aq.species).filter((id) => SPECIES[id]?.ions && (aq.species[id] ?? 0) > 0)
  const candidates: string[] = []
  const add = (id: string) => {
    if (!candidates.includes(id)) candidates.push(id)
  }
  preferred.forEach(add)
  COMMON_SPECTATORS.forEach(add)
  ALL_ION_SPECIES.forEach(add)
  for (const id of candidates) {
    const ions = SPECIES[id]?.ions
    if (!ions) continue
    let units = Infinity
    for (const [ion, count] of Object.entries(ions)) {
      units = Math.min(units, (pool[ion] ?? 0) / count)
    }
    if (!(units > 1e-12) || !Number.isFinite(units)) continue
    for (const [ion, count] of Object.entries(ions)) {
      pool[ion] = Math.max(0, (pool[ion] ?? 0) - units * count)
    }
    out[id] = (out[id] ?? 0) + units
  }
  for (const [ion, mmol] of Object.entries(pool)) {
    if (mmol > 1e-9) out['ion:' + ion] = (out['ion:' + ion] ?? 0) + mmol
  }
  if (aq.species.H2O !== undefined) out.H2O = aq.species.H2O
  return out
}

function addSolid(vessel: VesselChemState, speciesId: string, mmol: number, morphology?: string): void {
  if (!(mmol > 0)) return
  const existing = vessel.solids.find((s) => s.speciesId === speciesId && !s.coatingOn)
  if (existing) {
    existing.mmol += mmol
    return
  }
  const spec = SPECIES[speciesId]
  vessel.solids.push({
    speciesId,
    mmol,
    morphology: (morphology as never) ?? spec?.solidMorphology ?? 'floc',
    surfaceAreaFactor: 1,
    settlingProgress: 0,
  })
}

function cleanupSolids(vessel: VesselChemState): void {
  vessel.solids = vessel.solids.filter((s) => s.mmol > 1e-9)
}

/** Precipitate supersaturated Ksp solids, returning events. */
export function precipitate(vessel: VesselChemState, tempC = vessel.temperatureC ?? 25): SimEvent[] {
  const events: SimEvent[] = []
  const aq = vessel.aqueous
  if (!aq || aq.volumeMl <= 0) return events
  if (Object.keys(ionInventory(aq)).length === 0) return events
  const volumeMl = aq.volumeMl
  for (let pass = 0; pass < 12; pass++) {
    const free = freeIonConcentrations(vessel, tempC)
    let best: { entry: KspEntry; ratio: number } | undefined
    for (const entry of Object.values(KSP_TABLE)) {
      let q = 1
      let valid = true
      for (const [ion, nu] of Object.entries(entry.ions)) {
        const c = free[ion] ?? 0
        if (!(c > 0)) {
          valid = false
          break
        }
        q *= Math.pow(c, nu)
      }
      if (!valid) continue
      const ksp = kspAt(entry, tempC)
      const ratio = q / ksp
      if (ratio > 1.0001 && (!best || ratio > best.ratio)) best = { entry, ratio }
    }
    if (!best) break
    const entry = best.entry
    const kspT = kspAt(entry, tempC)
    const inv = ionInventory(aq)
    let maxX = Infinity
    for (const [ion, nu] of Object.entries(entry.ions)) {
      maxX = Math.min(maxX, (inv[ion] ?? 0) / nu)
    }
    if (!(maxX > 1e-12) || !Number.isFinite(maxX)) break
    const fractions: Record<string, number> = {}
    for (const [ion, nu] of Object.entries(entry.ions)) {
      const totalC = (inv[ion] ?? 0) / volumeMl
      fractions[ion] = totalC > 1e-12 ? Math.min(1, (free[ion] ?? 0) / totalC) : 1
      void nu
    }
    const qAfter = (x: number) => {
      let q = 1
      for (const [ion, nu] of Object.entries(entry.ions)) {
        const c = Math.max(0, (free[ion] ?? 0) - (fractions[ion] ?? 1) * (x / volumeMl))
        if (!(c > 0)) return 0
        q *= Math.pow(c, nu)
      }
      return q
    }
    let x: number
    if (qAfter(maxX) >= kspT) x = maxX
    else {
      let lo = 0
      let hi = maxX
      for (let i = 0; i < 80; i++) {
        const mid = (lo + hi) / 2
        if (qAfter(mid) > kspT) lo = mid
        else hi = mid
      }
      x = (lo + hi) / 2
    }
    if (!(x > 1e-12)) break
    const pool = { ...inv }
    for (const [ion, nu] of Object.entries(entry.ions)) {
      pool[ion] = Math.max(0, (pool[ion] ?? 0) - x * nu)
    }
    aq.species = buildSpeciesFromIons(aq, pool)
    addSolid(vessel, entry.species, x)
    events.push({
      type: 'precipitation',
      atMs: 0,
      ruleId: 'ksp:' + entry.species,
      amountMmol: x,
      severity: 'info',
      message: (SPECIES[entry.species]?.name ?? entry.species) + ' 沉淀析出',
      data: { species: entry.species, ksp: kspT, q: best.ratio * kspT },
    })
  }
  return events
}

interface AcidStoichiometry {
  hPerUnit: number
  cations: Record<string, number>
  gas?: { id: string; perUnit: number }
}

const ACID_INSOLUBLE_SULFIDES = new Set(['CuS', 'Ag2S', 'HgS', 'PbS', 'Cu2S'])

function acidStoichiometry(entry: KspEntry): AcidStoichiometry | undefined {
  if (ACID_INSOLUBLE_SULFIDES.has(entry.species)) return undefined
  let h = 0
  const cations: Record<string, number> = {}
  let gas: AcidStoichiometry['gas']
  for (const [ion, count] of Object.entries(entry.ions)) {
    if (ion === 'OH-') h += count
    else if (ion === 'CO3^2-') {
      h += 2 * count
      gas = { id: 'CO2', perUnit: count }
    } else if (ion === 'SO3^2-') {
      h += 2 * count
      gas = { id: 'SO2', perUnit: count }
    } else if (ion === 'S2-') {
      h += 2 * count
      gas = { id: 'H2S', perUnit: count }
    } else if (ion.endsWith('+') && ion !== 'H+' && ion !== 'NH4+') {
      cations[ion] = (cations[ion] ?? 0) + count
    } else {
      return undefined
    }
  }
  if (h <= 0 || Object.keys(cations).length === 0) return undefined
  return { hPerUnit: h, cations, gas }
}

const STRONG_BASE_OH: Array<{ id: string; ohPerUnit: number }> = [
  { id: 'NaOH', ohPerUnit: 1 },
  { id: 'KOH', ohPerUnit: 1 },
  { id: 'LiOH', ohPerUnit: 1 },
  { id: 'Ba(OH)2', ohPerUnit: 2 },
  { id: 'Ca(OH)2', ohPerUnit: 2 },
]

function amphotericProduct(speciesId: string): { product: string; basePerUnit: number } | undefined {
  const amp = AMPHOTERIC[speciesId]
  if (!amp) return undefined
  if (speciesId === 'Al(OH)3') return { product: 'NaAlO2', basePerUnit: 1 }
  if (speciesId === 'Zn(OH)2') return { product: 'Na2ZnO2', basePerUnit: 2 }
  return undefined
}

/** Dissolve precipitates by acid, strong base (amphoteric) or undersaturation. */
export function dissolvePrecipitates(vessel: VesselChemState): SimEvent[] {
  const events: SimEvent[] = []
  const aq = vessel.aqueous
  if (!aq || aq.volumeMl <= 0) return events
  if (vessel.solids.length === 0) return events
  const tempC = vessel.temperatureC ?? 25
  for (let pass = 0; pass < 16; pass++) {
    let acted = false
    // 1. Acid dissolution
    for (const entry of Object.values(KSP_TABLE)) {
      const solid = vessel.solids.find((s) => s.speciesId === entry.species && s.mmol > 1e-9)
      if (!solid) continue
      const stoich = acidStoichiometry(entry)
      if (!stoich) continue
      const inv = ionInventory(aq)
      const hAvail = inv['H+'] ?? 0
      const x = Math.min(solid.mmol, hAvail / stoich.hPerUnit)
      if (!(x > 1e-9)) continue
      const pool = { ...inv }
      pool['H+'] = Math.max(0, (pool['H+'] ?? 0) - x * stoich.hPerUnit)
      for (const [ion, count] of Object.entries(stoich.cations)) {
        pool[ion] = (pool[ion] ?? 0) + x * count
      }
      aq.species = buildSpeciesFromIons(aq, pool)
      solid.mmol -= x
      if (stoich.gas) {
        vessel.gasMmol[stoich.gas.id] = (vessel.gasMmol[stoich.gas.id] ?? 0) + x * stoich.gas.perUnit
      }
      cleanupSolids(vessel)
      events.push({
        type: 'dissolution',
        atMs: 0,
        ruleId: 'ksp-acid:' + entry.species,
        amountMmol: x,
        severity: 'info',
        message: (SPECIES[entry.species]?.name ?? entry.species) + ' 溶于酸',
        data: { species: entry.species, reason: 'acid', gas: stoich.gas?.id },
      })
      acted = true
      break
    }
    if (acted) continue
    // 2. Amphoteric hydroxide dissolution in any strong base (NaOH, KOH, LiOH, Ba(OH)2, Ca(OH)2)
    const totalOh = STRONG_BASE_OH.reduce((sum, b) => sum + (aq.species[b.id] ?? 0) * b.ohPerUnit, 0)
    if (totalOh > 1e-9) {
      for (const speciesId of Object.keys(AMPHOTERIC)) {
        const solid = vessel.solids.find((s) => s.speciesId === speciesId && s.mmol > 1e-9)
        if (!solid) continue
        const info = amphotericProduct(speciesId)
        if (!info) continue
        const x = Math.min(solid.mmol, totalOh / info.basePerUnit)
        if (!(x > 1e-9)) continue
        let needOh = x * info.basePerUnit
        for (const base of STRONG_BASE_OH) {
          if (needOh <= 1e-12) break
          const have = aq.species[base.id] ?? 0
          if (have <= 0) continue
          const usedUnits = Math.min(have, needOh / base.ohPerUnit)
          const left = have - usedUnits
          if (left <= 1e-12) delete aq.species[base.id]
          else aq.species[base.id] = left
          needOh -= usedUnits * base.ohPerUnit
        }
        aq.species[info.product] = (aq.species[info.product] ?? 0) + x
        solid.mmol -= x
        cleanupSolids(vessel)
        events.push({
          type: 'dissolution',
          atMs: 0,
          ruleId: 'amphoteric:' + speciesId,
          amountMmol: x,
          severity: 'info',
          message: (SPECIES[speciesId]?.name ?? speciesId) + ' 溶于强碱',
          data: { species: speciesId, reason: 'amphoteric', product: info.product },
        })
        acted = true
        break
      }
    }
    if (acted) continue
    // 3. Undersaturation
    const free = freeIonConcentrations(vessel, tempC)
    const inv = ionInventory(aq)
    for (const entry of Object.values(KSP_TABLE)) {
      const solid = vessel.solids.find((s) => s.speciesId === entry.species && s.mmol > 1e-9)
      if (!solid) continue
      const kspT = kspAt(entry, tempC)
      const qNow = (() => {
        let q = 1
        for (const [ion, nu] of Object.entries(entry.ions)) {
          const c = free[ion] ?? 0
          if (!(c > 0)) return 0
          q *= Math.pow(c, nu)
        }
        return q
      })()
      if (qNow >= kspT * 0.999) continue
      const vol = aq.volumeMl
      const qAt = (x: number) => {
        let prod = 1
        for (const [ion, nu] of Object.entries(entry.ions)) {
          const curFree = free[ion] ?? 0
          const curTot = inv[ion] ?? 0
          const cNew = curTot > 1e-12 ? curFree * Math.max(0, (curTot + x * nu) / curTot) : (x * nu) / vol
          if (!(cNew > 0)) return 0
          prod *= Math.pow(cNew, nu)
        }
        return prod
      }
      let x: number
      if (qAt(solid.mmol) <= kspT) x = solid.mmol
      else {
        let lo = 0
        let hi = solid.mmol
        for (let i = 0; i < 80; i++) {
          const mid = (lo + hi) / 2
          if (qAt(mid) < kspT) lo = mid
          else hi = mid
        }
        x = (lo + hi) / 2
      }
      if (!(x > 1e-12)) continue
      const pool = { ...inv }
      for (const [ion, nu] of Object.entries(entry.ions)) {
        pool[ion] = (pool[ion] ?? 0) + x * nu
      }
      aq.species = buildSpeciesFromIons(aq, pool)
      solid.mmol -= x
      cleanupSolids(vessel)
      events.push({
        type: 'dissolution',
        atMs: 0,
        ruleId: 'ksp:' + entry.species,
        amountMmol: x,
        severity: 'info',
        message: (SPECIES[entry.species]?.name ?? entry.species) + ' 溶解',
        data: { species: entry.species, reason: 'undersaturated' },
      })
      acted = true
      break
    }
    if (!acted) break
  }
  return events
}

/** Ligand (ammonia) complexation dissolution of AgCl, Cu(OH)2, Zn(OH)2 and Ag2O. */
export function complexDissolve(vessel: VesselChemState): SimEvent[] {
  const events: SimEvent[] = []
  const aq = vessel.aqueous
  if (!aq || aq.volumeMl <= 0) return events
  if (vessel.solids.length === 0) return events
  for (const spec of COMPLEX_DISSOLUTIONS) {
    const solid = vessel.solids.find((s) => s.speciesId === spec.solid && s.mmol > 1e-9)
    if (!solid) continue
    const ligandM = aq.species[spec.ligand] ?? 0
    if (!(ligandM > 1e-9)) continue
    const x = Math.min(solid.mmol, ligandM / spec.ligandCoeff)
    if (!(x > 1e-9)) continue
    aq.species[spec.ligand] = Math.max(0, ligandM - x * spec.ligandCoeff)
    if (aq.species[spec.ligand] <= 1e-12) delete aq.species[spec.ligand]
    aq.species[spec.product] = (aq.species[spec.product] ?? 0) + x * spec.productCoeff
    aq.species['H2O'] = (aq.species['H2O'] ?? 0) + x * spec.waterCoeff
    solid.mmol -= x
    cleanupSolids(vessel)
    events.push({
      type: 'dissolution',
      atMs: 0,
      ruleId: 'complex:' + spec.solid,
      amountMmol: x,
      severity: 'info',
      message: (SPECIES[spec.solid]?.name ?? spec.solid) + ' 溶于氨水形成络合物',
      data: { species: spec.solid, reason: 'complex', ligand: spec.ligand, product: spec.product },
    })
  }
  return events
}

/** Solve pH and relax precipitation/complexation for a vessel state (mutates vessel). */
export function equilibrateVessel(
  vessel: VesselChemState,
  opts: { dtSeconds?: number; volumeMl?: number; timeMs?: number; tempC?: number; notifyIndicators?: boolean } = {},
): { ph: number; events: SimEvent[] } {
  const events: SimEvent[] = []
  const atMs = opts.timeMs ?? 0
  const tempC = opts.tempC ?? vessel.temperatureC ?? 25
  const volumeMl = opts.volumeMl ?? vessel.aqueous?.volumeMl ?? 0
  let ph = 7
  if (vessel.aqueous && volumeMl > 0) {
    const speciesM: Record<string, number> = {}
    for (const [id, mmol] of Object.entries(vessel.aqueous.species)) if (mmol > 0) speciesM[id] = mmol / volumeMl
    ph = solvePH({ species: speciesM }, tempC)
    if (opts.notifyIndicators) {
      for (const [indId, mmol] of Object.entries(vessel.indicators ?? {})) {
        if (!(mmol > 0) || !INDICATORS[indId]) continue
        events.push({
          type: 'notice',
          atMs,
          severity: 'info',
          message: (INDICATORS[indId]?.name ?? indId) + ' 在 pH ' + ph.toFixed(2) + ' 下呈色',
          data: { pH: ph, indicator: indId, color: indicatorColorAt(indId, ph) },
        })
      }
    }
  }
  events.push(...complexDissolve(vessel))
  events.push(...dissolvePrecipitates(vessel))
  events.push(...precipitate(vessel, tempC))
  if (vessel.aqueous && vessel.aqueous.volumeMl > 0) {
    const speciesM: Record<string, number> = {}
    for (const [id, mmol] of Object.entries(vessel.aqueous.species)) {
      if (mmol > 0) speciesM[id] = mmol / vessel.aqueous.volumeMl
    }
    ph = solvePH({ species: speciesM }, tempC)
  }
  return { ph, events }
}

export interface TitrationAnalyte {
  speciesId?: string
  pKas?: number[]
  pKb?: number[]
  kind?: AcidBaseKind
  concM: number
  volumeMl: number
}

export interface TitrationTitrant {
  speciesId?: string
  kind?: AcidBaseKind
  pKas?: number[]
  concM: number
}

/** pH after adding a volume of titrant to an analyte solution. */
export function titrationPH(
  analyte: TitrationAnalyte,
  titrant: TitrationTitrant,
  addedVolumeMl: number,
  tempC = 25,
  db: SpeciesDb = SPECIES,
): number {
  const totalVol = analyte.volumeMl + addedVolumeMl
  if (totalVol <= 0) return 7
  const speciesM: Record<string, number> = {}
  if (analyte.speciesId) {
    const mmol = analyte.concM * analyte.volumeMl
    if (mmol > 0) speciesM[analyte.speciesId] = (speciesM[analyte.speciesId] ?? 0) + mmol / totalVol
  }
  if (titrant.speciesId && addedVolumeMl > 0) {
    const mmol = titrant.concM * addedVolumeMl
    if (mmol > 0) speciesM[titrant.speciesId] = (speciesM[titrant.speciesId] ?? 0) + mmol / totalVol
  }
  const built = buildComponentsFromSpecies(speciesM, tempC, db)
  if (!analyte.speciesId) {
    const c = (analyte.concM * analyte.volumeMl) / totalVol
    const kind = analyte.kind ?? (analyte.pKas ? 'acid' : analyte.pKb ? 'base' : 'strong-acid')
    if (kind === 'strong-acid') built.strongAcidM += c
    else if (kind === 'strong-base') built.strongBaseM += c
    else if (kind === 'acid') built.components.push({ totalM: c, pKas: analyte.pKas ?? [4.76], z0: 0 })
    else if (kind === 'base') {
      if (analyte.pKb) built.components.push({ totalM: c, pKas: [Math.max(0, WATER_KW.pKw(tempC) - analyte.pKb[0])], z0: 1 })
      else if (analyte.pKas) built.components.push({ totalM: c, pKas: analyte.pKas, z0: 1 })
      else built.strongBaseM += c
    } else built.components.push({ totalM: c, pKas: analyte.pKas ?? [6.35, 10.33], z0: 0 })
  }
  if (!titrant.speciesId && addedVolumeMl > 0) {
    const c = (titrant.concM * addedVolumeMl) / totalVol
    const kind = titrant.kind ?? 'strong-base'
    if (kind === 'strong-acid' || kind === 'acid') built.strongAcidM += c
    else built.strongBaseM += c
  }
  return solveChargeBalance(built, tempC)
}

export interface TitrationPoint {
  volumeMl: number
  pH: number
}

/** Generate a titration curve (volumeMl of titrant vs pH). */
export function titrationCurve(
  analyte: TitrationAnalyte,
  titrant: TitrationTitrant,
  opts: { steps?: number; maxVolumeMl?: number; tempC?: number } = {},
): TitrationPoint[] {
  const tempC = opts.tempC ?? 25
  const steps = opts.steps ?? 100
  const equivalence = titrant.concM > 0 ? (analyte.concM * analyte.volumeMl) / titrant.concM : analyte.volumeMl
  const maxVolumeMl = opts.maxVolumeMl ?? equivalence * 2
  const points: TitrationPoint[] = []
  for (let i = 0; i <= steps; i++) {
    const volumeMl = (maxVolumeMl * i) / steps
    points.push({ volumeMl, pH: titrationPH(analyte, titrant, volumeMl, tempC) })
  }
  return points
}
