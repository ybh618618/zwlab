import { useLayoutEffect, useRef } from 'react'
import type { ModelPose, PipePose } from './types'
import { createBenchScene, type BenchSceneHandle } from './benchScene'
import type { OrbitState } from './sceneManager'

export interface Bench3DProps {
  viewport: { width: number; height: number } | null
  poses: ModelPose[]
  paths: PipePose[]
  settings: { background: string; scale: number; x: number; y: number; zoom: number }
  report: (ready: boolean) => void
  /** Optional camera/particle API for UI controls. */
  onReady?: (api: BenchSceneHandle | null) => void
  /** Toggle blue cobalt glass optical filter for flame tests (e.g. viewing K+ violet flame). */
  cobaltGlass?: boolean
  /** Toggle fume hood airflow bias on vapor/mist/smoke particles. */
  fumeHood?: boolean
  /** Camera projection mode forwarded to benchScene. */
  cameraMode?: 'perspective' | 'orthographic'
  /** Fired whenever orbit yaw/pitch/zoom or camera mode changes so DOM hitboxes stay aligned. */
  onOrbitChange?: (orbit: OrbitState, mode: 'perspective' | 'orthographic') => void
}

/**
 * Upgraded Bench3D canvas. DOM contract is preserved (.bench3D, data-renderer=three).
 * Orbit with Alt+drag (or middle mouse button), double-click resets the best view.
 */
export function Bench3D({
  viewport,
  poses,
  paths,
  settings,
  report,
  onReady,
  cobaltGlass,
  fumeHood,
  cameraMode,
  onOrbitChange,
}: Bench3DProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const bench = useRef<BenchSceneHandle | null>(null)
  const inputs = useRef({ viewport, poses, paths, settings, cobaltGlass, fumeHood, cameraMode })
  const readyRef = useRef(report)
  readyRef.current = report
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  const onOrbitRef = useRef(onOrbitChange)
  onOrbitRef.current = onOrbitChange

  useLayoutEffect(() => {
    const el = ref.current!
    const parent = el.parentElement
    let orbiting = false
    let lastX = 0
    let lastY = 0
    let unsubOrbit: (() => void) | null = null
    // Right-drag on the bench is reserved for marquee selection (legacy regression contract);
    // orbit with Alt+drag (or middle mouse button) so both gestures can coexist.
    const allowOrbit = (e: PointerEvent | MouseEvent) =>
      e.altKey || ('button' in e && e.button === 1)
    const down = (e: PointerEvent) => {
      if (!allowOrbit(e)) return
      orbiting = true
      lastX = e.clientX
      lastY = e.clientY
      e.preventDefault()
      e.stopPropagation()
    }
    const move = (e: PointerEvent) => {
      if (!orbiting) return
      bench.current?.orbitBy(e.clientX - lastX, e.clientY - lastY)
      lastX = e.clientX
      lastY = e.clientY
      e.preventDefault()
      e.stopPropagation()
    }
    const up = () => {
      orbiting = false
    }
    const context = (e: MouseEvent) => {
      if (allowOrbit(e)) e.preventDefault()
    }
    const reset = () => {
      bench.current?.resetView()
    }
    const lose = (e: Event) => {
      e.preventDefault()
      unsubOrbit?.()
      unsubOrbit = null
      bench.current?.dispose()
      bench.current = null
      onReadyRef.current?.(null)
      readyRef.current(false)
    }
    const start = () => {
      try {
        const created = createBenchScene(el, {
          cobaltGlass: inputs.current.cobaltGlass,
          background: inputs.current.settings.background,
          perspective: inputs.current.cameraMode !== 'orthographic',
        })
        bench.current = created
        if (inputs.current.fumeHood !== undefined) created.setFumeHood(inputs.current.fumeHood)
        unsubOrbit = created.onOrbitChange((orbit, mode) => onOrbitRef.current?.(orbit, mode))
        onReadyRef.current?.(created)
        readyRef.current(true)
      } catch (error) {
        console.warn('无法启动 WebGL 2 绘制', error)
        readyRef.current(false)
      }
    }
    const restore = () => {
      start()
      const { viewport: vp, poses: p, paths: pa, settings: s } = inputs.current
      if (vp) bench.current?.sync(vp.width, vp.height, p, pa, s)
    }
    el.addEventListener('webglcontextlost', lose)
    el.addEventListener('webglcontextrestored', restore)
    if (parent) {
      parent.addEventListener('pointerdown', down, true)
      parent.addEventListener('pointermove', move, true)
      parent.addEventListener('pointerup', up, true)
      parent.addEventListener('pointercancel', up, true)
      parent.addEventListener('dblclick', reset, true)
      parent.addEventListener('contextmenu', context, true)
    }
    start()
    return () => {
      unsubOrbit?.()
      unsubOrbit = null
      bench.current?.dispose()
      bench.current = null
      onReadyRef.current?.(null)
      el.removeEventListener('webglcontextlost', lose)
      el.removeEventListener('webglcontextrestored', restore)
      if (parent) {
        parent.removeEventListener('pointerdown', down, true)
        parent.removeEventListener('pointermove', move, true)
        parent.removeEventListener('pointerup', up, true)
        parent.removeEventListener('pointercancel', up, true)
        parent.removeEventListener('dblclick', reset, true)
        parent.removeEventListener('contextmenu', context, true)
      }
    }
  }, [])

  useLayoutEffect(() => {
    inputs.current = { viewport, poses, paths, settings, cobaltGlass, fumeHood, cameraMode }
    if (viewport) bench.current?.sync(viewport.width, viewport.height, poses, paths, settings)
  }, [viewport, poses, paths, settings, cobaltGlass, fumeHood, cameraMode])

  useLayoutEffect(() => {
    if (cobaltGlass !== undefined) bench.current?.setCobaltGlass(cobaltGlass)
  }, [cobaltGlass])

  useLayoutEffect(() => {
    if (fumeHood !== undefined) bench.current?.setFumeHood(fumeHood)
  }, [fumeHood])

  useLayoutEffect(() => {
    if (cameraMode !== undefined) bench.current?.setCameraMode(cameraMode)
  }, [cameraMode])

  return <canvas ref={ref} className="bench3D" data-renderer="three" aria-hidden="true" />
}
