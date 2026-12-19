import { useLayoutEffect, useRef } from 'react'
import type { ModelPose, PipePose } from '../model/three/bench'
import { createBenchScene, type BenchSceneHandle } from './benchScene'

export interface Bench3DProps {
  viewport: { width: number; height: number } | null
  poses: ModelPose[]
  paths: PipePose[]
  settings: { background: string; scale: number; x: number; y: number; zoom: number }
  report: (ready: boolean) => void
  /** Optional camera/particle API for UI controls. */
  onReady?: (api: BenchSceneHandle | null) => void
}

/**
 * Upgraded Bench3D canvas. DOM contract is preserved (.bench3D, data-renderer=three).
 * Orbit with Alt/right-drag on the bench, double-click resets the best view.
 */
export function Bench3D({ viewport, poses, paths, settings, report, onReady }: Bench3DProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const bench = useRef<BenchSceneHandle | null>(null)
  const inputs = useRef({ viewport, poses, paths, settings })
  const readyRef = useRef(report)
  readyRef.current = report
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  useLayoutEffect(() => {
    const el = ref.current!
    const parent = el.parentElement
    let orbiting = false
    let lastX = 0
    let lastY = 0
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
      bench.current?.dispose()
      bench.current = null
      onReadyRef.current?.(null)
      readyRef.current(false)
    }
    const start = () => {
      try {
        const created = createBenchScene(el)
        bench.current = created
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
    inputs.current = { viewport, poses, paths, settings }
    if (viewport) bench.current?.sync(viewport.width, viewport.height, poses, paths, settings)
  }, [viewport, poses, paths, settings])
  return <canvas ref={ref} className="bench3D" data-renderer="three" aria-hidden="true" />
}
