import { useId, type CSSProperties } from 'react'
import type { Effect } from '../model/phenomena'

export function ReactionBurst({
  x,
  y,
  scale,
  color,
  variant = 'opening',
  delay,
  duration,
  impact = 1,
}: {
  x: number
  y: number
  scale: number
  color: string
  variant?: Effect['burstStyle']
  delay?: number
  duration?: number
  impact?: number
}) {
  const flash = useId()
  const splash = variant === 'surface',
    pressure = variant === 'pressure'
  const size = Math.min(
    320,
    Math.max(105, Math.min(splash ? 202 : 260, (splash ? 190 : 226) * scale) * impact),
  )
  return (
    <svg
      className="reactionBurst"
      data-animation="reaction-burst"
      data-origin={variant}
      role="img"
      aria-label={pressure ? '虚拟压强释放波纹' : '虚拟爆炸特效'}
      viewBox="-112 -112 224 224"
      width={size}
      height={size}
      style={
        {
          left: x,
          top: y,
          ...(delay == null ? {} : { '--burst-delay': `${delay}ms` }),
          ...(duration == null ? {} : { '--burst-duration': `${duration}ms` }),
        } as CSSProperties
      }
    >
      <defs>
        <radialGradient id={flash}>
          <stop offset=".23" stopColor="#fff8ce" />
          <stop offset=".62" stopColor={color} />
          <stop offset="1" stopColor="#f55625" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="burstSmoke" fill="#95a4b4" stroke="#66798d" strokeWidth="1.2">
        <circle cx="-23" cy="-5" r="20" />
        <circle cx="0" cy="-22" r="27" />
        <circle cx="25" cy="-10" r="22" />
        <circle cx="2" cy="3" r="28" />
      </g>
      {!pressure && <circle className="burstFlash" r="72" fill={`url(#${flash})`} />}
      <circle className="burstRing" r="79" fill="none" stroke={color} strokeWidth="4" />
      {splash &&
        Array.from({ length: 11 }, (_, i) => {
          const angle = -Math.PI * (0.12 + (0.76 * i) / 10)
          const x = Math.cos(angle),
            y = Math.sin(angle)
          const distance = 36 + ((i * 23) % 51)
          return (
            <ellipse
              key={i}
              className="burstDroplet"
              cx={x * 8}
              cy={y * 8}
              rx={2.6}
              ry={4.3}
              fill="#9de1ff"
              stroke="#408fc9"
              strokeWidth="1.4"
              style={
                {
                  '--dx': `${x * distance}px`,
                  '--dy': `${y * distance}px`,
                  '--return': `${y * distance * -0.26}px`,
                } as CSSProperties
              }
            />
          )
        })}
      {pressure && (
        <circle className="burstRing burstRingEcho" r="64" fill="none" stroke={color} strokeWidth="2" />
      )}
      {!pressure &&
        Array.from({ length: 15 }, (_, i) => {
          const angle = (i * Math.PI * 2) / 15
          const x = Math.cos(angle),
            y = Math.sin(angle)
          const distance = 45 + ((i * 19) % 40)
          return (
            <path
              key={i}
              className="burstSpark"
              d={`M${x * 11} ${y * 11}L${x * 25} ${y * 25}`}
              stroke={i % 3 ? color : '#b9522c'}
              strokeWidth={i % 2 ? 3 : 4}
              strokeLinecap="round"
              style={{ '--dx': `${x * distance}px`, '--dy': `${y * distance}px` } as CSSProperties}
            />
          )
        })}
    </svg>
  )
}
