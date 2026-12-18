import { solids, solidPiece } from '../model/engine'
import { transferContact } from '../model/transferView'
import { clamp01, lerp, type TransferFrame, type TransferMotion } from '../model/transferView'
import { size } from '../model/store'
import type { Vessel } from '../model/engine'
import { Artwork, glassOpening, glassSurface } from './Artwork'

type Point = { left: number; top: number }
type XY = { x: number; y: number }
export type Positioned = { vessel: Vessel; point: Point }
const at = (p: XY, q: XY, t: number, arc = 0): XY => ({
  x: lerp(p.x, q.x, t),
  y: lerp(p.y, q.y, t) - Math.sin(Math.PI * t) * arc,
})
function fromGlass({ vessel, point }: Positioned, local: XY, scale: number, tilt = vessel.angle): XY {
  const d = size(vessel),
    angle = (tilt * Math.PI) / 180
  const x = local.x - d.width / 2,
    y = local.y - d.height / 2
  return {
    x: point.left + (x * Math.cos(angle) - y * Math.sin(angle)) * scale,
    y: point.top + (x * Math.sin(angle) + y * Math.cos(angle) - d.height / 2) * scale,
  }
}
const uprightOut = (v: Vessel) => ['dropper', 'pipette', 'buret', 'rubberBuret', 'syringe'].includes(v.key)
const liftFor = (mode: TransferMotion['mode']) => !['移取', '蒸馏', '导气'].includes(mode)
export function movesSource(motion: TransferMotion) {
  return liftFor(motion.mode)
}

type Props = {
  motion: TransferMotion
  frame: TransferFrame
  source: Positioned
  target: Positioned
  filter?: Positioned
  scale: number
  targetVolume: number
  staged?: boolean
}

function pourLayout({ motion, frame, source, target, filter, scale, targetVolume, staged = false }: Props) {
  const { sample, mode } = motion
  const dripping = mode === '滴加'
  const distill = mode === '蒸馏'
  const keptUpright = dripping && uprightOut(sample)
  const moveBottle = movesSource(motion)
  const aim = filter || target,
    opening = glassOpening(aim.vessel)
  const mouth = fromGlass(aim, opening, scale)
  const surface = glassSurface(target.vessel, targetVolume)
  const impact = fromGlass(target, { x: surface.x, y: surface.y - 1 }, scale)
  const sampleMouth = glassOpening(sample, dripping || distill)
  const side = source.point.left < mouth.x ? -1 : 1
  const targetTilt = keptUpright ? 0 : -side * (dripping ? 149 : 109)
  const lip = {
    ...sampleMouth,
    x:
      sampleMouth.x +
      (moveBottle && !keptUpright && 'radius' in sampleMouth && sampleMouth.radius
        ? -side * sampleMouth.radius * 0.48
        : 0),
  }
  const start = fromGlass(source, lip, scale)
  const stagedPour = staged || motion.stagedTilt != null
  const edge = Math.max(13, opening.radius || 18)
  const ready = {
    x: mouth.x + side * (stagedPour ? edge * 0.77 : Math.min(7, edge * 0.2)) * scale,
    y: mouth.y - (stagedPour ? 4 : keptUpright ? 23 : 36) * scale,
  }
  const rest =
    stagedPour && moveBottle
      ? {
          x: mouth.x + side * (edge + size(sample).width * 0.2) * scale,
          y: mouth.y - 4 * scale,
        }
      : start
  const posed = at(rest, ready, frame.approach, (stagedPour ? 4 : keptUpright ? 15 : 28) * scale)
  const nozzle = motion.stagedTilt == null ? posed : at(posed, start, frame.time, 24 * scale)
  const angle = lerp(source.vessel.angle, targetTilt, frame.approach)
  const bottle = size(sample)
  return { sample, moveBottle, surface, impact, side, lip, angle, bottle, nozzle, start, mouth, opening }
}

export function pourModel(props: Props) {
  const { moveBottle, sample, angle, bottle, lip, nozzle } = pourLayout(props)
  if (!moveBottle) return
  const { scale, frame, motion, source } = props
  const v = sample.vol
    ? sample
    : {
        ...sample,
        mix: Object.fromEntries(
          Object.entries(sample.mix).map(([key, value]) => [
            key,
            lerp(value, source.vessel.mix[key] || 0, frame.inlet),
          ]),
        ),
      }
  const radians = (angle * Math.PI) / 180,
    x = (bottle.width / 2 - lip.x) * scale,
    y = (bottle.height / 2 - lip.y) * scale
  return {
    vessel: v,
    left: nozzle.x + x * Math.cos(radians) - y * Math.sin(radians),
    top: nozzle.y + x * Math.sin(radians) + y * Math.cos(radians) + (bottle.height * scale) / 2,
    angle,
    scale,
    z: 150,
    volume: lerp(sample.vol, source.vessel.vol, frame.inlet),
    color: motion.color,
  }
}

export function PourMotion(props: Props) {
  const { motion, frame, source, target, filter, scale, targetVolume, staged = false } = props
  const { sample, moveBottle, surface, impact, side, lip, angle, bottle, nozzle, start, mouth, opening } =
    pourLayout(props)
  const { mode, color, amount } = motion
  const dry = !sample.vol,
    dripping = mode === '滴加',
    drawing = mode === '移取',
    distill = mode === '蒸馏'
  const funnelTip =
    filter &&
    fromGlass(filter, { x: size(filter.vessel).width / 2, y: size(filter.vessel).height - 6 }, scale)
  const sourceSurface = glassSurface(source.vessel, lerp(sample.vol, source.vessel.vol, frame.inlet))
  const aspirationStart = fromGlass(source, { x: sourceSurface.x, y: sourceSurface.y }, scale)
  const aspirationEnd = fromGlass(target, glassOpening(target.vessel, true), scale)
  const width = Math.max(2, (3.1 + Math.min(4.8, Math.sqrt(amount) * 0.65)) * scale)
  const tubeRoute = (a: XY, b: XY) =>
    `M${a.x} ${a.y} C${a.x + side * 5} ${a.y + (b.y - a.y) * 0.52} ${b.x} ${b.y - 8 * scale} ${b.x} ${b.y}`
  const drawStream = (a: XY, b: XY, opacity: number, w: number, phase: number) => {
    const path = tubeRoute(a, b)
    return (
      <g opacity={opacity}>
        <path d={path} stroke="#32668c48" strokeWidth={w + 1.7} fill="none" strokeLinecap="round" />
        <path d={path} stroke={color} strokeWidth={w} fill="none" strokeLinecap="round" />
        <path
          d={path}
          stroke="#effbffdf"
          strokeWidth={Math.max(0.7, w * 0.26)}
          fill="none"
          strokeDasharray="9 7"
          strokeDashoffset={phase}
          strokeLinecap="round"
        />
      </g>
    )
  }
  const fall = (a: XY, b: XY, t: number, drift = 0) => ({
    x: lerp(a.x, b.x, t) + Math.sin(t * Math.PI) * drift,
    y: lerp(a.y, b.y, t * t),
  })
  const droplet = (p: XY, w: number, key: number, opacity = 1) => (
    <g key={key} transform={`translate(${p.x} ${p.y}) scale(${w})`} opacity={opacity}>
      <path
        d="M0-4.4C2.1-1.1 2.9.8 2.7 2.1C2.3 5.4-2.7 5.3-2.8 2C-2.9.6-1.8-2.1 0-4.4Z"
        fill={color}
        stroke="#4882aab7"
        strokeWidth=".66"
      />
      <path d="M-1.1-.1Q-1.9 1.5-.9 2.4" fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth=".84" />
    </g>
  )
  const solidId = dry ? solids(sample)[0] : undefined
  const chunks = !!solidId && solidPiece(solidId),
    strip = solidId === 'Mg' || solidId === 'Al'
  const count = dry
    ? chunks
      ? Math.min(12, 4 + Math.round(amount * 10))
      : Math.min(40, 17 + Math.round(amount * 4))
    : dripping
      ? Math.min(9, Math.max(1, Math.ceil(Math.sqrt(amount / 0.05))))
      : filter || distill
        ? 6
        : 15
  const cycle = filter || distill ? frame.runoff : frame.flow
  const drops = (a: XY, b: XY, start: number, window: number, grams = false) =>
    Array.from({ length: count }, (_, i) => {
      const t = (frame.time - start - (i * window) / count) / (grams ? 0.23 : 0.33)
      if (t <= 0 || t >= 1) return null
      const p = fall(
        a,
        { x: b.x + (grams ? (((i * 13) % 17) - 8) * scale : 0), y: b.y },
        t,
        grams ? ((i % 7) - 3) * 2 * scale : 0,
      )
      if (grams && chunks)
        return (
          <path
            key={i}
            d={strip ? 'M-6-2L5-3L7 0L-5 3Z' : 'M-4-3L3-4L5 0L2 4L-5 2Z'}
            transform={`translate(${p.x} ${p.y}) rotate(${i * 37 + t * 195}) scale(${Math.max(0.45, scale)})`}
            fill={color}
            stroke="#697d92"
            strokeWidth=".85"
            opacity={Math.min(1, t * 10)}
          />
        )
      return grams ? (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r={(1.65 + (i % 4) * 0.42) * scale}
          fill={color}
          stroke="#63788c95"
          strokeWidth=".6"
          opacity={Math.min(1, t * 10)}
        />
      ) : (
        droplet(p, Math.max(0.6, scale * (1 + (i % 3) * 0.17)), i, Math.min(1, t * 10))
      )
    })
  const rippleWidth = Math.max(5, Math.min(48, surface.radius * 0.71) * scale)
  const ripple =
    (staged || motion.stagedTilt == null) &&
    !drawing &&
    !dry &&
    targetVolume > 0.001 &&
    Array.from({ length: 3 }, (_, i) => {
      const t = (frame.time - transferContact(mode, dry) - i * 0.11) / 0.4
      if (t <= 0 || t >= 1) return null
      const radius = lerp(2, rippleWidth, t)
      return (
        <ellipse
          key={i}
          cx={impact.x}
          cy={impact.y}
          rx={radius}
          ry={Math.max(1, radius * 0.19)}
          fill="none"
          stroke={i === 1 ? '#538fbc' : '#e7faff'}
          strokeWidth={1.45 - t * 0.67}
          opacity={(1 - t) * 0.83}
        />
      )
    })
  return (
    <>
      {moveBottle && (
        <div
          className="transferBottle"
          data-motion-source={sample.id}
          data-stage-preview={staged || undefined}
          aria-hidden="true"
          style={{ left: nozzle.x, top: nozzle.y, transform: `rotate(${angle}deg)` }}
        >
          <div
            style={{
              position: 'absolute',
              left: -lip.x * scale,
              top: -lip.y * scale,
              width: bottle.width * scale,
              height: bottle.height * scale,
            }}
          >
            <Artwork
              overlays
              kind={sample.key}
              v={
                dry
                  ? {
                      ...sample,
                      mix: Object.fromEntries(
                        Object.entries(sample.mix).map(([key, value]) => [
                          key,
                          lerp(value, source.vessel.mix[key] || 0, frame.inlet),
                        ]),
                      ),
                    }
                  : sample
              }
              inlineControls
              view={{
                volume: lerp(sample.vol, source.vessel.vol, frame.inlet),
                color,
                tilt: angle,
                slosh: Math.sin(frame.time * 36) * frame.flow,
                squeeze: dripping && sample.key === 'dropper',
              }}
            />
          </div>
        </div>
      )}
      <svg
        className="pipes transferStream"
        aria-hidden="true"
        data-animation={
          staged
            ? 'pour-preview'
            : motion.stagedTilt != null
              ? 'pour-return'
              : distill
                ? 'condensation'
                : drawing
                  ? 'aspiration'
                  : filter
                    ? 'filtration'
                    : dry
                      ? 'solid-pour'
                      : dripping
                        ? 'dropwise'
                        : 'liquid-pour'
        }
      >
        {drawing ? (
          <>
            {frame.flow > 0 &&
              drawStream(
                aspirationStart,
                aspirationEnd,
                frame.flow * 0.51,
                Math.max(2, 3 * scale),
                frame.time * 82,
              )}
            <g opacity={frame.flow}>
              {Array.from({ length: 4 }, (_, i) =>
                droplet(
                  at(aspirationStart, aspirationEnd, clamp01((frame.time * 2.8 + i * 0.22) % 1)),
                  scale * 0.54,
                  i,
                ),
              )}
            </g>
          </>
        ) : distill ? (
          <>
            {frame.flow > 0 && funnelTip == null && (
              <path
                d={`M${start.x} ${start.y} Q${lerp(start.x, mouth.x, 0.5)} ${Math.min(start.y, mouth.y) - 24 * scale} ${mouth.x} ${mouth.y - 16 * scale}`}
                stroke="#b3d7ecbd"
                strokeWidth={Math.max(2, 7 * scale)}
                strokeDasharray="2 10"
                strokeDashoffset={-74 * frame.time}
                strokeLinecap="round"
                fill="none"
                opacity={frame.flow}
              />
            )}
            {drops({ x: mouth.x, y: mouth.y - 16 * scale }, impact, 0.32, 0.29)}
          </>
        ) : dry || dripping ? (
          drops(nozzle, filter ? mouth : impact, 0.19, 0.43, dry)
        ) : (
          frame.flow > 0 && drawStream(nozzle, filter ? mouth : impact, frame.flow, width, -frame.time * 95)
        )}
        {filter && funnelTip && (
          <>
            <ellipse
              cx={mouth.x}
              cy={mouth.y + 7 * scale}
              rx={Math.max(5, (opening.radius || 14) * scale * 0.53)}
              ry={3.4 * scale}
              fill={color}
              stroke="#e6f9ff"
              strokeWidth="1"
              opacity={cycle * 0.8}
            />
            {drops(funnelTip, impact, 0.37, 0.28)}
          </>
        )}
        {ripple && <g data-role="surface-ripple">{ripple}</g>}
        {!dry &&
          !drawing &&
          !filter &&
          !distill &&
          !dripping &&
          frame.flow > 0.18 &&
          Array.from({ length: 7 }, (_, i) => {
            const t = (frame.time * 4.2 + i * 0.18) % 1
            const x = impact.x + (i % 2 ? 1 : -1) * (3 + i * 2.4) * t * scale
            const y = impact.y - Math.sin(t * Math.PI) * (4 + (i % 3) * 3.5) * scale
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={(1 + (i % 3) * 0.36) * scale}
                fill={color}
                stroke="#f1fbff"
                strokeWidth=".6"
                opacity={frame.flow * (1 - t)}
              />
            )
          })}
      </svg>
    </>
  )
}
