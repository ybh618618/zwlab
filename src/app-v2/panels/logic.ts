import {
  ALL_SPECIES,
  APPARATUS_SPECS,
  INDICATORS,
  ORGANIC_SPECIES,
  computeConductivity,
  computeCurrent,
  computePH,
  computeVoltage,
  defaultConcentrationOf,
  gasPressure,
  getSpecies,
  grossMassG,
  indicatorColorAt,
  indicatorColorName,
  liquidVolume,
  molarMassOf,
  netMassG,
  resolveIndicatorId,
  saturationLimitM,
  searchSpecies,
  speciesByIon,
  speciesMassG,
  tareMassOf,
  waterMmol,
  type ApparatusCategory,
  type ApparatusSpec,
  type CoreSpeciesSpec,
  type Phase,
  type SolidMorphology,
  type WorldVessel,
} from '../../core-sim'
import type { AddSpeciesOptions } from '../contracts'

/**
 * Pure logic for the v2 supply / inspector panels and the add-species / transfer dialogs.
 * Everything here is deterministic and DOM-free so it can be unit-tested without jsdom.
 * The data source is always core-sim (APPARATUS_SPECS / ALL_SPECIES / searchSpecies / sensors).
 */

export const WATER_ML_PER_MMOL = 0.018
/** Room-temperature gas molar volume used for mL <-> mmol (25 °C, 101.325 kPa). */
export const GAS_ML_PER_MMOL = 24.45
export const CRACK_PRESSURE_KPA = 260

// ---------------------------------------------------------------------------
// Apparatus
// ---------------------------------------------------------------------------

export const APPARATUS_CATEGORY_ORDER: ApparatusCategory[] = [
  'container',
  'measuring',
  'heating',
  'transfer',
  'separation',
  'gas',
  'support',
  'connection',
  'testing',
  'auxiliary',
]

export const APPARATUS_CATEGORY_LABELS: Record<ApparatusCategory, string> = {
  container: '容器',
  measuring: '计量',
  heating: '加热',
  transfer: '取用转移',
  separation: '分离提纯',
  gas: '气体',
  support: '支撑固定',
  connection: '连接组装',
  testing: '检验',
  auxiliary: '辅助',
}

export interface ApparatusEntry {
  key: string
  spec: ApparatusSpec
}

/** All apparatus in a stable, category-grouped order (core-sim APPARATUS_SPECS). */
export function apparatusEntries(): ApparatusEntry[] {
  const order = new Map(APPARATUS_CATEGORY_ORDER.map((category, index) => [category, index]))
  return Object.entries(APPARATUS_SPECS)
    .map(([key, spec], index) => ({ key, spec, index }))
    .sort((a, b) => (order.get(a.spec.category) ?? 99) - (order.get(b.spec.category) ?? 99) || a.index - b.index)
    .map(({ key, spec }) => ({ key, spec }))
}

export const APPARATUS_TOTAL = Object.keys(APPARATUS_SPECS).length

export const APPARATUS_CATEGORIES: { id: ApparatusCategory | 'all'; label: string; count: number }[] = [
  { id: 'all', label: '全部', count: APPARATUS_TOTAL },
  ...APPARATUS_CATEGORY_ORDER.map((category) => ({
    id: category,
    label: APPARATUS_CATEGORY_LABELS[category],
    count: Object.values(APPARATUS_SPECS).filter((spec) => spec.category === category).length,
  })),
]

export function apparatusCategoryLabel(category: ApparatusCategory | string): string {
  return APPARATUS_CATEGORY_LABELS[category as ApparatusCategory] ?? '器材'
}

/** Filter the apparatus shelf by free-text (name / help / key / category label) and category. */
export function filterApparatus(query: string, category: ApparatusCategory | 'all' = 'all'): ApparatusEntry[] {
  const list = apparatusEntries()
  const q = query.trim().toLowerCase()
  return list.filter(({ key, spec }) => {
    if (category !== 'all' && spec.category !== category) return false
    if (!q) return true
    const haystack = [spec.name, spec.help ?? '', key, APPARATUS_CATEGORY_LABELS[spec.category] ?? ''].join(' ').toLowerCase()
    return haystack.includes(q)
  })
}

// ---------------------------------------------------------------------------
// Species filters
// ---------------------------------------------------------------------------

export type SpeciesPhaseFilter = 'all' | 'organic' | 'aq' | 'l' | 's' | 'g' | 'org'

export const PHASE_LABELS: Record<Phase, string> = {
  aq: '水溶液',
  l: '液体',
  org: '有机相',
  s: '固体',
  g: '气体',
}

export const SPECIES_PHASE_FILTERS: { id: SpeciesPhaseFilter; label: string; count: number }[] = [
  { id: 'all', label: '全部', count: ALL_SPECIES.length },
  { id: 'organic', label: '有机/配套', count: ORGANIC_SPECIES.length },
  ...(['aq', 'l', 's', 'g', 'org'] as const).map((phase) => ({
    id: phase as SpeciesPhaseFilter,
    label: PHASE_LABELS[phase],
    count: ALL_SPECIES.filter((spec) => spec.phase === phase).length,
  })),
]

export const ORGANIC_SPECIES_IDS: ReadonlySet<string> = new Set(ORGANIC_SPECIES.map((spec) => spec.id))

export const SPECIES_TOTAL = ALL_SPECIES.length
export const ORGANIC_TOTAL = ORGANIC_SPECIES.length

const GROUP_ORDER = ['常用', '有机物', '单质', '氧化物', '酸', '碱', '盐', '固体', '气体', '溶液']

export const SPECIES_GROUPS: string[] = (() => {
  const present = new Set(ALL_SPECIES.map((spec) => spec.group).filter((group): group is string => !!group))
  return [...GROUP_ORDER.filter((group) => present.has(group)), ...[...present].filter((group) => !GROUP_ORDER.includes(group))]
})()

export const ION_FILTERS: { value: string; label: string; count: number }[] = [
  { value: 'all', label: '全部离子', count: ALL_SPECIES.length },
  ...(
    [
      ['Na+', 'Na⁺'],
      ['K+', 'K⁺'],
      ['NH4+', 'NH₄⁺'],
      ['H+', 'H⁺'],
      ['Cu2+', 'Cu²⁺'],
      ['Fe2+', 'Fe²⁺'],
      ['Fe3+', 'Fe³⁺'],
      ['Ag+', 'Ag⁺'],
      ['Ba2+', 'Ba²⁺'],
      ['Ca2+', 'Ca²⁺'],
      ['Mg2+', 'Mg²⁺'],
      ['Al3+', 'Al³⁺'],
      ['Zn2+', 'Zn²⁺'],
      ['Cl-', 'Cl⁻'],
      ['SO4^2-', 'SO₄²⁻'],
      ['CO3^2-', 'CO₃²⁻'],
      ['OH-', 'OH⁻'],
      ['NO3-', 'NO₃⁻'],
    ] as const
  ).map(([value, label]) => ({ value, label, count: speciesByIon(value).length })),
]

export interface SpeciesFilter {
  /** Phase chip: all / organic (44 organic + supporting reagents) / aq / l / s / g / org. */
  phase?: SpeciesPhaseFilter
  /** Group/类别 chip: 常用 / 有机物 / 单质 / 酸 / 碱 / 盐 / ... or 'all'. */
  group?: string
  /** Ion chip, e.g. 'Na+' or 'SO4^2-'; 'all' or empty disables. */
  ion?: string
}

/**
 * Filter reagents for the supply shelf. Text search always goes through core-sim searchSpecies
 * (Chinese name / alias / pinyin / initials / chemical formula / ion). It searches the full
 * 416-species v2 catalogue, not the legacy 313 subset.
 */
export function filterSpecies(query: string, filter: SpeciesFilter = {}): CoreSpeciesSpec[] {
  const phase = filter.phase ?? 'all'
  const organicOnly = phase === 'organic'
  const group = filter.group && filter.group !== 'all' ? filter.group : undefined
  const ion = filter.ion && filter.ion !== 'all' ? filter.ion : undefined
  const q = query.trim()
  let list: CoreSpeciesSpec[]
  if (organicOnly && !q && !group && !ion) {
    list = [...ORGANIC_SPECIES]
  } else {
    // searchSpecies already applies group + ion filters; text may be empty to list a group/ion slice.
    list = searchSpecies(q, { group, ion })
    if (organicOnly) list = list.filter((spec) => ORGANIC_SPECIES_IDS.has(spec.id))
  }
  if (phase !== 'all' && phase !== 'organic') list = list.filter((spec) => spec.phase === phase)
  return list
}

export function speciesPhaseLabel(phase: Phase | string): string {
  return PHASE_LABELS[phase as Phase] ?? '试剂'
}

/** Human summary of the active species filters, e.g. "有机/配套 · 共 44 种". */
export function filterSummary(count: number, query: string, filter: SpeciesFilter = {}): string {
  const parts: string[] = []
  if (filter.phase && filter.phase !== 'all') parts.push(SPECIES_PHASE_FILTERS.find((f) => f.id === filter.phase)?.label ?? filter.phase)
  if (filter.group && filter.group !== 'all') parts.push(filter.group)
  if (filter.ion && filter.ion !== 'all') parts.push(filter.ion)
  if (query.trim()) parts.push(`“${query.trim()}”`)
  return `${parts.length ? parts.join(' · ') + ' · ' : ''}共 ${count} 种`
}

// ---------------------------------------------------------------------------
// Add-species form planning (grams / mL + concentration / mmol)
// ---------------------------------------------------------------------------

export type AddInputMode = 'solid' | 'liquid' | 'gas'

export const INPUT_MODE_LABELS: Record<AddInputMode, string> = {
  solid: '固体（按质量 g）',
  liquid: '液体（按体积 mL 与浓度 mol/L）',
  gas: '气体（按物质的量 mmol 或体积 mL）',
}

export interface AddSpeciesForm {
  speciesId: string
  /** Solid: grams. Liquid: mL. Gas: mmol or mL depending on gasUnit. */
  amount: number
  /** Liquid only: mol/L; omitted -> species defaultConcentrationOf(). */
  concentrationM?: number
  /** Gas only: input unit, default 'mmol'. */
  gasUnit?: 'mmol' | 'mL'
}

export interface AddSpeciesLimits {
  freeVolumeMl?: number
  saturationM?: number
  maxVolumeMl?: number
  molarMass?: number
  estimatedPressureKPa?: number
}

export interface AddSpeciesPlan {
  ok: boolean
  mode: AddInputMode
  speciesId: string
  speciesName: string
  formula: string
  errors: string[]
  warnings: string[]
  /** Amount to be added in mmol (0 when invalid). */
  mmol: number
  grams?: number
  volumeMl?: number
  concentrationM?: number
  /** Options ready for actions.addSpecies(vesselId, speciesId, options). */
  options: AddSpeciesOptions
  preview: string
  limits: AddSpeciesLimits
}

/** Which input mode the add-species dialog should present for a species. */
export function addInputModeOf(species: CoreSpeciesSpec | string | undefined): AddInputMode {
  const spec = typeof species === 'string' ? getSpecies(species) : species
  if (!spec) return 'liquid'
  if (spec.phase === 's') return 'solid'
  if (spec.phase === 'g') return 'gas'
  return 'liquid'
}

/** Initial form values for a species: solid 1 g, liquid 10 mL at stock molarity, gas 10 mmol. */
export function defaultAddForm(speciesId: string): AddSpeciesForm {
  const species = getSpecies(speciesId)
  const mode = addInputModeOf(species)
  if (mode === 'solid') return { speciesId, amount: 1 }
  if (mode === 'gas') return { speciesId, amount: 10, gasUnit: 'mmol' }
  if (speciesId === 'H2O') return { speciesId, amount: 10 }
  return { speciesId, amount: 10, concentrationM: defaultConcentrationOf(speciesId) }
}

/** Input label for the amount field, e.g. "质量（g）" / "体积（mL）" / "物质的量（mmol）". */
export function amountFieldLabel(mode: AddInputMode, gasUnit: 'mmol' | 'mL' = 'mmol'): string {
  if (mode === 'solid') return '质量（g）'
  if (mode === 'liquid') return '体积（mL）'
  return gasUnit === 'mL' ? '气体体积（mL）' : '物质的量（mmol）'
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Deterministic number formatting used across the panels (no locale dependency). */
export function trimNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—'
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 10000) return value.toFixed(0)
  let precision: number
  if (abs >= 100) precision = Math.min(1, digits)
  else if (abs >= 1) precision = digits
  else if (abs >= 0.001) precision = abs < 0.01 ? 4 : Math.max(digits, 3)
  else return value.toExponential(2)
  // Strip trailing zeros only after a decimal point ("80" must stay "80", not "8").
  return value
    .toFixed(precision)
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '')
}

export function formatMmol(mmol: number): string {
  return `${trimNumber(mmol)} mmol`
}

export function formatConcentration(molarity: number): string {
  return `${trimNumber(molarity, 3)} mol/L`
}

export function formatVolume(ml: number): string {
  return `${trimNumber(ml)} mL`
}

function isCracked(vessel: Pick<WorldVessel, 'legacy'>): boolean {
  return vessel.legacy?.cracked === true
}

function vesselGate(vessel: WorldVessel | null | undefined, errors: string[]): void {
  if (!vessel) {
    errors.push('请先选择目标容器')
    return
  }
  if (isCracked(vessel)) errors.push(`${vessel.name} 已破损，无法继续添加试剂`)
  else if (vessel.sealed) errors.push(`${vessel.name} 已密封，请先开盖`)
}

function speciesMeta(speciesId: string): { name: string; formula: string; colorHex?: string } {
  const spec = getSpecies(speciesId)
  return { name: spec?.name ?? speciesId, formula: spec?.formula ?? speciesId, colorHex: spec?.colorHex }
}

/**
 * Validate and convert the add-species form into AddSpeciesOptions in the units the
 * runtime expects:
 *  - solid: options.grams (runtime converts g -> mmol with molarMassOf; no grams field in WorldState)
 *  - liquid (aq / l / org): options.volumeMl + concentrationM (mmol = c * V); pure water passes mL only
 *  - gas: options.mmol (mL converted at 24.45 mL/mmol)
 */
export function planAddSpecies(form: AddSpeciesForm, vessel?: WorldVessel | null): AddSpeciesPlan {
  const species = getSpecies(form.speciesId)
  const mode = addInputModeOf(species ?? form.speciesId)
  const meta = speciesMeta(form.speciesId)
  const errors: string[] = []
  const warnings: string[] = []
  const limits: AddSpeciesLimits = {}
  let mmol = 0
  let grams: number | undefined
  let volumeMl: number | undefined
  let concentrationM: number | undefined
  const options: AddSpeciesOptions = {}

  if (!species) errors.push(`未知物质：${form.speciesId}`)

  if (mode === 'solid') {
    grams = form.amount
    const molar = species ? species.molarMass || molarMassOf(form.speciesId) : 0
    limits.molarMass = molar || undefined
    if (!Number.isFinite(grams) || grams <= 0) errors.push('质量必须大于 0 g')
    else if (!(molar > 0)) errors.push('缺少摩尔质量，无法换算物质的量')
    else {
      mmol = (grams / molar) * 1000
      options.grams = grams
    }
    vesselGate(vessel, errors)
    if (vessel && grams > 0 && molar > 0) {
      const existing = vessel.chem.solids.filter((s) => s.speciesId === form.speciesId).reduce((sum, s) => sum + s.mmol, 0)
      if (existing > 0) warnings.push(`容器中已有 ${formatMmol(existing)} ${meta.name}，将合并计入固相`)
    }
  } else if (mode === 'liquid') {
    volumeMl = form.amount
    const water = form.speciesId === 'H2O'
    const effectiveC = water ? defaultConcentrationOf('H2O') : (form.concentrationM ?? defaultConcentrationOf(form.speciesId))
    concentrationM = effectiveC
    if (!Number.isFinite(volumeMl) || volumeMl <= 0) errors.push('体积必须大于 0 mL')
    if (!water && (!Number.isFinite(effectiveC) || effectiveC <= 0)) errors.push('浓度必须大于 0 mol/L')
    const limit = saturationLimitM(form.speciesId)
    if (Number.isFinite(limit)) limits.saturationM = limit
    if (vessel) {
      const free = Math.max(0, vessel.capMl - liquidVolume(vessel))
      limits.freeVolumeMl = free
      limits.maxVolumeMl = free
      if (Number.isFinite(volumeMl) && volumeMl > free + 1e-6) errors.push(`超出容器剩余容量：${vessel.name} 最多还能加入 ${formatVolume(free)}`)
    }
    if (!water && Number.isFinite(limit) && Number.isFinite(effectiveC) && effectiveC > limit + 1e-12) {
      errors.push(`超过饱和浓度：${meta.name} 在 25 °C 最多约 ${formatConcentration(limit)}`)
    }
    if (Number.isFinite(volumeMl) && volumeMl > 0) {
      if (water) {
        mmol = volumeMl / WATER_ML_PER_MMOL
        options.volumeMl = volumeMl
      } else if (Number.isFinite(effectiveC) && effectiveC > 0) {
        mmol = volumeMl * effectiveC
        options.volumeMl = volumeMl
        options.concentrationM = effectiveC
      }
    }
    vesselGate(vessel, errors)
    if (!water && Number.isFinite(effectiveC) && effectiveC > 0 && species?.defaultConcentrationM !== undefined && effectiveC > species.defaultConcentrationM * 1.5 + 1e-9) {
      warnings.push(`浓度高于常用储备液 ${formatConcentration(species.defaultConcentrationM)}，请确认配制浓度`)
    }
  } else {
    // gas
    const unit = form.gasUnit ?? 'mmol'
    const raw = form.amount
    if (!Number.isFinite(raw) || raw <= 0) errors.push(unit === 'mL' ? '气体体积必须大于 0 mL' : '物质的量必须大于 0 mmol')
    else {
      mmol = unit === 'mL' ? raw / GAS_ML_PER_MMOL : raw
    }
    if (mmol > 0) options.mmol = mmol
    if (vessel && mmol > 0) {
      const cap = vessel.capMl || 250
      const headspace = Math.max(1, cap - liquidVolume(vessel))
      const addKPa = (mmol * 8.314 * (vessel.chem.temperatureC + 273.15)) / headspace
      limits.estimatedPressureKPa = gasPressure(vessel) + addKPa
      if (limits.estimatedPressureKPa > CRACK_PRESSURE_KPA) {
        warnings.push(`加入后容器内压强约 ${trimNumber(limits.estimatedPressureKPa, 0)} kPa，超过 ${CRACK_PRESSURE_KPA} kPa 有破裂风险`)
      }
    }
    vesselGate(vessel, errors)
  }

  const ok = errors.length === 0
  let preview = ''
  if (ok) {
    const where = vessel ? `向${vessel.name}` : ''
    if (mode === 'solid') preview = `${where}加入 ${meta.name} ${trimNumber(grams ?? 0, 3)} g（${formatMmol(mmol)}）`
    else if (mode === 'liquid') {
      preview = form.speciesId === 'H2O'
        ? `${where}加入蒸馏水 ${formatVolume(volumeMl ?? 0)}（${formatMmol(mmol)}）`
        : `${where}加入 ${meta.name} ${formatVolume(volumeMl ?? 0)} × ${formatConcentration(concentrationM ?? 0)} = ${formatMmol(mmol)}`
    } else preview = `${where}加入 ${meta.name} ${formatMmol(mmol)}（约 ${formatVolume(mmol * GAS_ML_PER_MMOL)}，25 °C）`
  }
  // Only expose options when the plan is valid; callers must never dispatch a rejected plan.
  return { ok, mode, speciesId: form.speciesId, speciesName: meta.name, formula: meta.formula, errors, warnings, mmol, grams, volumeMl, concentrationM, options: ok ? options : {}, preview, limits }
}

// ---------------------------------------------------------------------------
// Pour / transfer planning
// ---------------------------------------------------------------------------

export type PourMode = 'pour' | 'transfer'

export const POUR_MODE_LABELS: Record<PourMode, string> = {
  pour: '倾倒',
  transfer: '移取',
}

export interface PourPlan {
  ok: boolean
  mode: PourMode
  errors: string[]
  warnings: string[]
  /** World pourCommand moves aqueous liquid first, then organic. */
  phase: 'aqueous' | 'organic' | 'none'
  phaseLabel: string
  availableMl: number
  freeMl: number
  maxMl: number
  volumeMl: number
}

/** Plan a volume-based pour/transfer between two vessels (see core-sim pourCommand). */
export function planPour(
  from: WorldVessel | null | undefined,
  to: WorldVessel | null | undefined,
  volumeMl: number,
  mode: PourMode = 'pour',
): PourPlan {
  const errors: string[] = []
  const warnings: string[] = []
  let phase: PourPlan['phase'] = 'none'
  let availableMl = 0
  let freeMl = 0
  if (!from) errors.push('请选择源容器')
  if (!to) errors.push('请选择目标容器')
  if (from && to && from.id === to.id) errors.push('源容器与目标容器不能是同一个容器')
  if (from) {
    if (isCracked(from)) errors.push(`${from.name} 已破损，无法倾倒`)
    if (from.key === 'long') errors.push('长颈漏斗仅用于加液，不能作为倾倒源')
    if ((from.chem.aqueous?.volumeMl ?? 0) > 1e-9) {
      phase = 'aqueous'
      availableMl = from.chem.aqueous!.volumeMl
    } else if ((from.chem.organic?.volumeMl ?? 0) > 1e-9) {
      phase = 'organic'
      availableMl = from.chem.organic!.volumeMl
    } else {
      errors.push(`${from.name} 中没有可倾倒的液体`)
    }
  }
  if (to) {
    if (isCracked(to)) errors.push(`${to.name} 已破损，无法接收液体`)
    if (to.key === 'long') {
      freeMl = Number.POSITIVE_INFINITY
      warnings.push('目标为长颈漏斗：液体将导入其连接的反应容器，需已形成液封')
    } else {
      freeMl = Math.max(0, to.capMl - liquidVolume(to))
    }
  }
  if (!Number.isFinite(volumeMl) || volumeMl <= 0) errors.push('体积必须大于 0 mL')
  if (from && availableMl > 0 && Number.isFinite(volumeMl) && volumeMl > availableMl + 1e-6) {
    errors.push(`源容器可倾倒液体仅 ${formatVolume(availableMl)}`)
  }
  if (to && Number.isFinite(freeMl) && Number.isFinite(volumeMl) && volumeMl > freeMl + 1e-6) {
    errors.push(`目标容器剩余容量仅 ${formatVolume(freeMl)}`)
  }
  if (from && to && from.chem.aqueous && from.chem.organic && (from.chem.aqueous.volumeMl ?? 0) > 1e-9 && (from.chem.organic.volumeMl ?? 0) > 1e-9) {
    warnings.push('源容器同时含水和有机相：倾倒优先移出水相（下层）；有机相请在检查器使用“放出有机相”')
  }
  const maxMl = Number.isFinite(freeMl) ? Math.max(0, Math.min(availableMl, freeMl)) : availableMl
  const phaseLabel = phase === 'aqueous' ? '水相' : phase === 'organic' ? '有机相' : '无液体'
  const volume = Number.isFinite(volumeMl) && volumeMl > 0 ? volumeMl : 0
  return { ok: errors.length === 0, mode, errors, warnings, phase, phaseLabel, availableMl, freeMl, maxMl, volumeMl: volume }
}

// ---------------------------------------------------------------------------
// Inspector data derivation
// ---------------------------------------------------------------------------

export interface PhaseRow {
  id: string
  name: string
  formula: string
  mmol: number
  concentrationM: number
  colorHex?: string
}

export interface SolidRow {
  id: string
  name: string
  formula: string
  mmol: number
  grams: number
  morphology: SolidMorphology
  surfaceAreaFactor: number
  coated: boolean
  residue: boolean
}

export interface GasRow {
  id: string
  name: string
  formula: string
  mmol: number
  /** Gas volume at the vessel temperature and 101.325 kPa, mL. */
  volumeMl: number
  colorHex?: string
}

export interface IndicatorRow {
  id: string
  name: string
  mmol: number
  color: string
  colorHex: string
}

export interface VesselSummary {
  aqueous: { volumeMl: number; rows: PhaseRow[]; waterMmol: number }
  organic: { volumeMl: number; rows: PhaseRow[] }
  solids: SolidRow[]
  gas: GasRow[]
  indicators: IndicatorRow[]
  totalLiquidMl: number
  totalMmol: number
  isEmpty: boolean
}

function phaseRows(species: Record<string, number> | undefined, volumeMl: number): PhaseRow[] {
  if (!species || volumeMl <= 0) return []
  return Object.entries(species)
    .filter(([id, mmol]) => mmol > 1e-7 && id !== 'H2O')
    .map(([id, mmol]) => {
      const spec = getSpecies(id)
      return {
        id,
        name: spec?.name ?? id,
        formula: spec?.formula ?? id,
        mmol,
        concentrationM: mmol / volumeMl,
        colorHex: spec?.colorHex,
      }
    })
}

/** Full phase breakdown of a vessel for the inspector (aqueous / organic / solids / gas). */
export function summarizeVessel(vessel: WorldVessel): VesselSummary {
  const chem = vessel.chem
  const aqVolume = chem.aqueous?.volumeMl ?? 0
  const orgVolume = chem.organic?.volumeMl ?? 0
  const aqueous = { volumeMl: aqVolume, rows: phaseRows(chem.aqueous?.species, aqVolume), waterMmol: waterMmol(vessel) }
  const organic = { volumeMl: orgVolume, rows: phaseRows(chem.organic?.species, orgVolume) }
  const toSolidRow = (solid: { speciesId: string; mmol: number; morphology: SolidMorphology; surfaceAreaFactor: number; coatingOn?: string }, residue: boolean): SolidRow => {
    const spec = getSpecies(solid.speciesId)
    return {
      id: solid.speciesId,
      name: spec?.name ?? solid.speciesId,
      formula: spec?.formula ?? solid.speciesId,
      mmol: solid.mmol,
      grams: speciesMassG(solid.speciesId, solid.mmol),
      morphology: solid.morphology,
      surfaceAreaFactor: solid.surfaceAreaFactor,
      coated: !!solid.coatingOn,
      residue,
    }
  }
  const solids = [...chem.solids.map((solid) => toSolidRow(solid, false)), ...(chem.dryResidue ?? []).filter((s) => s.mmol > 1e-7).map((solid) => toSolidRow(solid, true))].filter((row) => row.mmol > 1e-7)
  const tempK = (chem.temperatureC || 25) + 273.15
  const gasVolumePerMmol = (GAS_ML_PER_MMOL * tempK) / 298.15
  const gas: GasRow[] = Object.entries(chem.gasMmol)
    .filter(([, mmol]) => mmol > 1e-7)
    .map(([id, mmol]) => {
      const spec = getSpecies(id)
      return { id, name: spec?.name ?? id, formula: spec?.formula ?? id, mmol, volumeMl: mmol * gasVolumePerMmol, colorHex: spec?.colorHex }
    })
  const ph = computePH(vessel)
  const indicators: IndicatorRow[] = Object.entries(chem.indicators)
    .filter(([, mmol]) => mmol > 1e-9)
    .map(([rawId, mmol]) => {
      const resolved = resolveIndicatorId(rawId)
      const spec = INDICATORS[resolved] ?? INDICATORS[rawId]
      const id = spec?.id ?? rawId
      return {
        id,
        name: spec?.name ?? rawId,
        mmol,
        color: spec ? (ph !== null ? indicatorColorName(id, ph) : spec.acidColor) : '—',
        colorHex: spec ? (ph !== null ? indicatorColorAt(id, ph) : spec.acidHex) : '#cccccc',
      }
    })
  const totalMmol = aqueous.rows.reduce((sum, row) => sum + row.mmol, 0) + organic.rows.reduce((sum, row) => sum + row.mmol, 0) + solids.reduce((sum, row) => sum + row.mmol, 0) + gas.reduce((sum, row) => sum + row.mmol, 0)
  const totalLiquidMl = liquidVolume(vessel)
  const isEmpty = totalLiquidMl <= 1e-9 && solids.length === 0 && gas.length === 0 && indicators.length === 0 && aqueous.rows.length === 0 && organic.rows.length === 0
  return { aqueous, organic, solids, gas, indicators, totalLiquidMl, totalMmol, isEmpty }
}

export interface VesselStatus {
  sealed: boolean
  heating: boolean
  cracked: boolean
  boilingChips: boolean
  ignited: boolean
  temperatureC: number
  liquidMl: number
  capMl: number
  freeMl: number
  headspaceMl: number
  pressureKPa: number
  hasAqueous: boolean
  hasOrganic: boolean
  hasLiquid: boolean
  hasSolids: boolean
  hasGas: boolean
  grossMassG: number
  netMassG: number
  tareG: number
  heatTargetC?: number
  powerW?: number
  reading?: string
  probeKind?: string
  probeActive: boolean
}

/** Status snapshot of a vessel (seal / heat / temperature / volume / pressure / crack / mass). */
export function vesselStatus(vessel: WorldVessel): VesselStatus {
  const chem = vessel.chem
  const storedTare = typeof vessel.legacy?.tareG === 'number' ? vessel.legacy.tareG : undefined
  const liquidMl = liquidVolume(vessel)
  const reading = typeof vessel.legacy?.reading === 'string' ? vessel.legacy.reading : undefined
  return {
    sealed: vessel.sealed,
    heating: !!vessel.heat?.active,
    cracked: isCracked(vessel),
    boilingChips: vessel.legacy?.boilingChips === true,
    ignited: vessel.legacy?.ignited === true,
    temperatureC: chem.temperatureC,
    liquidMl,
    capMl: vessel.capMl,
    freeMl: Math.max(0, vessel.capMl - liquidMl),
    headspaceMl: Math.max(0, chem.headspaceMl ?? vessel.capMl - liquidMl),
    pressureKPa: gasPressure(vessel),
    hasAqueous: (chem.aqueous?.volumeMl ?? 0) > 1e-9,
    hasOrganic: (chem.organic?.volumeMl ?? 0) > 1e-9,
    hasLiquid: liquidMl > 1e-9,
    hasSolids: chem.solids.length > 0,
    hasGas: Object.values(chem.gasMmol).some((mmol) => mmol > 1e-7),
    grossMassG: grossMassG(vessel),
    netMassG: netMassG(vessel, storedTare),
    tareG: storedTare ?? tareMassOf(vessel.key),
    heatTargetC: vessel.heat?.targetC,
    powerW: vessel.heat?.powerW,
    reading,
    probeKind: vessel.probe?.kind,
    probeActive: !!vessel.probe?.active,
  }
}

export interface SensorReadings {
  temperatureC: number
  pressureKPa: number
  ph: number | null
  conductivity: number
  voltage: number
  current: number
  hasAqueous: boolean
  probeKind: string | null
  probeActive: boolean
}

/** Live readings for the inspector, computed with the core-sim sensor functions. */
export function sensorReadings(vessel: WorldVessel): SensorReadings {
  const hasAqueous = (vessel.chem.aqueous?.volumeMl ?? 0) > 1e-9
  return {
    temperatureC: vessel.chem.temperatureC,
    pressureKPa: gasPressure(vessel),
    ph: computePH(vessel),
    conductivity: computeConductivity(vessel),
    voltage: computeVoltage(vessel),
    current: computeCurrent(vessel),
    hasAqueous,
    probeKind: vessel.probe?.kind ?? null,
    probeActive: !!vessel.probe?.active,
  }
}

export interface IndicatorChoice {
  id: string
  name: string
  acidColor: string
  baseColor: string
  acidHex: string
  baseHex: string
}

export const INDICATOR_CHOICES: IndicatorChoice[] = Object.values(INDICATORS).map((spec) => ({
  id: spec.id,
  name: spec.name,
  acidColor: spec.acidColor,
  baseColor: spec.baseColor,
  acidHex: spec.acidHex,
  baseHex: spec.baseHex,
}))

export type SensorKind = 'temperature' | 'ph' | 'pressure' | 'conductivity' | 'voltage'

export const SENSOR_CHOICES: { kind: SensorKind; label: string }[] = [
  { kind: 'temperature', label: '温度' },
  { kind: 'ph', label: 'pH' },
  { kind: 'pressure', label: '压强' },
  { kind: 'conductivity', label: '电导率' },
  { kind: 'voltage', label: '电压' },
]

export function sensorLabel(kind: string): string {
  return SENSOR_CHOICES.find((item) => item.kind === kind)?.label ?? kind
}

/** Potential receiving vessels for filter / distill / drain / transfer. */
export function candidateTargets(vessels: WorldVessel[], excludeId?: number): WorldVessel[] {
  return vessels.filter((vessel) => vessel.id !== excludeId)
}

export interface SelectionSummary {
  count: number
  names: string[]
  liquidMl: number
  speciesCount: number
  totalMmol: number
}

/** Batch summary shown when several vessels are selected in the inspector. */
export function summarizeSelection(vessels: WorldVessel[]): SelectionSummary {
  const species = new Set<string>()
  let liquidMl = 0
  let totalMmol = 0
  for (const vessel of vessels) {
    const summary = summarizeVessel(vessel)
    liquidMl += summary.totalLiquidMl
    totalMmol += summary.totalMmol
    for (const row of summary.aqueous.rows) species.add(row.id)
    for (const row of summary.organic.rows) species.add(row.id)
    for (const row of summary.solids) species.add(row.id)
    for (const row of summary.gas) species.add(row.id)
  }
  return { count: vessels.length, names: vessels.map((vessel) => vessel.name), liquidMl, speciesCount: species.size, totalMmol }
}

/** Clamp batch-move targets inside the bench area (world units: x -300..300, y 10..160). */
export function nudgeTargets(
  vessels: Pick<WorldVessel, 'id' | 'x' | 'y'>[],
  dx: number,
  dy: number,
): { id: number; x: number; y: number }[] {
  return vessels.map((vessel) => ({
    id: vessel.id,
    x: Math.round(clampNumber(vessel.x + dx, -300, 300)),
    y: Math.round(clampNumber(vessel.y + dy, 10, 160)),
  }))
}

export const BATCH_NUDGE_STEP = 20

/** Default volume suggestion for the transfer dialog: half of the transferable liquid, capped at 50 mL. */
export function defaultTransferVolume(from: WorldVessel | null | undefined, to?: WorldVessel | null): number {
  if (!from) return 10
  const available = (from.chem.aqueous?.volumeMl ?? 0) > 1e-9 ? from.chem.aqueous!.volumeMl : from.chem.organic?.volumeMl ?? 0
  const free = to ? Math.max(0, to.capMl - liquidVolume(to)) : available
  const max = Math.max(0, Math.min(available, free))
  if (max <= 0) return 0
  const half = Math.round((max / 2) * 10) / 10
  return Math.min(50, half)
}

/** Text for the empty inspector log / hint strip. */
export function emptyInspectorHint(vesselCount: number): string {
  return vesselCount > 0
    ? '在实验台点选一个容器查看相态、传感器读数与操作；按住 Shift 多选可批量删除或移动。'
    : '实验台还没有器材。请从左侧器材库点击烧杯、试管等器材开始实验。'
}
