import { hasBottleCap, insert, make } from '../../model/engine'
import { textbooks } from '../../model/textbook'
import { schema, type Lab } from '../state/schema'
import { idbAvailable, idbDelete, idbGet, idbGetAll, idbPut } from './idb'
import { svgThumbnail } from './thumbnail'

export type ConsoleExperiment = {
  id: string
  name: string
  lab: Lab
  folderId: string | null
  createdAt: number
  updatedAt: number
  thumbnail?: string
  trashedAt?: number | null
  source?: 'local' | 'featured' | 'imported' | 'url'
  readonly?: boolean
}

export type ConsoleFolder = { id: string; name: string; createdAt: number; updatedAt?: number }
export type CorruptEntry = { key: string; raw: string; error: string }
export type ConsoleData = { experiments: ConsoleExperiment[]; folders: ConsoleFolder[]; corrupt: CorruptEntry[] }

export const CONSOLE_KEY = 'zhiwei.console.1'
export const LEGACY_FILES_KEY = 'zhiwei.files.1'
export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

let memory: ConsoleData = { experiments: [], folders: [], corrupt: [] }
let loaded = false
let backend: 'idb' | 'localStorage' | 'memory' = 'memory'

const now = () => Date.now()
let uidCounter = 0
export function uid(prefix = 'exp') {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `${prefix}_${crypto.randomUUID()}`
  } catch {
    /* fall through */
  }
  return `${prefix}_${now().toString(36)}_${++uidCounter}`
}

function localStorageAvailable() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

function readLocalConsole(): ConsoleData {
  if (!localStorageAvailable()) return { experiments: [], folders: [], corrupt: [] }
  try {
    const raw = localStorage.getItem(CONSOLE_KEY)
    if (!raw) return { experiments: [], folders: [], corrupt: [] }
    const parsed = JSON.parse(raw)
    const experiments: ConsoleExperiment[] = []
    const corrupt: CorruptEntry[] = []
    for (const item of Array.isArray(parsed.experiments) ? parsed.experiments : []) {
      const checked = validateExperimentRecord(item)
      if (checked.ok) experiments.push(checked.experiment)
      else corrupt.push({ key: String(item?.id ?? 'unknown'), raw: safeStringify(item), error: checked.error })
    }
    const folders = (Array.isArray(parsed.folders) ? parsed.folders : [])
      .filter((f: any) => f && typeof f.id === 'string' && typeof f.name === 'string')
      .map((f: any) => ({ id: f.id, name: String(f.name).slice(0, 60), createdAt: Number(f.createdAt) || now(), updatedAt: f.updatedAt }))
    if (Array.isArray(parsed.corrupt)) {
      for (const c of parsed.corrupt)
        if (c && typeof c.raw === 'string') corrupt.push({ key: String(c.key ?? ''), raw: c.raw, error: String(c.error ?? '') })
    }
    return { experiments, folders, corrupt }
  } catch {
    return { experiments: [], folders: [], corrupt: [] }
  }
}

export function validateExperimentRecord(item: any): { ok: true; experiment: ConsoleExperiment } | { ok: false; error: string } {
  if (!item || typeof item !== 'object') return { ok: false, error: '记录不是对象' }
  const parsed = schema.safeParse(item.lab)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message || '实验数据校验失败' }
  const lab = parsed.data
  const id = typeof item.id === 'string' && item.id ? item.id : uid()
  return {
    ok: true,
    experiment: {
      id,
      name: String(item.name || lab.name || '未命名实验').slice(0, 80),
      lab,
      folderId: typeof item.folderId === 'string' ? item.folderId : null,
      createdAt: Number(item.createdAt) || now(),
      updatedAt: Number(item.updatedAt) || now(),
      thumbnail: typeof item.thumbnail === 'string' ? item.thumbnail : undefined,
      trashedAt: typeof item.trashedAt === 'number' ? item.trashedAt : null,
      source: ['local', 'featured', 'imported', 'url'].includes(item.source) ? item.source : 'local',
    },
  }
}

function safeStringify(value: unknown) {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function writeLocalConsole(data: ConsoleData) {
  if (!localStorageAvailable()) return false
  try {
    localStorage.setItem(CONSOLE_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

async function readIDBConsole(): Promise<ConsoleData | null> {
  if (!idbAvailable()) return null
  try {
    const [rawExperiments, rawFolders, rawCorrupt] = await Promise.all([
      idbGetAll<any>('experiments'),
      idbGetAll<any>('folders'),
      idbGet<CorruptEntry[]>('meta', 'corrupt'),
    ])
    const experiments: ConsoleExperiment[] = []
    const corrupt: CorruptEntry[] = Array.isArray(rawCorrupt) ? [...rawCorrupt] : []
    for (const item of rawExperiments || []) {
      const checked = validateExperimentRecord(item)
      if (checked.ok) experiments.push(checked.experiment)
      else
        corrupt.push({
          key: String(item?.id ?? 'unknown'),
          raw: safeStringify(item),
          error: checked.error,
        })
    }
    const folders: ConsoleFolder[] = (rawFolders || [])
      .filter((f: any) => f && typeof f.id === 'string' && typeof f.name === 'string')
      .map((f: any) => ({ id: f.id, name: String(f.name).slice(0, 60), createdAt: Number(f.createdAt) || now() }))
    if (!experiments.length && !folders.length && !corrupt.length) return null
    return { experiments, folders, corrupt }
  } catch {
    return null
  }
}

async function writeIDBConsole(data: ConsoleData) {
  if (!idbAvailable()) return
  try {
    for (const exp of data.experiments) await idbPut('experiments', exp.id, exp)
    for (const folder of data.folders) await idbPut('folders', folder.id, folder)
    await idbPut('meta', 'corrupt', data.corrupt)
  } catch {
    /* fallback localStorage already written */
  }
}

/** Per-entry safe migration from the legacy zhiwei.files.1 array. */
export function parseLegacyFiles(raw?: string | null): { valid: Lab[]; corrupt: CorruptEntry[] } {
  let source = raw
  if (source === undefined) {
    try {
      source = localStorageAvailable() ? localStorage.getItem(LEGACY_FILES_KEY) : null
    } catch {
      source = null
    }
  }
  if (!source) return { valid: [], corrupt: [] }
  let parsed: unknown
  try {
    parsed = JSON.parse(source)
  } catch {
    return { valid: [], corrupt: [{ key: 'zhiwei.files.1', raw: String(source), error: '整表 JSON 解析失败' }] }
  }
  const list = Array.isArray(parsed) ? parsed : [parsed]
  const valid: Lab[] = []
  const corrupt: CorruptEntry[] = []
  list.forEach((entry, i) => {
    const result = schema.safeParse(entry)
    if (result.success) valid.push(result.data)
    else
      corrupt.push({
        key: `zhiwei.files.1[${i}]`,
        raw: safeStringify(entry),
        error: result.error.issues[0]?.message || '实验数据校验失败',
      })
  })
  return { valid, corrupt }
}

/** Used by the legacy Files dialog: one bad entry never wipes the whole list. */
export function getLegacyFiles(): Lab[] {
  return parseLegacyFiles().valid
}

function migrateLegacyIfNeeded(data: ConsoleData) {
  if (data.experiments.length || data.folders.length) return data
  const { valid, corrupt } = parseLegacyFiles()
  if (!valid.length && !corrupt.length) return data
  const timestamp = now()
  const experiments: ConsoleExperiment[] = valid.map((lab, i) => ({
    id: uid('legacy'),
    name: lab.name || `本机存档 ${i + 1}`,
    lab,
    folderId: null,
    createdAt: timestamp - (valid.length - i) * 1000,
    updatedAt: timestamp - (valid.length - i) * 1000,
    thumbnail: svgThumbnail(lab),
    source: 'local',
  }))
  return { experiments, folders: [], corrupt: [...data.corrupt, ...corrupt] }
}

export async function initConsole(force = false): Promise<ConsoleData> {
  if (loaded && !force) return memory
  const local = readLocalConsole()
  let data = local
  const idb = await readIDBConsole()
  if (idb) {
    backend = 'idb'
    // Merge by id, preferring the newest updatedAt; keep per-entry corrupt isolation.
    const byId = new Map<string, ConsoleExperiment>()
    for (const exp of [...local.experiments, ...idb.experiments]) {
      const prev = byId.get(exp.id)
      if (!prev || exp.updatedAt >= prev.updatedAt) byId.set(exp.id, exp)
    }
    const folders = new Map<string, ConsoleFolder>()
    for (const f of [...local.folders, ...idb.folders]) folders.set(f.id, f)
    data = {
      experiments: [...byId.values()],
      folders: [...folders.values()],
      corrupt: [...local.corrupt, ...idb.corrupt].filter(
        (c, i, arr) => arr.findIndex((x) => x.key === c.key && x.raw === c.raw) === i,
      ),
    }
  } else if (localStorageAvailable()) backend = 'localStorage'
  else backend = 'memory'
  data = migrateLegacyIfNeeded(data)
  await purgeExpiredTrashIn(data)
  memory = data
  loaded = true
  await persist(false)
  return memory
}

export function resetConsoleCache() {
  loaded = false
  memory = { experiments: [], folders: [], corrupt: [] }
  uidCounter = 0
}

export function consoleBackend() {
  return backend
}

async function persist(includeIDB = true) {
  writeLocalConsole(memory)
  if (includeIDB) await writeIDBConsole(memory)
}

export async function reloadConsole(): Promise<ConsoleData> {
  return initConsole(true)
}

export function getConsoleSync(): ConsoleData {
  return memory
}

export async function saveExperiment(
  lab: Lab,
  opts: { id?: string; name?: string; folderId?: string | null; thumbnail?: string; source?: ConsoleExperiment['source'] } = {},
): Promise<ConsoleExperiment> {
  if (!loaded) await initConsole()
  const timestamp = now()
  const existing = opts.id ? memory.experiments.find((e) => e.id === opts.id) : undefined
  const experiment: ConsoleExperiment = existing
    ? {
        ...existing,
        name: (opts.name ?? existing.name).slice(0, 80),
        lab,
        folderId: opts.folderId !== undefined ? opts.folderId : existing.folderId,
        updatedAt: timestamp,
        thumbnail: opts.thumbnail ?? svgThumbnail(lab),
        trashedAt: null,
      }
    : {
        id: opts.id || uid(),
        name: (opts.name ?? lab.name ?? '未命名实验').slice(0, 80),
        lab,
        folderId: opts.folderId ?? null,
        createdAt: timestamp,
        updatedAt: timestamp,
        thumbnail: opts.thumbnail ?? svgThumbnail(lab),
        trashedAt: null,
        source: opts.source ?? 'local',
      }
  memory = {
    ...memory,
    experiments: existing
      ? memory.experiments.map((e) => (e.id === experiment.id ? experiment : e))
      : [experiment, ...memory.experiments],
  }
  await persist()
  return experiment
}

export async function getExperiment(id: string): Promise<ConsoleExperiment | undefined> {
  if (!loaded) await initConsole()
  return memory.experiments.find((e) => e.id === id)
}

export async function trashExperiment(id: string) {
  if (!loaded) await initConsole()
  memory = {
    ...memory,
    experiments: memory.experiments.map((e) => (e.id === id ? { ...e, trashedAt: now() } : e)),
  }
  await persist()
}

export async function restoreExperiment(id: string) {
  if (!loaded) await initConsole()
  memory = {
    ...memory,
    experiments: memory.experiments.map((e) => (e.id === id ? { ...e, trashedAt: null } : e)),
  }
  await persist()
}

export async function deleteExperiment(id: string) {
  if (!loaded) await initConsole()
  memory = { ...memory, experiments: memory.experiments.filter((e) => e.id !== id) }
  if (idbAvailable()) {
    try {
      await idbDelete('experiments', id)
    } catch {
      /* ignore */
    }
  }
  await persist()
}

async function purgeExpiredTrashIn(data: ConsoleData) {
  const cutoff = now() - TRASH_RETENTION_MS
  const expired = data.experiments.filter((e) => e.trashedAt && e.trashedAt < cutoff)
  if (!expired.length) return 0
  data.experiments = data.experiments.filter((e) => !(e.trashedAt && e.trashedAt < cutoff))
  if (idbAvailable()) {
    for (const e of expired) {
      try {
        await idbDelete('experiments', e.id)
      } catch {
        /* ignore */
      }
    }
  }
  return expired.length
}

export async function purgeExpiredTrash(at = now()) {
  if (!loaded) await initConsole()
  const cutoff = at - TRASH_RETENTION_MS
  const before = memory.experiments.length
  memory = { ...memory, experiments: memory.experiments.filter((e) => !(e.trashedAt && e.trashedAt < cutoff)) }
  await persist()
  return before - memory.experiments.length
}

export async function renameExperiment(id: string, name: string) {
  if (!loaded) await initConsole()
  const trimmed = name.trim().slice(0, 80)
  if (!trimmed) return false
  let changed = false
  memory = {
    ...memory,
    experiments: memory.experiments.map((e) => {
      if (e.id !== id) return e
      changed = true
      return { ...e, name: trimmed, updatedAt: now() }
    }),
  }
  if (changed) await persist()
  return changed
}

export async function moveExperiment(id: string, folderId: string | null) {
  if (!loaded) await initConsole()
  if (folderId && !memory.folders.some((f) => f.id === folderId)) return false
  let changed = false
  memory = {
    ...memory,
    experiments: memory.experiments.map((e) => {
      if (e.id !== id) return e
      changed = true
      return { ...e, folderId, updatedAt: now() }
    }),
  }
  if (changed) await persist()
  return changed
}

export async function duplicateExperiment(id: string): Promise<ConsoleExperiment | undefined> {
  if (!loaded) await initConsole()
  const source = memory.experiments.find((e) => e.id === id)
  if (!source) return undefined
  const timestamp = now()
  const copy: ConsoleExperiment = {
    ...source,
    id: uid(),
    name: `${source.name} 副本`.slice(0, 80),
    createdAt: timestamp,
    updatedAt: timestamp,
    trashedAt: null,
    thumbnail: source.thumbnail,
  }
  memory = { ...memory, experiments: [copy, ...memory.experiments] }
  await persist()
  return copy
}

export function searchExperimentsIn(
  data: ConsoleData,
  query: string,
  opts: { includeTrash?: boolean } = {},
): ConsoleExperiment[] {
  const q = query.trim().toLowerCase()
  return data.experiments
    .filter((e) => opts.includeTrash || !e.trashedAt)
    .filter((e) => {
      if (!q) return true
      const haystack = [
        e.name,
        e.lab.name,
        e.lab.notes || '',
        ...e.lab.items.flatMap((v) => [v.name, ...Object.keys(v.mix)]),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function searchExperiments(query: string, opts: { includeTrash?: boolean } = {}) {
  if (!loaded) await initConsole()
  return searchExperimentsIn(memory, query, opts)
}

export async function listFolders(): Promise<ConsoleFolder[]> {
  if (!loaded) await initConsole()
  return [...memory.folders].sort((a, b) => a.name.localeCompare(b.name, 'zh'))
}

export async function createFolder(name: string): Promise<ConsoleFolder | undefined> {
  if (!loaded) await initConsole()
  const trimmed = name.trim().slice(0, 60)
  if (!trimmed) return undefined
  const folder: ConsoleFolder = { id: uid('folder'), name: trimmed, createdAt: now() }
  memory = { ...memory, folders: [...memory.folders, folder] }
  await persist()
  return folder
}

export async function renameFolder(id: string, name: string) {
  if (!loaded) await initConsole()
  const trimmed = name.trim().slice(0, 60)
  if (!trimmed) return false
  let changed = false
  memory = {
    ...memory,
    folders: memory.folders.map((f) => {
      if (f.id !== id) return f
      changed = true
      return { ...f, name: trimmed, updatedAt: now() }
    }),
  }
  if (changed) await persist()
  return changed
}

export async function deleteFolder(id: string) {
  if (!loaded) await initConsole()
  memory = {
    experiments: memory.experiments.map((e) => (e.folderId === id ? { ...e, folderId: null } : e)),
    folders: memory.folders.filter((f) => f.id !== id),
    corrupt: memory.corrupt,
  }
  if (idbAvailable()) {
    try {
      await idbDelete('folders', id)
    } catch {
      /* ignore */
    }
  }
  await persist()
}

export function serializeExperiment(lab: Lab, meta: { name?: string; notes?: string } = {}) {
  return JSON.stringify(
    {
      format: 'nblab',
      version: 2,
      exportedAt: new Date().toISOString(),
      name: meta.name || lab.name,
      lab: { ...lab, name: meta.name || lab.name },
    },
    null,
    2,
  )
}

export function parseImportText(text: string): { labs: Lab[]; names: string[]; errors: string[] } {
  const labs: Lab[] = []
  const names: string[] = []
  const errors: string[] = []
  let parsed: any
  try {
    parsed = JSON.parse(text)
  } catch {
    return { labs, names, errors: ['不是有效的 JSON 文件'] }
  }
  if (parsed?.format === 'nblab-bundle' && Array.isArray(parsed.items)) {
    parsed.items.forEach((item: any, i: number) => {
      const name = typeof item?.name === 'string' ? item.name : `导入实验 ${i + 1}`
      const raw = item?.lab ?? item
      const result = schema.safeParse(raw)
      if (result.success) {
        labs.push({ ...result.data, name: name || result.data.name })
        names.push(name || result.data.name)
      } else errors.push(`第 ${i + 1} 条：${result.error.issues[0]?.message || '校验失败'}`)
    })
    return { labs, names, errors }
  }
  const raw = parsed && typeof parsed === 'object' && 'lab' in parsed ? parsed.lab : parsed
  const result = schema.safeParse(raw)
  if (!result.success) {
    errors.push(result.error.issues[0]?.message || '不是有效的实验文件')
    return { labs, names, errors }
  }
  const name = typeof parsed?.name === 'string' && parsed.name ? parsed.name : result.data.name
  labs.push({ ...result.data, name })
  names.push(name)
  return { labs, names, errors }
}

export function serializeBundle(experiments: ConsoleExperiment[]) {
  return JSON.stringify(
    {
      format: 'nblab-bundle',
      version: 2,
      exportedAt: new Date().toISOString(),
      items: experiments.map((e) => ({ name: e.name, lab: e.lab })),
    },
    null,
    2,
  )
}

export async function importLabText(
  text: string,
  opts: { folderId?: string | null; source?: ConsoleExperiment['source'] } = {},
): Promise<{ ok: boolean; experiments: ConsoleExperiment[]; errors: string[] }> {
  if (!loaded) await initConsole()
  const { labs, names, errors } = parseImportText(text)
  const experiments: ConsoleExperiment[] = []
  for (let i = 0; i < labs.length; i++) {
    const exp = await saveExperiment(labs[i], {
      name: names[i] || labs[i].name,
      folderId: opts.folderId ?? null,
      source: opts.source ?? 'imported',
    })
    experiments.push(exp)
  }
  return { ok: experiments.length > 0, experiments, errors }
}

/** Parse and store corrupt entries (raw JSON preserved for export). */
export async function quarantineCorrupt(entries: CorruptEntry[]) {
  if (!loaded) await initConsole()
  if (!entries.length) return
  const seen = new Set(memory.corrupt.map((c) => c.key + '|' + c.raw))
  const fresh = entries.filter((c) => !seen.has(c.key + '|' + c.raw))
  if (!fresh.length) return
  memory = { ...memory, corrupt: [...memory.corrupt, ...fresh] }
  await persist()
}

export function exportCorruptText(data: ConsoleData = memory) {
  return JSON.stringify({ exportedAt: new Date().toISOString(), corrupt: data.corrupt }, null, 2)
}

export async function removeCorrupt(key: string) {
  if (!loaded) await initConsole()
  memory = { ...memory, corrupt: memory.corrupt.filter((c) => c.key !== key) }
  await persist()
}

/** Built-in curated experiments synced from the textbook presets (read-only). */
export function featuredExperiments(): ConsoleExperiment[] {
  return textbooks.map((preset) => {
    const items = preset.setup()
    const serial = items.reduce((m, v) => Math.max(m, v.id), 0)
    for (const v of items) if (hasBottleCap(v) && v.key !== 'jar' && v.stock) v.sealed = true
    const lab: Lab = {
      version: 1,
      name: preset.title,
      serial,
      items,
      selected: items[0]?.id ?? 0,
      logs: [],
      timeMs: 0,
    }
    const parsed = schema.safeParse(lab)
    const safeLab = parsed.success ? parsed.data : { ...lab, items: [] }
    return {
      id: `featured:${preset.id}`,
      name: `${preset.grade} · ${preset.title}`,
      lab: safeLab,
      folderId: null,
      createdAt: 0,
      updatedAt: 0,
      thumbnail: svgThumbnail(safeLab),
      source: 'featured' as const,
      readonly: true,
    }
  })
}

/** Latest live workbench thumbnail for the console cards. */
export function liveThumbnail(lab: Lab, captured?: string) {
  return captured || svgThumbnail(lab)
}

// Keep imports referenced for consumers that need lab construction helpers.
export { make, insert }
