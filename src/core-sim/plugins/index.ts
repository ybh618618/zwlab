import { z } from 'zod'
import { apparatusPackSchema } from '../schema/state'
import type { ReactionRuleV2, SpeciesSpec } from '../types'
import { parseFormulaUnits } from '../catalog/elements'
import { chemicals as legacyChemicals } from '../catalog/legacyChemistry'
import { registerInstalledSpecies, unregisterInstalledSpecies } from '../catalog/species'
import { registerInstalledRules, unregisterInstalledRules } from '../catalog/rules'

export type PluginPack = z.infer<typeof apparatusPackSchema>
export interface PackValidationResult { ok: boolean; pack?: PluginPack; errors: string[] }
export interface RuleBalanceResult { ok: boolean; errors: string[] }

type SpeciesDb = Record<string, Partial<SpeciesSpec>>

const legacyDb: SpeciesDb = Object.fromEntries(
  Object.entries(legacyChemicals as Record<string, { formula?: string; name?: string }>).map(([id, entry]) => [id, { id, formula: entry.formula ?? id, name: entry.name ?? id, charge: 0 }]),
)

const installed: { species: SpeciesDb; rules: ReactionRuleV2[]; packs: PluginPack[] } = { species: {}, rules: [], packs: [] }

export function installedSpecies(): SpeciesDb {
  return installed.species
}

export function installedRules(): ReactionRuleV2[] {
  return installed.rules
}

export function installedPacks(): PluginPack[] {
  return installed.packs
}

export function clearInstalledPacks(): void {
  unregisterInstalledSpecies(Object.keys(installed.species))
  unregisterInstalledRules(installed.rules.map((r) => r.id))
  installed.species = {}
  installed.rules = []
  installed.packs = []
}

function existingIdSet(existing?: SpeciesDb | Set<string> | readonly SpeciesSpec[]): Set<string> {
  if (!existing) return new Set()
  if (existing instanceof Set) return new Set(existing)
  if (Array.isArray(existing)) return new Set(existing.map((s) => s.id))
  return new Set(Object.keys(existing))
}

function speciesFormula(species: Partial<SpeciesSpec> | undefined, id: string): string {
  if (species?.elementFormula) return species.elementFormula
  if (species?.formula) return species.formula
  const legacy = legacyDb[id]
  if (legacy?.formula) return legacy.formula
  return id.split(':')[0]
}

function speciesCharge(species: Partial<SpeciesSpec> | undefined, id: string): number {
  if (species && typeof species.charge === 'number') return species.charge
  // Derive common monatomic ion charges from an explicit ion suffix (e.g. Na+, Cl-, SO4^2-).
  const legacy = legacyDb[id]
  if (legacy && typeof legacy.charge === 'number') return legacy.charge
  return 0
}

function lookupSpecies(db: SpeciesDb, id: string): Partial<SpeciesSpec> | undefined {
  return db[id] ?? db[id.split(':')[0]] ?? legacyDb[id] ?? legacyDb[id.split(':')[0]]
}

function elementCounts(species: Partial<SpeciesSpec> | undefined, id: string): Record<string, number> {
  const formula = speciesFormula(species, id)
  try {
    return parseFormulaUnits(formula)
  } catch {
    return {}
  }
}

/** Check element and charge conservation of a rule; errors name the breaking element or charge. */
export function checkRuleBalance(rule: Pick<ReactionRuleV2, 'id' | 'lhs' | 'rhs'> & { catalyst?: string[] }, speciesDb?: SpeciesDb): RuleBalanceResult {
  const errors: string[] = []
  const db: SpeciesDb = { ...installed.species, ...(speciesDb ?? {}) }
  const ids = new Set<string>([...Object.keys(rule.lhs), ...Object.keys(rule.rhs)])
  const info = new Map<string, Partial<SpeciesSpec> | undefined>()
  for (const id of ids) {
    const species = lookupSpecies(db, id)
    if (!species) {
      errors.push(`规则 ${rule.id} 引用了未知物种：${id}`)
      continue
    }
    info.set(id, species)
  }
  if (errors.length) return { ok: false, errors }
  const lhsElements: Record<string, number> = {}
  const rhsElements: Record<string, number> = {}
  const addElements = (target: Record<string, number>, id: string, coefficient: number) => {
    const counts = elementCounts(info.get(id), id)
    for (const [element, n] of Object.entries(counts)) target[element] = (target[element] ?? 0) + n * coefficient
  }
  let lhsCharge = 0
  let rhsCharge = 0
  for (const [id, coefficient] of Object.entries(rule.lhs)) {
    addElements(lhsElements, id, coefficient)
    lhsCharge += speciesCharge(info.get(id), id) * coefficient
  }
  for (const [id, coefficient] of Object.entries(rule.rhs)) {
    addElements(rhsElements, id, coefficient)
    rhsCharge += speciesCharge(info.get(id), id) * coefficient
  }
  const elements = new Set([...Object.keys(lhsElements), ...Object.keys(rhsElements)])
  for (const element of [...elements].sort()) {
    const left = lhsElements[element] ?? 0
    const right = rhsElements[element] ?? 0
    if (Math.abs(left - right) > 1e-6) {
      errors.push(`元素 ${element} 不守恒：反应物 ${Number(left.toFixed(6))}，生成物 ${Number(right.toFixed(6))}（规则 ${rule.id}）`)
    }
  }
  if (Math.abs(lhsCharge - rhsCharge) > 1e-6) {
    errors.push(`电荷不守恒：反应物总电荷 ${lhsCharge >= 0 ? '+' : ''}${Number(lhsCharge.toFixed(6))}，生成物总电荷 ${rhsCharge >= 0 ? '+' : ''}${Number(rhsCharge.toFixed(6))}（规则 ${rule.id}）`)
  }
  return { ok: errors.length === 0, errors }
}

export function validatePack(raw: unknown, existingSpecies?: SpeciesDb | Set<string> | readonly SpeciesSpec[]): PackValidationResult {
  const errors: string[] = []
  const parsed = apparatusPackSchema.safeParse(raw)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.length ? issue.path.join('.') : '(根)'
      errors.push(`格式错误 ${path}：${issue.message}`)
    }
    return { ok: false, errors }
  }
  const pack = parsed.data
  const existing = existingIdSet(existingSpecies)
  const packageIds = new Set<string>()
  const speciesDb: SpeciesDb = {}
  for (const species of pack.species) {
    if (packageIds.has(species.id)) errors.push(`物种 ID 重复：${species.id}`)
    if (existing.has(species.id)) errors.push(`物种 ID 与已有物种冲突：${species.id}`)
    packageIds.add(species.id)
    speciesDb[species.id] = species
  }
  const ruleIds = new Set<string>()
  for (const rule of pack.rules) {
    if (ruleIds.has(rule.id)) errors.push(`规则 ID 重复：${rule.id}`)
    ruleIds.add(rule.id)
    // Validate against package species first, falling back to built-in catalog for known substances.
    const check = checkRuleBalance(rule, { ...speciesDb, ...legacyDb, ...installed.species })
    for (const error of check.errors) errors.push(error)
    // Unknown species that were only 'resolved' by the legacy fallback should still be reported if absent everywhere.
    const referenced = [...Object.keys(rule.lhs), ...Object.keys(rule.rhs), ...(rule.catalyst ?? [])]
    for (const id of referenced) {
      if (!packageIds.has(id) && !existing.has(id) && !legacyDb[id] && !installed.species[id]) {
        const message = `规则 ${rule.id} 引用了未知物种：${id}`
        if (!errors.includes(message)) errors.push(message)
      }
    }
  }
  return { ok: errors.length === 0, ...(errors.length === 0 ? { pack } : {}), errors }
}

export interface InstallResult { ok: boolean; errors: string[]; installed?: { packId: string; species: number; rules: number } }

export function installPack(raw: unknown): InstallResult {
  const result = validatePack(raw, { ...installed.species, ...legacyDb })
  if (!result.ok || !result.pack) return { ok: false, errors: result.errors }
  const pack = result.pack
  let addedSpecies = 0
  let addedRules = 0
  const newSpecies: SpeciesSpec[] = []
  for (const species of pack.species) {
    if (!installed.species[species.id]) {
      installed.species[species.id] = species
      newSpecies.push(species as unknown as SpeciesSpec)
      addedSpecies++
    }
  }
  const newRules: ReactionRuleV2[] = []
  for (const rule of pack.rules) {
    if (installed.rules.some((existing) => existing.id === rule.id)) continue
    const normalized = rule as unknown as ReactionRuleV2
    installed.rules.push(normalized)
    newRules.push(normalized)
    addedRules++
  }
  // Make installed packs live in the same registries used by kinetics/equilibrium/graph.
  registerInstalledSpecies(newSpecies)
  registerInstalledRules(newRules)
  installed.packs.push(pack)
  return { ok: true, errors: [], installed: { packId: pack.packId, species: addedSpecies, rules: addedRules } }
}

export function describePackBalanceErrors(rule: Pick<ReactionRuleV2, 'id' | 'lhs' | 'rhs'>, speciesDb?: SpeciesDb): string {
  return checkRuleBalance(rule, speciesDb).errors.join('；')
}

export { apparatusPackSchema }
