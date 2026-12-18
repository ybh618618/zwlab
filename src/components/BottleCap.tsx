import { useRef, useState } from 'react'
import { hasBottleCap, type Vessel } from '../model/engine'
import { pick, setBottleCap } from '../model/store'

type Point = { x: number; y: number }
export function BottleCap({ vessel, scale, height }: { vessel: Vessel; scale: number; height: number }) {
  const held = useRef<(Point & { id: number }) | null>(null)
  const [drag, setDrag] = useState<Point>()
  const [indicate, setIndicate] = useState(false)
  if (!hasBottleCap(vessel)) return null
  const isJar = vessel.key === 'jar'
  const width = Math.max(24, (isJar ? 140 : vessel.key === 'wide' ? 99 : 56) * scale)
  const capHeight = Math.max(20, (isJar ? 16 : 35) * scale)
  const bottom = height - (isJar ? 11 : 42) * scale
  const position = vessel.capPosition
  const dx =
    (position ? (position.x - vessel.x) * scale : vessel.sealed ? 0 : (width + 9) * 0.75) + (drag?.x ?? 0)
  const dy = (position ? (position.y - vessel.y) * scale : 0) + (drag?.y ?? 0)
  const label = vessel.sealed ? `打开${vessel.name}的瓶盖` : `盖上${vessel.name}的瓶盖`
  const toggle = () => setBottleCap(vessel.id, !vessel.sealed)
  return (
    <>
      {!vessel.sealed && (drag || indicate) && (
        <span className="bottleCapGhost" style={{ width, bottom, height: capHeight }} />
      )}
      <button
        type="button"
        className={`bottleCap${vessel.sealed && !drag ? '' : ' open'}${isJar ? ' glassLid' : ''}${drag ? ' draggingLid' : ''}`}
        data-cap-id={vessel.id}
        style={{ width, height: capHeight, bottom: bottom - dy, marginLeft: dx }}
        aria-label={label}
        title={vessel.sealed ? '拖动取下瓶盖' : '拖回原瓶口盖好'}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          held.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
          pick(vessel.id)
        }}
        onPointerMove={(e) => {
          const h = held.current
          if (h?.id !== e.pointerId) return
          const x = e.clientX - h.x,
            y = e.clientY - h.y
          if (Math.hypot(x, y) >= 5 || drag) setDrag({ x, y })
        }}
        onPointerUp={(e) => {
          const h = held.current
          if (h?.id !== e.pointerId) return
          e.stopPropagation()
          held.current = null
          setDrag(undefined)
          const tx = e.clientX - h.x,
            ty = e.clientY - h.y
          if (Math.hypot(tx, ty) < 5) {
            if (vessel.sealed) toggle()
            else setIndicate((v) => !v)
            return
          }
          const startX = position ? (position.x - vessel.x) * scale : vessel.sealed ? 0 : (width + 9) * 0.75
          const startY = position ? (position.y - vessel.y) * scale : 0
          const x = startX + tx,
            y = startY + ty
          setIndicate(false)
          if (Math.abs(x) <= Math.max(12, width * 0.38) && Math.abs(y) <= Math.max(13, capHeight)) {
            if (!vessel.sealed) setBottleCap(vessel.id, true)
          } else setBottleCap(vessel.id, false, { x: vessel.x + x / scale, y: vessel.y + y / scale })
        }}
        onPointerCancel={() => {
          held.current = null
          setDrag(undefined)
        }}
        onClick={(e) => {
          if (!e.detail) toggle()
        }}
      >
        <span />
      </button>
    </>
  )
}
