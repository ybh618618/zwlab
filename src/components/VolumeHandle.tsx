import { useRef, useState, type ReactNode } from 'react'
import { PaintBucket, X } from 'lucide-react'
import { byId, useLab } from '../model/store'
import { solidMass } from '../model/engine'
import { round } from '../model/chemistry'
import { applyVolume, type VolumeGesture } from '../model/gestures'

export function VolumeHandle({
  action,
  x,
  y,
  length,
  close,
  onPreview,
}: {
  action: VolumeGesture
  x: number
  y: number
  length: number
  close: () => void
  onPreview: (n: number, amountRatio: number) => void
}) {
  const lab = useLab((s) => s.lab)
  const a = byId(lab, action.from),
    b = byId(lab, action.to)
  if (!a || !b || a.sealed || b.sealed) return null
  const solid = action.unit === 'g'
  const max = solid ? solidMass(a) : Math.max(0, Math.min(a.vol, b.cap - b.vol))
  if (max <= 0.00001) return null
  const unit = solid ? 'g' : 'mL'
  const target = action.target != null && action.target <= max ? action.target : undefined
  return (
    <StageHandle
      {...{ x, y, length, max, target, close }}
      kind="pour"
      label={`${action.mode}用量（${unit}）`}
      title="向上拖动倾倒，松手确认"
      cancelLabel="取消倾倒"
      unit={unit}
      precision={solid ? 4 : 2}
      icon={<PaintBucket size={19} />}
      onPreview={onPreview}
      onFinish={(amount) => {
        applyVolume(action, amount, amount / max)
        close()
      }}
    />
  )
}

export function StageHandle({
  x,
  y,
  length,
  max,
  target,
  close,
  kind,
  label,
  title,
  cancelLabel,
  unit,
  precision,
  icon,
  onPreview,
  onFinish,
  children,
}: {
  x: number
  y: number
  length: number
  max: number
  target?: number
  close: () => void
  kind: 'pour' | 'tube'
  label: string
  title: string
  cancelLabel: string
  unit: string
  precision: number
  icon: ReactNode
  onPreview: (value: number, ratio: number) => void
  onFinish: (value: number) => void
  children?: ReactNode
}) {
  const [value, setValue] = useState(0)
  const grip = useRef<{ pointer: number; y: number; amount: number }>(null)
  const last = useRef(0)
  const change = (n: number) => {
    const snapped = target != null && Math.abs(n - target) < Math.min(max / 20, 0.5) ? target : n
    last.current = n >= max ? max : Math.max(0, Math.min(max, round(snapped, precision)))
    setValue(last.current)
    onPreview(last.current, last.current / max)
  }
  const finish = () => {
    if (last.current > 0) onFinish(last.current)
  }
  return (
    <div className="volumeHandle floating" style={{ left: x, top: y }} data-control={`stage-${kind}`}>
      <div className="volumeTrack" style={{ height: length }} />
      <button
        type="button"
        role="slider"
        className="pourKnob"
        title={title}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${round(value, precision)} ${unit}`}
        style={{ bottom: `${(value / max) * length}px` }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return
          e.stopPropagation()
          e.preventDefault()
          e.currentTarget.focus()
          e.currentTarget.setPointerCapture(e.pointerId)
          grip.current = { pointer: e.pointerId, y: e.clientY, amount: last.current }
        }}
        onPointerMove={(e) => {
          const h = grip.current
          if (h?.pointer === e.pointerId) change(h.amount + ((h.y - e.clientY) * max) / length)
        }}
        onPointerUp={(e) => {
          const h = grip.current
          if (h?.pointer !== e.pointerId) return
          e.stopPropagation()
          change(h.amount + ((h.y - e.clientY) * max) / length)
          grip.current = null
          finish()
        }}
        onPointerCancel={() => {
          grip.current = null
          change(0)
        }}
        onLostPointerCapture={() => {
          if (grip.current) {
            grip.current = null
            change(0)
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            close()
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            finish()
          } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
            e.preventDefault()
            e.stopPropagation()
            change(
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? max
                  : last.current + (e.key === 'ArrowUp' ? 1 : -1) * (target == null ? max / 20 : 1),
            )
          }
        }}
      >
        {icon}
      </button>
      <output className="pourKnobAmount">
        {round(value, precision)} {unit}
        {target != null && ` / 目标 ${target} ${unit}`}
      </output>
      <button type="button" className="dismissPour" aria-label={cancelLabel} onClick={close}>
        <X size={13} />
      </button>
      {children}
    </div>
  )
}
