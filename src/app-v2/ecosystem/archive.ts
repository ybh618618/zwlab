import type { WorldState } from '../../core-sim'
import { deleteArchive, getArchive, listArchives, saveArchive } from '../state/persistence'
import type { ArchiveMeta } from '../state/storage'

/** Metadata for one saved v2 archive (same shape as runtime state/persistence ArchiveMeta). */
export type V2ArchiveMeta = ArchiveMeta

export const MAX_ARCHIVES = 50

/** List archive metadata (newest first) using the shared zhiwei.v2.archives key. */
export function listV2Archives(): V2ArchiveMeta[] {
  return listArchives()
}

/** Save a world snapshot into the shared archive storage. */
export function saveV2Archive(world: WorldState, name?: string): V2ArchiveMeta | null {
  return saveArchive(world, name)
}

/** Get one archive record without mutating the active world. */
export function getV2Archive(id: string): { meta: V2ArchiveMeta; world: WorldState } | null {
  return getArchive(id)
}

/** Return the stored world for an archive id (the caller loads it via actions.load). */
export function openV2Archive(id: string): WorldState | null {
  return getArchive(id)?.world ?? null
}

export function deleteV2Archive(id: string): boolean {
  return deleteArchive(id)
}

export function archiveStorageAvailable(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    const probe = 'zhiwei.v2.archive-probe'
    localStorage.setItem(probe, '1')
    localStorage.removeItem(probe)
    return true
  } catch {
    return false
  }
}
