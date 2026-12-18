import { useLayoutEffect, useRef, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { createFullscreenShards, type ShatterPose } from '../model/three/shards'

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
    try {
      return createFullscreenShards(canvas.current, desk.current, start.current)
    } catch (error) {
      console.warn('全屏碎片渲染无法启动', error)
    }
  }, [desk])
  return createPortal(
    <canvas ref={canvas} className="fullscreenShards" data-animation="glass-shards" aria-hidden="true" />,
    document.body,
  )
}
