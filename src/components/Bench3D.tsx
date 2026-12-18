import { useLayoutEffect, useRef } from 'react'
import { createBench, type ModelPose, type PipePose } from '../model/three/bench'

export function Bench3D({
  viewport,
  poses,
  paths,
  settings,
  report,
}: {
  viewport: { width: number; height: number } | null
  poses: ModelPose[]
  paths: PipePose[]
  settings: { background: string; scale: number; x: number; y: number; zoom: number }
  report: (ready: boolean) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const bench = useRef<ReturnType<typeof createBench> | null>(null)
  const inputs = useRef({ viewport, poses, paths, settings })
  useLayoutEffect(() => {
    const el = ref.current!
    const lose = (e: Event) => {
      e.preventDefault()
      bench.current?.dispose()
      bench.current = null
      report(false)
    }
    const start = () => {
      try {
        bench.current = createBench(el)
        report(true)
      } catch (error) {
        console.warn('无法启动 WebGL 2 绘制', error)
        report(false)
      }
    }
    const restore = () => {
      start()
      const { viewport, poses, paths, settings } = inputs.current
      if (viewport) bench.current?.sync(viewport.width, viewport.height, poses, paths, settings)
    }
    el.addEventListener('webglcontextlost', lose)
    el.addEventListener('webglcontextrestored', restore)
    start()
    return () => {
      bench.current?.dispose()
      bench.current = null
      el.removeEventListener('webglcontextlost', lose)
      el.removeEventListener('webglcontextrestored', restore)
    }
  }, [report])
  useLayoutEffect(() => {
    inputs.current = { viewport, poses, paths, settings }
    if (viewport) bench.current?.sync(viewport.width, viewport.height, poses, paths, settings)
  }, [viewport, poses, paths, settings])
  return <canvas ref={ref} className="bench3D" data-renderer="three" aria-hidden="true" />
}
