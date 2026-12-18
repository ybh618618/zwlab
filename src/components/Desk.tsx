import { currentStep } from '../model/textbook'
import { executeDrop, planDrop, type Prepared, type VolumeGesture } from '../model/gestures'
import { PourMotion, movesSource, pourModel } from './PourMotion'
import { useReducedMotion, useTransferFrame } from './useTransferFrame'
import { colorBetween, lerp, smooth } from '../model/transferView'
import { heldPoint, isFlameSource, isHoldingSolid, isLitLamp } from '../model/gasContact'
import { outletFlame } from '../model/phenomena'
import { GasJet } from './GasJet'
import { GasValves, valveOffset } from './GasValves'
import { carriedBy, fittedFilter, heatInPlace } from '../model/assembly'
import { BottleCap } from './BottleCap'
import { Inspection } from './Inspection'
import { LampIgnition } from './LampIgnition'
import { Bench3D } from './Bench3D'
import { FullscreenShards } from './FullscreenShards'
import type { ModelPose, PipePose } from '../model/three/bench'
import type { ShatterPose } from '../model/three/shards'
import { TotemControl } from './IncidentView'
import { ReactionCue } from './ReactionCue'
import { ReactionBurst } from './ReactionBurst'
import { VolumeTray } from './VolumeTray'
import { tubeContact, tubeTip, type TubePoint } from '../model/tube'
import { StageHandle, VolumeHandle } from './VolumeHandle'
import { shelfDrop, type ShelfDrop } from './ShelfDrag'
import { TextbookGuide } from './TextbookGuide'
import { practicals, startTask } from '../model/practicals'
import { checkPassed } from '../model/taskRules'
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as PE,
} from 'react'
import {
  MousePointer2,
  Hand,
  Cable,
  Plug,
  Type,
  Undo2,
  Redo2,
  Trash2,
  Plus,
  Minus,
  Scan,
  Copy,
  RotateCw,
  SlidersHorizontal,
  Box,
  PaintBucket,
  Pipette,
  FlaskConical,
  Flame,
  Check,
  ChevronRight,
  X,
  BookOpen,
  Maximize,
  ClipboardList,
} from 'lucide-react'
import { clsx } from 'clsx'
import { chemicals as db, condition, fmt, rules, indicators } from '../model/chemistry'
import { devices } from '../model/apparatus'
import {
  acceptsGas,
  canFitGasTube,
  isGasTube,
  valveOpen,
  role,
  fluid,
  solidMass,
  type Vessel,
} from '../model/engine'
import {
  useLab,
  get,
  set,
  pick,
  selectItems,
  moveSelection,
  undo,
  remove,
  place,
  show,
  toggleTool,
  move,
  link,
  update,
  pourDialog,
  addDialog,
  placeReagent,
  byId,
  initialView,
  size,
  toast,
  steps,
  gasFlowReady,
  activeHeating,
  foldPaper,
  tickHeating,
  tickGasBags,
  toggleLamp,
  squeezeDropper,
  adjustableScoop,
  setScoopMass,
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
  toggleMatch,
  dose,
  trigger,
  commit,
  type Tool,
} from '../model/store'
import { Artwork, glassOpening, glassSurface, type GlassView } from './Artwork'
import { IconBtn } from './Common'
const controls = [
  ['select', '选择', MousePointer2],
  ['pan', '移动', Hand],
  ['link', '连接', Cable],
  ['pour', '倾倒', PaintBucket],
  ['text', '标注', Type],
] as const
export function fit() {
  const {
    lab: { items },
    viewport,
  } = get()
  if (!items.length) return set({ view: initialView })
  const x = Math.min(...items.map((v) => v.x - size(v).width / 2)),
    y = Math.min(...items.map((v) => v.y - size(v).height)),
    w = Math.max(...items.map((v) => v.x + size(v).width / 2)) - x,
    h = Math.max(...items.map((v) => v.y)) - y
  const unitWidth = viewport ? (viewport.width - 48) / viewport.base : 780
  const unitHeight = viewport ? (viewport.height - 155) / viewport.base : 450
  set({
    view: { x: -x - w / 2, y: -y - h / 2, zoom: Math.max(0.2, Math.min(1.8, unitWidth / w, unitHeight / h)) },
  })
}
function changeZoom(n: number, x = 0, y = 0) {
  const { view: v } = get(),
    zoom = Math.max(0.2, Math.min(2.5, Math.round((v.zoom + n) * 100) / 100))
  set({ view: { x: v.x + x * (1 / zoom - 1 / v.zoom), y: v.y + y * (1 / zoom - 1 / v.zoom), zoom } })
}
function Quick({ v }: { v: Vessel }) {
  return (
    <div className="quick floating" onPointerDown={(e) => e.stopPropagation()}>
      {v.cap > 0 && v.key !== 'gasBag' && !v.sealed && (
        <IconBtn label="添加试剂" onClick={() => addDialog()}>
          <Pipette />
        </IconBtn>
      )}
      <IconBtn label="器材设置" onClick={() => set({ drawer: 'right' })}>
        <SlidersHorizontal />
      </IconBtn>
      <IconBtn
        label="定点旋转 45°"
        onClick={() =>
          update(v.id, (t) => {
            t.angle = (t.angle + 45) % 360
          })
        }
      >
        <RotateCw />
      </IconBtn>
      <IconBtn label="复制器材" onClick={() => place(v.key, undefined, undefined, v)}>
        <Copy />
      </IconBtn>
      <i className="line" />
      <IconBtn label="移除器材" className="danger" onClick={() => remove(v.id)}>
        <Trash2 />
      </IconBtn>
    </div>
  )
}
function Guide({ id }: { id: number }) {
  const l = useLab((s) => s.lab),
    r = rules[id],
    v = byId(l, 1),
    [collapse, hide] = useState(false)
  if (!v) return null
  const list = steps(id),
    missing = list.find((s) => (s === 'H2O' ? !v.vol : !v.mix[s]))
  function next() {
    if (missing) {
      const a = db[missing],
        n = r.lhs[missing] || 1
      dose(1, missing, missing === 'H2O' ? 30 : a.phase === 'aq' || a.phase === 'l' ? n * 5 : n, 0.2)
    } else
      commit((d) => {
        trigger(byId(d, 1)!, d, r.trigger)
      })
  }
  return (
    <div className={clsx('guide floating', l.passed && 'done')}>
      <div>
        <BookOpen size={16} />
        <b>{l.passed ? '实验完成' : '实验引导'}</b>
        <button onClick={() => hide(!collapse)}>{collapse ? '展开' : '收起'}</button>
        <IconBtn
          label="退出课程"
          onClick={() =>
            commit((d) => {
              delete d.lesson
              delete d.passed
            })
          }
        >
          <X size={15} />
        </IconBtn>
      </div>
      {!collapse && (
        <>
          <p>{r.eq}</p>
          {l.passed ? (
            <span>
              <Check size={16} />
              {r.note}
            </span>
          ) : (
            <button className="primary" onClick={next}>
              {missing ? `加入${db[missing].name} ${fmt(missing)}` : `施加条件 · ${condition(r)}`}
              <ChevronRight size={16} />
            </button>
          )}
        </>
      )}
    </div>
  )
}
function Practice({ id }: { id: number }) {
  const lab = useLab((s) => s.lab),
    task = practicals[id],
    [mini, collapse] = useState(false)
  if (!task) return null
  const done = checkPassed(task, lab)
  return (
    <div className="guide floating practice">
      <div>
        <BookOpen size={16} />
        <b>{done ? '实践完成' : '综合实践'}</b>
        <button onClick={() => collapse(!mini)}>{mini ? '展开' : '收起'}</button>
        <IconBtn
          label="退出实践"
          onClick={() =>
            commit((l) => {
              delete l.task
            })
          }
        >
          <X size={15} />
        </IconBtn>
      </div>
      {!mini && (
        <>
          <p>{task.goal}</p>
          {done ? (
            <span>
              <Check size={16} />
              已达成实验目标
            </span>
          ) : id === 0 && byId(lab, 1) ? (
            <button
              className="primary"
              onClick={() => {
                pick(1)
                show('titrate')
              }}
            >
              打开滴定面板
            </button>
          ) : null}
          <button className="restart" onClick={() => startTask(id)}>
            重置实践
          </button>
        </>
      )}
    </div>
  )
}
interface Drag {
  id: number
  pointer: number
  startX: number
  startY: number
  x: number
  y: number
  dx: number
  dy: number
  over: number
  group?: number[]
  wick?: boolean
}
const label: Record<Tool, string> = {
  select: '',
  pan: '拖拽平移实验台',
  text: '点击空白位置放置标注',
  link: '依次选择气源和接收容器',
  pour: '依次选择倒出和接收容器',
}
export function Desk({ report3D }: { report3D: (ready: boolean) => void }) {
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
    } = useLab(),
    root = useRef<HTMLElement>(null),
    [base, resize] = useState(1),
    [drag, setDrag] = useState<Drag | null>(null),
    [marquee, setMarquee] = useState<{ pointer: number; x: number; y: number; dx: number; dy: number }>(),
    [turn, setTurn] = useState<{ id: number; angle: number }>(),
    flameContact = useRef(new Set<string>()),
    rotation = useRef<{ pointer: number; x: number; y: number; start: number; original: number }>(undefined),
    [hose, setHose] = useState<{
      id: number
      pointer: number
      x: number
      y: number
      startX: number
      startY: number
      target: number
    }>(),
    [hoseEnd, previewHoseEnd] = useState<{
      id: number
      end: 0 | 1
      pointer: number
      x: number
      y: number
      startX: number
      startY: number
      target: number
    }>(),
    [volume, setVolume] = useState<{ action: VolumeGesture; session: number }>(),
    [volumePreview, setVolumePreview] = useState(0),
    [volumeTilt, setVolumeTilt] = useState(0),
    [tubeExtension, setTubeExtension] = useState<{
      id: number
      end: 0 | 1
      session: number
      aim?: number
      amount: number
      stopper: boolean
    }>(),
    [prepared, setPrepared] = useState<{ action: Prepared; session: number }>()
  const scale = base * view.zoom,
    sel = byId(lab),
    progress = lab.textbook,
    stepAction = currentStep(lab)?.action,
    tube = tubeExtension?.session === interaction ? tubeExtension : undefined,
    tubeOwner = tube && byId(lab, tube.id),
    prep = prepared?.session === interaction ? prepared.action : undefined
  const pinch = useRef(0)
  const flowByTarget = new Map<number, number>()
  for (const v of lab.items)
    if (v.to && gasFlowReady(lab, v)) {
      flowByTarget.set(v.to, (flowByTarget.get(v.to) || 0) + (v.gasRate ?? 1))
    }
  const flowing = flowByTarget.size > 0
  const warming = lab.items.some((v) => activeHeating(lab, v))
  useEffect(() => {
    if (!warming) return
    const timer = window.setInterval(tickHeating, 610)
    return () => window.clearInterval(timer)
  }, [warming])
  useEffect(() => {
    if (!flowing) return
    const timer = window.setInterval(tickGasBags, 740)
    return () => window.clearInterval(timer)
  }, [flowing])
  useLayoutEffect(() => {
    const el = root.current!
    const dist = (e: TouchEvent) =>
      Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
    const start = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinch.current = dist(e)
        setDrag(null)
      }
    }
    const moveTouches = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinch.current) return
      const d = dist(e)
      if (Math.abs(d - pinch.current) > 2) {
        changeZoom((d / pinch.current - 1) * get().view.zoom)
        pinch.current = d
      }
    }
    const end = () => {
      pinch.current = 0
    }
    el.addEventListener('touchstart', start)
    el.addEventListener('touchmove', moveTouches)
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', moveTouches)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [])
  useLayoutEffect(() => {
    const el = root.current!,
      o = new ResizeObserver(() => {
        const width = el.clientWidth,
          height = el.clientHeight
        const base = Math.max(0.12, Math.min(width / 848, (height - 115) / 465, 1.1))
        resize(base)
        set({ viewport: { width, height, base } })
      })
    o.observe(el)
    return () => o.disconnect()
  }, [])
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
    if (
      v &&
      tube &&
      tubeOwner &&
      (tool === 'select' || tool === 'link') &&
      canAimTube(v, tubeOwner, tube.end)
    ) {
      setTubeExtension({ ...tube, aim: v.id, amount: 0 })
      return
    }
    if (tool === 'link') {
      if (!v) return toast('请选择源容器或导管')
      if (v.key === 'gasBag' || isGasTube(v)) openTube(v, 1)
      else beginTube(v)
      return
    }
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
    setTubeExtension(undefined)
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
      if (!v && tool === 'select') pick(0)
      return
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
    if (!action) return move(v.id, d.x + dx, d.y + dy, b)
    if (action.kind === 'link' && target) return beginTube(v, target)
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
    const target = hit(e.clientX, e.clientY, owner.id)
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
    const contact = tubeContact(extensionStart, tip, sockets)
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
  return (
    <section
      className={clsx('desk', tool, drag && 'moving')}
      ref={root}
      data-background={background}
      data-motion={reduced ? 'reduced' : 'auto'}
      onContextMenu={(e) => {
        if (!(e.target as Element).closest('.floating')) e.preventDefault()
      }}
      onPointerMove={moving}
      onPointerUp={end}
      onPointerCancel={() => {
        flameContact.current.clear()
        setDrag(null)
        setHose(undefined)
        previewHoseEnd(undefined)
        setMarquee(undefined)
      }}
      onWheel={(e) => {
        if ((e.target as HTMLElement).closest('.floating')) return
        const [x, y] = pos(e.clientX, e.clientY)
        changeZoom(e.deltaY > 0 ? -0.1 : 0.1, (x + view.x) * view.zoom, (y + view.y) * view.zoom)
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-zhiwei-shelf')) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        const [kind, key] = e.dataTransfer.getData('text/plain').split('/')
        if (kind === 'tool' || kind === 'chem' || kind === 'gasJar')
          dropShelfItem({ kind, key, x: e.clientX, y: e.clientY })
      }}
    >
      <div
        className="field"
        style={{
          backgroundPosition: `${view.x * scale}px ${view.y * scale}px`,
          backgroundSize: `${Math.max(10, 22 * view.zoom)}px ${Math.max(10, 22 * view.zoom)}px`,
        }}
        onPointerDown={(e) => down(e)}
      />
      {marquee &&
        (() => {
          const box = root.current!.getBoundingClientRect()
          return (
            <div
              className="marquee"
              style={{
                left: marquee.x - box.left + Math.min(0, marquee.dx),
                top: marquee.y - box.top + Math.min(0, marquee.dy),
                width: Math.abs(marquee.dx),
                height: Math.abs(marquee.dy),
              }}
            />
          )
        })()}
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
          if (!hidingSource && v.key !== 'label' && !isGasTube(v))
            modelPoses.push({
              vessel: v,
              ...loc,
              scale,
              angle: turn?.id === v.id ? turn.angle : v.angle,
              volume: display?.volume,
              color: display?.color,
            })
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
      {!lab.items.length && (
        <div className="emptyDesk">
          <FlaskConical size={44} />
          <b>空白实验台</b>
          {presenting ? '退出授课演示后可取用器材和药品' : '从右侧器材库取用器材和药品'}
        </div>
      )}
      {presenting && (
        <button className="exitPresentation floating" onClick={() => set({ presenting: false })}>
          <X size={16} />
          退出授课演示
        </button>
      )}
      <span className="deskNote">安全提示：仅供虚拟教学，请勿在现实中模仿</span>
      <button className="reportButton floating" onClick={() => show('records')}>
        <ClipboardList size={17} />
        实验报告
      </button>
      <button className="titlebar floating" title="修改实验名称" onClick={() => show('labels')}>
        <FlaskConical size={17} />
        <strong>{lab.name}</strong>
      </button>
      <div className="zoom floating">
        <IconBtn label="缩小" onClick={() => changeZoom(-0.1)}>
          <Minus />
        </IconBtn>
        <button title="重置视图" onClick={() => set({ view: initialView })}>
          {zoom}%
        </button>
        <IconBtn label="放大" onClick={() => changeZoom(0.1)}>
          <Plus />
        </IconBtn>
        <i className="line" />
        <IconBtn label="适应画布" onClick={fit}>
          <Scan />
        </IconBtn>
      </div>
      {progress && <TextbookGuide id={progress.id} index={progress.step} key={progress.id} />}
      {lab.task != null && <Practice id={lab.task} />}
      {lab.lesson != null && <Guide id={lab.lesson} />}
      {pending && pending.mode !== '倾倒' && (
        <VolumeTray action={pending} onPreview={setVolumePreview} close={closeVolume} />
      )}
      {prep && !volume && (
        <div className="gesturePrep floating">
          {prep.mode}已准备 · 拖动源容器到接收容器
          <IconBtn label="取消预备操作" onClick={() => setPrepared(undefined)}>
            <X size={14} />
          </IconBtn>
        </div>
      )}
      <Bench3D
        viewport={viewport}
        poses={modelPoses}
        paths={pipePoses}
        settings={{ ...view, scale, background }}
        report={report3D}
      />
      {shardPoses.length > 0 && <FullscreenShards key={incident!.id} desk={root} blasts={shardPoses} />}
      {!presenting && <TotemControl />}
      <div className="tools floating">
        {controls.map(([k, name, Icon]) => (
          <button
            key={k}
            className={tool === k ? 'active' : ''}
            onClick={() => {
              setTubeExtension(undefined)
              toggleTool(k)
            }}
          >
            <Icon fill={tool === k && k === 'select' ? 'currentColor' : 'none'} />
            {name}
          </button>
        ))}
        <i className="line" />
        <button disabled={!past.length} onClick={() => undo()}>
          <Undo2 />
          撤销
        </button>
        <button disabled={!future.length} onClick={() => undo(false)}>
          <Redo2 />
          重做
        </button>
        <i className="line" />
        <button className="danger" onClick={() => show('clear')}>
          <Trash2 />
          清空
        </button>
      </div>
      {selection.length > 1 && (
        <div className="multiStatus floating">
          已选中 {selection.length} 件器材 <button onClick={() => remove(selection)}>移除所选</button>
        </div>
      )}
      {tool !== 'select' && (
        <div className="hint">
          {source ? '请选择接收容器' : label[tool]} <button onClick={() => toggleTool('select')}>退出</button>
        </div>
      )}
      <div className="mobileActions">
        <button className="floating" onClick={() => set({ drawer: 'left' })}>
          <Box />
          器材与试剂
        </button>
        <button className="floating" onClick={fit}>
          <Maximize />
        </button>
        <button className="floating" onClick={() => set({ drawer: 'right' })}>
          <SlidersHorizontal />
          属性与记录
        </button>
      </div>
    </section>
  )
}
