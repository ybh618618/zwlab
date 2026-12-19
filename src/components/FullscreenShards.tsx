import { useLayoutEffect, useRef, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { createFullscreenShards, type ShatterPose } from '../model/three/shards'
import { restartIncidentTimer } from '../app-ui/state'

export function FullscreenShards({
  desk,
  blasts,
}: {
  desk: RefObject<HTMLElement | null>
  blasts: ShatterPose[]
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const start = useRef(blasts)
  useLayoutEffect(() => {
    if (!desk.current || !canvas.current) return
    let dispose: (() => void) | undefined
    try {
      dispose = createFullscreenShards(canvas.current, desk.current, start.current)
    } catch (error) {
      console.warn('全屏碎片渲染无法启动', error)
    }
    // Creating the WebGL context and compiling shaders can block the main thread for seconds on
    // software GL. Restart the incident window right after creation so an overdue finish timer
    // cannot fire immediately when the block ends and unmount the shards we just created.
    restartIncidentTimer()
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      restartIncidentTimer()
      raf2 = requestAnimationFrame(() => restartIncidentTimer())
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      dispose?.()
    }
  }, [desk])
  return createPortal(
    <canvas ref={canvas} className="fullscreenShards" data-animation="glass-shards" aria-hidden="true" />,
    document.body,
  )
}
