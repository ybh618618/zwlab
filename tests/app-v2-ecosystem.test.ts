import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as sim from '../src/core-sim/index'
import { clearInstalledPacks } from '../src/core-sim/index'
import type { SimEvent, WorldState } from '../src/core-sim/index'
import { SensorsPanel } from '../src/app-v2/ecosystem/dialogs/SensorsDialog'
import { MicroPanel } from '../src/app-v2/ecosystem/dialogs/MicroPanel'
import { CrystalDialog } from '../src/app-v2/ecosystem/dialogs/CrystalDialog'
import { SettingsDialog } from '../src/app-v2/ecosystem/dialogs/SettingsDialog'
import { ReportDialog } from '../src/app-v2/ecosystem/dialogs/ReportDialog'
import {
  SAMPLE_PLUGIN_PACKS,
  clearAllPlugins,
  installPluginPack,
  installedPackInfos,
  invalidSamplePackText,
  parsePluginPackText,
  restoreInstalledPacks,
  samplePackText,
  uninstallPluginPack,
  validatePluginPack,
} from '../src/app-v2/ecosystem/plugins'
import {
  buildShareUrl,
  clearShareHash,
  decodeShareHash,
  encodeWorldToHash,
  exportWorldJSON,
  importWorldJSON,
  readShareFromLocation,
} from '../src/app-v2/ecosystem/share'
import { archiveStorageAvailable, deleteV2Archive, getV2Archive, listV2Archives, openV2Archive, saveV2Archive } from '../src/app-v2/ecosystem/archive'
import { buildExperimentReport, escapeHtml, reportFileName, reportSummary, reportToHTML, reportToMarkdown } from '../src/app-v2/ecosystem/report'
import { collectSensorChannels, buildSensorChart, exportSensorText, formatSensorValue, primaryValue, sensorKindSpec } from '../src/app-v2/ecosystem/sensors'
import { DEFAULT_V2_EXTRAS, formatEquation, formatNumber, loadV2Extras, normalizeV2Extras, resetV2Extras, saveV2Extras } from '../src/app-v2/ecosystem/settings'

const run = (state: WorldState, command: sim.Command) => sim.applyCommand(state, command)
const add = (state: WorldState, vesselId: number, speciesId: string, opts: { mmol?: number; volumeMl?: number; concentrationM?: number } = {}) =>
  sim.applyCommand(state, { type: 'add-species', vesselId, speciesId, ...opts })
const v = (state: WorldState, id: number) => state.vessels.find((item) => item.id === id)!

function stubStorage() {
  const map = new Map<string, string>()
  const storage = {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value))
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
    clear: () => {
      map.clear()
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
  } as Storage
  vi.stubGlobal('localStorage', storage)
  return { map, storage }
}

afterEach(() => {
  clearAllPlugins()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function makeSampleWorld(name = '酸碱中和实验'): WorldState {
  let world = sim.createWorld(name)
  world = run(world, { type: 'add-vessel', vessel: sim.createVessel('beaker', 1, 0, 80) }).state
  world = add(world, 1, 'H2O', { volumeMl: 40 }).state
  world = add(world, 1, 'HCl', { mmol: 2 }).state
  world = run(world, { type: 'add-vessel', vessel: sim.createVessel('flask', 2, 120, 80) }).state
  return world
}

// ---------------- ecosystem live panels & UI copy ----------------

describe('v2 生态面板接线与界面文案', () => {
  it('SensorsPanel / MicroPanel / CrystalDialog / SettingsDialog / ReportDialog 均可无 DOM 渲染且不含开发术语', () => {
    const htmls = [
      renderToStaticMarkup(createElement(SensorsPanel)),
      renderToStaticMarkup(createElement(MicroPanel)),
      renderToStaticMarkup(createElement(CrystalDialog)),
      renderToStaticMarkup(createElement(SettingsDialog)),
      renderToStaticMarkup(createElement(ReportDialog)),
    ]
    const labels = ['SensorsPanel', 'MicroPanel', 'CrystalDialog', 'SettingsDialog', 'ReportDialog']
    const jargon = /\b(core-sim|WorldState|WebGL2 桥接|JSON AST|legacyVessel|evaluateTask)\b/
    htmls.forEach((html, idx) => {
      expect(html.length, labels[idx]).toBeGreaterThan(20)
      expect(html, labels[idx]).not.toMatch(jargon)
    })

    // Key live controls exist in SettingsDialog
    const settingsHtml = htmls[3]
    expect(settingsHtml).toContain('data-v2-action="setting-theme-dark"')
    expect(settingsHtml).toContain('data-v2-action="setting-bg-white"')
    expect(settingsHtml).toContain('data-v2-action="setting-cobalt"')
    expect(settingsHtml).toContain('data-v2-action="setting-built-in-heat"')
    expect(settingsHtml).toContain('data-v2-action="setting-observation-mode"')
    expect(settingsHtml).toContain('data-v2-action="setting-show-equations"')
    expect(settingsHtml).toContain('data-v2-action="setting-volume"')
    expect(settingsHtml).toContain('data-v2-action="setting-continuous-sound"')

    // MicroPanel & CrystalDialog render cleanly with real viewers wired in architecture-v2.test.ts
    expect(htmls[1]).toContain('微观')
    expect(htmls[2]).toContain('晶体')
    // ReportDialog works cleanly with no preset courses
    expect(htmls[4]).toContain('实验报告')
    expect(htmls[4]).not.toContain('任务完成情况')
  })
})

// ---------------- plugins ----------------

describe('v2 插件校验与安装（core-sim 真实接入）', () => {
  it('内置示例包均通过 validatePack；错误示例给出重复 ID 与未知物种等详细信息', () => {
    expect(SAMPLE_PLUGIN_PACKS.length).toBeGreaterThanOrEqual(2)
    for (const sample of SAMPLE_PLUGIN_PACKS) {
      const result = validatePluginPack(sample.pack)
      expect(result.ok, `${sample.id}: ${result.errors.join(';')}`).toBe(true)
      expect(result.pack?.packId).toBe(sample.pack.packId)
    }
    const bad = validatePluginPack(JSON.parse(invalidSamplePackText()))
    expect(bad.ok).toBe(false)
    expect(bad.errors.join(' ')).toContain('物种 ID 重复')
    expect(bad.errors.join(' ')).toContain('未知物种')
    const parsedBad = parsePluginPackText('{ not json')
    expect(parsedBad.ok).toBe(false)
    expect(parsedBad.errors[0]).toContain('JSON 解析失败')
    expect(parsePluginPackText('').ok).toBe(false)
    expect(samplePackText(0)).toContain('v2-demo-neutralization')
  })

  it('元素守恒与电荷守恒校验能指明破坏的元素/电荷', () => {
    const pack = {
      packVersion: 1,
      packId: 'v2-test-balance',
      name: '守恒校验包',
      species: [
        { id: 'H2O:v2bal', formula: 'H2O', elementFormula: 'H2O', name: '水（校验）', pinyin: 'shui', molarMass: 18.02, phase: 'aq', charge: 0 },
        { id: 'O2:v2bal', formula: 'O2', elementFormula: 'O2', name: '氧气（校验）', pinyin: 'yangqi', molarMass: 32, phase: 'g', charge: 0 },
        { id: 'NaPlus:v2bal', formula: 'Na', elementFormula: 'Na', name: '钠离子（校验）', pinyin: 'na', molarMass: 23, phase: 'aq', charge: 1 },
        { id: 'ClMinus:v2bal', formula: 'Cl', elementFormula: 'Cl', name: '氯离子（校验）', pinyin: 'lv', molarMass: 35.45, phase: 'aq', charge: -1 },
      ],
      rules: [
        { id: 'v2bal.element', category: 'redox', lhs: { 'H2O:v2bal': 1 }, rhs: { 'O2:v2bal': 1 }, baseRate: 1, activationFactor: 1, deltaH_kJPerMol: 0, medium: 'aq' },
        { id: 'v2bal.charge', category: 'redox', lhs: { 'NaPlus:v2bal': 1 }, rhs: { 'ClMinus:v2bal': 1 }, baseRate: 1, activationFactor: 1, deltaH_kJPerMol: 0, medium: 'aq' },
      ],
    }
    const result = validatePluginPack(pack)
    expect(result.ok).toBe(false)
    const text = result.errors.join(' ')
    expect(text).toContain('元素 H 不守恒')
    expect(text).toContain('元素 O 不守恒')
    expect(text).toContain('电荷不守恒')
  })

  it('安装中和包后新规则立即参与反应并持久化；clear/restore 可恢复与卸载', () => {
    const { map } = stubStorage()
    const result = installPluginPack(SAMPLE_PLUGIN_PACKS[0].pack)
    expect(result.ok, result.errors.join(';')).toBe(true)
    expect(result.persisted).toBe(true)
    expect(result.installed).toMatchObject({ packId: 'v2-demo-neutralization', species: 4, rules: 1 })
    expect(installedPackInfos().map((info) => info.packId)).toContain('v2-demo-neutralization')
    expect(JSON.parse(map.get('zhiwei.v2.plugins') ?? '[]')).toHaveLength(1)
    // 重复安装同一包应被拒绝
    expect(installPluginPack(SAMPLE_PLUGIN_PACKS[0].pack).ok).toBe(false)

    let world = sim.applyCommand(sim.createWorld(), { type: 'add-vessel', vessel: sim.createVessel('beaker', 1) }).state
    world = add(world, 1, 'HCl:v2demo', { volumeMl: 10, concentrationM: 0.1 }).state
    world = add(world, 1, 'NaOH:v2demo', { volumeMl: 10, concentrationM: 0.1 }).state
    const eq = sim.runUntilEquilibrium(world, 5)
    expect(v(eq.state, 1).chem.aqueous?.species['NaCl:v2demo'] ?? 0).toBeGreaterThan(0.1)
    expect(v(eq.state, 1).chem.aqueous?.species['H2O:v2demo'] ?? 0).toBeGreaterThan(0.1)

    // 模拟页面重载：清空内存注册表（不动本机存储），restore 后规则仍生效
    clearInstalledPacks()
    expect(installedPackInfos()).toHaveLength(0)
    const restored = restoreInstalledPacks()
    expect(restored.restored).toBe(1)
    expect(installedPackInfos()[0].packId).toBe('v2-demo-neutralization')
    // 卸载唯一插件包会清空存储与注册表
    const uninstalled = uninstallPluginPack('v2-demo-neutralization')
    expect(uninstalled.ok).toBe(true)
    expect(installedPackInfos()).toHaveLength(0)
    expect(JSON.parse(map.get('zhiwei.v2.plugins') ?? '[]')).toHaveLength(0)
  })

  it('沉淀包与气体制取包安装后规则真实参与模拟', () => {
    stubStorage()
    expect(installPluginPack(SAMPLE_PLUGIN_PACKS[1].pack).ok).toBe(true)
    expect(installPluginPack(SAMPLE_PLUGIN_PACKS[2].pack).ok).toBe(true)
    let world = sim.applyCommand(sim.createWorld(), { type: 'add-vessel', vessel: sim.createVessel('beaker', 1) }).state
    world = add(world, 1, 'AgNO3:v2p', { volumeMl: 10, concentrationM: 0.1 }).state
    const precipAdded = add(world, 1, 'NaCl:v2p', { volumeMl: 10, concentrationM: 0.1 })
    world = precipAdded.state
    const precipEq = sim.runUntilEquilibrium(world, 5)
    expect(v(precipEq.state, 1).chem.solids.some((solid) => solid.speciesId === 'AgCl:v2p' && solid.mmol > 0.05)).toBe(true)
    expect(precipEq.events.some((event) => event.type === 'precipitation')).toBe(true)

    let gasWorld = sim.applyCommand(sim.createWorld(), { type: 'add-vessel', vessel: sim.createVessel('flask', 2) }).state
    gasWorld = add(gasWorld, 2, 'CaCO3:v2g', { mmol: 2 }).state
    gasWorld = add(gasWorld, 2, 'HCl:v2g', { volumeMl: 20, concentrationM: 1 }).state
    const gasEq = sim.runUntilEquilibrium(gasWorld, 5)
    expect(v(gasEq.state, 2).chem.gasMmol['CO2:v2g'] ?? 0).toBeGreaterThan(0.1)
    expect(v(gasEq.state, 2).chem.aqueous?.species['CaCl2:v2g'] ?? 0).toBeGreaterThan(0.1)
  })
})

// ---------------- share / import / export ----------------

describe('v2 分享链接与 JSON 导入导出', () => {
  it('exportWorldJSON → importWorldJSON 往返一致，并校验 worldStateSchema', () => {
    const world = makeSampleWorld('制取二氧化碳')
    const json = exportWorldJSON(world)
    expect(json).toContain('"schemaVersion": 2')
    const imported = importWorldJSON(json)
    expect(imported.ok).toBe(true)
    expect(imported.world?.name).toBe(world.name)
    expect(imported.world?.vessels).toHaveLength(world.vessels.length)
    // 紧凑导出同样可导入
    expect(importWorldJSON(exportWorldJSON(world, false)).ok).toBe(true)
    // 兼容 { world } 包装
    const wrapped = importWorldJSON(JSON.stringify({ format: 'zhiwei.v2.world', world }))
    expect(wrapped.ok).toBe(true)
    expect(wrapped.world?.name).toBe(world.name)
  })

  it('非法 JSON / 结构不合法给出可读错误，不污染 store', () => {
    expect(importWorldJSON('').ok).toBe(false)
    const broken = importWorldJSON('{ not-json')
    expect(broken.ok).toBe(false)
    expect(broken.errors[0]).toContain('JSON 解析失败')
    const invalid = importWorldJSON(JSON.stringify({ schemaVersion: 1, name: 'old' }))
    expect(invalid.ok).toBe(false)
    expect(invalid.errors.length).toBeGreaterThan(0)
    expect(invalid.world).toBeUndefined()
    const missing = importWorldJSON(JSON.stringify({ schemaVersion: 2 }))
    expect(missing.ok).toBe(false)
  })

  it('encodeWorldToHash / decodeShareHash / buildShareUrl / readShareFromLocation 往返', () => {
    const world = makeSampleWorld('萃取碘水')
    const hash = encodeWorldToHash(world)
    expect(hash.startsWith('v2=')).toBe(true)
    expect(hash).not.toContain('#')
    expect(decodeShareHash(`#${hash}`)?.name).toBe(world.name)
    const link = buildShareUrl(world, 'https://example.com/lab?x=1')
    expect(link.url.startsWith('https://example.com/lab?x=1#v2=')).toBe(true)
    expect(link.tooLong).toBe(false)
    expect(link.hash).toBe(hash)
    expect(decodeShareHash(link.url)?.name).toBe(world.name)
    expect(readShareFromLocation(`#${hash}`)?.name).toBe(world.name)
    expect(readShareFromLocation(link.url)?.name).toBe(world.name)
    expect(decodeShareHash('')).toBeNull()
    expect(decodeShareHash('#v2=@@not-base64@@')).toBeNull()
    expect(decodeShareHash('#v2=' + btoa('{"schemaVersion":1}').replace(/=+$/, ''))).toBeNull()
    expect(readShareFromLocation('#nothing=1')).toBeNull()
  })

  it('分享只携带实验场景（丢弃采样缓存），打开后 sensors.samples 为空对象', () => {
    const base = makeSampleWorld('酸碱中和')
    const withSamples: WorldState = {
      ...base,
      sensors: { running: true, channels: ['ph:1'], samples: { 'ph:1': [{ t: 0, ph: 1 }, { t: 1000, ph: 7 }] }, capacity: 2000 },
    }
    const decoded = decodeShareHash('#' + encodeWorldToHash(withSamples))!
    expect(decoded.name).toBe(base.name)
    expect(decoded.vessels).toHaveLength(base.vessels.length)
    expect(decoded.sensors.samples).toEqual({})
  })

  it('clearShareHash 通过 history.replaceState 清掉地址栏 hash', () => {
    const replaceState = vi.fn()
    vi.stubGlobal('window', { location: { pathname: '/app', search: '?a=1', hash: '#v2=abc', href: 'http://localhost/app?a=1#v2=abc' }, history: { replaceState } })
    clearShareHash()
    expect(replaceState).toHaveBeenCalledWith(null, '', '/app?a=1')
  })
})

// ---------------- archive ----------------

describe('v2 归档（复用 runtime zhiwei.v2.archives 存储）', () => {
  it('保存 / 列表 / 读取 / 删除归档，并写入共享存储键', () => {
    const { map } = stubStorage()
    expect(archiveStorageAvailable()).toBe(true)
    const world = makeSampleWorld('粗盐提纯归档源')
    const meta = saveV2Archive(world, '粗盐提纯归档')
    expect(meta).not.toBeNull()
    expect(meta!.name).toBe('粗盐提纯归档')
    expect(meta!.vesselCount).toBe(world.vessels.length)
    expect(meta!.timeMs).toBe(world.timeMs)
    const raw = JSON.parse(map.get('zhiwei.v2.archives') ?? '[]')
    expect(Array.isArray(raw)).toBe(true)
    expect(raw[0]).toMatchObject({ id: meta!.id, name: '粗盐提纯归档' })
    expect(raw[0].world?.schemaVersion).toBe(2)

    const saved = listV2Archives()
    expect(saved).toHaveLength(1)
    expect(saved[0].id).toBe(meta!.id)
    const record = getV2Archive(meta!.id)
    expect(record?.meta.name).toBe('粗盐提纯归档')
    // 归档名写入 world.name（runtime saveArchive 语义）
    expect(openV2Archive(meta!.id)?.name).toBe('粗盐提纯归档')
    // 未命名时使用 world.name
    const second = saveV2Archive(world)
    expect(second?.name).toBe(world.name)
    expect(listV2Archives()).toHaveLength(2)
    // 按 savedAt 降序
    expect(listV2Archives()[0].savedAt).toBeGreaterThanOrEqual(listV2Archives()[1].savedAt)
    expect(deleteV2Archive(meta!.id)).toBe(true)
    expect(deleteV2Archive(meta!.id)).toBe(false)
    expect(listV2Archives()).toHaveLength(1)
    expect(openV2Archive('missing')).toBeNull()
  })

  it('存储不可用时保存归档返回 null 而不抛错', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(saveV2Archive(sim.createWorld('无存储'))).toBeNull()
    expect(archiveStorageAvailable()).toBe(false)
  })
})

// ---------------- report ----------------

describe('v2 实验报告', () => {
  const buildRichWorld = (): WorldState => {
    const base = makeSampleWorld('酸碱中和实验')
    return {
      ...base,
      notes: '记录：注意 <script>alert(1)</script> 注入测试',
      compliance: [
        { id: 'c-1', atMs: 1000, severity: 'warning', code: 'no-goggle', title: '未佩戴护目镜', detail: '进行加热操作时应佩戴护目镜', vesselId: 1, penalty: 8 },
      ],
      sensors: {
        running: false,
        channels: ['ph:1', 'temperature:1'],
        samples: {
          'ph:1': [{ t: 0, ph: 1 }, { t: 1000, ph: 7 }],
          'temperature:1': [{ t: 0, temperatureC: 25 }, { t: 1000, temperatureC: 31.5 }],
        },
        capacity: 2000,
      },
    }
  }

  it('报告包含实验概述、器材与试剂、反应方程式与现象、合规、传感器与结论', () => {
    const world = buildRichWorld()
    const events: SimEvent[] = [
      { type: 'precipitation', atMs: 600, vesselId: 1, severity: 'info', message: '氯化银 沉淀生成' },
      { type: 'gas-evolve', atMs: 700, vesselId: 1, severity: 'info', message: '二氧化碳 生成' },
      { type: 'notice', atMs: 800, vesselId: 1, severity: 'info', message: 'CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O' },
    ]
    const logs = [
      { atMs: 500, text: '向烧杯中加入 <b>盐酸</b> 20 mL', severity: 'info' },
      { atMs: 900, text: '开启加热，注意观察气泡', severity: 'warning' },
    ]
    const report = buildExperimentReport({ world, logs, events, generatedAt: 1700000000000 })
    expect(report.title).toContain('实验报告')
    expect(report.worldName).toBe(world.name)
    expect(report.markdown).toContain('# 知微化学 2.0 · 实验报告')
    expect(report.markdown).toContain('## 1. 实验概述')
    expect(report.markdown).toContain('## 2. 实验器材与试剂')
    expect(report.markdown).toContain('## 3. 反应方程式与现象记录')
    expect(report.markdown).toContain('## 4. 合规与安全记录')
    expect(report.markdown).toContain('## 5. 传感器数据')
    expect(report.markdown).toContain('## 6. 实验结论与反思')
    expect(report.markdown).not.toContain('任务完成情况')
    expect(report.markdown).toContain('未佩戴护目镜')
    expect(report.markdown).toContain('沉淀生成 ×1')
    expect(report.markdown).toContain('气泡/气体生成 ×1')
    expect(report.markdown).toContain('CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O')
    expect(report.markdown).toContain('烧杯 · pH')
    expect(report.markdown).toContain('2 个数据点')
    expect(report.stats).toMatchObject({ vessels: world.vessels.length, logs: 2, events: 3, compliance: 1, sensorChannels: 2, sensorSamples: 4 })
    expect(reportSummary(report)).toContain('2 条日志')

    expect(report.html.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(report.html).toContain('<table>')
    expect(report.html).toContain('未佩戴护目镜')
    expect(report.html).toContain('&lt;b&gt;盐酸&lt;/b&gt;')
    expect(report.html).not.toContain('<b>盐酸</b>')
    expect(report.html).not.toContain('<script>alert(1)</script>')
    expect(report.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(reportToMarkdown(report)).toBe(report.markdown)
    expect(reportToHTML(report)).toBe(report.html)
    expect(reportFileName(report, 'md')).toMatch(/-实验报告\.md$/)
    expect(reportFileName(report, 'html')).toMatch(/-实验报告\.html$/)
  })

  it('ASCII 方程符号与科学计数法设置生效；空实验也能生成报告', () => {
    const world = buildRichWorld()
    const ascii = buildExperimentReport({
      world,
      logs: [{ atMs: 1, text: 'CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O' }],
      equationSymbols: 'ascii',
      scientificNotation: true,
    })
    expect(ascii.markdown).toContain('CH3COOH + C2H5OH <=> CH3COOC2H5 + H2O')
    expect(ascii.markdown).not.toContain('⇌')
    const empty = buildExperimentReport({ world: sim.createWorld('空实验') })
    expect(empty.markdown).toContain('空实验')
    expect(empty.markdown).toContain('当前实验台没有器材')
    expect(empty.markdown).toContain('未记录到违规操作')
    expect(empty.markdown).toContain('未记录传感器数据')
    expect(empty.stats).toMatchObject({ vessels: 0, logs: 0, events: 0, compliance: 0 })
    expect(escapeHtml('<a href="x">&\'')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;')
  })
})

// ---------------- sensors ----------------

describe('v2 传感器数据与导出', () => {
  const sensorWorld = (): WorldState => {
    const base = makeSampleWorld()
    return {
      ...base,
      vessels: base.vessels.map((vessel) => (vessel.id === 1 ? { ...vessel, probe: { kind: 'ph' as const, active: true } } : vessel)),
      sensors: {
        running: true,
        channels: ['temperature:1', 'ph:1'],
        samples: {
          'temperature:1': [{ t: 0, temperatureC: 25 }, { t: 500, temperatureC: 40 }, { t: 1000, temperatureC: 30 }],
          'ph:1': [{ t: 0, ph: 1 }, { t: 500, ph: 7 }, { t: 1000, ph: 7.2 }],
        },
        capacity: 2000,
      },
    }
  }

  it('通道聚合：样本数、最新值、范围与活动探针状态', () => {
    const world = sensorWorld()
    const channels = collectSensorChannels(world)
    expect(channels.map((channel) => channel.channel)).toEqual(['temperature:1', 'ph:1'])
    const temp = channels[0]
    expect(temp.label).toContain('烧杯')
    expect(temp.label).toContain('温度')
    expect(temp.count).toBe(3)
    expect(temp.latest).toBe(30)
    expect(temp.min).toBe(25)
    expect(temp.max).toBe(40)
    expect(temp.active).toBe(false)
    const ph = channels[1]
    expect(ph.latest).toBe(7.2)
    expect(ph.min).toBe(1)
    expect(ph.active).toBe(true)
    expect(formatSensorValue('ph', 7.2)).toBe('7.2')
    expect(formatSensorValue('temperature', 31.55)).toBe('31.6 °C')
    expect(formatSensorValue('voltage', undefined)).toBe('—')
    expect(primaryValue('pressure', { t: 0, pressureKPa: 101.3 })).toBe(101.3)
    expect(primaryValue('ph', { t: 0, temperatureC: 25 })).toBeUndefined()
    expect(sensorKindSpec('ph').label).toBe('pH')
  })

  it('曲线模型：多通道、坐标落点、空数据与单点处理', () => {
    const world = sensorWorld()
    const chart = buildSensorChart(world, { channels: ['temperature:1', 'ph:1'] })
    expect(chart.hasData).toBe(true)
    expect(chart.series).toHaveLength(2)
    expect(chart.yTicks).toHaveLength(5)
    expect(chart.xTicks).toHaveLength(3)
    const tempSeries = chart.series[0]
    expect(tempSeries.points).toHaveLength(3)
    for (const point of tempSeries.points) {
      expect(point.x).toBeGreaterThanOrEqual(chart.pad.left)
      expect(point.x).toBeLessThanOrEqual(chart.width - chart.pad.right)
      expect(point.y).toBeGreaterThanOrEqual(chart.pad.top)
      expect(point.y).toBeLessThanOrEqual(chart.height - chart.pad.bottom)
    }
    // 仅选择 pH 通道时只返回一条序列
    const single = buildSensorChart(world, { channels: ['ph:1'] })
    expect(single.series).toHaveLength(1)
    expect(single.series[0].channel).toBe('ph:1')
    const empty = buildSensorChart(makeSampleWorld())
    expect(empty.hasData).toBe(false)
    expect(empty.series).toHaveLength(0)
    // 单个采样点也能表达（范围自动扩展）
    const onePoint = buildSensorChart({ ...world, sensors: { ...world.sensors, samples: { 'ph:1': [{ t: 0, ph: 7 }] } } }, { channels: ['ph:1'] })
    expect(onePoint.hasData).toBe(true)
    expect(onePoint.maxV).toBeGreaterThan(onePoint.minV)
  })

  it('CSV / SVG 导出委托 core-sim sensors；无数据时给出错误', () => {
    const world = sensorWorld()
    const csv = exportSensorText(world, 'csv')
    expect(csv.ok).toBe(true)
    const csvLines = csv.text.trim().split('\n')
    expect(csvLines[0]).toBe('t_ms,temperature:1,ph:1')
    expect(csvLines).toHaveLength(4)
    expect(csvLines[1]).toContain('25')
    expect(csvLines[2]).toContain('40')
    expect(csv.text).toContain('7.2')
    // 只导出指定通道
    const onlyPh = exportSensorText(world, 'csv', ['ph:1'])
    expect(onlyPh.ok).toBe(true)
    expect(onlyPh.text.trim().split('\n')[0]).toBe('t_ms,ph:1')
    expect(onlyPh.text).not.toContain('temperature')
    const svg = exportSensorText(world, 'svg')
    expect(svg.ok).toBe(true)
    expect(svg.text).toContain('<svg')
    expect(svg.text).toContain('<polyline')
    expect(svg.text).toContain('ph:1')
    expect(svg.text).toContain('temperature:1')
    const none = exportSensorText(makeSampleWorld(), 'csv')
    expect(none.ok).toBe(false)
    expect(none.errors[0]).toContain('尚无传感器采样数据')
    const noneSvg = exportSensorText(makeSampleWorld(), 'svg')
    expect(noneSvg.ok).toBe(false)
  })
})

// ---------------- settings ----------------

describe('v2 设置（额外偏好）', () => {
  it('normalizeV2Extras 对缺省/非法值回落并 clamp 爆炸时长', () => {
    expect(normalizeV2Extras(undefined)).toEqual(DEFAULT_V2_EXTRAS)
    expect(normalizeV2Extras({ background: 'grid', explosionDurationMs: 99999, equationSymbols: 'ascii', scientificNotation: true, cobaltGlass: true })).toEqual({
      background: 'grid',
      explosionDurationMs: 3000,
      equationSymbols: 'ascii',
      scientificNotation: true,
      cobaltGlass: true,
    })
    expect(normalizeV2Extras({ background: 'nope', explosionDurationMs: 1, equationSymbols: 'xxx' })).toMatchObject({ background: 'studio', explosionDurationMs: 200, equationSymbols: 'unicode' })
  })

  it('loadV2Extras / saveV2Extras / resetV2Extras 持久化到 zhiwei.v2.settings', () => {
    const { map } = stubStorage()
    expect(loadV2Extras()).toEqual(DEFAULT_V2_EXTRAS)
    const next = saveV2Extras({ background: 'paper', cobaltGlass: true, explosionDurationMs: 1200 })
    expect(next.background).toBe('paper')
    expect(next.cobaltGlass).toBe(true)
    expect(next.explosionDurationMs).toBe(1200)
    expect(JSON.parse(map.get('zhiwei.v2.settings') ?? '{}').background).toBe('paper')
    expect(loadV2Extras().cobaltGlass).toBe(true)
    const reset = resetV2Extras()
    expect(reset).toEqual(DEFAULT_V2_EXTRAS)
    expect(loadV2Extras()).toEqual(DEFAULT_V2_EXTRAS)
  })

  it('formatEquation 与 formatNumber 按设置转换', () => {
    expect(formatEquation('CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O', 'unicode')).toContain('⇌')
    expect(formatEquation('CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O', 'ascii')).toBe('CH3COOH + C2H5OH <=> CH3COOC2H5 + H2O')
    expect(formatEquation('2H₂ + O₂ → 2H₂O↑', 'ascii')).toBe('2H2 + O2 -> 2H2O^')
    expect(formatNumber(7, false)).toBe('7')
    expect(formatNumber(7.2, false)).toBe('7.2')
    expect(formatNumber(0.000123, true)).toContain('×10^-4')
    expect(formatNumber(123456, true)).toContain('×10^5')
    expect(formatNumber(0.000123, false, 4)).toBe('0.0001')
    expect(formatNumber(Number.NaN, true)).toBe('—')
  })
})
