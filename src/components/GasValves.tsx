import { useRef, useState } from 'react'
import { valveOpen, type GasValve, type Vessel } from '../model/engine'
import { setGasValve } from '../model/store'

export const valveOffset = (scale: number) => Math.max(36, 99 * scale)
function Valve({ bag, side, scale, height }: { bag: Vessel; side: GasValve; scale: number; height: number }) {
  const held = useRef<{ id: number; x: number }>(null)
  const [preview, showRate] = useState<number>()
  const open = valveOpen(bag, side)
  const outlet = side === 'outlet'
  const title = outlet ? '出气阀' : '进气阀'
  const rate = bag.gasRate ?? 1
  const adjust = (dx: number) => Math.min(2, Math.max(0, (open ? rate : 0) + dx / 52))
  const turn = () => setGasValve(bag.id, side, !open)
  return (
    <div
      className={`valveControl ${side}`}
      style={{ bottom: outlet ? height * 0.5 : height - 17, left: (outlet ? 1 : -0.45) * valveOffset(scale) }}
    >
      {outlet && (open || preview != null) && (
        <input
          type="range"
          min={0}
          max={2}
          step={0.1}
          className="gasRate"
          aria-label="出气速率"
          value={preview ?? rate}
          onChange={(e) => {
            const n = +e.currentTarget.value
            setGasValve(bag.id, 'outlet', n > 0, n || undefined)
          }}
        />
      )}
      <button
        type="button"
        className={`gasValve ${side}${(preview != null ? preview > 0 : open) ? ' open' : ''}`}
        data-valve={side}
        data-bag-id={bag.id}
        aria-pressed={open}
        aria-label={`${bag.name}：${title}`}
        title={outlet ? '向右拖动开启并加大流量；向左拖动减小或关闭' : title}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          held.current = { id: e.pointerId, x: e.clientX }
        }}
        onPointerMove={(e) => {
          const h = held.current
          if (outlet && h?.id === e.pointerId && Math.abs(e.clientX - h.x) >= 5)
            showRate(adjust(e.clientX - h.x))
        }}
        onPointerUp={(e) => {
          const h = held.current
          if (h?.id !== e.pointerId) return
          held.current = null
          showRate(undefined)
          e.stopPropagation()
          const dx = e.clientX - h.x
          if (!outlet || Math.abs(dx) < 5) turn()
          else {
            const n = adjust(dx)
            setGasValve(bag.id, side, n > 0, n || undefined)
          }
        }}
        onPointerCancel={() => {
          held.current = null
          showRate(undefined)
        }}
        onClick={(e) => {
          if (!e.detail) turn()
        }}
      >
        <span className="valveBody">
          <span className="valveLever" />
        </span>
        <span className="valveLabel">{outlet ? '出' : '进'}</span>
      </button>
    </div>
  )
}
export function GasValves({ bag, scale, height }: { bag: Vessel; scale: number; height: number }) {
  return (
    <>
      {(!bag.stock || valveOpen(bag, 'inlet')) && (
        <Valve bag={bag} side="inlet" scale={scale} height={height} />
      )}
      <Valve bag={bag} side="outlet" scale={scale} height={height} />
    </>
  )
}
