import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blank } from '../src/model/store'
import { make, insert } from '../src/model/engine'
import {
  CONSOLE_KEY,
  LEGACY_FILES_KEY,
  createFolder,
  deleteFolder,
  duplicateExperiment,
  exportCorruptText,
  getConsoleSync,
  importLabText,
  initConsole,
  listFolders,
  moveExperiment,
  parseImportText,
  parseLegacyFiles,
  purgeExpiredTrash,
  reloadConsole,
  removeCorrupt,
  renameExperiment,
  resetConsoleCache,
  restoreExperiment,
  saveExperiment,
  searchExperiments,
  serializeBundle,
  serializeExperiment,
  trashExperiment,
} from '../src/app-ui/console/storage'
import { decodeHashToLab, encodeLabToHash, buildShareUrl, importShareFromText } from '../src/app-ui/console/urlShare'
import { buildMarkdownReport, buildPrintableHtmlReport, assessLabCompliance, downloadTextFile } from '../src/app-ui/console/report'
import { importPluginText, listPlugins, removePlugin, validatePack, exportPluginBundle, templatePluginPack, PLUGINS_KEY } from '../src/app-ui/console/plugins'

class MemoryStorage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  clear() {
    this.map.clear()
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null
  }
  removeItem(key: string) {
    this.map.delete(key)
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value))
  }
}

let storage: MemoryStorage
let lab: ReturnType<typeof blank>

function sampleLab(name = '实验') {
  const l = blank(name)
  const beaker = make('beaker', 1, 0, 0)
  insert(beaker, 'CuSO4', 100)
  l.items = [beaker]
  l.serial = 1
  l.notes = `${name} 笔记`
  return l
}

beforeEach(() => {
  storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  resetConsoleCache()
  lab = sampleLab()
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetConsoleCache()
})

describe('分层控制台存储', () => {
  it('坏档逐条隔离，不连累其他存档，并保留原始 JSON 导出', async () => {
    const good = { id: 'good', name: '好档', lab: sampleLab('好档'), folderId: null, createdAt: 1, updatedAt: 1 }
    const bad = { id: 'bad', name: '坏档', lab: { ...sampleLab('坏档'), items: [{ key: 'nope' }] }, createdAt: 2, updatedAt: 2 }
    storage.setItem(CONSOLE_KEY, JSON.stringify({ experiments: [good, bad], folders: [], corrupt: [] }))
    const data = await initConsole()
    expect(data.experiments.map((e) => e.id)).toEqual(['good'])
    expect(data.corrupt).toHaveLength(1)
    expect(data.corrupt[0].raw).toContain('坏档')
    expect(exportCorruptText(data)).toContain('坏档')
    await removeCorrupt(data.corrupt[0].key)
    expect(getConsoleSync().corrupt).toHaveLength(0)
  })

  it('旧 localStorage 整表坏档不会清空有效存档', () => {
    const goodA = sampleLab('A')
    const goodB = sampleLab('B')
    const result = parseLegacyFiles(JSON.stringify([goodA, { version: 1, name: '坏档', items: [{ key: 'nope' }] }, goodB]))
    expect(result.valid.map((l) => l.name)).toEqual(['A', 'B'])
    expect(result.corrupt).toHaveLength(1)
    expect(parseLegacyFiles('not json').valid).toEqual([])
    expect(parseLegacyFiles('not json').corrupt[0].raw).toBe('not json')
  })

  it('旧存档可迁移到控制台，同时保留坏档隔离', async () => {
    storage.setItem(LEGACY_FILES_KEY, JSON.stringify([sampleLab('旧档'), { version: 1, name: '坏档', items: [{ key: 'nope' }] }]))
    const data = await initConsole()
    expect(data.experiments.map((e) => e.name)).toEqual(['旧档'])
    expect(data.corrupt).toHaveLength(1)
    expect(data.experiments[0].thumbnail).toMatch(/^data:image\/svg\+xml/)
  })

  it('保存、搜索、文件夹、复制、移动、重命名、回收站与 30 天清理', async () => {
    await initConsole()
    const exp = await saveExperiment(sampleLab('硫酸铜实验'), { thumbnail: 'data:image/png;base64,AAA' })
    expect(exp.name).toBe('硫酸铜实验')
    expect(exp.thumbnail).toBe('data:image/png;base64,AAA')
    expect(await searchExperiments('硫酸铜')).toHaveLength(1)
    expect(await searchExperiments('不存在的关键词')).toHaveLength(0)
    const folder = await createFolder('高一化学')
    expect(folder).toBeTruthy()
    expect(await listFolders()).toHaveLength(1)
    await moveExperiment(exp.id, folder!.id)
    await renameExperiment(exp.id, '改名后的实验')
    const copy = await duplicateExperiment(exp.id)
    expect(copy?.name).toBe('改名后的实验 副本')
    expect(copy?.lab.items).toHaveLength(1)
    // deep copy on duplicate/save: mutating original lab later does not mutate stored data
    const original = sampleLab('原实验')
    const saved = await saveExperiment(original)
    original.name = '被修改'
    expect((await reloadConsole()).experiments.find((e) => e.id === saved.id)?.lab.name).toBe('原实验')
    await trashExperiment(saved.id)
    await reloadConsole()
    expect((await searchExperiments('', { includeTrash: true })).find((e) => e.id === saved.id)?.trashedAt).toBeTruthy()
    await restoreExperiment(saved.id)
    await reloadConsole()
    expect((await searchExperiments('')).some((e) => e.id === saved.id)).toBe(true)
    // 30 天回收站保留
    const data = getConsoleSync()
    const victim = data.experiments.find((e) => e.id === saved.id)!
    victim.trashedAt = Date.now() - 31 * 24 * 3600 * 1000
    expect(await purgeExpiredTrash()).toBeGreaterThanOrEqual(1)
    await deleteFolder(folder!.id)
    expect((await reloadConsole()).folders).toHaveLength(0)
  })

  it('导入导出 .nblab.json 与批量 bundle，坏条目逐条报告', async () => {
    const text = serializeExperiment(lab, { name: '导出实验' })
    expect(JSON.parse(text)).toMatchObject({ format: 'nblab', version: 2, name: '导出实验' })
    const parsed = parseImportText(text)
    expect(parsed.labs).toHaveLength(1)
    expect(parsed.labs[0].name).toBe('导出实验')
    const bad = parseImportText(JSON.stringify({ format: 'nblab', version: 2, lab: { version: 1, items: [{ key: 'nope' }] } }))
    expect(bad.labs).toHaveLength(0)
    expect(bad.errors.length).toBeGreaterThan(0)
    const bundle = serializeBundle([
      { id: 'a', name: 'A', lab: sampleLab('A'), folderId: null, createdAt: 1, updatedAt: 1 },
      { id: 'b', name: 'B', lab: sampleLab('B'), folderId: null, createdAt: 1, updatedAt: 1 },
    ])
    await initConsole()
    const imported = await importLabText(bundle)
    expect(imported.ok).toBe(true)
    expect(imported.experiments).toHaveLength(2)
    expect(getConsoleSync().experiments.filter((e) => !e.trashedAt)).toHaveLength(2)
  })
})

describe('URL 分享与报告', () => {
  it('deflate-raw + Base64URL 分享可往返，且坏数据被拒绝', async () => {
    const payload = await encodeLabToHash(lab)
    expect(payload).toMatch(/^nblab1[zu]\./)
    const decoded = await decodeHashToLab(payload)
    expect(decoded).toEqual(lab)
    const url = await buildShareUrl(lab, 'https://example.test/lab')
    expect(url).toContain('#share=nblab1')
    expect(await importShareFromText(url)).toEqual(lab)
    await expect(decodeHashToLab('nblab1z.%%%')).rejects.toThrow()
    await expect(decodeHashToLab('bad.prefix')).rejects.toThrow('不是有效的')
  })

  it('Markdown 与打印 HTML 报告包含基本信息、截图、初终态、曲线、时间轴、规范评分与结论', () => {
    const initial = sampleLab('初态')
    initial.items[0].vol = 10
    const final = sampleLab('终态')
    final.items[0].vol = 20
    final.curve = { from: 1, to: 2, points: [[0, 7], [5, 4], [10, 8]] }
    final.logs.push({ time: '10:00:00', text: '模拟事故：爆炸', type: 'incident' })
    final.logs.push({ time: '10:00:01', text: '中和反应', type: 'rx', rule: 0 })
    const md = buildMarkdownReport({
      lab: final,
      initial,
      thumbnail: 'data:image/png;base64,AAA',
      equationSymbol: '⇌',
      studentConclusion: '我的结论',
      generatedAt: '2026-01-01 10:00',
    })
    for (const heading of ['基本信息', '台面截图', '初态与终态', '过程曲线', '方程式与现象时间轴', '规范评分', '学生结论']) {
      expect(md).toContain(heading)
    }
    expect(md).toContain('data:image/png;base64,AAA')
    expect(md).toContain('我的结论')
    expect(md).toContain('20 mL')
    expect(md).toContain('⇌')
    const html = buildPrintableHtmlReport({ lab: final, initial, thumbnail: 'data:image/png;base64,AAA' })
    expect(html).toContain('<!doctype html>')
    expect(html).toContain('@media print')
    expect(html).toContain('<svg')
    expect(assessLabCompliance(final).score).toBeLessThan(100)
    expect(downloadTextFile('x.md', md)).toBe(false) // no DOM in node
  })
})

describe('插件包 UI 逻辑', () => {
  it('校验、导入、启用、移除与导出 .nblab-pack.json', () => {
    storage.setItem(PLUGINS_KEY, '[]')
    expect(validatePack({ format: 'nope' }).ok).toBe(false)
    const pack = templatePluginPack()
    expect(validatePack(pack).ok).toBe(true)
    const result = importPluginText(JSON.stringify(pack))
    expect(result.ok).toBe(true)
    expect(listPlugins()).toHaveLength(1)
    expect(listPlugins()[0].enabled).toBe(true)
    const bundle = JSON.parse(exportPluginBundle())
    expect(bundle.format).toBe('nblab-pack-bundle')
    expect(bundle.items).toHaveLength(1)
    removePlugin(pack.id)
    expect(listPlugins()).toHaveLength(0)
  })
})
