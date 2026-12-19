import type { WorldState } from '../../core-sim'
import { worldStateSchema } from '../../core-sim/schema/state'
import type { ArchiveMeta, ArchiveRecord } from './storage'
import {
  ARCHIVE_CAPACITY,
  archiveMetaOf,
  newArchiveId,
  parseWorld,
  readArchiveRecords,
  writeArchiveRecords,
} from './storage'
import { useV2 } from './store'

export type { ArchiveMeta, ArchiveRecord } from './storage'
export { readWorkbench, writeWorkbench, clearWorkbench } from './storage'

function currentWorld(): WorldState {
  return useV2.getState().world
}

// ---------------- Archive CRUD (zhiwei.v2.archives) ----------------

export function listArchives(): ArchiveMeta[] {
  return readArchiveRecords().map(archiveMetaOf)
}

export function getArchive(id: string): { meta: ArchiveMeta; world: WorldState } | null {
  const record = readArchiveRecords().find((item) => item.id === id)
  if (!record) return null
  return { meta: archiveMetaOf(record), world: record.world }
}

/**
 * Save a snapshot into the v2 archive list.
 * Accepts saveArchive() (current store world), saveArchive('名称') or saveArchive(world, '名称').
 * Returns the stored archive metadata, or null when storage is unavailable.
 */
export function saveArchive(worldOrName?: WorldState | string, maybeName?: string): ArchiveMeta | null {
  const current = currentWorld()
  let world: WorldState = current
  let rawName: string | undefined
  if (typeof worldOrName === 'string') rawName = worldOrName
  else if (worldOrName && typeof worldOrName === 'object') {
    world = worldOrName
    rawName = maybeName
  } else {
    rawName = maybeName
  }
  const name = (rawName ?? world.name ?? '未命名实验').trim().slice(0, 120) || '未命名实验'
  const savedAt = Date.now()
  const record: ArchiveRecord = { id: newArchiveId(savedAt), name, savedAt, world: { ...world, name } }
  const existing = readArchiveRecords()
  const next = [record, ...existing.filter((item) => item.id !== record.id)].slice(0, ARCHIVE_CAPACITY)
  const ok = writeArchiveRecords(next)
  if (!ok) return null
  if (world === current) useV2.setState({ saved: true, savedAt })
  return archiveMetaOf(record)
}

/** Load an archive into the v2 store (validated) and return the loaded world. */
export function loadArchive(id: string): WorldState | null {
  const record = readArchiveRecords().find((item) => item.id === id)
  if (!record) return null
  useV2.getState().load(record.world)
  return record.world
}

export function deleteArchive(id: string): boolean {
  const records = readArchiveRecords()
  const next = records.filter((item) => item.id !== id)
  if (next.length === records.length) return false
  return writeArchiveRecords(next)
}

// ---------------- Import / export JSON ----------------

export interface ImportResult {
  ok: boolean
  world?: WorldState
  errors: string[]
}

export function exportWorldJSON(world?: WorldState): string {
  const target = world ?? currentWorld()
  return JSON.stringify(target, null, 2)
}

/** Validate a v2 WorldState JSON document. Pure: does not mutate the store. */
export function importWorldJSON(text: string): ImportResult {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, errors: ['导入内容为空'] }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return { ok: false, errors: [`JSON 解析失败：${error instanceof Error ? error.message : String(error)}`] }
  }
  const result = worldStateSchema.safeParse(parsed)
  if (!result.success) {
    const errors = result.error.issues.slice(0, 8).map((issue) => `${issue.path.join('.') || 'world'}: ${issue.message}`)
    return { ok: false, errors: errors.length ? errors : ['存档结构无效'] }
  }
  return { ok: true, world: result.data as WorldState, errors: [] }
}

// ---------------- Share URL hash (#v2=<base64url(json)>) ----------------

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = i + 1 < bytes.length ? bytes[i + 1] : undefined
    const c = i + 2 < bytes.length ? bytes[i + 2] : undefined
    out += B64URL[a >> 2]
    out += B64URL[((a & 3) << 4) | ((b ?? 0) >> 4)]
    if (b === undefined) break
    out += B64URL[((b & 15) << 2) | ((c ?? 0) >> 6)]
    if (c === undefined) break
    out += B64URL[c & 63]
  }
  return out
}

function decodeBase64Url(input: string): string | null {
  const clean = input.trim()
  if (!clean) return ''
  const bytes: number[] = []
  let buffer = 0
  let bits = 0
  for (const char of clean) {
    const value = B64URL.indexOf(char)
    if (value < 0) return null
    buffer = (buffer << 6) | value
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
    }
  }
  try {
    return new TextDecoder().decode(new Uint8Array(bytes))
  } catch {
    return null
  }
}

const SHARE_PREFIX = '#v2='

/** Snapshot used for sharing: drops bulky sensor sample buffers but keeps the full setup. */
function shareableWorld(world: WorldState): WorldState {
  return { ...world, sensors: { ...world.sensors, samples: {} } }
}

/** Serialize a world into a synchronous URL hash fragment: '#v2=<base64url(json)>'. */
export function worldShareHash(world?: WorldState): string {
  const target = world ?? currentWorld()
  return SHARE_PREFIX + encodeBase64Url(JSON.stringify(shareableWorld(target)))
}

/** Parse a share hash (defaults to window.location.hash). Returns null on any invalid payload. */
export function readShareHash(hash?: string): WorldState | null {
  let raw = hash
  if (raw === undefined) {
    try {
      raw = typeof location !== 'undefined' ? location.hash : ''
    } catch {
      raw = ''
    }
  }
  if (!raw) return null
  let text = raw.trim()
  if (text.startsWith('#')) text = text.slice(1)
  const marker = text.indexOf('v2=')
  if (marker < 0) return null
  text = text.slice(marker + 3)
  const amp = text.indexOf('&')
  if (amp >= 0) text = text.slice(0, amp)
  try {
    const json = decodeBase64Url(decodeURIComponent(text))
    if (json === null) return null
    return parseWorld(JSON.parse(json))
  } catch {
    return null
  }
}

/** Read a share hash and load it into the store when valid. */
export function applyShareHash(hash?: string): boolean {
  const world = readShareHash(hash)
  if (!world) return false
  useV2.getState().load(world)
  return true
}

/** Convenience: current store world as a shareable hash. */
export function currentShareHash(): string {
  return worldShareHash(currentWorld())
}
