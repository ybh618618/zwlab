// Lightweight GPU resource accounting shared by renderer-3d modules.
// Every module tracks geometries/materials/textures it creates so dispose()
// can be verified in unit tests and WebGL memory leaks are easy to spot.
export interface Disposable {
  dispose(): void
}

export type ResourceKind = 'geometry' | 'material' | 'texture' | 'renderTarget' | 'other'

export interface ResourceCounts {
  geometries: number
  materials: number
  textures: number
  renderTargets: number
  other: number
  total: number
}

const emptyCounts = (): ResourceCounts => ({
  geometries: 0,
  materials: 0,
  textures: 0,
  renderTargets: 0,
  other: 0,
  total: 0,
})

const field: Record<ResourceKind, keyof Omit<ResourceCounts, 'total'>> = {
  geometry: 'geometries',
  material: 'materials',
  texture: 'textures',
  renderTarget: 'renderTargets',
  other: 'other',
}

export class ResourceTracker {
  private live: Record<ResourceKind, Set<Disposable>> = {
    geometry: new Set(),
    material: new Set(),
    texture: new Set(),
    renderTarget: new Set(),
    other: new Set(),
  }
  private disposedCounts: ResourceCounts = emptyCounts()
  private trackedCounts: ResourceCounts = emptyCounts()

  track<T extends Disposable>(kind: ResourceKind, resource: T): T {
    const set = this.live[kind]
    if (!set.has(resource)) {
      set.add(resource)
      this.trackedCounts[field[kind]] += 1
      this.trackedCounts.total += 1
    }
    return resource
  }

  trackGeometry<T extends Disposable>(resource: T) {
    return this.track('geometry', resource)
  }
  trackMaterial<T extends Disposable>(resource: T) {
    return this.track('material', resource)
  }
  trackTexture<T extends Disposable>(resource: T) {
    return this.track('texture', resource)
  }
  trackRenderTarget<T extends Disposable>(resource: T) {
    return this.track('renderTarget', resource)
  }

  /** Dispose one tracked resource immediately (idempotent). */
  release(kind: ResourceKind, resource: Disposable): boolean {
    if (!this.live[kind].delete(resource)) return false
    resource.dispose()
    this.disposedCounts[field[kind]] += 1
    this.disposedCounts.total += 1
    return true
  }
  releaseGeometry(resource: Disposable) {
    return this.release('geometry', resource)
  }
  releaseMaterial(resource: Disposable) {
    return this.release('material', resource)
  }
  releaseTexture(resource: Disposable) {
    return this.release('texture', resource)
  }
  releaseRenderTarget(resource: Disposable) {
    return this.release('renderTarget', resource)
  }

  counts(): ResourceCounts {
    const counts = emptyCounts()
    for (const kind of Object.keys(this.live) as ResourceKind[]) {
      const n = this.live[kind].size
      counts[field[kind]] += n
      counts.total += n
    }
    return counts
  }

  disposed(): ResourceCounts {
    return { ...this.disposedCounts }
  }

  tracked(): ResourceCounts {
    return { ...this.trackedCounts }
  }

  disposeAll(): ResourceCounts {
    let disposed = 0
    for (const kind of Object.keys(this.live) as ResourceKind[]) {
      for (const resource of [...this.live[kind]]) {
        this.live[kind].delete(resource)
        try {
          resource.dispose()
        } catch {
          /* A lost context may make individual dispose calls fail; keep cleaning. */
        }
        this.disposedCounts[field[kind]] += 1
        this.disposedCounts.total += 1
        disposed += 1
      }
    }
    return { ...this.disposedCounts, total: disposed }
  }
}

export function createResourceTracker() {
  return new ResourceTracker()
}
