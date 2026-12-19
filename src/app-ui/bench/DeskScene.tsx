import type { CSSProperties } from 'react'
import { Minus, Plus, Flame, Plug, RotateCw, Pipette, Cable } from 'lucide-react'
import { clsx } from 'clsx'
import { Artwork, glassOpening, glassSurface, type GlassView } from '../../components/Artwork'
import { BottleCap } from '../../components/BottleCap'
import { GasJet } from '../../components/GasJet'
import { Inspection } from '../../components/Inspection'
import { LampIgnition } from '../../components/LampIgnition'
import { ReactionBurst } from '../../components/ReactionBurst'
import { ReactionCue } from '../../components/ReactionCue'
import { PourMotion } from '../../components/PourMotion'
import { StageHandle, VolumeHandle } from '../../components/VolumeHandle'
import { Quick } from './Overlays'
import { IconBtn } from '../../components/Common'
import { GasValves, valveOffset } from '../../components/GasValves'
import {
  show,
  update,
  pick,
  toggleMatch,
  squeezeDropper,
  setScoopMass,
  byId,
  size,
  adjustableScoop,
  activeHeating,
  foldPaper,
  link,
  setOutletPosition,
  setHoseEnd,
  toggleLamp,
  hoseEnds,
} from '../../model/store'
import { acceptsGas, isGasTube, valveOpen, role, fluid, solidMass } from '../../model/engine'
import { rules } from '../../model/chemistry'
import { heatInPlace } from '../../model/assembly'
import { outletFlame } from '../../model/phenomena'
import { lerp, colorBetween } from '../../model/transferView'
import { heldPoint } from '../../model/gasContact'
import type { EmitterRequest } from '../../renderer-3d/particleSystem'
import type { ModelPose } from '../../model/three/bench'
import { useDeskController } from './useDeskController'

export type DeskController = ReturnType<typeof useDeskController>

export function DeskScene({ ctx }: { ctx: DeskController }) {
  const {
    root, view, tool, lab, fx, effects, selection, incident, drag, turn, setTurn, flameContact, rotation, hose, setHose, hoseEnd, previewHoseEnd, setVolume, volumePreview, setVolumePreview, setVolumeTilt, setTubeExtension, scale, sel, stepAction, tube, tubeOwner, flowByTarget, pos, down, preview, releaseLabel, here, outletStart, outlet, localPoint, jetHeight, observeFlameContact, toggleAndContact, hosePoint, attachedTo, receiver, openTube, extensionStart, aimVessel, maxExtension, extension, extensionPoint, applyTube, stagePoint, blasts, reduced, transfer, pending, stagePosition, closeVolume, staged, previewTarget, targetVolume, lampMotions, hidden, selected, rackChild, previewPour, activePour, modelPoses, pipePoses,
  } = ctx
  return (
      <div className="scene">
        <svg className="pipes">
          {lab.items.map((a) => {
            const b = a.to && byId(lab, a.to)
            if (isGasTube(a)) {
              const first = hosePoint(a, 0),
                second = hosePoint(a, 1)
              const bend = Math.min(first.y, second.y) - Math.max(26, 70 * scale)
              const p = `M${first.x} ${first.y} C${first.x} ${bend} ${second.x} ${bend} ${second.x} ${second.y}`
              pipePoses.push({
                id: `rubber-${a.id}`,
                rubber: true,
                curve: [first.x, first.y, first.x, bend, second.x, bend, second.x, second.y],
              })
              const active = lab.items.some((v) => v.linkedBy === a.id && fx[v.id] === 'gasFlow')
              return (
                <g key={a.id} className="rubberHose">
                  {active && <path d={p} stroke="#318be5" strokeWidth={3} fill="none" className="pipeFlow" />}
                </g>
              )
            }
            if (a.linkedBy) return null
            if (a.key === 'gasBag') {
              const start = outletStart(a),
                tip = outlet(a)
              const path = `M${here(a).left + 49 * scale} ${start.y}H${start.x} C${start.x + 52 * scale} ${start.y} ${tip.x} ${tip.y - 35 * scale} ${tip.x} ${tip.y}`
              pipePoses.push({
                id: `bag-${a.id}`,
                rubber: true,
                curve: [
                  start.x - 12 * scale,
                  start.y,
                  start.x + 52 * scale,
                  start.y,
                  tip.x,
                  tip.y - 35 * scale,
                  tip.x,
                  tip.y,
                ],
              })
              return (
                <g key={a.id} className="gasHose">
                  {b && valveOpen(a, 'outlet') && fx[a.id] === 'gasFlow' && (
                    <path className="pipeFlow" d={path} fill="none" stroke="#318be5" strokeWidth={3} />
                  )}
                </g>
              )
            }
            if (!b || hose?.id === a.id) return null
            const x = here(a).left,
              y = here(a).top - size(a).height * scale,
              x2 = here(b).left - (b.key === 'gasBag' ? valveOffset(scale) : 0),
              y2 = here(b).top - size(b).height * scale,
              pipe = `M${x} ${y + 8} C${x} ${y - 95} ${x2} ${y2 - 95} ${x2} ${y2 + 12}`
            pipePoses.push({ id: `link-${a.id}`, curve: [x, y + 8, x, y - 95, x2, y2 - 95, x2, y2 + 12] })
            return (
              <g key={a.id}>
                {fx[a.id] === 'gasFlow' &&
                  acceptsGas(b) &&
                  (a.key !== 'gasBag' || valveOpen(a, 'outlet')) && (
                    <path className="pipeFlow" d={pipe} fill="none" stroke="#318be5" strokeWidth={3.8} />
                  )}
              </g>
            )
          })}
        </svg>
        {lab.items.map((v) => {
          const { width, height } = size(v),
            isSel = sel === v || selection.includes(v.id),
            child = rackChild(v),
            rack = v.key === 'rack',
            isMoving = drag?.id === v.id && Math.hypot(drag.dx, drag.dy) > 2
          const wh = { width: width * scale, height: height * scale },
            loc = here(v),
            scoop = isSel ? adjustableScoop(lab, v) : undefined,
            effect = effects[v.id],
            warmingNow = activeHeating(lab, v),
            heatSource = v.heatSource && byId(lab, v.heatSource),
            heating =
              !!warmingNow || (!!heatSource && heatSource.on && !v.sealed && heatInPlace(v, heatSource)),
            flow = flowByTarget.get(v.id),
            gasFlame = v.on && outletFlame(v),
            stirring = fx[v.id] === 'stir',
            receiving = transfer?.target.id === v.id && transfer.frame.outlet < 1,
            hidingSource = hidden.has(v.id),
            display: GlassView | undefined =
              flow ||
              heating ||
              stirring ||
              receiving ||
              (transfer && !hidingSource && transfer.source.id === v.id) ||
              effect?.result?.settlingColor ||
              previewTarget === v.id ||
              isMoving
                ? {
                    gasFlow: flow,
                    heating,
                    stirring,
                    receiving,
                    previewVolume:
                      previewTarget === v.id && pending?.unit !== 'g'
                        ? Math.min(v.cap, v.vol + volumePreview)
                        : undefined,
                    squeeze:
                      transfer?.motion.mode === '移取' && transfer.target.id === v.id && v.key === 'dropper',
                    settling: !receiving && !!effect?.result?.settlingColor,
                    tilt: turn?.id === v.id ? turn.angle : v.angle,
                    volume:
                      receiving && transfer
                        ? targetVolume || 0
                        : transfer?.source.id === v.id
                          ? lerp(transfer.motion.sample.vol, v.vol, transfer.frame.inlet)
                          : undefined,
                    color:
                      receiving && transfer
                        ? colorBetween(
                            fluid(transfer.motion.target) || '#addbff',
                            effect?.result?.previousLiquidColor || fluid(v) || '#addbff',
                            transfer.frame.outlet,
                          )
                        : undefined,
                    slosh:
                      receiving && transfer
                        ? Math.sin(transfer.frame.time * 49) *
                          Math.max(transfer.frame.flow, transfer.frame.runoff)
                        : isMoving && drag
                          ? Math.sin(drag.dx * 0.11 + drag.dy * 0.06)
                          : 0,
                  }
                : turn?.id === v.id || v.angle
                  ? { tilt: turn?.id === v.id ? turn.angle : v.angle }
                  : undefined,
            burst =
              !receiving &&
              !incident?.explosions.some((e) => e.vessel.id === v.id) &&
              effect?.result?.kind === 'burst'
                ? effect.result
                : undefined,
            anchor =
              burst &&
              localPoint(
                { ...v, angle: turn?.id === v.id ? turn.angle : v.angle },
                burst.burstStyle === 'surface' ? glassSurface(v) : glassOpening(v),
                -v.x - view.x,
                -v.y - view.y,
              ),
            inspection =
              effect?.entry?.kind === 'inspection'
                ? effect.entry
                : effect?.result?.kind === 'inspection'
                  ? effect.result
                  : undefined
          if (!hidingSource && v.key !== 'label' && !isGasTube(v)) {
            // Map store effects / state to renderer-3d particle emitters (bubbles, gas, vapor, flame, mist).
            const emitters: EmitterRequest[] = []
            if (!reduced) {
              const color = display?.color || fluid(v) || '#8fc9f8'
              if (fx[v.id] === '气泡' || display?.gasFlow) {
                emitters.push({ id: `bubble-${v.id}`, vesselId: v.id, kind: 'bubble', count: 26, priority: 56, color })
              }
              if (fx[v.id] === 'gasFlow' || flow) {
                emitters.push({ id: `gas-${v.id}`, vesselId: v.id, kind: 'stream', count: 10, priority: 70, color })
              }
              if (warmingNow || heating) {
                emitters.push({ id: `vapor-${v.id}`, vesselId: v.id, kind: 'vapor', count: 14, priority: 46, color: '#e6f2ff' })
              }
              if (fx[v.id] === 'stir') {
                emitters.push({ id: `mist-${v.id}`, vesselId: v.id, kind: 'mist', count: 8, priority: 36 })
              }
              if (gasFlame) {
                emitters.push({
                  id: `flame-${v.id}`,
                  vesselId: v.id,
                  kind: 'flame',
                  count: 26,
                  priority: 74,
                  color: gasFlame.outer,
                  element: gasFlame.gas,
                })
              }
            }
            modelPoses.push({
              vessel: v,
              ...loc,
              scale,
              angle: turn?.id === v.id ? turn.angle : v.angle,
              volume: display?.volume,
              color: display?.color,
              emitters,
            } as ModelPose & { emitters?: EmitterRequest[] })
          }
          return (
            <div className={clsx('itemPoint', hidingSource && 'motionSource')} style={loc} key={v.id}>
              <div
                role="button"
                tabIndex={0}
                data-id={v.id}
                aria-label={v.name}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') pick(v.id)
                }}
                onClick={() => {
                  if (v.key === 'paper' && !v.folded && !v.holder) foldPaper(v.id)
                }}
                onPointerDown={(e) => down(e, v)}
                className={clsx(
                  'item',
                  isSel && 'isSel',
                  child && !isMoving && 'child',
                  isMoving && 'dragging',
                  lampMotions.some(({ target }) => target.id === v.id) && 'lampCatching',
                  rack && 'rack',
                  v.key === 'label' && 'note',
                  stepAction &&
                    (stepAction.to === v.id ||
                      ('from' in stepAction && stepAction.from === v.id) ||
                      ('via' in stepAction && stepAction.via === v.id)) &&
                    'stepItem',
                  ((preview && drag?.over === v.id && !isMoving) ||
                    hose?.target === v.id ||
                    hoseEnd?.target === v.id ||
                    extension?.target === v.id ||
                    tube?.aim === v.id) &&
                    'receives',
                  fx[v.id],
                )}
                data-multi={(selection.length > 1 && selection.includes(v.id)) || undefined}
                style={{
                  ...wh,
                  transform: `translate(-50%,-100%) rotate(${turn?.id === v.id ? turn.angle : v.angle}deg)`,
                }}
              >
                {v.key === 'label' ? (
                  v.name
                ) : isGasTube(v) ? null : (
                  <Artwork
                    kind={v.key}
                    inlineControls
                    overlays
                    v={fx[v.id] === '气泡' ? { ...v, reading: '气泡' } : v}
                    effect={effect}
                    view={display}
                    part={rack ? 'back' : undefined}
                  />
                )}
              </div>
              {v.topLabel && (
                <div className="vesselTag" style={{ bottom: wh.height + 8 }}>
                  {v.topLabel}
                </div>
              )}
              {v.showParameters && v.cap > 0 && (
                <div className="vesselTag parameterTag" style={{ bottom: wh.height * 0.25 }}>
                  {v.vol.toFixed(1)} mL · {v.temp.toFixed(1)} °C
                </div>
              )}
              {v.showEquation &&
                (() => {
                  const rule = lab.logs.find((r) => r.vessel === v.id && r.rule != null)?.rule
                  return rule != null ? (
                    <button
                      className="equationTag floating"
                      style={{ bottom: wh.height + (v.topLabel ? 38 : 8) }}
                      onDoubleClick={() => show('library', { libraryQuery: rules[rule].eq })}
                    >
                      {rules[rule].eq}
                    </button>
                  ) : null
                })()}
              {!child && v.key !== 'label' && (
                <button
                  className={clsx('nameplate', isSel && 'active')}
                  onPointerDown={(e) => down(e, v)}
                  onClick={() => pick(v.id)}
                  onDoubleClick={() => show('edit')}
                >
                  {v.bottomLabel || v.name}
                </button>
              )}
              {!isMoving && <BottleCap vessel={v} height={wh.height} scale={scale} />}
              {(isGasTube(v) || (v.key === 'gasBag' && !isMoving)) &&
                (v.key === 'gasBag' ? [1 as const] : [0 as const, 1 as const]).map((index) => {
                  const bag = v.key === 'gasBag'
                  const p = bag ? outlet(v) : hosePoint(v, index)
                  const attached = attachedTo(v, index)
                  const adjusting = tube?.id === v.id && tube.end === index
                  const stopper = adjusting
                    ? tube.stopper
                    : bag
                      ? v.outletStopper
                      : hoseEnds(v)[index].stopper
                  const target = adjusting && extensionPoint ? extension?.target : attached
                  const targetVessel = target && byId(lab, target)
                  return (
                    <button
                      type="button"
                      key={index}
                      className={clsx(
                        'hosePlug',
                        !bag && 'rubberPlug',
                        !!target && 'attached',
                        stopper &&
                          targetVessel &&
                          targetVessel.cap > 0 &&
                          targetVessel.key !== 'gasBag' &&
                          'stoppered',
                      )}
                      data-hose-id={bag ? v.id : undefined}
                      data-rubber-end={!bag ? `${v.id}-${index}` : undefined}
                      aria-label={
                        bag ? `连接${v.name}的导气管` : `${v.name}：${index === 0 ? '进气端' : '出气端'}`
                      }
                      aria-expanded={!!adjusting}
                      title="点击伸长导管，或拖动管口"
                      style={{ bottom: loc.top - p.y - (bag ? 0 : 8), marginLeft: p.x - loc.left }}
                      onPointerDown={(e) => {
                        if (!e.isPrimary || e.button !== 0) return
                        e.stopPropagation()
                        setVolume(undefined)
                        flameContact.current.clear()
                        e.currentTarget.setPointerCapture(e.pointerId)
                        if (bag)
                          setHose({
                            id: v.id,
                            pointer: e.pointerId,
                            ...p,
                            startX: e.clientX,
                            startY: e.clientY,
                            target: 0,
                          })
                        else
                          previewHoseEnd({
                            id: v.id,
                            end: index,
                            pointer: e.pointerId,
                            ...p,
                            target: 0,
                            startX: e.clientX,
                            startY: e.clientY,
                          })
                      }}
                      onPointerMove={(e) => {
                        const held = bag ? hose : hoseEnd
                        if (
                          held?.id !== v.id ||
                          held.pointer !== e.pointerId ||
                          (!bag && hoseEnd?.end !== index)
                        )
                          return
                        if (Math.hypot(e.clientX - held.startX, e.clientY - held.startY) < 7) return
                        const p = { ...held, ...stagePoint(e), target: receiver(e, v, index) }
                        if (bag && hose) setHose({ ...hose, ...p })
                        else if (hoseEnd) previewHoseEnd({ ...hoseEnd, ...p })
                      }}
                      onPointerUp={(e) => {
                        const held = bag ? hose : hoseEnd
                        if (
                          held?.id !== v.id ||
                          held.pointer !== e.pointerId ||
                          (!bag && hoseEnd?.end !== index)
                        )
                          return
                        e.stopPropagation()
                        setHose(undefined)
                        previewHoseEnd(undefined)
                        if (Math.hypot(e.clientX - held.startX, e.clientY - held.startY) < 7)
                          return openTube(v, index)
                        const dest = receiver(e, v, index)
                        const [x, y] = pos(e.clientX, e.clientY)
                        if (bag) {
                          observeFlameContact(v.id, 0, 0, stagePoint(e))
                          if (!flameContact.current.size && dest) link(v.id, dest, stopper)
                          else setOutletPosition(v.id, x, y, stopper)
                          flameContact.current.clear()
                        } else setHoseEnd(v.id, index, x, y, dest || undefined, stopper)
                        setTubeExtension(undefined)
                      }}
                      onPointerCancel={() => {
                        setHose(undefined)
                        previewHoseEnd(undefined)
                      }}
                      onClick={(e) => {
                        if (!e.detail) openTube(v, index)
                      }}
                    >
                      <Plug size={bag ? 14 : 13} />
                    </button>
                  )
                })}
              {['tweezers', 'tongs'].includes(v.key) && effect?.result?.kind === 'flame' && (
                <svg
                  className="heldFlame"
                  data-animation="held-ignition"
                  aria-hidden="true"
                  viewBox="-24 -44 48 52"
                  width={48 * scale}
                  height={52 * scale}
                  style={{
                    left: (heldPoint(v).x - width / 2) * scale,
                    top: (heldPoint(v).y - height) * scale,
                  }}
                >
                  <path
                    d="M0 4C-20 3-19-12-9-21Q-3-29 0-42C7-27 26-8 10 1Z"
                    fill={effect.result.color}
                    stroke="#e59535"
                  />
                  <path d="M0 2C-9 2-8-6 1-20C6-11 13 1 0 2Z" fill="#fff5ce" />
                </svg>
              )}
              {gasFlame && (
                <GasJet
                  flame={gasFlame}
                  bottom={loc.top - outlet(v).y}
                  x={outlet(v).x - loc.left}
                  height={jetHeight(v)}
                />
              )}
              {v.key === 'gasBag' && !isMoving && <GasValves bag={v} scale={scale} height={wh.height} />}
              {v.key === 'matchstick' && !isMoving && (
                <button
                  className="matchTip"
                  style={{ bottom: wh.height * 0.64, marginLeft: wh.width * 0.33 }}
                  aria-label={v.on ? '熄灭火柴' : '点燃火柴'}
                  title={v.on ? '熄灭火柴' : '点燃火柴'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    toggleMatch(v.id)
                    flameContact.current.clear()
                    observeFlameContact(v.id, 0, 0)
                    flameContact.current.clear()
                  }}
                >
                  <Flame size={13} />
                </button>
              )}
              {['dropper', 'dripBottle'].includes(v.key) && v.dropperTarget && !isMoving && (
                <button
                  type="button"
                  className={clsx('dropperBulb', v.key === 'dropper' && 'directBulb')}
                  style={{
                    bottom: wh.height - (v.key === 'dropper' ? 69 * scale : 20),
                    ...(v.key === 'dropper'
                      ? { width: Math.max(25, 42 * scale), height: Math.max(27, 68 * scale) }
                      : {}),
                  }}
                  aria-label={v.vol ? '挤压胶头滴加一滴' : '挤压胶头吸取液体'}
                  title={v.vol ? '挤压胶头滴加一滴' : '挤压胶头吸取液体'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => squeezeDropper(v.id)}
                >
                  {v.key === 'dripBottle' && (
                    <>
                      <Pipette size={13} />
                      {v.vol ? '滴加' : '吸取'}
                    </>
                  )}
                </button>
              )}
              {scoop && !isMoving && (
                <div
                  className="scoopControls floating"
                  style={{ bottom: wh.height * 0.2, marginLeft: wh.width / 2 + 50 }}
                >
                  <IconBtn label="减少药匙用量" onClick={() => setScoopMass(v.id, scoop.current - 0.01)}>
                    <Minus size={14} />
                  </IconBtn>
                  <output aria-label="药匙用量">{scoop.current.toFixed(3)} g</output>
                  <IconBtn
                    label="增加药匙用量"
                    disabled={scoop.current >= scoop.max - 1e-8}
                    onClick={() => setScoopMass(v.id, scoop.current + 0.01)}
                  >
                    <Plus size={14} />
                  </IconBtn>
                </div>
              )}
              {['lamp', 'burner'].includes(v.key) && (
                <button
                  className="lampWick"
                  style={{ bottom: wh.height * 0.69 }}
                  title={v.on ? '点击灯芯熄灭' : '点击灯芯点燃'}
                  aria-label={`${v.on ? '熄灭' : '点燃'}${v.name}`}
                  onPointerDown={(e) => down(e, v, true)}
                  onClick={(e) => {
                    if (!e.detail) toggleAndContact(v.id)
                  }}
                />
              )}
              {role(v) === 'heat' && !['lamp', 'burner'].includes(v.key) && !isMoving && (
                <button
                  className={`lampSwitch${v.on ? ' on' : ''}`}
                  style={{ bottom: wh.height - 28, marginLeft: wh.width * 0.48 }}
                  aria-label={`${v.on ? '熄灭' : '点燃'}${v.name}`}
                  onClick={() => toggleLamp(v.id)}
                >
                  <Flame size={13} />
                  {v.on ? '熄灭' : '点燃'}
                </button>
              )}
              {warmingNow && (
                <span className="heatReadout" aria-label="正在加热" style={{ bottom: wh.height + 5 }}>
                  {Math.round(v.temp)} °C
                </span>
              )}
              {burst && anchor && (
                <ReactionBurst
                  key={effect?.serial}
                  x={anchor.x}
                  y={anchor.y}
                  scale={scale}
                  color={burst.color}
                  variant={burst.burstStyle}
                  impact={burst.impact}
                />
              )}
              {effect?.result?.reaction && !receiving && (
                <ReactionCue key={effect.serial} effect={effect.result} height={wh.height} />
              )}
              {inspection && (
                <Inspection effect={inspection} serial={effect.serial} width={wh.width} height={wh.height} />
              )}
              {releaseLabel && drag?.over === v.id && (
                <div className="dropLabel floating" style={{ bottom: wh.height + 6 }}>
                  松手 · {releaseLabel}
                </div>
              )}
              {v.reading &&
                ![
                  'ph',
                  'litmus',
                  'splint',
                  'match',
                  'flame',
                  'thermo',
                  'smell',
                  'breath',
                  'balance',
                  'beam',
                  'meter',
                ].includes(v.key) && (
                  <div className="reading floating" style={{ bottom: wh.height + 5 }}>
                    {v.reading}
                  </div>
                )}
            </div>
          )
        })}
        {blasts.map(({ vessel: v, effect, shatters, delay }) => {
          const { left, top } = here(v)
          const { width, height } = size(v)
          const point = effect.burstStyle === 'surface' ? glassSurface(v) : glassOpening(v)
          const anchor = localPoint(v, point, -v.x - view.x, -v.y - view.y)
          if (shatters && !reduced)
            modelPoses.push({ vessel: v, left, top, angle: v.angle, scale, z: 120, track: 'blast' })
          return (
            <div
              className="blastOrigin itemPoint"
              data-blast-vessel={v.id}
              key={`${incident!.id}-${v.id}`}
              style={{ left, top }}
              aria-hidden="true"
            >
              {shatters && (
                <div
                  className="blastGlass"
                  style={
                    {
                      width: width * scale,
                      height: height * scale,
                      '--blast-delay': `${delay}ms`,
                      '--burst-duration': `${incident!.duration}ms`,
                      '--angle': `${v.angle}deg`,
                    } as CSSProperties
                  }
                >
                  <Artwork kind={v.key} overlays v={v} effect={{ serial: incident!.id, result: effect }} />
                </div>
              )}
              <ReactionBurst
                x={anchor.x}
                y={anchor.y}
                scale={scale}
                color={effect.color}
                variant={effect.burstStyle}
                impact={effect.impact}
                delay={delay}
                duration={incident!.duration}
              />
            </div>
          )
        })}
        {lampMotions.map(({ source, target, serial }) => (
          <LampIgnition
            key={serial}
            source={{ vessel: source, point: here(source) }}
            target={{ vessel: target, point: here(target) }}
            scale={scale}
          />
        ))}
        {tube &&
          tubeOwner &&
          extensionStart &&
          (() => {
            const w = root.current?.clientWidth ?? 848,
              h = root.current?.clientHeight ?? 560
            const length = Math.max(68, Math.min(130, h * 0.24))
            const x = Math.max(83 - w / 2, Math.min(w / 2 - 83, extensionStart.x + 34))
            const y = Math.max(length + 52 - h / 2, Math.min(h / 2 - 120, extensionStart.y))
            return (
              <StageHandle
                key={`${tube.id}-${tube.end}-${tube.aim ?? 0}`}
                {...{ x, y, length }}
                max={maxExtension}
                kind="tube"
                label="导管伸长量"
                title="上拉伸长导管，松手自动接管"
                cancelLabel="关闭导管控件"
                unit="格"
                precision={1}
                icon={<Cable size={19} />}
                onPreview={(amount) => setTubeExtension({ ...tube, amount })}
                onFinish={applyTube}
                close={() => setTubeExtension(undefined)}
              >
                <label className="tubeOptions">
                  <input
                    type="checkbox"
                    checked={tube.stopper}
                    onChange={(e) => setTubeExtension({ ...tube, stopper: e.currentTarget.checked })}
                  />
                  加橡胶塞
                </label>
                <span className="tubeHint">
                  {aimVessel ? `朝向${aimVessel.name}` : '点击开口容器可改变方向'}
                </span>
              </StageHandle>
            )
          })()}
        {stagePosition && pending && (
          <VolumeHandle
            key={`${pending.from}-${pending.to}`}
            action={pending}
            {...stagePosition}
            close={closeVolume}
            onPreview={(n, tilt) => {
              setVolumePreview(n)
              setVolumeTilt(tilt)
            }}
          />
        )}
        {staged && (
          <>
            {previewPour && <PourMotion {...previewPour} />}
            {volumePreview > 0 && (
              <output
                className="stageVolumeReadout"
                aria-label="倾倒预览读数"
                style={{
                  left: here(staged.target).left - (size(staged.target).width * scale) / 2 - 8,
                  top:
                    here(staged.target).top -
                    (size(staged.target).height - glassSurface(staged.target, staged.vol).y) * scale,
                }}
              >
                增量：
                {pending?.unit === 'g' ? `${+volumePreview.toFixed(4)} g` : `${volumePreview.toFixed(2)} mL`}
                <br />
                {pending?.unit === 'g'
                  ? `余量：${+Math.max(0, solidMass(staged.sample) - volumePreview).toFixed(4)} g`
                  : `总量：${staged.vol.toFixed(2)} mL`}
              </output>
            )}
          </>
        )}
        {activePour && <PourMotion key={activePour.motion.serial} {...activePour} />}
        {sel && selected && tool === 'select' && !drag && selection.length <= 1 && !hidden.has(sel.id) && (
          <div
            className="outline"
            style={{
              left: selected.left,
              top: selected.top + 10,
              width: size(sel).width * scale + 24,
              height: size(sel).height * scale + 20,
            }}
          >
            <i />
            <i />
            <i />
            <i />
            {sel.key !== 'label' && (
              <IconBtn
                label="拖动旋转器材"
                className="rotationHandle floating"
                onPointerDown={(e) => {
                  if (e.button !== 0 || !e.isPrimary) return
                  e.stopPropagation()
                  e.currentTarget.setPointerCapture(e.pointerId)
                  const rect = root.current!.getBoundingClientRect()
                  const x = rect.left + rect.width / 2 + selected.left,
                    y = rect.top + rect.height / 2 + selected.top - (size(sel).height * scale) / 2
                  rotation.current = {
                    pointer: e.pointerId,
                    x,
                    y,
                    start: Math.atan2(e.clientY - y, e.clientX - x),
                    original: sel.angle,
                  }
                }}
                onPointerMove={(e) => {
                  const r = rotation.current
                  if (r?.pointer !== e.pointerId) return
                  const angle = Math.round(
                    r.original + ((Math.atan2(e.clientY - r.y, e.clientX - r.x) - r.start) * 180) / Math.PI,
                  )
                  setTurn({ id: sel.id, angle: ((angle % 360) + 360) % 360 })
                }}
                onPointerUp={(e) => {
                  if (rotation.current?.pointer !== e.pointerId) return
                  rotation.current = undefined
                  if (turn?.id === sel.id)
                    update(sel.id, (v) => {
                      v.angle = turn.angle
                    })
                  setTurn(undefined)
                }}
                onPointerCancel={() => {
                  rotation.current = undefined
                  setTurn(undefined)
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                  e.preventDefault()
                  e.stopPropagation()
                  update(sel.id, (v) => {
                    v.angle = (v.angle + (e.key === 'ArrowRight' ? 5 : 355)) % 360
                  })
                }}
              >
                <RotateCw size={15} />
              </IconBtn>
            )}
            <Quick v={sel} />
          </div>
        )}
      </div>
  )
}
