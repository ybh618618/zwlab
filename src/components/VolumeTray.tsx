import { useState } from 'react'
import { Pipette, X } from 'lucide-react'
import { round } from '../model/chemistry'
import { pH, solidMass, solids, ids } from '../model/engine'
import { applyVolume, type VolumeGesture } from '../model/gestures'
import { byId, useLab } from '../model/store'
import { IconBtn } from './Common'

export function VolumeTray({
  action,
  close,
  onPreview,
}: {
  action: VolumeGesture
  close: () => void
  onPreview: (amount: number) => void
}) {
  const lab = useLab((s) => s.lab)
  const [value, setValue] = useState(0)
  const a = byId(lab, action.from),
    b = byId(lab, action.to)
  if (!a || !b) return null
  const titrating = action.mode === '滴定'
  const curve = titrating && lab.curve?.from === a.id && lab.curve.to === b.id ? lab.curve.points : undefined
  const solid = action.unit === 'g',
    unit = action.unit || 'mL'
  const capacity = solid
    ? solidMass(a)
    : Math.min(a.vol, b.cap - b.vol, titrating ? 10 : action.mode === '滴加' ? 1 : Infinity)
  const amountInMol = solid
    ? (solids(a).reduce((sum, key) => sum + a.mix[key], 0) * value) / capacity / 1000
    : a.vol
      ? (ids(a)
          .filter((key) => !solids(a).includes(key))
          .reduce((sum, key) => sum + a.mix[key], 0) *
          value) /
        a.vol /
        1000
      : 0
  if (capacity <= 0.00001 || a.sealed || b.sealed) return null
  const max = capacity
  const change = (n: number) => {
    setValue(n)
    onPreview(solid ? 0 : n)
  }
  const apply = (n: number) => {
    applyVolume(action, Math.min(n, capacity))
    change(0)
    if (!titrating && n > 0) close()
  }
  return (
    <section className="volumeTray floating" aria-label={`${action.mode}用量`}>
      <div className="volumeHead">
        <Pipette size={17} />
        <b>{action.mode}</b>
        <span>
          {a.name} → {b.name}
        </span>
        <IconBtn label="关闭用量滑条" onClick={close}>
          <X size={16} />
        </IconBtn>
      </div>
      {curve && (
        <div className="titrationReading">
          累计 {curve.at(-1)![0]} mL · pH ≈ {pH(b)}
        </div>
      )}
      <div className="volumeScale">
        <div className="volumeMeta">
          <span>滑动预览，松手{action.mode}</span>
          <output>
            {round(value, solid ? 4 : 2)} {unit}
            {amountInMol > 0 && ` · ${round(amountInMol, 7)} mol`}
          </output>
        </div>
        <input
          aria-label={`${action.mode}用量（${unit}）`}
          type="range"
          min={0}
          max={max}
          step="any"
          value={Math.min(value, max)}
          onChange={(e) => {
            const scale = solid ? 10000 : titrating || action.mode === '滴加' ? 20 : action.target ? 1 : 10
            const raw = +e.currentTarget.value
            const n = raw > max - 0.000001 ? max : Math.round(raw * scale) / scale
            change(Math.min(n, max))
          }}
          onPointerUp={() => apply(value)}
          onPointerCancel={() => change(0)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') apply(value)
            else if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              const delta = solid ? Math.min(0.01, max / 10) : titrating || action.mode === '滴加' ? 0.05 : 1
              change(
                Math.min(
                  max,
                  Math.max(
                    0,
                    round(
                      value + (e.key === 'ArrowRight' || e.key === 'ArrowUp' ? delta : -delta),
                      solid ? 5 : 2,
                    ),
                  ),
                ),
              )
            }
          }}
        />
        <div className="volumeLegend">
          <span>0</span>
          {action.target != null && action.target <= max && <span>目标 {action.target} mL</span>}
          <span>
            {round(max, solid ? 4 : 2)} {unit}
          </span>
        </div>
      </div>
    </section>
  )
}
