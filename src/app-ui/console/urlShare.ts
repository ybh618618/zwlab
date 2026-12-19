import { schema, type Lab } from '../state/schema'

const PREFIX_DEFLATE = 'nblab1z'
const PREFIX_RAW = 'nblab1u'

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  if (typeof btoa === 'function') return btoa(binary)
  const B = (globalThis as any).Buffer
  if (B) return B.from(bytes).toString('base64')
  throw new Error('Base64 encoding unavailable')
}

function base64ToBytes(text: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(text)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
  }
  const B = (globalThis as any).Buffer
  if (B) return new Uint8Array(B.from(text, 'base64'))
  throw new Error('Base64 decoding unavailable')
}

function toBase64Url(bytes: Uint8Array) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(text: string) {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  return base64ToBytes(padded)
}

async function transformBytes(bytes: Uint8Array, kind: 'deflate' | 'inflate'): Promise<Uint8Array | null> {
  try {
    const Ctor: any = kind === 'deflate' ? (globalThis as any).CompressionStream : (globalThis as any).DecompressionStream
    if (!Ctor) return null
    const stream = new Ctor('deflate-raw')
    const writer = stream.writable.getWriter()
    void writer.write(bytes)
    void writer.close()
    const buffer = await new Response(stream.readable).arrayBuffer()
    return new Uint8Array(buffer)
  } catch {
    return null
  }
}

/** Encode a Lab into a URL-hash safe payload (deflate-raw + Base64URL, raw fallback). */
export async function encodeLabToHash(lab: Lab): Promise<string> {
  const parsed = schema.safeParse(lab)
  if (!parsed.success) throw new Error('实验数据无效，无法分享')
  const json = JSON.stringify(parsed.data)
  const raw = new TextEncoder().encode(json)
  const deflated = await transformBytes(raw, 'deflate')
  if (deflated) return `${PREFIX_DEFLATE}.${toBase64Url(deflated)}`
  return `${PREFIX_RAW}.${toBase64Url(raw)}`
}

/** Decode a payload produced by encodeLabToHash. Accepts payload with or without leading '#'. */
export async function decodeHashToLab(payload: string): Promise<Lab> {
  const cleaned = payload.replace(/^#/, '').replace(/^share=/, '')
  const [prefix, data] = cleaned.split('.', 2)
  if (!data || (prefix !== PREFIX_DEFLATE && prefix !== PREFIX_RAW)) throw new Error('不是有效的知微实验分享链接')
  let bytes = fromBase64Url(data)
  if (prefix === PREFIX_DEFLATE) {
    const inflated = await transformBytes(bytes, 'inflate')
    if (!inflated) throw new Error('当前环境不支持解压分享链接')
    bytes = inflated
  }
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new Error('分享链接内容已损坏')
  }
  const parsed = schema.safeParse(parsedJson)
  if (!parsed.success) throw new Error('分享链接中的实验数据无效')
  return parsed.data
}

export async function buildShareUrl(lab: Lab, baseUrl?: string): Promise<string> {
  const payload = await encodeLabToHash(lab)
  const base =
    baseUrl ?? (typeof location !== 'undefined' ? location.origin + location.pathname + location.search : '')
  return `${base}#share=${payload}`
}

export function readShareHash(hash?: string): string | null {
  const value = hash ?? (typeof location !== 'undefined' ? location.hash : '')
  if (!value) return null
  const match = value.match(/#?share=(.+)$/)
  return match ? match[1] : null
}

export async function readShareFromLocation(hash?: string): Promise<Lab | null> {
  const payload = readShareHash(hash)
  if (!payload) return null
  try {
    return await decodeHashToLab(payload)
  } catch {
    return null
  }
}

export async function importShareFromText(text: string): Promise<Lab> {
  const trimmed = text.trim()
  const payload = readShareHash(trimmed) ?? trimmed.replace(/^#/, '')
  return decodeHashToLab(payload)
}

export const URL_SHARE_PREFIXES = { PREFIX_DEFLATE, PREFIX_RAW }
