import { useId } from 'react'
import type { GasFlame } from '../model/phenomena'

export function GasJet({
  x,
  bottom,
  height,
  flame,
}: {
  x: number
  bottom: number
  height: number
  flame: GasFlame
}) {
  const id = useId()
  return (
    <svg
      className="outletFlame"
      data-animation="gas-flame"
      data-gas={flame.gas}
      role="img"
      aria-label={`${flame.label}气体火焰`}
      style={{ bottom, marginLeft: x, height, width: height * 0.49 }}
      viewBox="0 0 36 76"
    >
      <defs>
        <linearGradient id={id} x2="0%" y2="100%">
          <stop stopColor={flame.outer} stopOpacity=".24" />
          <stop offset=".47" stopColor={flame.outer} stopOpacity=".88" />
          <stop offset="1" stopColor={flame.outer} />
        </linearGradient>
      </defs>
      <path
        d="M18 75C-1 66 13 49 21 4C31 21 28 34 30 48C34 64 24 73 18 75Z"
        fill={`url(#${id})`}
        stroke={flame.outer}
        strokeOpacity=".78"
      />
      <path d="M18 75C9 69 18 54 21 41C27 58 26 69 18 75Z" fill={flame.core} />
      <ellipse cx="18" cy="74" rx="5" ry="2" fill={flame.core} />
    </svg>
  )
}
