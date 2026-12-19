import type { WorldState } from '../../core-sim'
import { worldStateSchema } from '../../core-sim/schema/state'
import { V2_ARCHIVE_KEY, V2_WORKBENCH_KEY } from '../contracts'

export interface ArchiveRecord {
  id: string
  name: string
  savedAt: number
  world: WorldState
}

export interface ArchiveMeta {
  id: string
  name: string
  savedAt: number
  timeMs: number
  vesselCount: number
  taskId?: string
  lesson?: string
}

export const ARCHIVE_CAPACITY = 50

function storageArea(): Storage | null {
  try {
    const area = (globalThis as { localStorage?: Storage }).localStorage
    return area ?? null
  } catch {
    return null
  }
}

export function readStorage(key: string): string | null {
  try {
    return storageArea()?.getItem(key) ?? null
  } catch {
    return null
  }
}

export function writeStorage(key: string, value: string): boolean {
  try {
    const area = storageArea()
    if (!area) return false
    area.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function removeStorage(key: string): boolean {
  try {
    const area = storageArea()
    if (!area) return false
    area.removeItem(key)
    return true
  } catch {
    return false
  }
}

export function parseWorld(raw: unknown): WorldState | null {
  try {
    const parsed = worldStateSchema.safeParse(raw)
    return parsed.success ? (parsed.data as WorldState) : null
  } catch {
    return null
  }
}

/** Read the autosaved workbench (WorldState only; v1 Lab storage is never read). */
export function readWorkbench(): WorldState | null {
  const raw = readStorage(V2_WORKBENCH_KEY)
  if (!raw) return null
  try {
    return parseWorld(JSON.parse(raw))
  } catch {
    return null
  }
}

export function writeWorkbench(world: WorldState): boolean {
  try {
    return writeStorage(V2_WORKBENCH_KEY, JSON.stringify(world))
  } catch {
    return false
  }
}

export function clearWorkbench(): void {
  removeStorage(V2_WORKBENCH_KEY)
}

export function archiveMetaOf(record: ArchiveRecord): ArchiveMeta {
  return {
    id: record.id,
    name: record.name,
    savedAt: record.savedAt,
    timeMs: record.world.timeMs,
    vesselCount: record.world.vessels.length,
    ...(record.world.taskId ? { taskId: record.world.taskId } : {}),
    ...(record.world.lesson ? { lesson: record.world.lesson } : {}),
  }
}

/** Read valid archive records from storage (newest first). Invalid records are skipped. */
export function readArchiveRecords(): ArchiveRecord[] {
  const raw = readStorage(V2_ARCHIVE_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const out: ArchiveRecord[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const record = item as Partial<ArchiveRecord>
      if (typeof record.id !== 'string' || !record.world) continue
      const world = parseWorld(record.world)
      if (!world) continue
      out.push({
        id: record.id,
        name: typeof record.name === 'string' && record.name ? record.name : world.name,
        savedAt: typeof record.savedAt === 'number' ? record.savedAt : Date.now(),
        world,
      })
    }
    return out.sort((a, b) => b.savedAt - a.savedAt)
  } catch {
    return []
  }
}

export function writeArchiveRecords(records: readonly ArchiveRecord[]): boolean {
  try {
    return writeStorage(V2_ARCHIVE_KEY, JSON.stringify(records.slice(0, ARCHIVE_CAPACITY)))
  } catch {
    return false
  }
}

export function newArchiveId(now = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 8)
  return `arch-${now.toString(36)}-${rand}`
}
