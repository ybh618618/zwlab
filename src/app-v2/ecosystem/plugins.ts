import {
  clearInstalledPacks,
  installPack,
  installedPacks,
  validatePack,
  type InstallResult,
  type PackValidationResult,
  type PluginPack,
} from '../../core-sim'

export const PLUGIN_STORAGE_KEY = 'zhiwei.v2.plugins'

export interface PluginSample {
  id: string
  name: string
  description: string
  pack: PluginPack
}

/** Built-in valid sample packs used by the plugins dialog (also handy as documentation). */
export const SAMPLE_PLUGIN_PACKS: PluginSample[] = [
  {
    id: 'v2-demo-neutralization',
    name: '酸碱中和（演示包）',
    description: '引入一组演示物种与中和规则：HCl + NaOH → NaCl + H₂O，安装后立即可在实验中反应。',
    pack: {
      packVersion: 1,
      packId: 'v2-demo-neutralization',
      name: '酸碱中和（演示包）',
      species: [
        { id: 'HCl:v2demo', formula: 'HCl', elementFormula: 'HCl', name: '盐酸（演示包）', pinyin: 'yansuan', molarMass: 36.46, phase: 'aq', charge: 0, waterMiscible: true, defaultConcentrationM: 0.1, colorHex: '#ffffff' },
        { id: 'NaOH:v2demo', formula: 'NaOH', elementFormula: 'NaOH', name: '氢氧化钠（演示包）', pinyin: 'qingyanghuana', molarMass: 40, phase: 'aq', charge: 0, waterMiscible: true, defaultConcentrationM: 0.1, colorHex: '#ffffff' },
        { id: 'NaCl:v2demo', formula: 'NaCl', elementFormula: 'NaCl', name: '氯化钠（演示包）', pinyin: 'luhuana', molarMass: 58.44, phase: 'aq', charge: 0, waterMiscible: true, colorHex: '#ffffff' },
        { id: 'H2O:v2demo', formula: 'H2O', elementFormula: 'H2O', name: '水（演示包）', pinyin: 'shui', molarMass: 18.02, phase: 'aq', charge: 0, waterMiscible: true, colorHex: '#ffffff' },
      ],
      rules: [
        {
          id: 'v2demo.neutralization',
          category: 'neutralization',
          lhs: { 'HCl:v2demo': 1, 'NaOH:v2demo': 1 },
          rhs: { 'NaCl:v2demo': 1, 'H2O:v2demo': 1 },
          baseRate: 40,
          activationFactor: 1.2,
          deltaH_kJPerMol: -57.3,
          medium: 'aq',
          equation: 'HCl + NaOH → NaCl + H₂O',
        },
      ],
    },
  },
  {
    id: 'v2-demo-precipitation',
    name: '沉淀反应（演示包）',
    description: '引入 AgNO₃ + NaCl → AgCl↓ + NaNO₃ 规则，演示新增沉淀规则如何生成沉淀事件。',
    pack: {
      packVersion: 1,
      packId: 'v2-demo-precipitation',
      name: '沉淀反应（演示包）',
      species: [
        { id: 'AgNO3:v2p', formula: 'AgNO3', elementFormula: 'AgNO3', name: '硝酸银（演示包）', pinyin: 'xiaosuanyin', molarMass: 169.87, phase: 'aq', charge: 0, waterMiscible: true, defaultConcentrationM: 0.1, colorHex: '#ffffff' },
        { id: 'NaCl:v2p', formula: 'NaCl', elementFormula: 'NaCl', name: '氯化钠（演示包）', pinyin: 'luhuana', molarMass: 58.44, phase: 'aq', charge: 0, waterMiscible: true, defaultConcentrationM: 0.1, colorHex: '#ffffff' },
        { id: 'AgCl:v2p', formula: 'AgCl', elementFormula: 'AgCl', name: '氯化银（演示包）', pinyin: 'luhuayin', molarMass: 143.32, phase: 's', charge: 0, solidMorphology: 'floc', colorHex: '#ffffff' },
        { id: 'NaNO3:v2p', formula: 'NaNO3', elementFormula: 'NaNO3', name: '硝酸钠（演示包）', pinyin: 'xiaosuanna', molarMass: 85, phase: 'aq', charge: 0, waterMiscible: true, colorHex: '#ffffff' },
      ],
      rules: [
        {
          id: 'v2p.precipitation',
          category: 'precipitation',
          lhs: { 'AgNO3:v2p': 1, 'NaCl:v2p': 1 },
          rhs: { 'AgCl:v2p': 1, 'NaNO3:v2p': 1 },
          baseRate: 60,
          activationFactor: 1.2,
          deltaH_kJPerMol: -65.5,
          medium: 'aq',
          equation: 'AgNO₃ + NaCl → AgCl↓ + NaNO₃',
        },
      ],
    },
  },
  {
    id: 'v2-demo-gas',
    name: '气体制取（演示包）',
    description: '引入 CaCO₃ + 2HCl → CaCl₂ + CO₂↑ + H₂O 规则，演示气体生成与收集。',
    pack: {
      packVersion: 1,
      packId: 'v2-demo-gas',
      name: '气体制取（演示包）',
      species: [
        { id: 'CaCO3:v2g', formula: 'CaCO3', elementFormula: 'CaCO3', name: '碳酸钙（演示包）', pinyin: 'tansuangai', molarMass: 100.09, phase: 's', charge: 0, solidMorphology: 'powder', colorHex: '#ffffff' },
        { id: 'HCl:v2g', formula: 'HCl', elementFormula: 'HCl', name: '稀盐酸（演示包）', pinyin: 'xiyansuan', molarMass: 36.46, phase: 'aq', charge: 0, waterMiscible: true, defaultConcentrationM: 1, colorHex: '#ffffff' },
        { id: 'CaCl2:v2g', formula: 'CaCl2', elementFormula: 'CaCl2', name: '氯化钙（演示包）', pinyin: 'luhuagai', molarMass: 110.98, phase: 'aq', charge: 0, waterMiscible: true, colorHex: '#ffffff' },
        { id: 'CO2:v2g', formula: 'CO2', elementFormula: 'CO2', name: '二氧化碳（演示包）', pinyin: 'eryanghuatan', molarMass: 44.01, phase: 'g', charge: 0, colorHex: '#ffffff' },
        { id: 'H2O:v2g', formula: 'H2O', elementFormula: 'H2O', name: '水（演示包）', pinyin: 'shui', molarMass: 18.02, phase: 'aq', charge: 0, waterMiscible: true, colorHex: '#ffffff' },
      ],
      rules: [
        {
          id: 'v2g.carbonate-acid',
          category: 'decomposition',
          lhs: { 'CaCO3:v2g': 1, 'HCl:v2g': 2 },
          rhs: { 'CaCl2:v2g': 1, 'CO2:v2g': 1, 'H2O:v2g': 1 },
          baseRate: 40,
          activationFactor: 1.2,
          deltaH_kJPerMol: -15,
          medium: 'aq',
          equation: 'CaCO₃ + 2HCl → CaCl₂ + CO₂↑ + H₂O',
        },
      ],
    },
  },
]

/** Deliberately broken pack used to demonstrate detailed validation errors. */
export const INVALID_SAMPLE_PACK: Record<string, unknown> = {
  packVersion: 1,
  packId: 'v2-demo-broken',
  name: '错误示例包（用于查看校验信息）',
  species: [
    { id: 'X:v2broken', formula: 'H2O', elementFormula: 'H2O', name: '示例物种 X', pinyin: 'shili', molarMass: 18.02, phase: 'aq', charge: 0 },
    { id: 'X:v2broken', formula: 'H2O', elementFormula: 'H2O', name: '重复定义的物种 X', pinyin: 'shili', molarMass: 18.02, phase: 'aq', charge: 0 },
  ],
  rules: [
    {
      id: 'broken.rule',
      category: 'redox',
      lhs: { 'X:v2broken': 1 },
      rhs: { 'Y:v2broken': 1 },
      baseRate: 1,
      activationFactor: 1,
      deltaH_kJPerMol: 0,
      medium: 'aq',
      equation: 'X → Y（错误示例）',
    },
  ],
}

export function samplePackText(index = 0): string {
  const sample = SAMPLE_PLUGIN_PACKS[((index % SAMPLE_PLUGIN_PACKS.length) + SAMPLE_PLUGIN_PACKS.length) % SAMPLE_PLUGIN_PACKS.length]
  return JSON.stringify(sample.pack, null, 2)
}

export function invalidSamplePackText(): string {
  return JSON.stringify(INVALID_SAMPLE_PACK, null, 2)
}

export interface InstalledPackInfo {
  packId: string
  name: string
  speciesCount: number
  ruleCount: number
  rules: Array<{ id: string; category: string; equation?: string }>
}

/** Summary of packs currently installed in the core-sim plugin registry. */
export function installedPackInfos(): InstalledPackInfo[] {
  return installedPacks().map((pack) => ({
    packId: pack.packId,
    name: pack.name,
    speciesCount: pack.species.length,
    ruleCount: pack.rules.length,
    rules: pack.rules.map((rule) => ({ id: rule.id, category: rule.category, ...(rule.equation ? { equation: rule.equation } : {}) })),
  }))
}

export interface ParsedPluginPack { ok: boolean; raw?: unknown; errors: string[] }

/** Parse plugin pack JSON text into a raw object (schema/balance validation happens next). */
export function parsePluginPackText(text: string): ParsedPluginPack {
  const source = text.trim()
  if (!source) return { ok: false, errors: ['请先粘贴插件包 JSON 文本，或点击“填入示例包”。'] }
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch (error) {
    return { ok: false, errors: [`JSON 解析失败：${error instanceof Error ? error.message : String(error)}`] }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['插件包根节点必须是 JSON 对象'] }
  return { ok: true, raw, errors: [] }
}

/** Schema + species + element/charge balance validation through core-sim validatePack. */
export function validatePluginPack(raw: unknown): PackValidationResult {
  try {
    return validatePack(raw)
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : String(error)] }
  }
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

function packIdOf(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const packId = (raw as { packId?: unknown }).packId
  return typeof packId === 'string' && packId ? packId : undefined
}

export function storedPluginPacks(): unknown[] {
  const store = storage()
  if (!store) return []
  try {
    const raw = store.getItem(PLUGIN_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeStoredPluginPacks(list: unknown[]): boolean {
  const store = storage()
  if (!store) return false
  try {
    store.setItem(PLUGIN_STORAGE_KEY, JSON.stringify(list))
    return true
  } catch {
    return false
  }
}

export interface PluginInstallOutcome extends InstallResult {
  persisted: boolean
}

/** Validate + install through core-sim installPack, then persist the raw pack for reloads. */
export function installPluginPack(raw: unknown): PluginInstallOutcome {
  const packId = packIdOf(raw)
  if (packId && installedPacks().some((pack) => pack.packId === packId)) {
    return { ok: false, errors: [`插件包 ${packId} 已安装；如需更新请先卸载该包。`], persisted: false }
  }
  const result = installPack(raw)
  if (!result.ok) return { ...result, persisted: false }
  const stored = storedPluginPacks().filter((item) => packIdOf(item) !== packId)
  let persisted = false
  try {
    persisted = writeStoredPluginPacks([...stored, JSON.parse(JSON.stringify(raw))])
  } catch {
    persisted = false
  }
  return { ...result, persisted }
}

/** Remove one installed pack by rebuilding the registry from the remaining stored packs. */
export function uninstallPluginPack(packId: string): { ok: boolean; errors: string[] } {
  const stored = storedPluginPacks()
  const remaining = stored.filter((item) => packIdOf(item) !== packId)
  if (remaining.length === stored.length && !installedPacks().some((pack) => pack.packId === packId)) {
    return { ok: false, errors: [`未找到已安装的插件包：${packId}`] }
  }
  clearInstalledPacks()
  const errors: string[] = []
  for (const raw of remaining) {
    const result = installPack(raw)
    if (!result.ok) errors.push(...result.errors)
  }
  writeStoredPluginPacks(remaining)
  return { ok: errors.length === 0, errors }
}

/** Remove every installed pack from core-sim and clear persisted packs. */
export function clearAllPlugins(): boolean {
  clearInstalledPacks()
  return writeStoredPluginPacks([])
}

/** Re-install persisted packs (called once when the app boots / plugins dialog opens). */
export function restoreInstalledPacks(): { restored: number; errors: string[] } {
  const errors: string[] = []
  let restored = 0
  const installedIds = new Set(installedPacks().map((pack) => pack.packId))
  for (const raw of storedPluginPacks()) {
    const packId = packIdOf(raw)
    if (!packId || installedIds.has(packId)) continue
    const result = installPack(raw)
    if (result.ok) {
      restored++
      installedIds.add(packId)
    } else {
      errors.push(...result.errors)
    }
  }
  return { restored, errors }
}
