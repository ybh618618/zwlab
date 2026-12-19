import { useState } from 'react'
import type { Vessel } from '../../model/engine'
import { round } from '../../model/chemistry'

type View = 'level' | 'up' | 'down'

/** Meniscus magnifier for measuring vessels: shows parallax reading error (仰视偏小 / 俯视偏大). */
export function MeniscusLoupe({ v }: { v: Vessel }) {
  const [view, setView] = useState<View>('level')
  const actual = Math.max(0, Math.min(v.cap || 0, v.vol))
  const delta = Math.max(0.1, Math.min(2, (v.cap || 100) * 0.01))
  const reading = view === 'level' ? actual : view === 'up' ? Math.max(0, actual - delta) : Math.min(v.cap || 100, actual + delta)
  const fraction = v.cap > 0 ? Math.max(0, Math.min(1, reading / v.cap)) : 0
  const liquidColor = v.mix.CuSO4 ? '#3f8bea' : v.mix.KMnO4 ? '#8c4fd8' : v.mix.FeCl3 ? '#e4a33a' : '#8fc9f8'
  return (
    <details className="loupe">
      <summary>凹液面放大镜</summary>
      <div className="loupeBody">
        <div className="loupeViews" role="group" aria-label="观测视线">
          {(
            [
              ['level', '平视'],
              ['up', '仰视'],
              ['down', '俯视'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={view === key ? 'active' : ''}
              aria-pressed={view === key}
              onClick={() => setView(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <svg viewBox="0 0 220 150" className="loupeSvg" role="img" aria-label="凹液面放大示意">
          <rect x="0" y="0" width="220" height="150" rx="12" fill="#eef7ff" stroke="#c7dcf1" />
          <rect x="82" y="16" width="56" height="118" rx="10" fill="#ffffff" fillOpacity="0.65" stroke="#8fb4d6" strokeWidth="2" />
          <rect x="86" y={16 + 118 * (1 - fraction)} width="48" height={118 * fraction} rx="6" fill={liquidColor} fillOpacity="0.75" />
          <path
            d={`M86 ${16 + 118 * (1 - fraction)} Q110 ${16 + 118 * (1 - fraction) + 12} 134 ${16 + 118 * (1 - fraction)}`}
            fill="none"
            stroke="#2b6ee8"
            strokeWidth="2.5"
          />
          {Array.from({ length: 9 }, (_, i) => (
            <line key={i} x1="128" x2={i % 2 ? 144 : 150} y1={22 + i * 13} y2={22 + i * 13} stroke="#8fb4d6" strokeWidth="1.4" />
          ))}
          <line
            x1="40"
            x2="180"
            y1={16 + 118 * (1 - fraction)}
            y2={16 + 118 * (1 - fraction)}
            stroke="#2b6ee8"
            strokeDasharray="5 4"
            strokeWidth="1.4"
          />
          <text
            x="44"
            y={16 + 118 * (1 - fraction) + (view === 'up' ? 14 : view === 'down' ? -6 : -4)}
            fontSize="11"
            fill="#2b6ee8"
          >
            {view === 'level' ? '视线与凹液面最低处相平' : view === 'up' ? '仰视：读数偏小' : '俯视：读数偏大'}
          </text>
        </svg>
        <div className="loupeReadout">
          <span>实际体积 {round(actual, 2)} mL</span>
          <strong>读数 {round(reading, 2)} mL</strong>
        </div>
      </div>
    </details>
  )
}
