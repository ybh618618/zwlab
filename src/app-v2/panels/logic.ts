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
  organicDensityOf,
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
 * Pure logic for the v2 NB-style supply shelf, inspector panel and add-species / transfer dialogs.
 * Everything here is deterministic and DOM-free so it can be unit-tested without jsdom.
 */

export const WATER_ML_PER_MMOL = 0.018
/** Room-temperature gas molar volume used for mL <-> mmol (25 °C, 101.325 kPa). */
export const GAS_ML_PER_MMOL = 24.45
export const CRACK_PRESSURE_KPA = 260

// ---------------------------------------------------------------------------
// Formula formatting & reagent container silhouettes
// ---------------------------------------------------------------------------

const SUBSCRIPT_DIGITS: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
}

/** Convert ASCII stoichiometric digits in a chemical formula into Unicode subscripts (e.g. H2SO4 -> H₂SO₄). */
export function formatFormula(formula: string): string {
  if (!formula) return ''
  // Leave stoichiometric digits after dot hydrates intact (e.g. CuSO4·5H2O -> CuSO₄·5H₂O)
  return formula.replace(/([A-Za-z)\]])(\d+)/g, (_, prefix: string, digits: string) => {
    const sub = digits.replace(/\d/g, (d) => SUBSCRIPT_DIGITS[d] ?? d)
    return `${prefix}${sub}`
  })
}

export type BottleKind = 'amber' | 'narrow' | 'wide' | 'gas'

const LIGHT_SENSITIVE_IDS = new Set([
  'AgNO3',
  'HNO3:conc',
  'H2O2',
  'Br2',
  'Br2:aq',
  'Br2:CCl4',
  'I2',
  'I2:aq',
  'I2:CCl4',
  'KMnO4',
  'KMnO4:s',
  'HClO',
  'AgCl',
  'AgBr',
  'AgI',
  'NO2',
])

export function isLightSensitiveSpecies(spec: Pick<CoreSpeciesSpec, 'id' | 'lightSensitive'>): boolean {
  return spec.lightSensitive === true || LIGHT_SENSITIVE_IDS.has(spec.id)
}

export function bottleKindOf(spec: Pick<CoreSpeciesSpec, 'id' | 'phase' | 'lightSensitive'>): BottleKind {
  if (spec.phase === 'g') return 'gas'
  if (spec.phase === 's') return 'wide'
  if (isLightSensitiveSpecies(spec)) return 'amber'
  return 'narrow'
}

// ---------------------------------------------------------------------------
// Apparatus (full catalog + NB-style vertical category rail)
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

/** All apparatus in a stable, category-grouped order. */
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

export type NbApparatusCategoryId =
  | 'common'
  | 'container'
  | 'heating-support'
  | 'measuring'
  | 'separation'
  | 'gas-connection'
  | 'transfer-testing'
  | 'electro'

export const NB_COMMON_APPARATUS_KEYS = [
  'beaker',
  'tube',
  'flask',
  'lamp',
  'stand',
  'cylinder',
  'dropper',
  'rod',
  'jar',
  'water',
  'funnel',
  'balance',
  'buret',
  'sep',
] as const

export const NB_ELECTRO_APPARATUS_KEYS = ['electro', 'ammeter', 'voltmeter', 'saltBridge'] as const

const ELECTRO_KEY_SET = new Set<string>(NB_ELECTRO_APPARATUS_KEYS)

function matchesNbApparatusCategory(key: string, spec: ApparatusSpec, category: NbApparatusCategoryId): boolean {
  switch (category) {
    case 'common':
      return (NB_COMMON_APPARATUS_KEYS as readonly string[]).includes(key)
    case 'container':
      return spec.category === 'container'
    case 'heating-support':
      return spec.category === 'heating' || spec.category === 'support'
    case 'measuring':
      return spec.category === 'measuring'
    case 'separation':
      return spec.category === 'separation'
    case 'gas-connection':
      return spec.category === 'gas' || spec.category === 'connection'
    case 'transfer-testing':
      return spec.category === 'transfer' || spec.category === 'testing' || spec.category === 'auxiliary'
    case 'electro':
      return ELECTRO_KEY_SET.has(key)
  }
}

export const NB_APPARATUS_CATEGORIES: { id: NbApparatusCategoryId; label: string; count: number }[] = (
  [
    ['common', '常用'],
    ['container', '容器'],
    ['heating-support', '加热固定'],
    ['measuring', '计量'],
    ['separation', '分离'],
    ['gas-connection', '气体'],
    ['transfer-testing', '检验'],
    ['electro', '电化学'],
  ] as const
).map(([id, label]) => ({
  id,
  label,
  count: Object.entries(APPARATUS_SPECS).filter(([key, spec]) => matchesNbApparatusCategory(key, spec, id)).length,
}))

/** Filter apparatus for the NB-style vertical category rail (search searches across the whole catalog). */
export function filterNbApparatus(query: string, category: NbApparatusCategoryId = 'common'): ApparatusEntry[] {
  const q = query.trim().toLowerCase()
  const list = apparatusEntries()
  if (q) {
    return list.filter(({ key, spec }) => {
      const haystack = [spec.name, spec.help ?? '', key, APPARATUS_CATEGORY_LABELS[spec.category] ?? ''].join(' ').toLowerCase()
      return haystack.includes(q)
    })
  }
  if (category === 'common') {
    const out: ApparatusEntry[] = []
    for (const key of NB_COMMON_APPARATUS_KEYS) {
      const spec = APPARATUS_SPECS[key]
      if (spec) out.push({ key, spec })
    }
    return out
  }
  if (category === 'electro') {
    const out: ApparatusEntry[] = []
    for (const key of NB_ELECTRO_APPARATUS_KEYS) {
      const spec = APPARATUS_SPECS[key]
      if (spec) out.push({ key, spec })
    }
    return out
  }
  return list.filter(({ key, spec }) => matchesNbApparatusCategory(key, spec, category))
}

// ---------------------------------------------------------------------------
// Species filters & NB-style reagent categories
// ---------------------------------------------------------------------------

export type SpeciesPhaseFilter = 'all' | 'organic' | 'aq' | 'l' | 's' | 'g' | 'org'
export type NbPhasePill = 'all' | 'liq' | 's' | 'g'

export const PHASE_LABELS: Record<Phase, string> = {
  aq: '水溶液',
  l: '液体',
  org: '有机相',
  s: '固体',
  g: '气体',
}

export const NB_PHASE_PILLS: { id: NbPhasePill; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'liq', label: '液' },
  { id: 's', label: '固' },
  { id: 'g', label: '气' },
]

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

export type NbReagentCategoryId =
  | 'common'
  | '单质'
  | '氧化物'
  | '酸'
  | '碱'
  | '盐'
  | '有机物'
  | 'indicators'

export const NB_COMMON_REAGENT_IDS = [
  'H2O',
  'HCl',
  'H2SO4',
  'H2SO4:conc',
  'HNO3',
  'HNO3:conc',
  'NaOH',
  'Ca(OH)2',
  'NH3·H2O',
  'NaCl:s',
  'Na2CO3',
  'NaHCO3',
  'CaCO3',
  'CuSO4',
  'AgNO3',
  'FeCl3',
  'KMnO4:s',
  'KClO3:s',
  'MnO2',
  'Na',
  'Fe',
  'Cu',
  'Zn',
  'Mg',
  'Al',
  'C2H5OH',
  'CH3COOH',
  'CH3CHO',
  'I2:aq',
  'CCl4',
  'H2O2',
  'KMnO4',
  'BaCl2',
  'KSCN',
  'Br2:aq',
  'NaCl',
  'CH3COONa',
  'NH4Cl',
] as const

export const NB_TESTING_REAGENT_IDS = [
  'KI',
  'KSCN',
  'NH4SCN',
  'starch',
  'Ag(NH3)2OH',
  'Br2:aq',
  'Br2:CCl4',
  'I2:aq',
  'I2:CCl4',
  'Ca(OH)2',
  'KMnO4',
  'FeCl3',
  'BaCl2',
  'AgNO3',
  'CuSO4',
  'Pb(NO3)2',
  'Na2S',
  'H2O2',
] as const

function matchesNbPhasePill(spec: CoreSpeciesSpec, pill: NbPhasePill): boolean {
  if (pill === 'all') return true
  if (pill === 'liq') return spec.phase === 'aq' || spec.phase === 'l' || spec.phase === 'org'
  return spec.phase === pill
}

function speciesByOrderedIds(ids: readonly string[]): CoreSpeciesSpec[] {
  const seen = new Set<string>()
  const out: CoreSpeciesSpec[] = []
  for (const id of ids) {
    if (seen.has(id)) continue
    const spec = getSpecies(id)
    if (!spec) continue
    seen.add(id)
    out.push(spec)
  }
  return out
}

export const NB_REAGENT_CATEGORIES: { id: NbReagentCategoryId; label: string }[] = [
  { id: 'common', label: '常用' },
  { id: '单质', label: '单质' },
  { id: '氧化物', label: '氧化物' },
  { id: '酸', label: '酸' },
  { id: '碱', label: '碱' },
  { id: '盐', label: '盐' },
  { id: '有机物', label: '有机物' },
  { id: 'indicators', label: '指示剂' },
]

/** Filter reagents for the NB-style vertical category rail + compact phase pill row. */
export function filterNbSpecies(
  query: string,
  category: NbReagentCategoryId = 'common',
  phasePill: NbPhasePill = 'all',
): CoreSpeciesSpec[] {
  const q = query.trim()
  let list: CoreSpeciesSpec[]
  if (q) {
    list = searchSpecies(q)
  } else if (category === 'common') {
    list = speciesByOrderedIds(NB_COMMON_REAGENT_IDS)
  } else if (category === 'indicators') {
    list = speciesByOrderedIds(NB_TESTING_REAGENT_IDS)
  } else if (category === '有机物') {
    list = [...ORGANIC_SPECIES]
  } else {
    list = searchSpecies('', { group: category })
  }
  return list.filter((spec) => matchesNbPhasePill(spec, phasePill))
}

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
  /** Phase chip: all / organic / aq / l / s / g / org. */
  phase?: SpeciesPhaseFilter
  /** Group/类别 chip: 常用 / 有机物 / 单质 / 酸 / 碱 / 盐 / ... or 'all'. */
  group?: string
  /** Ion chip, e.g. 'Na+' or 'SO4^2-'; 'all' or empty disables. */
  ion?: string
}

/**
 * Filter reagents for the supply shelf. Text search always goes through searchSpecies
 * (Chinese name / alias / pinyin / initials / chemical formula / ion) across the full catalog.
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
 *  - solid: options.grams (runtime converts g -> mmol with molarMassOf)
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
  return { ok, mode, speciesId: form.speciesId, speciesName: meta.name, formula: meta.formula, errors, warnings, mmol, grams, volumeMl, concentrationM, options: ok ? options : {}, preview, limits }
}

// ---------------------------------------------------------------------------
// Pour / transfer planning (liquids AND dry solids)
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
  /** Moves aqueous liquid first, then organic, or dry solids when no liquid is present. */
  phase: 'aqueous' | 'organic' | 'solid' | 'none'
  phaseLabel: string
  availableMl: number
  freeMl: number
  maxMl: number
  volumeMl: number
  /** True when transferring dry solids (grams/mmol). */
  isSolid?: boolean
  availableG?: number
  availableMmol?: number
  solidGrams?: number
  solidMmol?: number
  /** Value passed as volumeMl into pourCommand (for solids, maps 1..10 -> 10%..100%). */
  commandVolumeMl?: number
}

export function transferableSolidTotals(vessel: Pick<WorldVessel, 'chem'>): { mmol: number; grams: number } {
  let mmol = 0
  let grams = 0
  for (const solid of vessel.chem.solids) {
    if (solid.coatingOn || !(solid.mmol > 1e-6)) continue
    mmol += solid.mmol
    grams += speciesMassG(solid.speciesId, solid.mmol)
  }
  return { mmol, grams }
}

/** Plan a liquid volume OR dry solid mass transfer between two vessels. */
export function planPour(
  from: WorldVessel | null | undefined,
  to: WorldVessel | null | undefined,
  amount: number,
  mode: PourMode = 'pour',
): PourPlan {
  const errors: string[] = []
  const warnings: string[] = []
  let phase: PourPlan['phase'] = 'none'
  let availableMl = 0
  let freeMl = 0
  let isSolid = false
  let availableG = 0
  let availableMmol = 0
  let solidGrams = 0
  let solidMmol = 0
  let commandVolumeMl = Number.isFinite(amount) && amount > 0 ? amount : 0

  if (!from) errors.push('请选择源容器')
  if (!to) errors.push('请选择目标容器')
  if (from && to && from.id === to.id) errors.push('源容器与目标容器不能是同一个容器')
  if (from) {
    if (isCracked(from)) errors.push(`${from.name} 已破损，无法倾倒`)
    if (from.key === 'long') errors.push('长颈漏斗仅用于加液，不能作为倾倒源')
    const hasAq = (from.chem.aqueous?.volumeMl ?? 0) > 1e-9
    const hasOrg = (from.chem.organic?.volumeMl ?? 0) > 1e-9
    if (hasAq) {
      phase = 'aqueous'
      availableMl = from.chem.aqueous!.volumeMl
    } else if (hasOrg) {
      phase = 'organic'
      availableMl = from.chem.organic!.volumeMl
    } else {
      const solidTotals = transferableSolidTotals(from)
      if (solidTotals.mmol > 1e-6) {
        phase = 'solid'
        isSolid = true
        availableG = Math.max(0, solidTotals.grams)
        availableMmol = Math.max(0, solidTotals.mmol)
        availableMl = availableG
      } else {
        errors.push(`${from.name} 中没有可倾倒的液体或固体`)
      }
    }
  }
  if (to) {
    if (isCracked(to)) errors.push(`${to.name} 已破损，无法接收`)
    if (to.key === 'long') {
      freeMl = Number.POSITIVE_INFINITY
      warnings.push('目标为长颈漏斗：液体将导入其连接的反应容器，需已形成液封')
    } else if (isSolid) {
      freeMl = Number.POSITIVE_INFINITY
    } else {
      freeMl = Math.max(0, to.capMl - liquidVolume(to))
    }
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    errors.push(isSolid ? '质量必须大于 0 g' : '体积必须大于 0 mL')
  }
  if (isSolid) {
    if (from && availableG > 0 && Number.isFinite(amount) && amount > availableG + 1e-6) {
      errors.push(`源容器可转移固体仅 ${trimNumber(availableG, 3)} g`)
    }
    if (from && availableG > 0 && Number.isFinite(amount) && amount > 0) {
      const fraction = clampNumber(amount / availableG, 0.1, 1)
      commandVolumeMl = Math.round(fraction * 10 * 100) / 100
      solidGrams = availableG * fraction
      solidMmol = availableMmol * fraction
      if (Math.abs(solidGrams - amount) > Math.max(0.05, availableG * 0.02)) {
        warnings.push(`按比例最少每次移出约 10%（实际约 ${trimNumber(solidGrams, 3)} g / ${trimNumber(solidMmol, 2)} mmol）`)
      }
    }
  } else {
    if (from && availableMl > 0 && Number.isFinite(amount) && amount > availableMl + 1e-6) {
      errors.push(`源容器可倾倒液体仅 ${formatVolume(availableMl)}`)
    }
    if (to && Number.isFinite(freeMl) && Number.isFinite(amount) && amount > freeMl + 1e-6) {
      errors.push(`目标容器剩余容量仅 ${formatVolume(freeMl)}`)
    }
  }
  if (from && to && from.chem.aqueous && from.chem.organic && (from.chem.aqueous.volumeMl ?? 0) > 1e-9 && (from.chem.organic.volumeMl ?? 0) > 1e-9) {
    let orgDensity = from.chem.organic.density
    if (!Number.isFinite(orgDensity) || orgDensity <= 0) {
      const primaryOrg = Object.entries(from.chem.organic.species).sort((a, b) => b[1] - a[1])[0]?.[0]
      orgDensity = primaryOrg ? organicDensityOf(primaryOrg) : 0.9
    }
    const aqDensity = Number.isFinite(from.chem.aqueous.density) && from.chem.aqueous.density > 0 ? from.chem.aqueous.density : 1
    const orderNote = orgDensity > aqDensity ? '当前有机相密度较大位于下层' : '当前水相位于下层'
    warnings.push(`源容器同时含水和有机相（${orderNote}）：倾倒默认移出水相，精准分层请使用检查器的分液放液按钮`)
  }
  const maxMl = isSolid
    ? availableG
    : Number.isFinite(freeMl)
      ? Math.max(0, Math.min(availableMl, freeMl))
      : availableMl
  const phaseLabel = phase === 'aqueous' ? '水相' : phase === 'organic' ? '有机相' : phase === 'solid' ? '固体' : '无液体'
  const volume = Number.isFinite(amount) && amount > 0 ? amount : 0
  return {
    ok: errors.length === 0,
    mode,
    errors,
    warnings,
    phase,
    phaseLabel,
    availableMl,
    freeMl,
    maxMl,
    volumeMl: volume,
    ...(isSolid ? { isSolid: true, availableG, availableMmol, solidGrams, solidMmol, commandVolumeMl } : {}),
  }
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

/** Default amount suggestion for the transfer dialog (mL for liquids, g for solid-only vessels). */
export function defaultTransferVolume(from: WorldVessel | null | undefined, to?: WorldVessel | null): number {
  if (!from) return 10
  const hasAq = (from.chem.aqueous?.volumeMl ?? 0) > 1e-9
  const hasOrg = (from.chem.organic?.volumeMl ?? 0) > 1e-9
  if (hasAq || hasOrg) {
    const available = hasAq ? from.chem.aqueous!.volumeMl : from.chem.organic!.volumeMl
    const free = to ? Math.max(0, to.capMl - liquidVolume(to)) : available
    const max = Math.max(0, Math.min(available, free))
    if (max <= 0) return 0
    const half = Math.round((max / 2) * 10) / 10
    return Math.min(50, half)
  }
  const solids = transferableSolidTotals(from)
  if (solids.grams > 0) {
    return Math.round((solids.grams / 2) * 100) / 100
  }
  return 0
}

/** Text for the empty inspector log / hint strip. */
export function emptyInspectorHint(vesselCount: number): string {
  return vesselCount > 0
    ? '在实验台点选一个容器查看相态、传感器读数与操作；按住 Shift 多选可批量删除或移动。'
    : '实验台还没有器材。请从器材栏点击或拖入烧杯、试管等器材开始实验。'
}

// ---------------------------------------------------------------------------
// NB quick-assembly apparatus kits (convenient multi-apparatus bench setups)
// ---------------------------------------------------------------------------

export type NbQuickKitId = 'titration' | 'heating' | 'gas-gen' | 'extraction' | 'filtration'
export type NbQuickKitCategory = 'all' | 'titration' | 'heating' | 'gas' | 'separation'

export interface NbQuickKit {
  id: NbQuickKitId
  name: string
  category: Exclude<NbQuickKitCategory, 'all'>
  items: string
  detail: string
  vesselCount: number
}

export const NB_KIT_CATEGORIES: { id: NbQuickKitCategory; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'titration', label: '滴定' },
  { id: 'heating', label: '加热' },
  { id: 'gas', label: '制气' },
  { id: 'separation', label: '分离' },
]

export const NB_QUICK_KITS: NbQuickKit[] = [
  {
    id: 'titration',
    name: '酸碱滴定套组',
    category: 'titration',
    items: '铁架台 + 滴定管夹 + 酸式滴定管 + 锥形瓶',
    detail: '预装 50 mL 0.1M HCl、25 mL 0.1M NaOH、酚酞与 pH 探头',
    vesselCount: 4,
  },
  {
    id: 'heating',
    name: '酒精灯加热套组',
    category: 'heating',
    items: '酒精灯 + 三脚架 + 陶土网 + 烧杯',
    detail: '垂直对准叠放固定，预装 80 mL 蒸馏水即可点火加热',
    vesselCount: 4,
  },
  {
    id: 'gas-gen',
    name: '固液制气套组',
    category: 'gas',
    items: '启普发生器 + 集气瓶 + 导气管',
    detail: '标准气密导气连接，加入块状固体与稀酸即可制气收集',
    vesselCount: 2,
  },
  {
    id: 'extraction',
    name: '萃取分液套组',
    category: 'separation',
    items: '铁架台 + 铁圈 + 分液漏斗 + 烧杯',
    detail: '预装 30 mL 碘水与 15 mL CCl₄，可直接振荡萃取分液',
    vesselCount: 4,
  },
  {
    id: 'filtration',
    name: '过滤分离套组',
    category: 'separation',
    items: '铁架台 + 铁圈 + 漏斗 + 滤纸 + 玻璃棒 + 烧杯',
    detail: '符合“一贴二低三靠”几何对齐，放入混浊液即可过滤',
    vesselCount: 6,
  },
]

export function filterNbKits(query: string, category: NbQuickKitCategory = 'all'): NbQuickKit[] {
  const q = query.trim().toLowerCase()
  return NB_QUICK_KITS.filter((kit) => {
    if (!q && category !== 'all' && kit.category !== category) return false
    if (!q) return true
    return `${kit.name} ${kit.items} ${kit.detail}`.toLowerCase().includes(q)
  })
}

export interface QuickKitEdgeInput {
  id?: string
  kind: 'mount' | 'liquid-drop' | 'gas-tube'
  from: { vesselId: number; portId: string }
  to: { vesselId: number; portId: string }
  sealed: boolean
}

export interface QuickKitApi {
  addVessel: (key: string, x?: number, y?: number) => number | null
  connect: (edge: QuickKitEdgeInput) => boolean
  addSpecies: (vesselId: number, speciesId: string, opts?: AddSpeciesOptions) => boolean
  addIndicator: (vesselId: number, indicator: string, mmol?: number) => boolean
  dispatch: (command: { type: 'set-sensor'; vesselId: number; kind: string; active: boolean }, opts?: { select?: number; silent?: boolean }) => boolean
}

export interface QuickKitResult {
  ok: boolean
  kit: NbQuickKit
  vesselIds: number[]
  connected: number
}

/**
 * Place one of the 5 NB quick-assembly apparatus kits cleanly on the bench.
 * All coordinates are centered around `origin` and snapped using core-sim port IDs.
 */
export function placeQuickKit(
  kitId: NbQuickKitId,
  api: QuickKitApi,
  origin: { x: number; y: number } = { x: 0, y: 196 },
): QuickKitResult | null {
  const kit = NB_QUICK_KITS.find((entry) => entry.id === kitId)
  if (!kit) return null

  const cx = Math.round(clampNumber(origin.x, -260, 260))
  const by = Math.round(clampNumber(origin.y, 140, 240))
  const vesselIds: number[] = []
  let connected = 0

  const place = (key: string, x: number, y: number): number | null => {
    const id = api.addVessel(key, Math.round(x), Math.round(y))
    if (id !== null) vesselIds.push(id)
    return id
  }

  const link = (
    kind: QuickKitEdgeInput['kind'],
    fromId: number | null,
    fromPort: string,
    toId: number | null,
    toPort: string,
  ) => {
    if (fromId === null || toId === null) return
    if (
      api.connect({
        kind,
        from: { vesselId: fromId, portId: fromPort },
        to: { vesselId: toId, portId: toPort },
        sealed: false,
      })
    ) {
      connected += 1
    }
  }

  switch (kitId) {
    case 'titration': {
      const stand = place('stand', cx - 34, by)
      const clamp = place('buretClamp', cx - 10, by - 118)
      const buret = place('buret', cx + 22, by - 96)
      const flask = place('flask', cx + 22, by)

      link('mount', stand, 'rod', clamp, 'grip')
      link('mount', clamp, 'arm', buret, 'mouth')
      link('liquid-drop', buret, 'tip', flask, 'mouth')

      if (buret !== null) {
        api.addSpecies(buret, 'HCl', { volumeMl: 50, concentrationM: 0.1 })
      }
      if (flask !== null) {
        api.addSpecies(flask, 'NaOH', { volumeMl: 25, concentrationM: 0.1 })
        api.addIndicator(flask, 'phenol', 1)
        api.dispatch({ type: 'set-sensor', vesselId: flask, kind: 'ph', active: true }, { select: flask })
      }
      break
    }

    case 'heating': {
      const tripod = place('tripod', cx, by - 10)
      const lamp = place('lamp', cx, by + 6)
      const mesh = place('mesh', cx, by - 66)
      const beaker = place('beaker', cx, by - 78)

      link('mount', lamp, 'top', tripod, 'top')
      link('mount', mesh, 'top', tripod, 'top')
      link('mount', beaker, 'mouth', mesh, 'top')

      if (beaker !== null) {
        api.addSpecies(beaker, 'H2O', { volumeMl: 80 })
      }
      break
    }

    case 'gas-gen': {
      const kipp = place('kipp', cx - 78, by)
      const jar = place('jar', cx + 82, by)

      link('gas-tube', kipp, 'sidearm', jar, 'mouth')
      break
    }

    case 'extraction': {
      const stand = place('stand', cx - 34, by)
      const ring = place('ring', cx - 4, by - 104)
      const sep = place('sep', cx + 20, by - 94)
      const beaker = place('beaker', cx + 20, by)

      link('mount', stand, 'rod', ring, 'base')
      link('mount', ring, 'rod', sep, 'mouth')
      link('liquid-drop', sep, 'stem', beaker, 'mouth')

      if (sep !== null) {
        api.addSpecies(sep, 'I2:aq', { volumeMl: 30, concentrationM: defaultConcentrationOf('I2:aq') })
        api.addSpecies(sep, 'CCl4', { volumeMl: 15, concentrationM: defaultConcentrationOf('CCl4') })
      }
      break
    }

    case 'filtration': {
      const stand = place('stand', cx - 36, by)
      const ring = place('ring', cx - 4, by - 94)
      const funnel = place('funnel', cx + 20, by - 84)
      const paper = place('paper', cx + 20, by - 118)
      place('rod', cx + 52, by - 134)
      const beaker = place('beaker', cx + 20, by)

      link('mount', stand, 'rod', ring, 'base')
      link('mount', ring, 'rod', funnel, 'stem')
      link('mount', paper, 'center', funnel, 'mouth')
      link('mount', funnel, 'stem', beaker, 'mouth')
      break
    }
  }

  return { ok: vesselIds.length === kit.vesselCount, kit, vesselIds, connected }
}

