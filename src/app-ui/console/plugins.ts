export type PluginPack = {
  format: 'nblab-pack'
  version: number
  id: string
  name: string
  description?: string
  author?: string
  species?: unknown[]
  rules?: unknown[]
  apparatus?: unknown[]
  createdAt?: string
}

export const PLUGINS_KEY = 'zhiwei.plugins.1'

export type StoredPlugin = PluginPack & { enabled: boolean }

function readRaw(): StoredPlugin[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(PLUGINS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((p) => p && p.format === 'nblab-pack') : []
  } catch {
    return []
  }
}

function writeRaw(list: StoredPlugin[]) {
  try {
    if (typeof localStorage === 'undefined') return false
    localStorage.setItem(PLUGINS_KEY, JSON.stringify(list))
    return true
  } catch {
    return false
  }
}

export function listPlugins(): StoredPlugin[] {
  return readRaw()
}

export function validatePack(raw: unknown): { ok: boolean; pack?: PluginPack; errors: string[] } {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['不是有效的对象'] }
  const obj = raw as Record<string, unknown>
  if (obj.format !== 'nblab-pack') errors.push('format 必须为 nblab-pack')
  if (typeof obj.name !== 'string' || !obj.name.trim()) errors.push('缺少插件名称 name')
  const version = typeof obj.version === 'number' ? obj.version : 1
  if (!Number.isFinite(version) || version < 1) errors.push('version 无效')
  for (const key of ['species', 'rules', 'apparatus'])
    if (obj[key] !== undefined && !Array.isArray(obj[key])) errors.push(`${key} 必须是数组`)
  if (errors.length) return { ok: false, errors }
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `pack_${String(obj.name).trim().replace(/\s+/g, '_').slice(0, 32)}`
  return {
    ok: true,
    errors: [],
    pack: {
      format: 'nblab-pack',
      version,
      id,
      name: String(obj.name).trim().slice(0, 60),
      description: typeof obj.description === 'string' ? obj.description : undefined,
      author: typeof obj.author === 'string' ? obj.author : undefined,
      species: Array.isArray(obj.species) ? obj.species : undefined,
      rules: Array.isArray(obj.rules) ? obj.rules : undefined,
      apparatus: Array.isArray(obj.apparatus) ? obj.apparatus : undefined,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    },
  }
}

export function importPluginText(text: string): { ok: boolean; pack?: StoredPlugin; errors: string[] } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['不是有效的 JSON 文件'] }
  }
  const result = validatePack(raw)
  if (!result.ok || !result.pack) return { ok: false, errors: result.errors }
  const list = readRaw()
  const stored: StoredPlugin = { ...result.pack, enabled: true }
  const next = [stored, ...list.filter((p) => p.id !== stored.id)]
  if (!writeRaw(next)) return { ok: false, errors: ['无法写入本地插件存储'] }
  return { ok: true, pack: stored, errors: [] }
}

export function setPluginEnabled(id: string, enabled: boolean) {
  const next = readRaw().map((p) => (p.id === id ? { ...p, enabled } : p))
  return writeRaw(next)
}

export function removePlugin(id: string) {
  return writeRaw(readRaw().filter((p) => p.id !== id))
}

export function serializePlugin(pack: PluginPack) {
  return JSON.stringify(pack, null, 2)
}

export function exportPluginBundle(): string {
  return JSON.stringify(
    {
      format: 'nblab-pack-bundle',
      version: 1,
      exportedAt: new Date().toISOString(),
      items: readRaw().map(({ enabled: _enabled, ...pack }) => pack),
    },
    null,
    2,
  )
}

export function templatePluginPack(): PluginPack {
  return {
    format: 'nblab-pack',
    version: 1,
    id: 'my-lab-pack',
    name: '自定义实验扩展包',
    description: '示例模板：可添加自定义试剂、反应规则或器材参数。',
    author: '',
    species: [],
    rules: [],
    apparatus: [],
    createdAt: new Date().toISOString(),
  }
}
