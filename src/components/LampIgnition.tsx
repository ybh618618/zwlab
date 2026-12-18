import type { CSSProperties } from 'react'
import { size } from '../model/store'
import { Artwork } from './Artwork'
import type { Positioned } from './PourMotion'

function flame({ vessel, point }: Positioned, scale: number) {
  const h = size(vessel).height
  const angle = (vessel.angle * Math.PI) / 180
  const offset = 36 - h / 2
  return {
    x: point.left - offset * Math.sin(angle) * scale,
    y: point.top + (offset * Math.cos(angle) - h / 2) * scale,
  }
}

export function LampIgnition({
  source,
  target,
  scale,
}: {
  source: Positioned
  target: Positioned
  scale: number
}) {
  const from = flame(source, scale),
    to = flame(target, scale)
  const direction = from.x <= to.x ? 1 : -1
  const { width, height } = size(source.vessel)
  return (
    <div
      className="lampIgnition"
      data-animation="lamp-ignition"
      data-motion-source={source.vessel.id}
      aria-hidden="true"
      style={
        {
          left: from.x,
          top: from.y,
          '--dx': `${to.x - from.x - direction * 13 * scale}px`,
          '--dy': `${to.y - from.y - 13 * scale}px`,
          '--start-tilt': `${source.vessel.angle}deg`,
          '--tilt': `${direction * 34}deg`,
        } as CSSProperties
      }
    >
      <div
        style={{
          position: 'absolute',
          left: (-width * scale) / 2,
          top: -36 * scale,
          width: width * scale,
          height: height * scale,
        }}
      >
        <Artwork overlays kind={source.vessel.key} v={source.vessel} />
      </div>
    </div>
  )
}
