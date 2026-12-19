import { useLayoutEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react'
import { get, set } from '../state'
import { changeZoom } from '../bench/deskUtils'

/** Touch pinch-zoom + ResizeObserver viewport measurement for the desk stage. */
export function useDeskViewport(
  root: RefObject<HTMLElement | null>,
  resize: (base: number) => void,
  pinch: MutableRefObject<number>,
  cancelDrag: () => void,
) {
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const dist = (e: TouchEvent) =>
      Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
    const start = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinch.current = dist(e)
        cancelDrag()
      }
    }
    const moveTouches = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinch.current) return
      const d = dist(e)
      if (Math.abs(d - pinch.current) > 2) {
        changeZoom((d / pinch.current - 1) * get().view.zoom)
        pinch.current = d
      }
    }
    const end = () => {
      pinch.current = 0
    }
    el.addEventListener('touchstart', start)
    el.addEventListener('touchmove', moveTouches)
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', moveTouches)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [root, pinch, cancelDrag])
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      const width = el.clientWidth,
        height = el.clientHeight
      const base = Math.max(0.12, Math.min(width / 848, (height - 115) / 465, 1.1))
      resize(base)
      set({ viewport: { width, height, base } })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [root, resize])
}

/** Rotation handle drag state for the selected vessel. */
export function useRotationGesture() {
  const [turn, setTurn] = useState<{ id: number; angle: number }>()
  const rotation = useRef<{ pointer: number; x: number; y: number; start: number; original: number }>(undefined)
  return { turn, setTurn, rotation }
}
