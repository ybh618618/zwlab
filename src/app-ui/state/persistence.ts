import { idbGet, idbPutSafe, idbAvailable } from '../console/idb'
import { schema, type Lab } from './schema'
import { cloneLab } from './queries'

export const STORE_KEY = 'zhiwei.workbench.1'
const MEMORY_PREFIX = 'zhiwei.workbench.memory.v2:'

/**
 * file:// reloads occasionally lose the renderer's localStorage partition in headless/offline
 * sessions. window.name survives same-tab reloads in the browser process, so it is a synchronous
 * last-resort backup; localStorage remains the canonical store (and what tests/export read).
 */
function readMemoryWorkbench(): unknown {
  try {
    if (typeof window === 'undefined' || !window.name.startsWith(MEMORY_PREFIX)) return null
    return JSON.parse(window.name.slice(MEMORY_PREFIX.length))
  } catch {
    return null
  }
}

function writeMemoryWorkbench(json: string) {
  try {
    if (typeof window !== 'undefined') window.name = MEMORY_PREFIX + json
  } catch {
    /* memory fallback is best effort */
  }
}

/** Read the autosaved workbench. Corrupt data is isolated and never crashes startup. */
export function readWorkbench(): Lab | null {
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORE_KEY)
      if (raw) {
        const parsed = schema.safeParse(JSON.parse(raw))
        if (parsed.success) return parsed.data
      }
    } catch {
      /* fall through to memory/IDB */
    }
  }
  const backup = readMemoryWorkbench()
  if (backup) {
    const parsed = schema.safeParse(backup)
    if (parsed.success) return parsed.data
  }
  return null
}

export async function readWorkbenchIDB(): Promise<Lab | null> {
  if (!idbAvailable()) return null
  try {
    const raw = await idbGet<unknown>('kv', 'workbench')
    if (!raw) return null
    const parsed = schema.safeParse(raw)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Always write localStorage synchronously (tests/browser read it), then mirror to IndexedDB. */
export function writeWorkbench(lab: Lab): boolean {
  let ok = true
  const json = JSON.stringify(lab)
  writeMemoryWorkbench(json)
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORE_KEY, json)
    } catch {
      ok = false
    }
  }
  idbPutSafe('kv', 'workbench', cloneLab(lab))
  return ok
}

export function parseImportedLab(input: unknown): Lab | null {
  try {
    const candidate = input as Record<string, unknown>
    const raw = candidate && typeof candidate === 'object' && 'lab' in candidate ? candidate.lab : input
    const parsed = schema.safeParse(raw)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
