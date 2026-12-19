import { useEffect, useEffectEvent, useRef, useState, type PointerEvent as PE } from 'react'
import { currentStep } from '../../model/textbook'
import { executeDrop, planDrop, type Prepared, type VolumeGesture } from '../../model/gestures'
import { lerp, smooth } from '../../model/transferView'
import { heldPoint, isFlameSource, isHoldingSolid, isLitLamp } from '../../model/gasContact'
import { outletFlame } from '../../model/phenomena'
import { carriedBy, fittedFilter } from '../../model/assembly'
import type { ModelPose, PipePose } from '../../model/three/bench'
import type { ShatterPose } from '../../model/three/shards'
import { tubeContact, tubeTip, type TubePoint } from '../../model/tube'
import { shelfDrop, type ShelfDrop } from '../../components/ShelfDrag'
import { chemicals as db, indicators } from '../../model/chemistry'
import { devices } from '../../model/apparatus'
import { canFitGasTube, isGasTube, fluid, solidMass, type Vessel } from '../../model/engine'
import {
  useLab,
  get,
  set,
  pick,
  selectItems,
  moveSelection,
  place,
  remove,
  toggleTool,
  move,
  link,
  pourDialog,
  placeReagent,
  byId,
  size,
  toast,
  gasFlowReady,
  activeHeating,
  toggleLamp,
  canIgniteGas,
  igniteGas,
  igniteContents,
  igniteHeld,
  contactGasJet,
  setOutletPosition,
  hoseEnds,
  setHoseEnd,
  startGasTube,
  hasTubeStopper,
} from '../../model/store'
import { useReducedMotion, useTransferFrame } from '../../components/useTransferFrame'
import { glassOpening } from '../../components/Artwork'
import { valveOffset } from '../../components/GasValves'
import { pourModel, movesSource } from '../../components/PourMotion'
import { label, type Drag } from './deskUtils'
import { useDeskViewport, useRotationGesture } from '../gestures/usePointerGestures'
import { useTubeGestures } from '../gestures/useTubeGestures'
import { magnetSnap, nearestPort } from '../gestures/snap'
import { role } from '../../model/engine'
import { stageHeat } from '../../model/store'
export function useDeskController() {
  const {
      view,
      tool,
      lab,
      past,
      future,
      source,
      fx,
      effects,
      interaction,
      pourMotion,
      motion,
      presenting,
      background,
      selection,
      incident,
      viewport,
    } = useLab()
  const root = useRef<HTMLElement>(null)
  const [base, resize] = useState(1)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [marquee, setMarquee] = useState<{ pointer: number; x: number; y: number; dx: number; dy: number }>()
  const { turn, setTurn, rotation } = useRotationGesture()
  const flameContact = useRef(new Set<string>())
  const { hose, setHose, hoseEnd, previewHoseEnd, tubeExtension, setTubeExtension } = useTubeGestures()
  const [volume, setVolume] = useState<{ action: VolumeGesture; session: number }>()
  const [volumePreview, setVolumePreview] = useState(0)
  const [volumeTilt, setVolumeTilt] = useState(0)
  const [prepared, setPrepared] = useState<{ action: Prepared; session: number }>()
  const scale = base * view.zoom,
    sel = byId(lab),
    progress = lab.textbook,
    stepAction = currentStep(lab)?.action,
    tube = tubeExtension?.session === interaction ? tubeExtension : undefined,
    tubeOwner = tube && byId(lab, tube.id),
    prep = prepared?.session === interaction ? prepared.action : undefined
  const pinch = useRef(0)
  const pendingAim = useRef(0)
  const flowByTarget = new Map<number, number>()
  for (const v of lab.items)
    if (v.to && gasFlowReady(lab, v)) {
      flowByTarget.set(v.to, (flowByTarget.get(v.to) || 0) + (v.gasRate ?? 1))
    }
  const flowing = flowByTarget.size > 0
  const warming = lab.items.some((v) => activeHeating(lab, v))
  useDeskViewport(root, resize, pinch, () => setDrag(null))
  const pos = (x: number, y: number) => {
    const box = root.current!.getBoundingClientRect()
    return [(x - box.left - box.width / 2) / scale - view.x, (y - box.top - box.height / 2) / scale - view.y]
  }
  const hit = (x: number, y: number, skip = 0) => {
    const [a, b] = pos(x, y)
    return lab.items
      .slice()
      .reverse()
      .find(
        (v) =>
          v.id !== skip &&
          !carriedBy(lab.items, v, skip) &&
          Math.abs(a - v.x) < size(v).width / 2 + 16 &&
          b <= v.y + 6 &&
          b >= v.y - size(v).height - 20,
      )
  }
  const dropShelfItem = (data: ShelfDrop) => {
    setVolume(undefined)
    setTubeExtension(undefined)
    const rect = root.current?.getBoundingClientRect()
    if (!rect || data.x < rect.left || data.x > rect.right || data.y < rect.top || data.y > rect.bottom)
      return
    const [x, y] = pos(data.x, data.y)
    if (data.kind === 'tool' && Object.hasOwn(devices, data.key))
      place(data.key, x, y + devices[data.key].height / 2)
    else if (Object.hasOwn(db, data.key) || Object.hasOwn(indicators, data.key)) {
      placeReagent(data.key, x, y, data.kind === 'gasJar')
    }
  }
  const onShelfDrop = useEffectEvent((e: Event) => dropShelfItem((e as CustomEvent<ShelfDrop>).detail))
  useEffect(() => {
    const listener = (event: Event) => onShelfDrop(event)
    window.addEventListener(shelfDrop, listener)
    return () => window.removeEventListener(shelfDrop, listener)
  }, [])
  /** Right-button marquee: React's onPointerDown does not fire for secondary mouse buttons in
   * Chromium, so Desk starts it from onMouseDown while keeping pointermove/up capture here. */
  const beginMarquee = (x: number, y: number, pointer = 1) => {
    if (drag || pinch.current || tool !== 'select') return
    try {
      root.current?.setPointerCapture(pointer)
    } catch {
      /* pointer may already be released */
    }
    setMarquee({ pointer, x, y, dx: 0, dy: 0 })
  }
  // React's synthetic pointerdown does not fire for secondary mouse buttons in Chromium
  // (the native event is followed immediately by contextmenu), so marquee selection starts
  // from a native listener on the field. Works on Linux/macOS/Windows regardless of
  // whether contextmenu fires on press or release.
  useEffect(() => {
    const field = root.current?.querySelector('.field')
    if (!field) return
    const onDown = (event: Event) => {
      const e = event as PointerEvent
      if (e.button !== 2) return
      e.preventDefault()
      e.stopPropagation()
      beginMarquee(e.clientX, e.clientY, e.pointerId)
    }
    field.addEventListener('pointerdown', onDown)
    return () => field.removeEventListener('pointerdown', onDown)
  }, [tool, drag, pinch])
  const down = (e: PE<HTMLElement>, v?: Vessel, wick = false) => {
    if (drag || pinch.current) return
    e.stopPropagation()
    if (e.button === 2 && tool === 'select') {
      e.currentTarget.setPointerCapture(e.pointerId)
      setMarquee({ pointer: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 })
      return
    }
    if (e.button > 1) return
    const [x, y] = pos(e.clientX, e.clientY)
    if (!v) setVolume(undefined)
    if (tool === 'text') {
      place('label', x, y)
      return
    }
    if (tool === 'link') {
      if (v && tube && tubeOwner && canAimTube(v, tubeOwner, tube.end)) {
        setTubeExtension({ ...tube, aim: v.id, amount: 0 })
        return
      }
      if (!v) return toast('请选择源容器或导管')
      if (v.key === 'gasBag' || isGasTube(v)) openTube(v, 1)
      else beginTube(v)
      return
    }
    // Dragging a vessel always wins over changing the tube aim; a plain click (no movement,
    // handled in end()) retargets an active tube. This lets a liquid bottle be poured while
    // a tube handle is open.
    pendingAim.current =
      tool === 'select' && v && tube && tubeOwner && canAimTube(v, tubeOwner, tube.end) ? v.id : 0
    if (tool === 'pour') {
      if (!v?.cap) {
        set({ source: 0 })
        return toast('请选择容器')
      }
      if (!source || source === v.id) {
        set({ source: v.id })
        pick(v.id)
        return
      }
      pourDialog(source, '倾倒', v.id)
      toggleTool('select')
      return
    }
    if (!pendingAim.current) setTubeExtension(undefined)
    const pan = tool === 'pan' || !v || e.button === 1
    if (!pan) setVolume(undefined)
    e.currentTarget.setPointerCapture(e.pointerId)
    flameContact.current.clear()
    const group = !pan && selection.length > 1 && selection.includes(v.id) ? selection : undefined
    if (!pan && !group) pick(v.id)
    setDrag({
      id: pan ? 0 : v.id,
      pointer: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      x: pan ? view.x : v.x,
      y: pan ? view.y : v.y,
      dx: 0,
      dy: 0,
      over: 0,
      group,
      wick: wick && !pan,
    })
  }
  const moving = (e: PE) => {
    if (marquee?.pointer === e.pointerId) {
      setMarquee({ ...marquee, dx: e.clientX - marquee.x, dy: e.clientY - marquee.y })
      return
    }
    if (!drag || drag.pointer !== e.pointerId) return
    const dx = (e.clientX - drag.startX) / scale,
      dy = (e.clientY - drag.startY) / scale
    if (!drag.id) set({ view: { x: drag.x + dx, y: drag.y + dy, zoom: view.zoom } })
    const v = byId(lab, drag.id)
    if (v && !drag.group && Math.hypot(dx, dy) * scale >= 4) observeFlameContact(v.id, dx, dy)
    const target = v && hit(e.clientX, e.clientY, v.id)
    setDrag({ ...drag, dx, dy, over: target ? target.id : 0 })
  }
  const end = (e: PE) => {
    if (marquee?.pointer === e.pointerId) {
      setMarquee(undefined)
      const [x1, y1] = pos(marquee.x, marquee.y),
        [x2, y2] = pos(e.clientX, e.clientY)
      if (Math.hypot(marquee.dx, marquee.dy) < 4) return
      selectItems(
        lab.items
          .filter((v) => {
            const w = size(v).width / 2,
              h = size(v).height
            return (
              v.x + w >= Math.min(x1, x2) &&
              v.x - w <= Math.max(x1, x2) &&
              v.y >= Math.min(y1, y2) &&
              v.y - h <= Math.max(y1, y2)
            )
          })
          .map((v) => v.id),
      )
      return
    }
    if (!drag || drag.pointer !== e.pointerId) return
    setDrag(null)
    const d = drag,
      v = byId(lab, d.id),
      b = v && hit(e.clientX, e.clientY, v.id),
      dx = (e.clientX - d.startX) / scale,
      dy = (e.clientY - d.startY) / scale
    if (Math.hypot(dx, dy) * scale < 4) {
      if (v && d.wick) toggleAndContact(v.id)
      if (v && pendingAim.current && tube && tubeOwner) {
        setTubeExtension({ ...tube, aim: v.id, amount: 0 })
        pendingAim.current = 0
        return
      }
      if (!v && tool === 'select') pick(0)
      return
    }
    if (pendingAim.current) {
      pendingAim.current = 0
      setTubeExtension(undefined)
    }
    if (!v) return
    if (d.group) return moveSelection(d.group, dx, dy)
    observeFlameContact(v.id, dx, dy)
    const contacted = flameContact.current.size > 0
    flameContact.current.clear()
    if (contacted) return move(v.id, d.x + dx, d.y + dy)
    if (v.key === 'matchstick' && v.on && b && ['lamp', 'burner'].includes(b.key) && !b.on) {
      toggleLamp(b.id)
      return
    }
    // The receiving rim also accepts drops just above the glass body.
    const [px, py] = pos(e.clientX, e.clientY)
    const rim =
      !b && v.cap && !v.sealed && (v.vol || solidMass(v) > 0)
        ? lab.items.findLast((t) => {
            if (t.id === v.id || !t.cap || t.sealed || t.key === 'gasBag') return false
            const m = glassOpening(t),
              h = size(t).height
            return Math.abs(px - t.x) < size(t).width * 0.61 + 16 && Math.abs(py - (t.y - h + m.y)) < 37
          })
        : undefined
    const target = b || rim
    const action = target && planDrop(lab, v, target, prep)
    if (!action) {
      // Magnetic snap for heat sources dropped near a vessel.
      if (role(v) === 'heat') {
        const snapped = magnetSnap(lab, v, d.x + dx, d.y + dy, 26)
        if (snapped.snapped?.kind === 'heat' && snapped.snapped.id) {
          stageHeat(v.id, snapped.snapped.id)
          return
        }
      }
      return move(v.id, d.x + dx, d.y + dy, b)
    }
    if (action.kind === 'link' && target) {
      pendingAim.current = 0
      // 2.0 magnetic port snap: dropping a vessel onto its target completes the hose link
      // immediately instead of only opening the extension slider.
      if (link(v.id, target.id)) setTubeExtension(undefined)
      else beginTube(v, target)
      return
    }
    if (action.kind === 'prepare') {
      setPrepared({ action: action.prep, session: interaction })
      toast(`已准备${action.prep.mode}，再把源容器拖到接收容器上`)
      return
    }
    if (prep?.from === v.id) setPrepared(undefined)
    if (action.kind === 'volume') {
      setVolumePreview(0)
      setVolumeTilt(0)
      setVolume({ action, session: interaction })
    } else executeDrop(action, lab)
  }
  const dragSource = drag && byId(lab, drag.id)
  const dragTarget = drag && byId(lab, drag.over)
  const preview = !drag?.group && dragSource && dragTarget && planDrop(lab, dragSource, dragTarget, prep)
  const releaseLabel =
    preview &&
    (preview.kind === 'prepare'
      ? `准备${preview.prep.mode}`
      : preview.kind === 'unavailable'
        ? preview.message
        : 'mode' in preview
          ? preview.kind === 'volume' && preview.mode === '倾倒'
            ? `调节倾倒量（${preview.unit || 'mL'}）`
            : preview.mode
          : (
              {
                link: '准备伸长导管',
                tool: '使用器材',
                dockDropper: '放置胶头滴管',
                mount: '装配',
                heat: '摆放热源',
                ignite: '虚拟引燃',
                igniteGas: '点燃气体',
                cool: '冷却',
              } as const
            )[preview.kind])
  const here = (v: Vessel) => {
    const moved =
      drag?.id && (drag.group || [drag.id]).some((id) => id === v.id || carriedBy(lab.items, v, id))
    return {
      left: (v.x + view.x + (moved ? drag.dx : 0)) * scale,
      top: (v.y + view.y + (moved ? drag.dy : 0)) * scale,
    }
  }
  const outletStart = (v: Vessel) => ({
    x: here(v).left + valveOffset(scale),
    y: here(v).top - size(v).height * scale * 0.52,
  })
  const outlet = (v: Vessel, preview = true): XY => {
    if (preview && hose?.id === v.id) return { x: hose.x, y: hose.y }
    const dest = v.to && byId(lab, v.to)
    if (preview && tubeOwner?.id === v.id && tube?.amount && extensionPoint) return extensionPoint
    if (dest) return tubeSocket(dest)
    const p = v.outletPosition,
      start = outletStart(v),
      loc = here(v)
    return p
      ? { x: loc.left + (p.x - v.x) * scale, y: loc.top + (p.y - v.y) * scale }
      : { x: start.x + Math.max(43, 87 * scale), y: start.y + Math.max(13, 20 * scale) }
  }
  type XY = { x: number; y: number }
  const localPoint = (v: Vessel, p: XY, dx: number, dy: number): XY => {
    const { width, height } = size(v)
    const rad = (v.angle * Math.PI) / 180
    const x = p.x - width / 2,
      y = p.y - height / 2
    return {
      x: (v.x + dx + view.x + x * Math.cos(rad) - y * Math.sin(rad)) * scale,
      y: (v.y + dy + view.y - height / 2 + x * Math.sin(rad) + y * Math.cos(rad)) * scale,
    }
  }
  const jetHeight = (v: Vessel) => Math.max(40, (49 + 17 * (v.gasRate ?? 1)) * Math.sqrt(scale))
  const recordContact = (key: string, action: () => boolean) => {
    if (flameContact.current.has(key) || !action()) return false
    flameContact.current.add(key)
    return true
  }
  const observeFlameContact = (moved: number, dx: number, dy: number, draggedTip?: XY) => {
    const items = get().lab.items
    const active = byId(get().lab, moved)
    if (!active) return
    const near = (a: XY, b: XY, radius: number) => Math.hypot(a.x - b.x, a.y - b.y) <= radius
    const rim = (v: Vessel) =>
      localPoint(
        v,
        glassOpening(v),
        v.id === moved && !draggedTip ? dx : 0,
        v.id === moved && !draggedTip ? dy : 0,
      )
    const tip = (v: Vessel) => {
      if (v.id === moved && draggedTip) return draggedTip
      const p = outlet(v)
      return v.id === moved && !draggedTip
        ? { x: p.x + (dx - (drag?.dx ?? 0)) * scale, y: p.y + (dy - (drag?.dy ?? 0)) * scale }
        : p
    }
    const position = (v: Vessel, point: XY) =>
      localPoint(v, point, v.id === moved ? dx : 0, v.id === moved ? dy : 0)
    const sources = isFlameSource(active) ? [active] : items.filter(isFlameSource)
    for (const source of sources) {
      const match = source.key === 'matchstick',
        point = match ? { x: 86, y: 15 } : { x: size(source).width / 2, y: 31 }
      const flame = position(source, point)
      for (const target of source.id === moved ? items : [active]) {
        if (target.id === source.id) continue
        if (
          isHoldingSolid(target) &&
          near(flame, position(target, heldPoint(target)), Math.max(12, 26 * scale))
        )
          recordContact(`held:${target.id}`, () => igniteHeld(source.id, target.id))
        if (match && target.cap && target.key !== 'gasBag' && !target.sealed) {
          const mouth = glassOpening(target),
            where = rim(target)
          const angle = (target.angle * Math.PI) / 180
          const x = flame.x - where.x,
            y = flame.y - where.y
          const side = x * Math.cos(angle) + y * Math.sin(angle)
          const depth = y * Math.cos(angle) - x * Math.sin(angle)
          const inside =
            depth >= -Math.max(4, 7 * scale) &&
            depth <= (size(target).height - mouth.y) * scale &&
            Math.abs(side) <= Math.max(7, (mouth.radius ?? 14) * 0.82 * scale)
          if (inside) recordContact(`match:${target.id}`, () => igniteContents(source.id, target.id))
        }
      }
    }
    const newJets = new Set<number>()
    const lamps = isLitLamp(active) ? [active] : active.cap ? items.filter(isLitLamp) : []
    for (const lamp of lamps) {
      const targets = lamp.id === moved ? items : [active]
      const lampMoves = lamp.id === moved
      const flame = localPoint(
        lamp,
        { x: size(lamp).width / 2, y: 31 },
        lampMoves ? dx : 0,
        lampMoves ? dy : 0,
      )
      for (const target of targets) {
        if (!target.cap) continue
        if (target.key === 'gasBag') {
          if (
            canIgniteGas(target) &&
            near(flame, tip(target), Math.max(13, 24 * scale)) &&
            recordContact(`outlet:${target.id}`, () => igniteGas(target.id))
          )
            newJets.add(target.id)
        } else if (!target.sealed && near(flame, rim(target), Math.max(15, 31 * scale))) {
          recordContact(`lamp:${target.id}`, () => igniteContents(lamp.id, target.id))
        }
      }
    }
    const jets = get().lab.items.filter((v) => v.key === 'gasBag' && v.on && outletFlame(v))
    for (const jet of jets) {
      const nozzle = tip(jet)
      const targets = jet.id === moved || newJets.has(jet.id) ? items : [active]
      for (const target of targets) {
        if (!target.cap || target.sealed || target.key === 'gasBag') continue
        const mouth = rim(target)
        const point = {
          x: nozzle.x,
          y: Math.max(nozzle.y - jetHeight(jet) * 0.88, Math.min(nozzle.y, mouth.y)),
        }
        if (near(point, mouth, Math.max(14, 27 * scale)))
          recordContact(`jet:${jet.id}:${target.id}`, () => contactGasJet(jet.id, target.id))
      }
    }
  }
  const toggleAndContact = (id: number) => {
    toggleLamp(id)
    flameContact.current.clear()
    observeFlameContact(id, 0, 0)
    flameContact.current.clear()
  }
  const tubeSocket = (v: Vessel) => {
    const loc = here(v)
    if (v.key === 'gasBag')
      return { x: loc.left - valveOffset(scale) * 0.45, y: loc.top - size(v).height * scale + 17 }
    if (!v.cap) return { x: loc.left, y: loc.top - size(v).height * scale + 31 * scale }
    const opening = glassOpening(v)
    const center = localPoint(v, opening, loc.left / scale - v.x - view.x, loc.top / scale - v.y - view.y)
    return { x: center.x, y: center.y + Math.min(9, 8 * scale) }
  }
  const hosePoint = (v: Vessel, index: 0 | 1, preview = true): XY => {
    if (preview && hoseEnd?.id === v.id && hoseEnd.end === index) return hoseEnd
    if (preview && tubeOwner?.id === v.id && tube?.end === index && tube.amount && extensionPoint)
      return extensionPoint
    const end = hoseEnds(v)[index]
    const target = end.target && byId(lab, end.target)
    if (target) return tubeSocket(target)
    const p = here(v)
    return { x: p.left + end.x * scale, y: p.top + end.y * scale }
  }
  const attachedTo = (v: Vessel, end: 0 | 1) => (v.key === 'gasBag' ? v.to : hoseEnds(v)[end].target)
  const canAimTube = (target: Vessel, owner: Vessel, end: 0 | 1) =>
    target.id !== owner.id &&
    target.id !== attachedTo(owner, end === 0 ? 1 : 0) &&
    canFitGasTube(target, end, owner.key === 'gasBag') &&
    (target.id === attachedTo(owner, end) || !hasTubeStopper(lab, target.id))
  const receiver = (e: PE, owner: Vessel, end: 0 | 1) => {
    let target = hit(e.clientX, e.clientY, owner.id)
    if (!target) {
      // Magnetic port snap: fall back to the nearest compatible vessel opening.
      const [lx, ly] = pos(e.clientX, e.clientY)
      const near = nearestPort(lab, lx, ly - 40, owner.id, 95)
      if (near) target = byId(lab, near)
    }
    return target && canAimTube(target, owner, end) ? target.id : 0
  }
  const openTube = (v: Vessel, end: 0 | 1, aim?: number) => {
    setVolume(undefined)
    setPrepared(undefined)
    set({ tool: 'select', source: 0 })
    pick(v.id)
    setTubeExtension({
      id: v.id,
      end,
      aim,
      session: interaction,
      amount: 0,
      stopper: v.key === 'gasBag' ? !!v.outletStopper : (hoseEnds(v)[end].stopper ?? v.key === 'capTube'),
    })
  }
  const beginTube = (v: Vessel, target?: Vessel) => {
    if (v.key === 'gasBag' || isGasTube(v)) return openTube(v, 1, target?.id)
    const id = startGasTube(v.id)
    const owner = id && byId(get().lab, id)
    if (owner) openTube(owner, 1, target?.id)
  }
  const extensionStart =
    tube &&
    tubeOwner &&
    (tubeOwner.key === 'gasBag' ? outlet(tubeOwner, false) : hosePoint(tubeOwner, tube.end, false))
  const opposite =
    tube &&
    tubeOwner &&
    (tubeOwner.key === 'gasBag'
      ? outletStart(tubeOwner)
      : hosePoint(tubeOwner, tube.end === 0 ? 1 : 0, false))
  const aimVessel = tube?.aim && byId(lab, tube.aim)
  const extensionAim =
    extensionStart &&
    opposite &&
    (aimVessel
      ? tubeSocket(aimVessel)
      : { x: 2 * extensionStart.x - opposite.x, y: 2 * extensionStart.y - opposite.y })
  const maxExtension = Math.ceil(
    Math.hypot(root.current?.clientWidth || 848, root.current?.clientHeight || 560) / scale,
  )
  const traceTube = (amount: number) => {
    if (!tube || !tubeOwner || !extensionStart || !extensionAim) return
    const tip = tubeTip(extensionStart, extensionAim, amount * scale)
    const attached = attachedTo(tubeOwner, tube.end)
    const sockets = lab.items.flatMap((v) =>
      v.id !== attached && canAimTube(v, tubeOwner, tube.end)
        ? [
            {
              ...tubeSocket(v),
              id: v.id,
              radius: Math.max(
                10,
                Math.min(27, (v.cap && v.key !== 'gasBag' ? (glassOpening(v).radius ?? 14) : 14) * scale),
              ),
            },
          ]
        : [],
    )
    // When the user explicitly aimed at a vessel, prefer that socket once the tip reaches it
    // instead of accidentally attaching to an intermediate burner/lamp lying on the same ray.
    const preferred = aimVessel ? sockets.find((s) => s.id === aimVessel.id) : undefined
    const contact =
      (preferred && tubeContact(extensionStart, tip, [preferred])) ?? tubeContact(extensionStart, tip, sockets)
    return { tip: contact ?? tip, target: contact?.id }
  }
  const extension = tube?.amount ? traceTube(tube.amount) : undefined
  const extensionPoint: TubePoint | undefined = extension?.tip
  const applyTube = (amount: number) => {
    const next = traceTube(amount)
    if (!tube || !tubeOwner || !next) return
    const x = next.tip.x / scale - view.x,
      y = next.tip.y / scale - view.y
    const ok =
      tubeOwner.key === 'gasBag'
        ? next.target
          ? link(tube.id, next.target, tube.stopper)
          : setOutletPosition(tube.id, x, y, tube.stopper)
        : setHoseEnd(tube.id, tube.end, x, y, next.target, tube.stopper)
    if (ok) setTubeExtension(undefined)
  }
  const stagePoint = (e: PE) => {
    const box = root.current!.getBoundingClientRect()
    return { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 }
  }
  const systemReduced = useReducedMotion()
  const blasts = incident?.phase === 'playing' ? incident.explosions : []
  const reduced = incident?.reduced || motion === 'reduced' || systemReduced
  const frame = useTransferFrame(pourMotion, reduced)
  const pourSource = pourMotion && byId(lab, pourMotion.sample.id)
  const pourTarget = pourMotion && byId(lab, pourMotion.to)
  const transfer =
    frame && pourMotion && pourTarget && pourSource && !drag
      ? {
          frame:
            pourMotion.stagedTilt == null
              ? frame
              : {
                  ...frame,
                  approach: Math.min(1, pourMotion.stagedTilt * 1.5) * smooth(1 - frame.time),
                  inlet: 1,
                  outlet: 1,
                  flow: 0,
                  runoff: 0,
                },
          motion: pourMotion,
          source: pourSource,
          target: pourTarget,
        }
      : undefined
  const filter = transfer?.motion.mode === '过滤' && fittedFilter(lab.items, transfer.target)
  const pending = volume?.session === interaction ? volume.action : undefined
  const pendingSource = pending && byId(lab, pending.from),
    pendingTarget = pending && byId(lab, pending.to)
  const stagePour =
    pending?.mode === '倾倒' &&
    pendingSource &&
    pendingTarget &&
    !pendingSource.sealed &&
    !pendingTarget.sealed &&
    (pending.unit === 'g'
      ? solidMass(pendingSource) > 0
      : pendingSource.vol > 0 && pendingTarget.vol < pendingTarget.cap)
  const stagePosition =
    stagePour &&
    pendingSource &&
    pendingTarget &&
    (() => {
      const a = here(pendingSource),
        b = here(pendingTarget),
        side = a.left > b.left ? 1 : -1
      const bounds = root.current
      const maxX = (bounds?.clientWidth || 800) / 2 - 45
      const halfHeight = (bounds?.clientHeight || 600) / 2
      const length = Math.max(70, Math.min(140, size(pendingTarget).height * scale * 0.8))
      const edge = (size(pendingTarget).width / 2 + 80) * scale + 17
      return {
        x: Math.max(-maxX, Math.min(maxX, b.left + side * edge)),
        y: Math.max(length - halfHeight + 48, Math.min(halfHeight - 52, b.top + 12)),
        length,
      }
    })()
  const closeVolume = () => {
    setVolumePreview(0)
    setVolumeTilt(0)
    setVolume(undefined)
  }
  const staged =
    stagePosition && pendingSource && pendingTarget && !transfer && !drag && volumeTilt > 0
      ? {
          sample: pendingSource,
          target: pendingTarget,
          vol:
            pending.unit === 'g'
              ? pendingTarget.vol
              : Math.min(pendingTarget.cap, pendingTarget.vol + volumePreview),
          approach: Math.min(1, volumeTilt * 1.5),
        }
      : undefined
  const previewTarget =
    volume?.session === interaction && volumePreview > 0 && !transfer ? volume.action.to : undefined
  const targetVolume =
    transfer && lerp(transfer.motion.target.vol, transfer.target.vol, transfer.frame.outlet)
  const lampMotions =
    reduced || drag
      ? []
      : Object.entries(effects).flatMap(([id, effect]) => {
          if (effect.result?.kind !== 'lamp-ignition') return []
          const source = byId(lab, effect.result.source),
            target = byId(lab, Number(id))
          return source?.on && target?.on ? [{ source, target, serial: effect.serial }] : []
        })
  const hidden = new Set(lampMotions.map(({ source }) => source.id))
  if (transfer && movesSource(transfer.motion)) hidden.add(transfer.source.id)
  if (!reduced && staged) hidden.add(staged.sample.id)
  const selected = sel && here(sel),
    rackChild = (v: Vessel) => v.holder && byId(lab, v.holder)?.key === 'rack'
  const previewPour =
    staged && !reduced
      ? {
          staged: true,
          motion: {
            sample: staged.sample,
            target: staged.target,
            to: staged.target.id,
            mode: '倾倒' as const,
            color: fluid(staged.sample) || (staged.sample.vol ? '#addbff' : '#e9dfc8'),
            amount: volumePreview,
            serial: 0,
            duration: 0,
            started: 0,
          },
          frame: {
            time: 0.45,
            inlet: 1,
            outlet: 1,
            flow: volumeTilt > 0 ? staged.approach : 0,
            runoff: 0,
            approach: staged.approach,
          },
          source: {
            vessel:
              pending?.unit === 'g'
                ? {
                    ...staged.sample,
                    mix: Object.fromEntries(
                      Object.entries(staged.sample.mix).map(([key, value]) => [
                        key,
                        value * Math.max(0, 1 - volumePreview / solidMass(staged.sample)),
                      ]),
                    ),
                  }
                : { ...staged.sample, vol: Math.max(0, staged.sample.vol - volumePreview) },
            point: here(staged.sample),
          },
          target: { vessel: staged.target, point: here(staged.target) },
          targetVolume: staged.vol,
          scale,
        }
      : undefined
  const activePour = transfer
    ? {
        motion: transfer.motion,
        frame: transfer.frame,
        source: { vessel: transfer.source, point: here(transfer.source) },
        target: { vessel: transfer.target, point: here(transfer.target) },
        filter: filter ? { vessel: filter, point: here(filter) } : undefined,
        targetVolume: targetVolume ?? transfer.target.vol,
        scale,
      }
    : undefined
  const modelPoses: ModelPose[] = []
  for (const pouring of [previewPour, activePour]) {
    const pose = pouring && pourModel(pouring)
    if (pose) modelPoses.push(pose)
  }
  for (const { source } of lampMotions)
    modelPoses.push({ vessel: source, ...here(source), angle: source.angle, scale, z: 115, track: 'lamp' })
  const pipePoses: PipePose[] = []
  const shardPoses: ShatterPose[] = blasts
    .filter((e) => e.shatters)
    .map(({ vessel: v, delay }) => {
      const { left, top } = here(v),
        { width, height } = size(v)
      return {
        x: left,
        y: -(top - height * scale * 0.52),
        size: width * scale,
        delay,
        duration: incident!.duration,
        seed: incident!.id * 7919 + v.id,
        reduced,
      }
    })
  const zoom = Math.round(view.zoom * 100)
  return {
    root, view, tool, lab, past, future, source, fx, effects, interaction, pourMotion, motion, presenting,
    background, selection, incident, viewport, base, resize, drag, setDrag, marquee, setMarquee, beginMarquee, turn, setTurn,
    flameContact, rotation, hose, setHose, hoseEnd, previewHoseEnd, volume, setVolume, volumePreview,
    setVolumePreview, volumeTilt, setVolumeTilt, tubeExtension, setTubeExtension, prepared, setPrepared, scale,
    sel, progress, stepAction, tube, tubeOwner, prep, pinch, flowByTarget, flowing, warming, pos, hit,
    dropShelfItem, down, moving, end, dragSource, dragTarget, preview, releaseLabel, here, outletStart, outlet,
    localPoint, jetHeight, recordContact, observeFlameContact, toggleAndContact, tubeSocket, hosePoint,
    attachedTo, canAimTube, receiver, openTube, beginTube, extensionStart, opposite, aimVessel, extensionAim,
    maxExtension, traceTube, extension, extensionPoint, applyTube, stagePoint, systemReduced, blasts, reduced,
    frame, pourSource, pourTarget, transfer, filter, pending, pendingSource, pendingTarget, stagePour,
    stagePosition, closeVolume, staged, previewTarget, targetVolume, lampMotions, hidden, selected, rackChild,
    previewPour, activePour, modelPoses, pipePoses, shardPoses, zoom, remove, label, toggleTool,
    clearTube: () => setTubeExtension(undefined),
    reducedMotion: reduced,
  }
}
