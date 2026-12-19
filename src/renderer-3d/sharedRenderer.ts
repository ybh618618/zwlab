import * as T from 'three'

export interface SharedRendererHost {
  renderer: T.WebGLRenderer
  canvas: HTMLCanvasElement
  isMain: boolean
  dispose?: () => void
}

let mainHost: SharedRendererHost | null = null
let fallbackHost: SharedRendererHost | null = null

/**
 * The main 3D scene registers its renderer here. Thumbnails reuse this single
 * WebGL context for offscreen render-target snapshots instead of creating a
 * persistent second WebGL2 context.
 */
export function publishMainRenderer(host: SharedRendererHost): () => void {
  mainHost = host
  if (fallbackHost) {
    const fallback = fallbackHost
    fallbackHost = null
    try {
      fallback.dispose?.()
    } catch {
      /* ignore disposal races */
    }
  }
  return () => {
    if (mainHost === host) mainHost = null
  }
}

export function peekSharedRenderer(): SharedRendererHost | undefined {
  return mainHost ?? fallbackHost ?? undefined
}

export function getSharedRenderer(createFallback = true): SharedRendererHost | undefined {
  if (mainHost) return mainHost
  if (fallbackHost) return fallbackHost
  if (!createFallback || typeof document === 'undefined') return undefined
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (!context) return undefined
    const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    renderer.setSize(1, 1, false)
    renderer.toneMapping = T.NeutralToneMapping
    renderer.toneMappingExposure = 1
    fallbackHost = {
      renderer,
      canvas,
      isMain: false,
      dispose() {
        renderer.dispose()
        canvas.remove()
      },
    }
    return fallbackHost
  } catch {
    return undefined
  }
}

export function sharedRendererSource(): 'main' | 'fallback' | 'none' {
  if (mainHost) return 'main'
  if (fallbackHost) return 'fallback'
  return 'none'
}

/** Test helper: forget both registrations and release the fallback context. */
export function resetSharedRenderer(): void {
  if (fallbackHost) {
    try {
      fallbackHost.dispose?.()
    } catch {
      /* ignore */
    }
  }
  fallbackHost = null
  mainHost = null
}
