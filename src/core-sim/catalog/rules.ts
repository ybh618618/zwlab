import type { Phase, ReactionCategory, ReactionRuleV2 } from '../types'
import { LEGACY_RULES } from './legacySnapshot'
import { SPECIES, formatChemicalFormula } from './species'
import { parseFormulaUnits } from './elements'
import { FLAME_COLORS } from './ions'

const ACID_IDS = new Set([
  'HCl', 'H2SO4', 'HNO3', 'HBr', 'H3PO4', 'H2CO3', 'H2SO3', 'H2S:aq', 'H2S', 'HClO', 'H2SiO3:aq',
  'HCl:conc', 'HNO3:conc', 'H2SO4:conc', 'CH3COOH', 'HCOOH', 'C6H5COOH', 'H2SiO3',
])
const BASE_IDS = new Set([
  'NaOH', 'KOH', 'Ca(OH)2', 'Ba(OH)2', 'NH3·H2O', 'LiOH', 'NaOH:s', 'Ca(OH)2:s', 'C6H5OH',
])

function lhsHas(r: { lhs: Record<string, number> }, set: Set<string>): boolean {
  return Object.keys(r.lhs).some((id) => set.has(id))
}

function mapLegacyCategory(r: (typeof LEGACY_RULES)[number]): ReactionCategory {
  const hasAq = [...Object.keys(r.lhs), ...Object.keys(r.rhs)].some((id) => SPECIES[id]?.phase === 'aq')
  const solidProduct = Object.keys(r.rhs).some((id) => SPECIES[id]?.phase === 's')
  if (r.type === '分解') return r.trigger === '通电' || r.effects.electrodes ? 'electrolysis' : 'decomposition'
  if (r.type === '化合') {
    if (r.trigger === '点燃') return 'combustion'
    if (hasAq && (lhsHas(r, ACID_IDS) || lhsHas(r, BASE_IDS))) return 'neutralization'
    return 'redox'
  }
  if (r.type === '置换') return 'redox'
  if (r.type === '氧化还原') {
    if (r.trigger === '通电' || r.effects.electrodes) return 'electrolysis'
    if (r.trigger === '点燃') return 'combustion'
    return 'redox'
  }
  if (r.type === '络合') return 'complex'
  if (r.type === '复分解') {
    if (lhsHas(r, ACID_IDS) && lhsHas(r, BASE_IDS)) return 'neutralization'
    if (solidProduct && !Object.keys(r.lhs).some((id) => SPECIES[id]?.phase === 's')) return 'precipitation'
    return 'precipitation'
  }
  if (lhsHas(r, ACID_IDS) && lhsHas(r, BASE_IDS)) return 'neutralization'
  if (solidProduct) return 'precipitation'
  return 'redox'
}

function estimateDeltaH(r: (typeof LEGACY_RULES)[number], category: ReactionCategory): number {
  const lhsKey = Object.keys(r.lhs).sort().join('+')
  const rhsKey = Object.keys(r.rhs).sort().join('+')
  const key = lhsKey + '=>' + rhsKey
  const overrides: Record<string, number> = {
    'CaO+H2O=>Ca(OH)2': -65,
    'CaCO3=>CaO+CO2': 178,
    'H2O2=>H2O+O2': -196,
    'H2O:g+Fe=>Fe3O4+H2': -150,
    'CuO+H2=>Cu+H2O': -86,
    'CO+CuO=>CO2+Cu': -43,
    'H2+O2=>H2O': -484,
    'C+O2=>CO2': -394,
    'CH4+O2=>CO2+H2O': -890,
    'C2H5OH+O2=>CO2+H2O': -1367,
    'CuSO4+Fe=>Cu+FeSO4': -150,
    'Ca(OH)2:s+NH4Cl:s=>CaCl2+H2O+NH3': 60,
    'NaHCO3:s=>Na2CO3:s+CO2+H2O': 129,
    'Cu(OH)2=>CuO+H2O': 40,
    'Fe(OH)3=>Fe2O3+H2O': 100,
    'Al(OH)3=>Al2O3+H2O': 180,
    'HCl+NaOH=>H2O+NaCl': -57,
    'H2+N2=>NH3': -92,
    'O2+SO2=>SO3': -198,
    'NH3+O2=>H2O+NO': -905,
    'NO+O2=>NO2': -114,
    'H2O2+H2SO4+KMnO4=>H2O+K2SO4+MnSO4+O2': -500,
    'Cu+HNO3=>Cu(NO3)2+H2O+NO': -250,
    'Cu+HNO3:conc=>Cu(NO3)2+H2O+NO2': -350,
    'Cu+H2SO4:conc=>CuSO4+H2O+SO2': -200,
  }
  if (overrides[key] !== undefined) return overrides[key]
  if (category === 'combustion') return -500
  if (category === 'neutralization') return -57
  if (category === 'precipitation') return -15
  if (category === 'complex') return -25
  if (category === 'electrolysis') return 250
  if (category === 'decomposition') return 150
  if (category === 'redox') return -120
  return -30
}

function baseRateFor(r: (typeof LEGACY_RULES)[number], category: ReactionCategory): number {
  const lhsKey = Object.keys(r.lhs).sort().join('+')
  if (lhsKey === 'CuSO4+Fe') return 4
  if (lhsKey === 'H2O2' && r.cat === 'MnO2') return 5
  let rate: number
  switch (category) {
    case 'precipitation': rate = 80; break
    case 'neutralization': rate = 60; break
    case 'complex': rate = 25; break
    case 'redox': rate = 8; break
    case 'combustion': rate = 6; break
    case 'decomposition': rate = 0.8; break
    case 'electrolysis': rate = 1; break
    default: rate = 2
  }
  if (r.trigger === '加热') rate *= 0.5
  else if (r.trigger === '高温') rate *= 0.3
  else if (r.trigger === '光照') rate = 1
  else if (r.trigger === '工业条件') rate *= 0.2
  return rate
}

function activationFor(trigger: string): number {
  switch (trigger) {
    case '加热': return 1.8
    case '高温': return 2.5
    case '点燃': return 1.5
    case '通电': return 0.6
    case '光照': return 1.0
    case '工业条件': return 2.2
    default: return 0.8
  }
}

function mediumForLegacy(r: (typeof LEGACY_RULES)[number]): Phase | 'any' {
  const ids = [...Object.keys(r.lhs), ...Object.keys(r.rhs)]
  if (ids.some((id) => SPECIES[id]?.phase === 'org')) return 'org'
  if (ids.some((id) => SPECIES[id]?.phase === 'aq')) return 'aq'
  return 'any'
}

function flameForLegacy(r: (typeof LEGACY_RULES)[number]): string | undefined {
  if (r.effects.presentation?.flame) return r.effects.presentation.flame
  if (r.trigger !== '点燃') return undefined
  for (const id of Object.keys(r.lhs)) {
    const base = id.split(':')[0]
    if (FLAME_COLORS[base]) return FLAME_COLORS[base]
  }
  return undefined
}

function slugKey(id: string): string {
  return id.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
}

function equationText(lhs: Record<string, number>, rhs: Record<string, number>): string {
  const side = (s: Record<string, number>) =>
    Object.entries(s)
      .map(([id, n]) => (n === 1 ? '' : String(n)) + (SPECIES[id]?.formula ?? formatChemicalFormula(id)))
      .join(' + ')
  return side(lhs) + ' → ' + side(rhs)
}

const usedIds = new Set<string>()
function uniqueId(id: string): string {
  let candidate = id
  let n = 2
  while (usedIds.has(candidate)) candidate = id + '_' + n++
  usedIds.add(candidate)
  return candidate
}

function convertLegacyRule(r: (typeof LEGACY_RULES)[number]): ReactionRuleV2 {
  const category = mapLegacyCategory(r)
  const lhsKeys = Object.keys(r.lhs).sort().map(slugKey).join('+')
  const rhsKeys = Object.keys(r.rhs).sort().map(slugKey).join('+')
  const id = uniqueId('legacy.' + category + '.' + lhsKeys + '=>' + rhsKeys)
  const hints: NonNullable<ReactionRuleV2['observationHints']> = {}
  if (r.effects.coating || r.effects.solidChange) hints.coating = true
  const flame = flameForLegacy(r)
  if (flame) hints.flameColor = flame
  if (r.ignition?.singleGas) hints.explosionRisk = 'gas-flash'
  else if (r.observation === 'thermal-surge') hints.explosionRisk = 'thermal-runaway'
  else if (r.observation === 'surface-splash') hints.explosionRisk = 'surface-burst'
  const hasConcAcid = ['HCl:conc', 'HNO3:conc', 'H2SO4:conc'].some((id) => id in r.lhs)
  const trigger = r.trigger
  const requiresElectrolysis = trigger === '通电' || (trigger === '工业条件' && r.effects.electrodes)
  let minTempC = trigger === '加热' ? 60 : trigger === '高温' ? 250 : trigger === '工业条件' ? 300 : undefined
  let medium = mediumForLegacy(r)
  // Calibrate realistic reaction temperatures for classic high-temp decompositions and hot conc. acid oxidation.
  if (Object.keys(r.lhs).length === 1 && 'KMnO4:s' in r.lhs) minTempC = Math.max(minTempC ?? 0, 220)
  if (Object.keys(r.lhs).length === 1 && 'KClO3:s' in r.lhs) minTempC = Math.max(minTempC ?? 0, r.cat === 'MnO2' ? 180 : 350)
  if (Object.keys(r.lhs).length === 1 && 'CaCO3' in r.lhs) minTempC = Math.max(minTempC ?? 0, 850)
  if (Object.keys(r.lhs).length === 1 && 'HgO' in r.lhs) minTempC = Math.max(minTempC ?? 0, 400)
  if (Object.keys(r.lhs).length === 1 && 'NH4Cl:s' in r.lhs) minTempC = Math.max(minTempC ?? 0, 300)
  if (('Cu' in r.lhs || 'Cu:powder' in r.lhs) && 'H2SO4:conc' in r.lhs) minTempC = Math.max(minTempC ?? 0, 120)
  // Dry halogenation/combustion of metals in chlorine gas proceeds without water.
  if (('Cu' in r.lhs || 'Cu:powder' in r.lhs || 'Na' in r.lhs) && 'Cl2' in r.lhs) medium = 'any'
  const rule: ReactionRuleV2 = {
    id,
    category,
    lhs: { ...r.lhs },
    rhs: { ...r.rhs },
    ...(r.cat ? { catalyst: [r.cat] } : {}),
    ...(minTempC !== undefined ? { minTempC } : {}),
    ...(trigger === '点燃' ? { requiresIgnition: true } : {}),
    ...(trigger === '光照' ? { requiresLight: true } : {}),
    ...(requiresElectrolysis ? { requiresElectrolysis: true } : {}),
    ...(hasConcAcid ? { minAcidConcM: 6 } : {}),
    baseRate: baseRateFor(r, category),
    activationFactor: activationFor(trigger),
    deltaH_kJPerMol: estimateDeltaH(r, category),
    ...(Object.keys(hints).length ? { observationHints: hints } : {}),
    medium,
    equation: r.eq,
  }
  return rule
}

const legacy = LEGACY_RULES.map(convertLegacyRule)

/** Legacy numeric rule index -> stable semantic V2 rule id. */
export const LEGACY_RULE_INDEX_TO_KEY: string[] = []
for (const r of legacy) if (r.id.startsWith('legacy.')) LEGACY_RULE_INDEX_TO_KEY.push(r.id)

export const LEGACY_RULE_KEY_TO_INDEX: Record<string, number> = Object.fromEntries(
  LEGACY_RULE_INDEX_TO_KEY.map((id, i) => [id, i]),
)

export function legacyRuleKey(index: number): string | undefined {
  return LEGACY_RULE_INDEX_TO_KEY[index]
}

function organic(
  id: string,
  lhs: Record<string, number>,
  rhs: Record<string, number>,
  extra: Partial<ReactionRuleV2> & { deltaH_kJPerMol: number },
): ReactionRuleV2 {
  const rule: ReactionRuleV2 = {
    id: uniqueId('organic.' + id),
    category: 'organic',
    baseRate: 2,
    activationFactor: 1.2,
    medium: 'aq',
    ...extra,
    lhs,
    rhs,
  }
  if (!rule.equation) rule.equation = equationText(lhs, rhs)
  return rule
}

/** Core organic reaction rules (Design Doc 01 §6.2). */
export const ORGANIC_RULES: ReactionRuleV2[] = [
  // Methane
  organic('methane.combustion', { CH4: 1, O2: 2 }, { CO2: 1, H2O: 2 }, { category: 'combustion', requiresIgnition: true, baseRate: 8, activationFactor: 1.5, deltaH_kJPerMol: -890, medium: 'any' }),
  organic('methane.chlorination.mono', { CH4: 1, Cl2: 1 }, { CH3Cl: 1, 'HCl:g': 1 }, { requiresLight: true, baseRate: 1.5, activationFactor: 1.0, deltaH_kJPerMol: -100, medium: 'any' }),
  organic('methane.chlorination.di', { CH3Cl: 1, Cl2: 1 }, { CH2Cl2: 1, 'HCl:g': 1 }, { requiresLight: true, baseRate: 1.2, deltaH_kJPerMol: -95, medium: 'any' }),
  organic('methane.chlorination.tri', { CH2Cl2: 1, Cl2: 1 }, { CHCl3: 1, 'HCl:g': 1 }, { requiresLight: true, baseRate: 1.0, deltaH_kJPerMol: -90, medium: 'any' }),
  organic('methane.chlorination.tetra', { CHCl3: 1, Cl2: 1 }, { CCl4: 1, 'HCl:g': 1 }, { requiresLight: true, baseRate: 0.8, deltaH_kJPerMol: -85, medium: 'any' }),
  organic('methane.cracking', { CH4: 1 }, { C: 1, H2: 2 }, { minTempC: 1000, baseRate: 0.2, activationFactor: 2.6, deltaH_kJPerMol: 75, medium: 'any' }),
  organic('methane.steam-reforming', { CH4: 1, 'H2O:g': 1 }, { CO: 1, H2: 3 }, { minTempC: 700, catalyst: ['Ni'], baseRate: 0.3, activationFactor: 2.2, deltaH_kJPerMol: 206, medium: 'any' }),
  // Ethane / ethene / ethyne
  organic('ethane.combustion', { C2H6: 2, O2: 7 }, { CO2: 4, H2O: 6 }, { category: 'combustion', requiresIgnition: true, baseRate: 8, deltaH_kJPerMol: -1560, medium: 'any' }),
  organic('ethylene.combustion', { C2H4: 1, O2: 3 }, { CO2: 2, H2O: 2 }, { category: 'combustion', requiresIgnition: true, baseRate: 8, deltaH_kJPerMol: -1411, medium: 'any' }),
  organic('ethylene.hydrogenation', { C2H4: 1, H2: 1 }, { C2H6: 1 }, { catalyst: ['Ni'], minTempC: 80, baseRate: 1.5, deltaH_kJPerMol: -137, medium: 'any', reversible: { logK25: 20, deltaH_kJ: -137 } }),
  organic('ethylene.hydration', { C2H4: 1, H2O: 1 }, { C2H5OH: 1 }, { catalyst: ['H3PO4'], minTempC: 250, baseRate: 0.4, activationFactor: 2.0, deltaH_kJPerMol: -45, medium: 'any' }),
  organic('ethylene.hydrochlorination', { C2H4: 1, 'HCl:g': 1 }, { C2H5Cl: 1 }, { baseRate: 3, deltaH_kJPerMol: -56, medium: 'any' }),
  organic('ethylene.bromination.water', { C2H4: 1, 'Br2:aq': 1 }, { C2H4Br2: 1 }, { baseRate: 5, deltaH_kJPerMol: -120, medium: 'aq' }),
  organic('ethylene.bromination.ccl4', { C2H4: 1, 'Br2:CCl4': 1 }, { C2H4Br2: 1 }, { baseRate: 5, deltaH_kJPerMol: -120, medium: 'org' }),
  organic('ethylene.oxidation.pdcl2', { C2H4: 2, O2: 1 }, { CH3CHO: 2 }, { catalyst: ['CuCl2'], minTempC: 100, baseRate: 0.8, activationFactor: 1.8, deltaH_kJPerMol: -240, medium: 'any' }),
  organic('ethylene.permanganate.acidic', { C2H4: 5, KMnO4: 12, H2SO4: 18 }, { CO2: 10, MnSO4: 12, K2SO4: 6, H2O: 28 }, { minTempC: 25, baseRate: 3, deltaH_kJPerMol: -600, medium: 'aq' }),
  organic('acetylene.combustion', { C2H2: 2, O2: 5 }, { CO2: 4, H2O: 2 }, { category: 'combustion', requiresIgnition: true, baseRate: 8, deltaH_kJPerMol: -2600, medium: 'any' }),
  organic('acetylene.bromination', { C2H2: 1, 'Br2:aq': 2 }, { C2H2Br4: 1 }, { baseRate: 4, deltaH_kJPerMol: -250, medium: 'aq' }),
  organic('acetylene.bromination.ccl4', { C2H2: 1, 'Br2:CCl4': 2 }, { C2H2Br4: 1 }, { baseRate: 4, deltaH_kJPerMol: -250, medium: 'org' }),
  organic('acetylene.hydration', { C2H2: 1, H2O: 1 }, { CH3CHO: 1 }, { catalyst: ['H2SO4'], minTempC: 80, baseRate: 0.6, activationFactor: 1.8, deltaH_kJPerMol: -150, medium: 'aq' }),
  organic('acetylene.hydrochlorination', { C2H2: 1, 'HCl:g': 1 }, { C2H3Cl: 1 }, { baseRate: 3, deltaH_kJPerMol: -100, medium: 'any' }),
  organic('calcium-carbide.acetylene', { CaC2: 1, H2O: 2 }, { C2H2: 1, 'Ca(OH)2': 1 }, { baseRate: 5, deltaH_kJPerMol: -130, medium: 'aq' }),
  // Benzene / toluene
  organic('benzene.combustion', { C6H6: 2, O2: 15 }, { CO2: 12, H2O: 6 }, { category: 'combustion', requiresIgnition: true, baseRate: 6, deltaH_kJPerMol: -6530, medium: 'any' }),
  organic('benzene.bromination', { C6H6: 1, Br2: 1 }, { C6H5Br: 1, HBr: 1 }, { catalyst: ['Fe'], baseRate: 0.6, activationFactor: 1.6, deltaH_kJPerMol: -45, medium: 'any' }),
  organic('benzene.nitration', { C6H6: 1, 'HNO3:conc': 1 }, { C6H5NO2: 1, H2O: 1 }, { catalyst: ['H2SO4:conc'], minTempC: 50, baseRate: 0.8, activationFactor: 1.7, deltaH_kJPerMol: -110, medium: 'l', minAcidConcM: 6 }),
  organic('benzene.hydrogenation', { C6H6: 1, H2: 3 }, { C6H12: 1 }, { catalyst: ['Ni'], minTempC: 150, baseRate: 0.4, activationFactor: 2.0, deltaH_kJPerMol: -205, medium: 'any' }),
  organic('toluene.nitration', { C7H8: 1, 'HNO3:conc': 3 }, { C7H5N3O6: 1, H2O: 3 }, { catalyst: ['H2SO4:conc'], minTempC: 80, baseRate: 0.3, activationFactor: 2.0, deltaH_kJPerMol: -300, medium: 'l', minAcidConcM: 6 }),
  organic('toluene.oxidation', { C7H8: 2, O2: 3 }, { C6H5COOH: 2, H2O: 2 }, { catalyst: ['MnO2'], minTempC: 100, baseRate: 0.5, activationFactor: 1.8, deltaH_kJPerMol: -400, medium: 'any' }),
  organic('hexane.combustion', { C6H14: 2, O2: 19 }, { CO2: 12, H2O: 14 }, { category: 'combustion', requiresIgnition: true, baseRate: 8, deltaH_kJPerMol: -4160, medium: 'any' }),
  // Haloalkanes
  organic('bromoethane.hydrolysis', { C2H5Br: 1, NaOH: 1 }, { C2H5OH: 1, NaBr: 1 }, { minTempC: 60, baseRate: 0.6, activationFactor: 1.7, deltaH_kJPerMol: -70, medium: 'aq' }),
  organic('bromoethane.elimination', { C2H5Br: 1, NaOH: 1 }, { C2H4: 1, NaBr: 1, H2O: 1 }, { minTempC: 60, baseRate: 0.5, activationFactor: 1.7, deltaH_kJPerMol: 60, medium: 'l' }),
  organic('chloroethane.hydrolysis', { C2H5Cl: 1, NaOH: 1 }, { C2H5OH: 1, NaCl: 1 }, { minTempC: 60, baseRate: 0.6, activationFactor: 1.7, deltaH_kJPerMol: -70, medium: 'aq' }),
  organic('chloroethane.elimination', { C2H5Cl: 1, NaOH: 1 }, { C2H4: 1, NaCl: 1, H2O: 1 }, { minTempC: 60, baseRate: 0.5, activationFactor: 1.7, deltaH_kJPerMol: 60, medium: 'l' }),
  // Alcohols
  organic('ethanol.combustion', { C2H5OH: 1, O2: 3 }, { CO2: 2, H2O: 3 }, { category: 'combustion', requiresIgnition: true, baseRate: 8, deltaH_kJPerMol: -1367, medium: 'any' }),
  organic('ethanol.catalytic-oxidation', { C2H5OH: 2, O2: 1 }, { CH3CHO: 2, H2O: 2 }, { catalyst: ['Cu', 'Ag'], minTempC: 180, baseRate: 0.8, activationFactor: 1.9, deltaH_kJPerMol: -484, medium: 'any' }),
  organic('ethanol.oxidation.acid', { C2H5OH: 5, KMnO4: 4, H2SO4: 6 }, { CH3COOH: 5, MnSO4: 4, K2SO4: 2, H2O: 11 }, { minTempC: 25, baseRate: 2.5, activationFactor: 1.4, deltaH_kJPerMol: -1500, medium: 'aq' }),
  organic('ethanol.sodium', { C2H5OH: 2, Na: 2 }, { C2H5ONa: 2, H2: 1 }, { baseRate: 3, deltaH_kJPerMol: -180, medium: 'l' }),
  organic('ethanol.dehydration', { C2H5OH: 1 }, { C2H4: 1, H2O: 1 }, { catalyst: ['H2SO4:conc'], minTempC: 170, baseRate: 0.4, activationFactor: 2.0, deltaH_kJPerMol: 45, medium: 'l' }),
  organic('ethanol.etherification', { C2H5OH: 2 }, { C2H5OC2H5: 1, H2O: 1 }, { catalyst: ['H2SO4:conc'], minTempC: 140, maxTempC: 160, baseRate: 0.3, activationFactor: 1.9, deltaH_kJPerMol: -25, medium: 'l' }),
  organic('ethanol.iodoform', { C2H5OH: 1, I2: 4, NaOH: 6 }, { CHI3: 1, HCOONa: 1, NaI: 5, H2O: 5 }, { minTempC: 50, baseRate: 0.5, activationFactor: 1.6, deltaH_kJPerMol: -300, medium: 'aq' }),
  organic('methanol.combustion', { CH3OH: 2, O2: 3 }, { CO2: 2, H2O: 4 }, { category: 'combustion', requiresIgnition: true, baseRate: 8, deltaH_kJPerMol: -1452, medium: 'any' }),
  organic('methanol.oxidation', { CH3OH: 2, O2: 1 }, { HCHO: 2, H2O: 2 }, { catalyst: ['Cu', 'Ag'], minTempC: 250, baseRate: 0.8, activationFactor: 1.9, deltaH_kJPerMol: -310, medium: 'any' }),
  organic('methanol.sodium', { CH3OH: 2, Na: 2 }, { CH3ONa: 2, H2: 1 }, { baseRate: 3, deltaH_kJPerMol: -170, medium: 'l' }),
  // Aldehydes / ketone / oxalic acid
  organic('acetaldehyde.silver-mirror', { CH3CHO: 1, 'Ag(NH3)2OH': 2 }, { CH3COONH4: 1, Ag: 2, NH3: 3, H2O: 1 }, { minTempC: 50, baseRate: 2, activationFactor: 1.4, deltaH_kJPerMol: -300, medium: 'aq', observationHints: { coating: true } }),
  organic('formaldehyde.silver-mirror', { HCHO: 1, 'Ag(NH3)2OH': 2 }, { HCOONH4: 1, Ag: 2, NH3: 3, H2O: 1 }, { minTempC: 50, baseRate: 2, activationFactor: 1.4, deltaH_kJPerMol: -280, medium: 'aq', observationHints: { coating: true } }),
  organic('glucose.silver-mirror', { C6H12O6: 1, 'Ag(NH3)2OH': 2 }, { C6H15NO7: 1, Ag: 2, NH3: 3, H2O: 1 }, { minTempC: 50, baseRate: 1.2, activationFactor: 1.4, deltaH_kJPerMol: -300, medium: 'aq', observationHints: { coating: true } }),
  organic('acetaldehyde.fehlings', { CH3CHO: 1, 'Cu(OH)2': 2, NaOH: 1 }, { CH3COONa: 1, Cu2O: 1, H2O: 3 }, { minTempC: 60, baseRate: 2, activationFactor: 1.4, deltaH_kJPerMol: -250, medium: 'aq' }),
  organic('formaldehyde.fehlings', { HCHO: 1, 'Cu(OH)2': 4, NaOH: 2 }, { Na2CO3: 1, Cu2O: 2, H2O: 6 }, { minTempC: 60, baseRate: 2, activationFactor: 1.4, deltaH_kJPerMol: -400, medium: 'aq' }),
  organic('glucose.fehlings', { C6H12O6: 1, 'Cu(OH)2': 2 }, { C6H12O7: 1, Cu2O: 1, H2O: 2 }, { minTempC: 60, baseRate: 1.2, activationFactor: 1.4, deltaH_kJPerMol: -250, medium: 'aq' }),
  organic('acetaldehyde.oxidation', { CH3CHO: 2, O2: 1 }, { CH3COOH: 2 }, { catalyst: ['MnO2'], baseRate: 1, activationFactor: 1.5, deltaH_kJPerMol: -350, medium: 'aq' }),
  organic('acetaldehyde.permanganate.acidic', { CH3CHO: 5, KMnO4: 2, H2SO4: 3 }, { CH3COOH: 5, MnSO4: 2, K2SO4: 1, H2O: 3 }, { minTempC: 25, baseRate: 3, activationFactor: 1.4, deltaH_kJPerMol: -1000, medium: 'aq' }),
  organic('oxalic-acid.permanganate.acidic', { C2H2O4: 5, KMnO4: 2, H2SO4: 3 }, { CO2: 10, MnSO4: 2, K2SO4: 1, H2O: 8 }, { minTempC: 25, baseRate: 2, activationFactor: 1.5, deltaH_kJPerMol: -900, medium: 'aq' }),
  organic('acetaldehyde.hydrogenation', { CH3CHO: 1, H2: 1 }, { C2H5OH: 1 }, { catalyst: ['Ni'], minTempC: 80, baseRate: 1.2, deltaH_kJPerMol: -69, medium: 'any', reversible: { logK25: 9, deltaH_kJ: -69 } }),
  organic('acetaldehyde.iodoform', { CH3CHO: 1, I2: 3, NaOH: 4 }, { CHI3: 1, HCOONa: 1, NaI: 3, H2O: 3 }, { minTempC: 50, baseRate: 0.6, activationFactor: 1.6, deltaH_kJPerMol: -250, medium: 'aq' }),
  organic('acetone.iodoform', { CH3COCH3: 1, I2: 3, NaOH: 4 }, { CHI3: 1, CH3COONa: 1, NaI: 3, H2O: 3 }, { minTempC: 50, baseRate: 0.6, activationFactor: 1.6, deltaH_kJPerMol: -250, medium: 'aq' }),
  // Carboxylic acids & esters
  organic('acetic-acid.esterification', { CH3COOH: 1, C2H5OH: 1 }, { CH3COOC2H5: 1, H2O: 1 }, { catalyst: ['H2SO4:conc'], minTempC: 80, baseRate: 0.3, activationFactor: 1.7, deltaH_kJPerMol: -8, medium: 'l', reversible: { logK25: 0.60, deltaH_kJ: -8 } }),
  organic('ethyl-acetate.hydrolysis.acid', { CH3COOC2H5: 1, H2O: 1 }, { CH3COOH: 1, C2H5OH: 1 }, { catalyst: ['H2SO4'], minTempC: 80, baseRate: 0.3, activationFactor: 1.7, deltaH_kJPerMol: 8, medium: 'l', reversible: { logK25: -0.60, deltaH_kJ: 8 } }),
  organic('ethyl-acetate.hydrolysis.base', { CH3COOC2H5: 1, NaOH: 1 }, { CH3COONa: 1, C2H5OH: 1 }, { minTempC: 60, baseRate: 1.5, activationFactor: 1.5, deltaH_kJPerMol: -60, medium: 'aq' }),
  organic('methyl-acetate.hydrolysis.base', { CH3COOCH3: 1, NaOH: 1 }, { CH3COONa: 1, CH3OH: 1 }, { minTempC: 60, baseRate: 1.5, activationFactor: 1.5, deltaH_kJPerMol: -60, medium: 'aq' }),
  organic('acetic-acid.carbonate', { CH3COOH: 2, Na2CO3: 1 }, { CH3COONa: 2, H2O: 1, CO2: 1 }, { baseRate: 30, deltaH_kJPerMol: -90, medium: 'aq' }),
  organic('acetic-acid.bicarbonate', { CH3COOH: 1, NaHCO3: 1 }, { CH3COONa: 1, H2O: 1, CO2: 1 }, { baseRate: 20, deltaH_kJPerMol: -50, medium: 'aq' }),
  organic('acetic-acid.neutralization', { CH3COOH: 1, NaOH: 1 }, { CH3COONa: 1, H2O: 1 }, { category: 'neutralization', baseRate: 40, deltaH_kJPerMol: -55, medium: 'aq' }),
  organic('formic-acid.decomposition', { HCOOH: 1 }, { CO: 1, H2O: 1 }, { catalyst: ['H2SO4:conc'], minTempC: 60, baseRate: 0.5, activationFactor: 1.6, deltaH_kJPerMol: -30, medium: 'l' }),
  organic('formic-acid.neutralization', { HCOOH: 1, NaOH: 1 }, { HCOONa: 1, H2O: 1 }, { category: 'neutralization', baseRate: 40, deltaH_kJPerMol: -55, medium: 'aq' }),
  // Phenol
  organic('phenol.ferric-chloride', { C6H5OH: 6, FeCl3: 1 }, { 'Fe(C6H5O)6': 1, HCl: 3 }, { baseRate: 20, deltaH_kJPerMol: -60, medium: 'aq' }),
  organic('phenol.bromine-water', { C6H5OH: 1, 'Br2:aq': 3 }, { C6H2Br3OH: 1, HBr: 3 }, { baseRate: 20, deltaH_kJPerMol: -150, medium: 'aq', observationHints: { coating: false } }),
  organic('phenol.sodium-hydroxide', { C6H5OH: 1, NaOH: 1 }, { C6H5ONa: 1, H2O: 1 }, { category: 'neutralization', baseRate: 20, deltaH_kJPerMol: -40, medium: 'aq' }),
  organic('phenol.sodium-carbonate', { C6H5OH: 1, Na2CO3: 1 }, { C6H5ONa: 1, NaHCO3: 1 }, { baseRate: 10, deltaH_kJPerMol: -20, medium: 'aq' }),
  organic('phenol.sodium', { C6H5OH: 2, Na: 2 }, { C6H5ONa: 2, H2: 1 }, { baseRate: 3, deltaH_kJPerMol: -150, medium: 'l' }),
  // Sugars / starch / protein / oil
  organic('glucose.fermentation', { C6H12O6: 1 }, { C2H5OH: 2, CO2: 2 }, { catalyst: ['yeast'], minTempC: 20, maxTempC: 45, baseRate: 0.2, activationFactor: 1.4, deltaH_kJPerMol: -69, medium: 'aq' }),
  organic('glucose.combustion', { C6H12O6: 1, O2: 6 }, { CO2: 6, H2O: 6 }, { category: 'combustion', requiresIgnition: true, baseRate: 4, deltaH_kJPerMol: -2800, medium: 'any' }),
  organic('sucrose.hydrolysis', { C12H22O11: 1, H2O: 1 }, { C6H12O6: 1, 'C6H12O6:fructose': 1 }, { catalyst: ['H2SO4'], minTempC: 80, baseRate: 0.4, activationFactor: 1.7, deltaH_kJPerMol: -15, medium: 'aq' }),
  organic('starch.iodine', { starch: 1, 'I2:aq': 1 }, { 'starch-I2': 1 }, { baseRate: 20, deltaH_kJPerMol: -10, medium: 'aq' }),
  organic('starch.hydrolysis', { starch: 1, H2O: 1 }, { C6H12O6: 1 }, { catalyst: ['H2SO4'], minTempC: 80, baseRate: 0.3, activationFactor: 1.7, deltaH_kJPerMol: -15, medium: 'aq' }),
  organic('oil.saponification', { oil: 1, NaOH: 3 }, { C17H35COONa: 3, 'C3H5(OH)3': 1 }, { minTempC: 80, baseRate: 0.5, activationFactor: 1.7, deltaH_kJPerMol: -100, medium: 'any' }),
  organic('stearic-acid.neutralization', { C17H35COOH: 1, NaOH: 1 }, { C17H35COONa: 1, H2O: 1 }, { category: 'neutralization', minTempC: 40, baseRate: 10, deltaH_kJPerMol: -55, medium: 'any' }),
  // Silver-ammonia reagent preparation
  organic('silver-ammonia.prepare.1', { AgNO3: 1, 'NH3·H2O': 1 }, { AgOH: 1, NH4NO3: 1 }, { baseRate: 30, deltaH_kJPerMol: -20, medium: 'aq' }),
  organic('silver-ammonia.prepare.2', { AgOH: 1, 'NH3·H2O': 2 }, { 'Ag(NH3)2OH': 1, H2O: 2 }, { baseRate: 30, deltaH_kJPerMol: -30, medium: 'aq' }),
  organic('fresh-copper-hydroxide.prepare', { CuSO4: 1, NaOH: 2 }, { 'Cu(OH)2': 1, Na2SO4: 1 }, { category: 'precipitation', baseRate: 80, deltaH_kJPerMol: -50, medium: 'aq' }),
]

/** Additional classic inorganic reactions & equilibria not present in the legacy snapshot. */
export const CLASSIC_INORGANIC_RULES: ReactionRuleV2[] = [
  {
    id: uniqueId('classic.kclo3.decomp.uncatalyzed'),
    category: 'decomposition',
    lhs: { 'KClO3:s': 2 },
    rhs: { 'KCl:s': 2, O2: 3 },
    minTempC: 350,
    baseRate: 0.5,
    activationFactor: 2.2,
    deltaH_kJPerMol: -90,
    medium: 'any',
    equation: '2KClO₃ → 2KCl + 3O₂↑（高温）',
  },
  {
    id: uniqueId('classic.thermite'),
    category: 'redox',
    lhs: { Al: 2, Fe2O3: 1 },
    rhs: { Fe: 2, Al2O3: 1 },
    minTempC: 800,
    requiresIgnition: true,
    baseRate: 6,
    activationFactor: 2.0,
    deltaH_kJPerMol: -852,
    medium: 'any',
    equation: '2Al + Fe₂O₃ → 2Fe + Al₂O₃（铝热反应）',
  },
  {
    id: uniqueId('classic.thermite.powder'),
    category: 'redox',
    lhs: { 'Al:powder': 2, Fe2O3: 1 },
    rhs: { Fe: 2, Al2O3: 1 },
    minTempC: 800,
    requiresIgnition: true,
    baseRate: 8,
    activationFactor: 2.0,
    deltaH_kJPerMol: -852,
    medium: 'any',
    equation: '2Al + Fe₂O₃ → 2Fe + Al₂O₃（铝热反应）',
  },
  {
    id: uniqueId('classic.no2.dimerization'),
    category: 'redox',
    lhs: { NO2: 2 },
    rhs: { N2O4: 1 },
    baseRate: 15,
    activationFactor: 0.6,
    deltaH_kJPerMol: -57,
    reversible: { logK25: 0.8, deltaH_kJ: -57 },
    medium: 'any',
    equation: '2NO₂ ⇌ N₂O₄',
  },
  {
    id: uniqueId('classic.fecl3.hydrolysis'),
    category: 'decomposition',
    lhs: { FeCl3: 1, H2O: 3 },
    rhs: { 'Fe(OH)3': 1, HCl: 3 },
    minTempC: 95,
    baseRate: 0.6,
    activationFactor: 1.5,
    deltaH_kJPerMol: 40,
    medium: 'aq',
    equation: 'FeCl₃ + 3H₂O ⇌ Fe(OH)₃(胶体) + 3HCl（沸水）',
  },
  {
    id: uniqueId('classic.iodine.sublimation'),
    category: 'decomposition',
    lhs: { I2: 1 },
    rhs: { 'I2:g': 1 },
    minTempC: 60,
    baseRate: 2.0,
    activationFactor: 1.8,
    deltaH_kJPerMol: 62,
    reversible: { logK25: -3.5, deltaH_kJ: 62 },
    medium: 'any',
    equation: 'I₂(s) ⇌ I₂(g)（升华）',
  },
]

export const RULES_V2: ReactionRuleV2[] = [...legacy, ...ORGANIC_RULES, ...CLASSIC_INORGANIC_RULES]

const RULE_MAP = new Map(RULES_V2.map((r) => [r.id, r]))

const RULE_ALIASES: Record<string, string> = {
  'organic.ethanol.esterification': 'organic.acetic-acid.esterification',
  'organic.ethyl-acetate.prepare': 'organic.acetic-acid.esterification',
}

export function getRule(id: string): ReactionRuleV2 | undefined {
  return RULE_MAP.get(id) ?? RULE_MAP.get(RULE_ALIASES[id] ?? '')
}

/** Register rules contributed by an installed plugin pack; they participate in kinetics immediately. */
export function registerInstalledRules(rules: readonly ReactionRuleV2[]): void {
  for (const rule of rules) {
    if (!rule?.id || RULE_MAP.has(rule.id)) continue
    RULES_V2.push(rule)
    RULE_MAP.set(rule.id, rule)
  }
}

export function unregisterInstalledRules(ids: readonly string[]): void {
  for (const id of ids) {
    const index = RULES_V2.findIndex((r) => r.id === id)
    if (index >= 0) RULES_V2.splice(index, 1)
    RULE_MAP.delete(id)
  }
}

export function rulesByMedium(medium: Phase | 'any'): ReactionRuleV2[] {
  return RULES_V2.filter((r) => r.medium === medium || r.medium === 'any' || medium === 'any')
}

export function allRules(): ReactionRuleV2[] {
  return RULES_V2
}

function countElements(formula: string): Record<string, number> {
  return parseFormulaUnits(formula)
}

export function countRuleSide(side: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [id, coeff] of Object.entries(side)) {
    const spec = SPECIES[id]
    const formula = spec?.elementFormula ?? spec?.formula ?? id
    const counts = countElements(formula)
    for (const [el, n] of Object.entries(counts)) out[el] = (out[el] ?? 0) + n * coeff
  }
  return out
}

/** Check elemental balance and species existence for a reaction rule. */
export function checkRuleBalance(rule: ReactionRuleV2): { ok: boolean; missingSpecies: string[]; lhsAtoms: Record<string, number>; rhsAtoms: Record<string, number> } {
  const missingSpecies = [...Object.keys(rule.lhs), ...Object.keys(rule.rhs)].filter((id) => !SPECIES[id])
  const lhsAtoms = countRuleSide(rule.lhs)
  const rhsAtoms = countRuleSide(rule.rhs)
  const elements = new Set([...Object.keys(lhsAtoms), ...Object.keys(rhsAtoms)])
  let ok = missingSpecies.length === 0
  for (const el of elements) if (Math.abs((lhsAtoms[el] ?? 0) - (rhsAtoms[el] ?? 0)) > 1e-6) ok = false
  return { ok, missingSpecies, lhsAtoms, rhsAtoms }
}

export interface RuleAudit {
  legacyRules: number
  organicRules: number
  total: number
  unbalanced: { id: string; lhsAtoms: Record<string, number>; rhsAtoms: Record<string, number> }[]
  missingSpecies: { id: string; missing: string[] }[]
  duplicateIds: string[]
  legacyIndexLength: number
  legacyMapped: number
}

export function auditRules(): RuleAudit {
  const unbalanced: RuleAudit['unbalanced'] = []
  const missingSpecies: RuleAudit['missingSpecies'] = []
  for (const r of RULES_V2) {
    const res = checkRuleBalance(r)
    if (res.missingSpecies.length) missingSpecies.push({ id: r.id, missing: res.missingSpecies })
    if (!res.ok && !res.missingSpecies.length) unbalanced.push({ id: r.id, lhsAtoms: res.lhsAtoms, rhsAtoms: res.rhsAtoms })
  }
  const counts = new Map<string, number>()
  for (const r of RULES_V2) counts.set(r.id, (counts.get(r.id) ?? 0) + 1)
  return {
    legacyRules: legacy.length,
    organicRules: ORGANIC_RULES.length,
    total: RULES_V2.length,
    unbalanced,
    missingSpecies,
    duplicateIds: [...counts].filter(([, n]) => n > 1).map(([id]) => id),
    legacyIndexLength: LEGACY_RULE_INDEX_TO_KEY.length,
    legacyMapped: LEGACY_RULE_INDEX_TO_KEY.filter((id) => RULE_MAP.has(id)).length,
  }
}