import { useState } from 'react'
import { Droplets, Download, RotateCcw, Check } from 'lucide-react'
import { pH, listContent, fluid } from '../model/engine'
import { round } from '../model/chemistry'
import { byId, commit, show, titrateBy, useLab } from '../model/store'
import { VesselSelect } from './Actions'
import { Artwork } from './Artwork'
export function Titration() {
  const l = useLab((s) => s.lab),
    v = byId(l)!,
    [from, select] = useState(l.items.find((a) => a.id !== v.id && a.vol)?.id || 0),
    [step, change] = useState(1),
    a = byId(l, from)
  const points = l.curve?.from === from && l.curve.to === v.id ? l.curve.points : [[0, pH(v) ?? 7]],
    last = points.at(-1)!,
    xmax = Math.max(25, Math.ceil(last[0] / 10) * 10)
  const drop = () => titrateBy(from, v.id, step)
  function csv() {
    const url = URL.createObjectURL(
      new Blob(['Volume (mL),pH\n' + points.map((p) => p.join(',')).join('\n')], { type: 'text/csv' }),
    )
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = '滴定曲线.csv'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className="form">
      <VesselSelect title="滴定液来源" value={from} setValue={select} skip={v.id} />
      <div className="titration">
        <div>
          <div style={{ height: 85, width: 85 }}>
            <Artwork v={v} kind={v.key} />
          </div>
          <b>
            {v.name} #{v.id}
          </b>
          <span>{listContent(v)}</span>
          <strong style={{ color: fluid(v) || '#2667ed' }}>pH {pH(v) ?? '—'}</strong>
        </div>
        <svg viewBox="0 0 375 205" aria-label="滴定曲线">
          <g fill="#657895" fontSize="11">
            {[0, 3, 7, 11, 14].map((k) => (
              <g key={k}>
                <text x="16" y={176 - k * 11} textAnchor="end">
                  {k}
                </text>
                <path
                  d={`M25 ${172 - k * 11}H354`}
                  stroke={k === 7 ? '#87a9f1' : '#dde6f3'}
                  strokeDasharray="4 2"
                />
              </g>
            ))}
            {[0, 1, 2, 3, 4, 5].map((k) => (
              <text key={k} x={25 + k * 65.8} y="188" textAnchor="middle">
                {(k * xmax) / 5}
              </text>
            ))}
            <text x="7" y="10">
              pH
            </text>
            <text x="293" y="203">
              体积 / mL
            </text>
          </g>
          <path d="M25 12V172H355" stroke="#a6b7ce" fill="none" />
          <polyline
            points={points.map(([x, y]) => `${25 + (x / xmax) * 329},${172 - y * 11}`).join(' ')}
            stroke="#3372f9"
            strokeWidth="2.5"
            fill="none"
          />
          <circle cx={25 + (last[0] / xmax) * 329} cy={172 - last[1] * 11} r="4" fill="#316afa" />
        </svg>
      </div>
      <div className="bar">
        <b>累计 {last[0]} mL</b>
        <span className="muted">{a ? `${listContent(a)} · 剩余 ${round(a.vol)} mL` : '请先准备滴定液'}</span>
      </div>
      <div className="chips">
        {[0.05, 0.1, 0.5, 1, 5, 10].map((k) => (
          <button key={k} className={step === k ? 'active' : ''} onClick={() => change(k)}>
            {k} mL
          </button>
        ))}
      </div>
      <button
        className="primary"
        onClick={drop}
        disabled={
          !a?.vol || a.vol < 0.0001 || v.vol >= v.cap || v.sealed || a.sealed || points.length >= 9500
        }
      >
        <Droplets />
        加入 {step} mL
      </button>
      <div className="actionGrid">
        <button
          onClick={() =>
            commit((l) => {
              delete l.curve
            })
          }
        >
          <RotateCcw />
          清除曲线
        </button>
        <button onClick={csv}>
          <Download />
          导出 CSV
        </button>
      </div>
      <button className="secondary" onClick={() => show(null)}>
        <Check />
        返回实验台
      </button>
    </div>
  )
}
