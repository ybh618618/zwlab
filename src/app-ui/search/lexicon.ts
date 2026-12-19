import { chemicals as db, indicators } from '../../model/chemistry'
import { solidPiece } from '../../model/engine'
import { devices } from '../../model/apparatus'
import { PINYIN_MAP } from './pinyinData'

export type Stage = '初中' | '高中必修' | '高中选修'
export const STAGES: Stage[] = ['初中', '高中必修', '高中选修']
export const STAGE_OPTIONS: ('全部' | Stage)[] = ['全部', '初中', '高中必修', '高中选修']

/** Common names (俗名) that are not part of the formal name. */
export const ALIASES: Record<string, string[]> = {
  H2O: ['水'],
  H2O2: ['双氧水'],
  CO2: ['干冰', '碳酸气'],
  CO: ['煤气'],
  HCl: ['盐酸', '氢氯酸'],
  'HCl:conc': ['浓盐酸'],
  H2SO4: ['硫酸'],
  'H2SO4:conc': ['浓硫酸'],
  HNO3: ['硝酸'],
  'HNO3:conc': ['浓硝酸'],
  NaOH: ['烧碱', '火碱', '苛性钠'],
  'NaOH:s': ['烧碱', '火碱', '苛性钠'],
  'Ca(OH)2': ['氢氧化钙', '熟石灰', '消石灰'],
  'Ca(OH)2:s': ['氢氧化钙', '熟石灰', '消石灰'],
  CaO: ['生石灰'],
  CaCO3: ['石灰石', '大理石'],
  NaCl: ['食盐'],
  'NaCl:s': ['食盐'],
  Na2CO3: ['纯碱', '苏打'],
  'Na2CO3:s': ['纯碱', '苏打'],
  NaHCO3: ['小苏打'],
  'NaHCO3:s': ['小苏打'],
  CuSO4: ['胆矾溶液', '蓝矾溶液'],
  'CuSO4·5H2O': ['胆矾', '蓝矾'],
  'CuSO4:s': ['无水硫酸铜'],
  AgNO3: ['硝酸银'],
  'AgNO3:s': ['硝酸银'],
  Hg: ['水银'],
  Fe2O3: ['铁锈', '铁红'],
  'Fe2O3·3H2O': ['铁锈'],
  'KAl(SO4)2': ['明矾'],
  'Ca(ClO)2': ['漂白粉'],
  'CaSO4·2H2O': ['石膏'],
  CaSO4: ['石膏'],
  CH3COOH: ['醋酸', '乙酸'],
  C2H5OH: ['酒精', '乙醇'],
  Na2S2O3: ['大苏打', '海波'],
  Na2SiO3: ['水玻璃', '泡花碱'],
  KMnO4: ['灰锰氧'],
  O3: ['臭氧'],
  NH3: ['氨气'],
  'NH3·H2O': ['氨水'],
  SO2: ['亚硫酸酐'],
  'H2S:aq': ['氢硫酸'],
  MnO2: ['软锰矿'],
  'Cu2(OH)2CO3': ['铜绿', '孔雀石'],
  ZnSO4: ['皓矾'],
  BaSO4: ['钡餐'],
  'Na2CO3·10H2O': ['晶碱'],
}

export const LIGHT_SENSITIVE = new Set([
  'AgNO3',
  'AgNO3:s',
  'AgBr',
  'AgI',
  'AgCl',
  'Ag2CO3',
  'Ag3PO4',
  'Ag2CrO4',
  'Ag2O',
  'KMnO4',
  'KMnO4:s',
  'H2O2',
  'HNO3:conc',
  'HClO',
  'Cl2:aq',
  'Br2:aq',
  'Br2',
  'I2:aq',
  'O3:aq',
  'HgO',
  'Cu(OH)2',
])

export const ionFilters = ['硫酸根', '碳酸根', '氯离子', '钠离子', '钾离子', '钙离子', '铜离子', '铁离子', '铵根', '硝酸根', '氢氧根', '高锰酸根']
export const groupFilters = ['醇', '醛', '羧酸', '酯', '烯', '炔', '苯']

const JUNIOR = new Set([
  'H2O', 'O2', 'H2', 'CO2', 'CO', 'N2', 'HCl', 'H2SO4', 'NaOH', 'Ca(OH)2', 'NaCl', 'CuSO4', 'Na2CO3',
  'NaHCO3', 'CaCO3', 'CuO', 'CaO', 'Fe2O3', 'Fe3O4', 'MnO2', 'KMnO4', 'KClO3', 'H2O2', 'C', 'S', 'P',
  'Fe', 'Zn', 'Cu', 'Mg', 'Al', 'Ag', 'Ca', 'Na', 'K', 'AgNO3', 'BaCl2', 'BaSO4', 'Cu(OH)2', 'FeCl3',
  'Fe2O3·3H2O', 'CuSO4·5H2O', 'NaCl:s', 'CaCO3:s', 'H2O:g', 'SO2', 'NH3', 'CH4', 'C2H5OH', 'Ca(ClO)2',
  'CaSO4·2H2O', 'Cu2(OH)2CO3', 'Na2SO4', 'KNO3:s', 'Ca(OH)2:s', 'NaOH:s', 'Na2CO3:s', 'NaHCO3:s',
])
const ELECTIVE = new Set([
  'Na2S2O3', 'K2Cr2O7', 'K2CrO4', 'Fe(SCN)3', 'NaAlO2', 'Na2SiO3', 'Li', 'Rb', 'Cs', 'Sr', 'Ra', 'La',
  'Ce', 'Eu', 'Yb', 'Cr', 'Mn', 'Ni', 'Co', 'Cd', 'Pb', 'Ba', 'Hg', 'Ag(NH3)2Cl', 'Cu(NH3)4SO4',
  'Cu(NH3)4(OH)2', 'K3[Fe(CN)6]', 'Na2S2O3', 'Na2S4O6', 'KSCN', 'NH4SCN', 'NaSCN', 'NaClO', 'KClO3',
  'Na2CrO4', 'Na2Cr2O7', 'Na2ZnO2', 'Na3PO4', 'Na2HPO4', 'NaH2PO4', 'KAl(SO4)2', 'Na2O2', 'Na2S',
  'NaHS', 'NaHSO4', 'NaHSO3', 'NaNO2', 'NH4NO2', 'NH4HCO3', 'CrCl3', 'Cr2(SO4)3', 'NiSO4', 'CoCl2',
  'CdSO4', 'MnSO4', 'MnCl2', 'Na2S4O6', 'Na2SiO3:s', 'Na2S:s', 'Na2SO3:s', 'Na2CO3·10H2O', 'CaSO4',
])

export function speciesName(id: string): string {
  return db[id]?.name || indicators[id] || '蒸馏水'
}

export function formatFormula(id: string): string {
  return db[id]?.formula || id.replace(/:.+$/, '')
}

export function chemAliases(id: string): string[] {
  return ALIASES[id] || (id.endsWith(':s') ? ALIASES[id.slice(0, -2)] || [] : [])
}

export function chemStage(id: string): Stage {
  const base = id.split(':')[0]
  if (JUNIOR.has(base) || JUNIOR.has(id)) return '初中'
  if (ELECTIVE.has(base) || ELECTIVE.has(id)) return '高中选修'
  return '高中必修'
}

export function isSalt(id: string): boolean {
  const c = db[id]
  if (!c) return false
  if (c.group === '盐') return true
  if (c.group === '酸' || c.group === '碱') return false
  const base = id.split(':')[0].replace(/·.*$/, '')
  const cations = /(NH4|Na|K|Ca|Mg|Al|Fe|Cu|Ag|Ba|Zn|Mn|Pb|Sn|Hg|Cr|Ni|Co|Cd|Li|Sr|Ra|Cs|Rb)/
  const anions =
    /(ClO4|ClO3|ClO|MnO4|Cr2O7|CrO4|S2O3|S4O6|SO4|SO3|HSO4|HSO3|HCO3|CO3|NO3|NO2|PO4|H2PO4|HPO4|SiO3|AlO2|ZnO2|SCN|CH3COO|C2H4O2|C2O4|OH|Cl|Br|I|F|S|CN)/
  if (!cations.test(base) || !anions.test(base)) return false
  const onlyHydroxide = /^[A-Za-z0-9]+\(?OH\)?[0-9]*$/.test(base)
  if (onlyHydroxide) return false
  if (/^(H|O)/.test(base) && !base.includes('NH4')) return false
  return true
}

export function isLightSensitive(id: string): boolean {
  const base = id.split(':')[0]
  return LIGHT_SENSITIVE.has(id) || LIGHT_SENSITIVE.has(base)
}

export function ionTags(id: string): string[] {
  const c = db[id],
    base = id.split(':')[0],
    name = c?.name || '',
    text = base + ' ' + name
  const tags: string[] = []
  const test = (tag: string, re: RegExp) => {
    if (re.test(text)) tags.push(tag)
  }
  test('硫酸根', /SO4|HSO4|硫酸/)
  test('碳酸根', /CO3|HCO3|碳酸/)
  test('氯离子', /Cl(?!O)|HCl|氯化|盐酸|氯水/)
  test('钠离子', /Na(?!N)|钠/)
  test('钾离子', /(?<![A-Za-z])K(?![a-z])|钾/)
  test('钙离子', /Ca|钙/)
  test('铜离子', /Cu|铜/)
  test('铁离子', /Fe|铁/)
  test('铵根', /NH4|铵/)
  test('硝酸根', /NO3|硝酸/)
  test('氢氧根', /OH|氢氧化/)
  test('高锰酸根', /MnO4|高锰酸/)
  return tags
}

export function groupTags(id: string): string[] {
  const c = db[id],
    text = id + ' ' + (c?.name || '')
  const tags: string[] = []
  const test = (tag: string, re: RegExp) => {
    if (re.test(text)) tags.push(tag)
  }
  test('醇', /醇|C2H5OH|CH3OH/)
  test('醛', /醛|CHO(?!O)/)
  test('羧酸', /羧酸|CH3COOH|COOH/)
  test('酯', /酯|COO(?!H)/)
  test('烯', /烯|C=C/)
  test('炔', /炔|C#C/)
  test('苯', /苯|C6H6/)
  return tags
}

export function solidTool(id: string): '药匙' | '镊子' | undefined {
  if (db[id]?.phase !== 's') return undefined
  return solidPiece(id) ? '镊子' : '药匙'
}

const SYLLABLE_OVERRIDES: Record<string, string[]> = {
  重铬酸: ['chong', 'ge', 'suan'],
  高锰酸: ['gao', 'meng', 'suan'],
  过氧化: ['guo', 'yang', 'hua'],
  氢氧化: ['qing', 'yang', 'hua'],
  碳酸氢: ['tan', 'suan', 'qing'],
  硫酸氢: ['liu', 'suan', 'qing'],
  磷酸氢: ['lin', 'suan', 'qing'],
  硫氢化: ['liu', 'qing', 'hua'],
  亚硫酸氢: ['ya', 'liu', 'suan', 'qing'],
}
const overrideKeys = Object.keys(SYLLABLE_OVERRIDES).sort((a, b) => b.length - a.length)

export function syllablesOf(text: string): string[] {
  const out: string[] = []
  let i = 0
  while (i < text.length) {
    let matched = false
    for (const key of overrideKeys) {
      if (text.startsWith(key, i)) {
        out.push(...SYLLABLE_OVERRIDES[key])
        i += key.length
        matched = true
        break
      }
    }
    if (matched) continue
    const ch = text[i]
    if (/[\u4e00-\u9fff]/.test(ch)) {
      const py = PINYIN_MAP[ch]
      if (py) out.push(py)
      i++
    } else if (/[A-Za-z0-9]/.test(ch)) {
      let j = i
      while (j < text.length && /[A-Za-z0-9]/.test(text[j])) j++
      out.push(text.slice(i, j).toLowerCase())
      i = j
    } else i++
  }
  return out.filter(Boolean)
}

export function pinyinOf(text: string): string {
  return syllablesOf(text).join('')
}

export function initialsOf(text: string): string {
  return syllablesOf(text)
    .map((s) => s[0] || '')
    .join('')
}

export function normalizeQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[·•]/g, '')
    .replace(/ü/g, 'v')
}

export function chemSearchFields(id: string): string[] {
  const c = db[id]
  const name = speciesName(id)
  const aliases = chemAliases(id).join(' ')
  const py = pinyinOf(name + ' ' + aliases)
  const initials = initialsOf(name + ' ' + aliases)
  return [
    id.toLowerCase(),
    name.toLowerCase(),
    (c?.formula || '').toLowerCase(),
    aliases.toLowerCase(),
    py,
    initials,
    (c?.group || '').toLowerCase(),
    isSalt(id) ? '盐' : '',
  ]
}

function isSubsequence(haystack: string, needle: string) {
  if (needle.length < 2) return false
  let i = 0
  for (const ch of haystack) {
    if (ch === needle[i]) i++
    if (i === needle.length) return true
  }
  return false
}

export function matchesChem(id: string, query: string): boolean {
  const q = normalizeQuery(query)
  if (!q) return true
  const fields = chemSearchFields(id)
  if (fields.some((f) => f.includes(q))) return true
  // Initials shorthand (e.g. qyg → 氢氧化钙) matches as an ordered subsequence of pinyin/initials.
  if (/^[a-z]+$/.test(q)) {
    const [py, initials] = [fields[4], fields[5]]
    if (isSubsequence(py, q) || isSubsequence(initials, q)) return true
  }
  return false
}

export function matchesDevice(key: string, query: string): boolean {
  const q = normalizeQuery(query)
  if (!q) return true
  const d = devices[key]
  if (!d) return false
  const name = d.name
  const fields = [
    key.toLowerCase(),
    name.toLowerCase(),
    d.group.toLowerCase(),
    pinyinOf(name),
    initialsOf(name),
    d.help.toLowerCase(),
  ]
  if (fields.some((f) => f.includes(q))) return true
  if (/^[a-z]+$/.test(q)) {
    const [py, initials] = [fields[3], fields[4]]
    if (isSubsequence(py, q) || isSubsequence(initials, q)) return true
  }
  return false
}

export function firstLetter(text: string): string {
  const s = syllablesOf(text)[0] || ''
  const first = s[0]?.toUpperCase() || ''
  return /[A-Z]/.test(first) ? first : '#'
}

export function chemDisplayStage(id: string): string[] {
  const tags: string[] = []
  const stage = chemStage(id)
  tags.push(stage === '初中' ? '初中常用' : stage)
  if (db[id]?.phase === 's') tags.push(solidTool(id)!)
  if (isLightSensitive(id)) tags.push('光敏·棕色瓶')
  const ions = ionTags(id),
    groups = groupTags(id)
  if (ions.length) tags.push(ions[0])
  if (groups.length) tags.push(...groups)
  return tags
}
