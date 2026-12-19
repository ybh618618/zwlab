import type { WorldState } from '../../core-sim'
import { worldStateSchema } from '../../core-sim/schema/state'
import {
  exportWorldJSON as exportWorldJSONRuntime,
  importWorldJSON as importWorldJSONRuntime,
  readShareHash,
  worldShareHash,
} from '../state/persistence'

/** Result of importing a world from JSON text. */
export interface WorldImportResult {
  ok: boolean
  world?: WorldState
  errors: string[]
}

/** Prefix used inside the URL hash: `#v2=<base64url(JSON)>` (aligned with runtime persistence). */
export const SHARE_HASH_KEY = 'v2'
const LEGACY_PREFIX = 'v2.'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlToBytes(text: string): Uint8Array {
  const normalized = text.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '==='.slice((normalized.length + 3) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** Serialize a world to JSON (pretty by default); delegates to runtime persistence when no pretty override is needed. */
export function exportWorldJSON(world?: WorldState, pretty = true): string {
  if (!pretty && world) return JSON.stringify(world)
  return exportWorldJSONRuntime(world)
}

function zodErrors(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string[] {
  return error.issues.slice(0, 10).map((issue) => {
    const path = issue.path.length ? issue.path.map(String).join('.') : '(根)'
    return `格式错误 ${path}：${issue.message}`
  })
}

/** Accepts a raw WorldState, `{ world }` or `{ format, world }`; validates with worldStateSchema. */
export function validateWorldObject(raw: unknown): WorldImportResult {
  let candidate: unknown = raw
  if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
    const record = candidate as Record<string, unknown>
    if (record.world && typeof record.world === 'object') candidate = record.world
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { ok: false, errors: ['导入失败：内容不是有效的实验存档对象'] }
  }
  const parsed = worldStateSchema.safeParse(candidate)
  if (!parsed.success) return { ok: false, errors: zodErrors(parsed.error) }
  return { ok: true, world: parsed.data as WorldState, errors: [] }
}

/** Parse and validate world JSON text through runtime persistence; also accepts wrapped `{ world }` documents. */
export function importWorldJSON(text: string): WorldImportResult {
  const direct = importWorldJSONRuntime(text) as WorldImportResult
  if (direct.ok) return direct
  try {
    const parsed: unknown = JSON.parse(text)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'world' in (parsed as Record<string, unknown>)) {
      const wrapped = validateWorldObject(parsed)
      if (wrapped.ok) return wrapped
    }
  } catch {
    /* runtime already reported the JSON error */
  }
  return direct
}

function extractV2Payload(raw: string): string | null {
  const text = raw.trim()
  if (!text) return null
  const marker = text.indexOf('v2=')
  if (marker < 0) return null
  let payload = text.slice(marker)
  const amp = payload.indexOf('&')
  if (amp >= 0) payload = payload.slice(0, amp)
  const hash = payload.indexOf('#')
  if (hash >= 0) payload = payload.slice(0, hash)
  return payload.length > 3 ? payload : null
}

/** Encode a world into a URL hash fragment (`v2=<base64url>`), without the leading '#'. */
export function encodeWorldToHash(world: WorldState): string {
  return worldShareHash(world).replace(/^#/, '')
}

function extractLegacyPayload(raw: string): string | null {
  let text = raw.trim()
  if (!text) return null
  const hashIndex = text.indexOf('#')
  if (hashIndex >= 0) text = text.slice(hashIndex + 1)
  if (text.startsWith('?')) text = text.slice(1)
  if (text.startsWith('lab=')) text = text.slice(4)
  if (text.startsWith('v2=')) text = text.slice(3)
  else if (text.startsWith(LEGACY_PREFIX)) text = text.slice(LEGACY_PREFIX.length)
  else if (text.startsWith('{')) return text
  else if (!/^[A-Za-z0-9_-]+$/.test(text)) return null
  return text
}

/** Decode a shared hash/URL/encoded payload back into a validated WorldState. Returns null on any failure. */
export function decodeShareHash(hash: string): WorldState | null {
  if (!hash || typeof hash !== 'string') return null
  const payload = extractV2Payload(hash)
  if (payload) {
    try {
      const world = readShareHash(`#${payload}`)
      if (world) return world
    } catch {
      /* fall through to legacy decoder */
    }
  }
  try {
    const legacy = extractLegacyPayload(hash)
    if (!legacy) return null
    let json: string
    if (legacy.startsWith('{')) json = legacy
    else json = decoder.decode(base64UrlToBytes(legacy))
    const parsed: unknown = JSON.parse(json)
    const result = validateWorldObject(parsed)
    return result.ok && result.world ? result.world : null
  } catch {
    return null
  }
}

export interface ShareLink {
  url: string
  hash: string
  tooLong: boolean
}

/** Build a shareable URL of the form `<base>#v2=<encoded>`; strips any previous hash. */
export function buildShareUrl(world: WorldState, base?: string): ShareLink {
  const fallback = typeof location !== 'undefined' ? location.href : 'http://localhost/'
  const rawBase = (base ?? fallback).split('#')[0]
  const hash = encodeWorldToHash(world)
  const url = `${rawBase}#${hash}`
  return { url, hash, tooLong: url.length > 16000 }
}

/** Read a shared world from a URL hash (defaults to window.location). Does not load it into the store. */
export function readShareFromLocation(hash?: string): WorldState | null {
  if (hash !== undefined) return decodeShareHash(hash)
  if (typeof window === 'undefined') return null
  const candidates: string[] = []
  try {
    if (window.location.hash) candidates.push(window.location.hash)
    if (window.location.search) candidates.push(window.location.search)
  } catch {
    return null
  }
  for (const candidate of candidates) {
    const world = decodeShareHash(candidate)
    if (world) return world
  }
  return null
}

/** Remove the share payload from the address bar without reloading. */
export function clearShareHash(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return
  try {
    const { pathname, search } = window.location
    window.history.replaceState(null, '', `${pathname}${search}`)
  } catch {
    /* ignored */
  }
}

/** Legacy helper kept for callers that only want the base64url payload. */
export function encodeLegacyWorldToHash(world: WorldState): string {
  return LEGACY_PREFIX + bytesToBase64Url(encoder.encode(JSON.stringify(world)))
}
