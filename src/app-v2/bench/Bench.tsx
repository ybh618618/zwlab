import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import clsx from 'clsx'
import {
  Cable,
  Droplets,
  Eraser,
  FastForward,
  Filter,
  Flame,
  FlaskConical,
  Gauge,
  Link2,
  Lock,
  LockOpen,
  Maximize,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  Sparkles,
  Thermometer,
  Undo2,
  Unlink,
  Wind,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { Bench3D } from '../../renderer-3d/Bench3D'
import { actions, useV2 } from '../state/store'
import { buildBenchPoses } from '../state/poses'
import { formatVolume, heatSourceFor, vesselBox, vesselState } from '../state/selectors'
import { AddSpeciesDialog, TransferDialog } from '../panels/dialogs'
import {
  BENCH_X_MAX,
  BENCH_X_MIN,
  BENCH_Y_MAX,
  BENCH_Y_MIN,
  EDGE_KIND_OPTIONS,
  INDICATOR_OPTIONS,
  SENSOR_OPTIONS,
  ZOOM_MAX,
  ZOOM_MIN,
  autoConnectVessels,
  benchActionState,
  benchBaseScale,
  clamp,
  defaultView,
  deleteTargets,
  dragVesselPosition,
  edgeKindLabel,
  edgeLabel,
  effectiveView,
  formatClock,
  formatMl,
  freeSpotFor,
  isAdditivePointer,
  isEditableTarget,
  panViewByPixels,
  placementBounds,
  portChipLayout,
  portLabel,
  portShortLabel,
  previewMoveWorld,
  quickApparatusList,
  selectedVessels,
  sensorLabel,
  suggestConnection,
  toggleSelection,
  vesselHasLiquid,
  vesselLiquidVolume,
  vesselPortsFor,
  zoomViewAt,
  type BenchView,
  type EdgeKind,
  type PortRef,
} from './model'
import { HEAT_SOURCE_KEYS, type ApparatusPort, type WorldVessel } from '../../core-sim'
import './bench.css'

type PanelName = 'quickAdd' | 'indicator' | 'sensor' | 'connect' | 'drain' | 'reset' | null
type ConnectKindChoice = EdgeKind | 'auto'

interface DragInfo {
  id: number
  pointerId: number
  startClientX: number
  startClientY: number
  startX: number
  startY: number
  scale: number
  moved: boolean
}

interface PanInfo {
  pointerId: number
  startClientX: number
  startClientY: number
  view: BenchView
  moved: boolean
}

interface ConnDrag {
  pointerId: number
  startX: number
  startY: number
}

interface DockButtonProps {
  action: string
  label: string
  ariaLabel?: string
  icon: ReactNode
  onClick: () => void
  active?: boolean
  disabled?: boolean
  title?: string
  compact?: boolean
}

function DockButton({ action, label, ariaLabel, icon, onClick, active, disabled, title, compact }: DockButtonProps) {
  return (
    <button
      type="button"
      className={clsx('v2-dockBtn', active && 'isActive', compact && 'isCompact')}
      data-v2-action={action}
      aria-label={ariaLabel ?? label}
      aria-pressed={active === undefined ? undefined : active}
      title={title ?? ariaLabel ?? label}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="v2-dockIcon" aria-hidden="true">
        {icon}
      </span>
      <span className="v2-dockLabel">{label}</span>
    </button>
  )
}

export function Bench() {
  const world = useV2((s) => s.world)
  const selection = useV2((s) => s.selection)
  const view = useV2((s) => s.view)
  const fx = useV2((s) => s.fx)
  const logs = useV2((s) => s.logs)
  const paused = useV2((s) => s.paused)
  const past = useV2((s) => s.past)
  const future = useV2((s) => s.future)
  const builtInHeat = useV2((s) => s.builtInHeat)
  const reducedMotion = useV2((s) => s.reducedMotion)

  const stageRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragInfo | null>(null)
  const panRef = useRef<PanInfo | null>(null)
  const connMovedRef = useRef(false)

  const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null)
  const [webgl, setWebgl] = useState<boolean | null>(null)
  const [canvasKey, setCanvasKey] = useState(0)
  const [fallback2d, setFallback2d] = useState(false)
  const [panel, setPanel] = useState<PanelName>(null)
  const [hoverId, setHoverId] = useState(0)
  const [dragPreview, setDragPreview] = useState<{ id: number; x: number; y: number } | null>(null)
  const [connectMode, setConnectMode] = useState(false)
  const [connectSource, setConnectSource] = useState<PortRef | null>(null)
  const [connectKind, setConnectKind] = useState<ConnectKindChoice>('auto')
  const [connDrag, setConnDrag] = useState<ConnDrag | null>(null)
  const [cursor, setCursor] = useState({ x: 0, y: 0 })
  const [addDialog, setAddDialog] = useState<{ open: boolean; vesselId?: number }>({ open: false })
  const [transferDialog, setTransferDialog] = useState<{ open: boolean; fromId?: number; toId?: number }>({ open: false })
  const [drainPhase, setDrainPhase] = useState<'organic' | 'aqueous'>('organic')
  const [drainTargetId, setDrainTargetId] = useState(0)
  const [drainVolume, setDrainVolume] = useState('')

  // ---- viewport measurement ----
  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const measure = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      if (width > 0 && height > 0) setViewport((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const base = useMemo(() => benchBaseScale(viewport?.width ?? 0, viewport?.height ?? 0), [viewport])
  const effView = useMemo(() => effectiveView(view, base), [view, base])

  // ---- derived state ----
  const picked = useMemo(() => selectedVessels(world, selection), [world, selection])
  const primary = picked.at(-1)
  const primaryState = useMemo(() => (primary ? vesselState(primary) : undefined), [primary])
  const act = useMemo(() => benchActionState(world, selection), [world, selection])
  const layoutWorld = useMemo(
    () => (dragPreview ? previewMoveWorld(world, dragPreview.id, dragPreview.x, dragPreview.y) : world),
    [world, dragPreview],
  )
  const posed = useMemo(
    () => buildBenchPoses(layoutWorld, selection, fx, { view: effView, reducedMotion }),
    [layoutWorld, selection, fx, effView, reducedMotion],
  )
  const boxes = useMemo(() => {
    const map = new Map<number, ReturnType<typeof vesselBox>>()
    for (const v of layoutWorld.vessels) map.set(v.id, vesselBox(v, effView))
    return map
  }, [layoutWorld, effView])
  const latestLog = logs[0]
  const fallbackActive = webgl === false || fallback2d
  const showPorts = connectMode || panel === 'connect' || !!connectSource

  const settings = useMemo(
    () => ({ background: '默认', scale: effView.zoom, x: view.x, y: view.y, zoom: view.zoom }),
    [effView.zoom, view.x, view.y, view.zoom],
  )

  const tryConnect = useCallback(
    (source: PortRef, target: PortRef) => {
      const res = suggestConnection(world, source, target, connectKind)
      if (res.edge) {
        actions.connect(res.edge)
        actions.toast(`已连接：${edgeLabel(world, res.edge)}`, 'success')
        setConnectSource(null)
        return true
      }
      actions.toast(res.reason ?? '无法连接', 'danger')
      return false
    },
    [world, connectKind],
  )

  // ---- keyboard shortcuts ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return
      const st = useV2.getState()
      if (st.dialog || (typeof document !== 'undefined' && document.querySelector('.v2-modal-backdrop'))) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!st.selection.length) return
        e.preventDefault()
        const ids = [...st.selection]
        actions.removeVessels(ids)
        actions.toast(ids.length > 1 ? `已删除 ${ids.length} 件器材，可撤销` : '已删除器材，可撤销', 'info')
        return
      }
      if (e.key === 'Escape') {
        setPanel(null)
        setConnectSource(null)
        setConnectMode(false)
        setConnDrag(null)
        return
      }
      if (e.key.startsWith('Arrow') && st.selection.length) {
        e.preventDefault()
        const step = e.shiftKey ? 20 : 5
        const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0
        const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0
        for (const id of st.selection) {
          const v = st.world.vessels.find((x) => x.id === id)
          if (!v) continue
          actions.dispatch({
            type: 'move-vessel',
            vesselId: id,
            x: Math.min(BENCH_X_MAX, Math.max(BENCH_X_MIN, v.x + dx)),
            y: Math.min(BENCH_Y_MAX, Math.max(BENCH_Y_MIN, v.y + dy)),
          })
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---- wheel zoom (non-passive so the page does not scroll) ----
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const target = e.target as Element | null
      if (target?.closest('.v2-panel, .v2-dock, .v2-benchTop, .v2-benchEmpty, .v2-webglGate, .v2-benchEmpty, .v2-modal-backdrop')) return
      e.preventDefault()
      const st = useV2.getState()
      const rect = el.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) return
      const offX = e.clientX - rect.left - rect.width / 2
      const offY = e.clientY - rect.top - rect.height / 2
      const baseNow = benchBaseScale(rect.width, rect.height)
      const next = st.view.zoom * (e.deltaY < 0 ? 1.12 : 0.89)
      st.setUi({ view: zoomViewAt(st.view, next, offX, offY, baseNow) })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // ---- drag a port onto a target vessel/port ----
  useEffect(() => {
    if (!connDrag || !connectSource) return
    const onMove = (e: PointerEvent) => {
      const rect = stageRef.current?.getBoundingClientRect()
      if (rect) setCursor({ x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 })
      if (Math.hypot(e.clientX - connDrag.startX, e.clientY - connDrag.startY) > 5) connMovedRef.current = true
    }
    const onUp = (e: PointerEvent) => {
      setConnDrag(null)
      const moved = connMovedRef.current
      connMovedRef.current = false
      if (!moved) return
      const el = document.elementFromPoint(e.clientX, e.clientY)
      const portEl = el?.closest<HTMLElement>('[data-v2-port-id]')
      const vesselEl = el?.closest<HTMLElement>('[data-v2-id]')
      let target: PortRef | null = null
      if (portEl) {
        const vid = Number(portEl.dataset.v2PortVessel)
        const pid = portEl.dataset.v2PortId ?? ''
        if (vid && pid) target = { vesselId: vid, portId: pid }
      }
      if (target && target.vesselId === connectSource.vesselId) return
      if (target) {
        tryConnect(connectSource, target)
        return
      }
      if (vesselEl) {
        const vid = Number(vesselEl.dataset.v2Id)
        if (vid && vid !== connectSource.vesselId) {
          const res = autoConnectVessels(world, connectSource.vesselId, vid, connectKind)
          if (res.edge) {
            actions.connect(res.edge)
            actions.toast(`已连接：${edgeLabel(world, res.edge)}`, 'success')
            setConnectSource(null)
          } else {
            actions.toast(res.reason ?? '无法连接', 'danger')
          }
        }
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('pointercancel', onUp, true)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('pointercancel', onUp, true)
    }
  }, [connDrag, connectSource, connectKind, world, tryConnect])

  // ---- stage pointer handlers ----
  const onStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const target = e.target as Element
    if (target.closest('[data-v2-id], .v2-portsLayer, .v2-dock, .v2-benchTop, .v2-panel, .v2-benchEmpty, .v2-webglGate, .v2-modal-backdrop')) return
    panRef.current = { pointerId: e.pointerId, startClientX: e.clientX, startClientY: e.clientY, view: { ...view }, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (connectSource || connDrag) {
      const rect = stageRef.current?.getBoundingClientRect()
      if (rect) setCursor({ x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 })
    }
    const d = dragRef.current
    if (d && e.pointerId === d.pointerId) {
      const dx = e.clientX - d.startClientX
      const dy = e.clientY - d.startClientY
      if (!d.moved && Math.hypot(dx, dy) < 4) return
      d.moved = true
      const pos = dragVesselPosition({ x: d.startX, y: d.startY }, dx, dy, d.scale)
      setDragPreview({ id: d.id, x: pos.x, y: pos.y })
      return
    }
    const p = panRef.current
    if (p && e.pointerId === p.pointerId) {
      const dx = e.clientX - p.startClientX
      const dy = e.clientY - p.startClientY
      if (!p.moved && Math.hypot(dx, dy) < 4) return
      p.moved = true
      actions.setUi({ view: panViewByPixels(p.view, dx, dy, base * p.view.zoom) })
    }
  }

  const onStagePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (d && e.pointerId === d.pointerId) {
      dragRef.current = null
      const dx = e.clientX - d.startClientX
      const dy = e.clientY - d.startClientY
      const pos = dragVesselPosition({ x: d.startX, y: d.startY }, dx, dy, d.scale)
      setDragPreview(null)
      if (d.moved) actions.dispatch({ type: 'move-vessel', vesselId: d.id, x: pos.x, y: pos.y })
      return
    }
    const p = panRef.current
    if (p && e.pointerId === p.pointerId) {
      panRef.current = null
      if (!p.moved) {
        if (selection.length) actions.select([])
        setPanel(null)
        setConnectSource(null)
        setConnectMode(false)
        setConnDrag(null)
      }
    }
  }

  // ---- hit layer handlers ----
  const onHitPointerDown = (e: ReactPointerEvent<HTMLDivElement>, v: WorldVessel) => {
    if (e.button !== 0) return
    e.stopPropagation()
    if (isAdditivePointer(e)) {
      actions.select(toggleSelection(selection, v.id, true))
      return
    }
    if (!selection.includes(v.id)) actions.select([v.id])
    const box = boxes.get(v.id)
    dragRef.current = {
      id: v.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: v.x,
      startY: v.y,
      scale: box?.scale ?? effView.zoom,
      moved: false,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onHitContextMenu = (e: ReactPointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>, v: WorldVessel) => {
    e.preventDefault()
    e.stopPropagation()
    const st = useV2.getState()
    const targets = deleteTargets(st.selection, v.id)
    actions.removeVessels(targets)
    actions.toast(targets.length > 1 ? `已删除 ${targets.length} 件器材，可撤销` : `已删除 ${v.name}，可撤销`, 'info')
  }

  const onHitDoubleClick = (e: React.MouseEvent<HTMLDivElement>, v: WorldVessel) => {
    e.stopPropagation()
    actions.select([v.id])
    actions.setUi({ drawer: 'inspector' })
  }

  // ---- port handlers ----
  const onPortPointerDown = (e: ReactPointerEvent<HTMLButtonElement>, vessel: WorldVessel, port: ApparatusPort) => {
    e.stopPropagation()
    e.preventDefault()
    const target: PortRef = { vesselId: vessel.id, portId: port.id }
    if (connectSource && (connectSource.vesselId !== vessel.id || connectSource.portId !== port.id)) {
      tryConnect(connectSource, target)
      return
    }
    if (connectSource && connectSource.vesselId === vessel.id && connectSource.portId === port.id) {
      setConnectSource(null)
      return
    }
    setConnectMode(true)
    setConnectSource(target)
    connMovedRef.current = false
    setConnDrag({ pointerId: e.pointerId, startX: e.clientX, startY: e.clientY })
  }

  // ---- action handlers ----
  const toastNoTarget = () => actions.toast('请先选中一个容器', 'info')

  const addApparatus = (key: string) => {
    const bounds = viewport ? placementBounds(viewport, view, effView.zoom) : null
    const spot = freeSpotFor(world, key, bounds ?? undefined)
    actions.addVessel(key, spot.x, spot.y)
  }

  const openAddSpecies = () => {
    if (!primary) return toastNoTarget()
    setPanel(null)
    setAddDialog({ open: true, vesselId: primary.id })
  }

  const openTransfer = () => {
    if (!primary) return toastNoTarget()
    setPanel(null)
    const fromId = picked[0].id
    const toId = picked.length >= 2 ? picked[1].id : undefined
    setTransferDialog({ open: true, fromId, toId })
  }

  const togglePanel = (name: PanelName) => {
    if (panel === name) {
      setPanel(null)
      if (name === 'connect') {
        setConnectMode(false)
        setConnectSource(null)
      }
      return
    }
    setPanel(name)
    if (name !== 'connect') {
      setConnectMode(false)
      setConnectSource(null)
    }
  }

  const closePanel = () => {
    setPanel(null)
    setConnectMode(false)
    setConnectSource(null)
    setConnDrag(null)
  }

  const toggleConnectPanel = () => {
    if (panel === 'connect') {
      closePanel()
      return
    }
    setPanel('connect')
    setConnectMode(true)
    setConnectSource(null)
  }

  const toggleHeat = () => {
    if (!primary) return toastNoTarget()
    const active = !act.heating
    if (!active) {
      actions.toggleHeat(primary.id, false)
      return
    }
    if (builtInHeat) {
      actions.toggleHeat(primary.id, true, { powerW: 450, targetC: 180, hasMesh: true })
      return
    }
    const source = heatSourceFor(world, primary)
    const heatDevice = HEAT_SOURCE_KEYS.includes(primary.key)
    if (actions.toggleHeat(primary.id, true) && !source && !heatDevice) {
      actions.toast('未检测到热源，已启用内置电热板（450 W，180 °C）', 'info')
    }
  }

  const toggleSeal = () => {
    if (!primary) return toastNoTarget()
    actions.dispatch({ type: 'seal-vessel', vesselId: primary.id, sealed: !primary.sealed })
  }

  const clearTarget = () => {
    if (!primary) return toastNoTarget()
    actions.dispatch({ type: 'clear-vessel', vesselId: primary.id })
  }

  const runFilter = () => {
    if (picked.length < 2) {
      actions.toast('请先选中混合物，再按住 Shift 选中接收容器', 'info')
      return
    }
    actions.dispatch({ type: 'filter', fromId: picked[0].id, toId: picked[1].id, hasFunnel: true, hasFilterPaper: true })
  }

  const runDistill = () => {
    if (picked.length < 2) {
      actions.toast('请先选中蒸馏烧瓶，再按住 Shift 选中接收瓶', 'info')
      return
    }
    actions.dispatch({ type: 'distill', fromId: picked[0].id, toId: picked[1].id, volumeMl: 50 })
  }

  const openDrain = () => {
    if (!primary) return toastNoTarget()
    if (!vesselHasLiquid(primary)) {
      actions.toast('所选容器中没有可放出的液体', 'info')
      return
    }
    const organic = (primary.chem.organic?.volumeMl ?? 0) > 0
    setDrainPhase(organic ? 'organic' : 'aqueous')
    setDrainTargetId(0)
    setDrainVolume('')
    setPanel('drain')
    setConnectMode(false)
    setConnectSource(null)
  }

  const runDrain = () => {
    if (!primary) return toastNoTarget()
    const volume = Number.parseFloat(drainVolume)
    actions.dispatch({
      type: 'drain-phase',
      vesselId: primary.id,
      phase: drainPhase,
      ...(drainTargetId ? { toId: drainTargetId } : {}),
      ...(Number.isFinite(volume) && volume > 0 ? { volumeMl: volume } : {}),
    })
    setPanel(null)
  }

  const runAutoConnect = () => {
    if (picked.length < 2) {
      actions.toast('请先选中两件需要连接的器材（按住 Shift 多选）', 'info')
      return
    }
    const a = picked[0]
    const b = picked[1]
    const first = autoConnectVessels(world, a.id, b.id, connectKind)
    const res = first.edge ? first : autoConnectVessels(world, b.id, a.id, connectKind)
    if (res.edge) {
      actions.connect(res.edge)
      actions.toast(`已连接：${edgeLabel(world, res.edge)}`, 'success')
    } else {
      actions.toast(res.reason ?? '这两件器材之间没有可用的连接方式', 'danger')
    }
  }

  const zoomBy = (factor: number) => {
    const next = clamp(view.zoom * factor, ZOOM_MIN, ZOOM_MAX)
    actions.setUi({ view: zoomViewAt(view, next, 0, 0, base) })
  }

  const save = () => {
    actions.markSaved()
    actions.toast('实验已保存到本机', 'success')
  }

  // ---- connect preview geometry ----
  let previewLine: { x1: number; y1: number; x2: number; y2: number } | null = null
  if (connectSource && viewport) {
    const srcVessel = layoutWorld.vessels.find((v) => v.id === connectSource.vesselId)
    const srcBox = srcVessel ? boxes.get(srcVessel.id) : undefined
    if (srcVessel && srcBox) {
      const ports = vesselPortsFor(layoutWorld, srcVessel)
      const chips = portChipLayout(srcBox, ports.map((p) => p.id))
      const chip = chips.find((c) => c.id === connectSource.portId)
      if (chip) {
        const halfW = viewport.width / 2
        const halfH = viewport.height / 2
        previewLine = { x1: halfW + chip.x, y1: halfH + chip.y, x2: halfW + cursor.x, y2: halfH + cursor.y }
      }
    }
  }

  const totalEdges = world.graph.edges.length

  return (
    <div
      className={clsx('v2-bench', fallbackActive && 'isFallback', connectMode && 'isConnecting')}
      data-v2-bench="true"
      data-webgl={webgl === null ? 'loading' : webgl ? 'ok' : 'failed'}
      data-connect-mode={connectMode ? 'true' : 'false'}
    >
      <div
        ref={stageRef}
        className="v2-benchStage"
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerUp}
        onContextMenu={(e) => {
          if ((e.target as Element).closest('.v2-dock, .v2-panel, .v2-benchTop, .v2-benchEmpty')) return
          e.preventDefault()
        }}
      >
        <div className="v2-canvasWrap">
          <Bench3D
            key={canvasKey}
            viewport={viewport}
            poses={posed.poses}
            paths={posed.paths}
            settings={settings}
            report={(ready) => {
              setWebgl(ready)
              if (ready) setFallback2d(false)
            }}
          />
        </div>

        {webgl === null && (
          <div className="v2-benchLoading" role="status" aria-live="polite">
            正在加载三维实验台…
          </div>
        )}

        {webgl === false && !fallback2d && (
          <div className="webglGate v2-webglGate" role="alert">
            <section>
              <h1>3D 实验台无法渲染</h1>
              <p>当前浏览器不支持 WebGL 2 或硬件加速已关闭。你可以重新检测，或进入 2D 降级模式继续操作容器与实验。</p>
              <div className="v2-gateActions">
                <button
                  type="button"
                  className="v2-btn v2-primary"
                  data-v2-action="webgl-retry"
                  aria-label="重新检测 WebGL"
                  onClick={() => {
                    setWebgl(null)
                    setCanvasKey((k) => k + 1)
                  }}
                >
                  重新检测
                </button>
                <button
                  type="button"
                  className="v2-btn"
                  data-v2-action="webgl-fallback"
                  aria-label="进入 2D 降级模式"
                  onClick={() => {
                    setFallback2d(true)
                    setWebgl(false)
                  }}
                >
                  进入 2D 降级模式
                </button>
              </div>
            </section>
          </div>
        )}

        {fallback2d && (
          <div className="v2-fallbackBar" role="status">
            <span>2D 降级模式 · 3D 渲染不可用</span>
            <button
              type="button"
              className="v2-miniBtn"
              data-v2-action="webgl-retry"
              aria-label="重试 3D 渲染"
              onClick={() => {
                setFallback2d(false)
                setWebgl(null)
                setCanvasKey((k) => k + 1)
              }}
            >
              <RefreshCw size={13} aria-hidden="true" /> 重试 3D
            </button>
          </div>
        )}

        {/* DOM hit layer: one element per WorldVessel, aligned to vesselBox */}
        <div className={clsx('v2-hitLayer', fallbackActive && 'isFallback')} data-v2-hitlayer="true">
          {layoutWorld.vessels.map((v) => {
            const box = boxes.get(v.id)
            if (!box) return null
            const selected = selection.includes(v.id)
            const isHovered = hoverId === v.id
            const isDragging = dragPreview?.id === v.id
            const fxEntry = fx[v.id]
            const recentFx = fxEntry && Date.now() - fxEntry.at < 1400 ? fxEntry : undefined
            const amount = vesselLiquidVolume(v)
            const w = Math.max(22, box.width)
            const h = Math.max(22, box.height)
            return (
              <div
                key={v.id}
                className={clsx(
                  'v2-hit',
                  selected && 'isSelected',
                  isHovered && 'isHovered',
                  isDragging && 'isDragging',
                  fallbackActive && 'isFallback',
                  connectMode && 'isConnectable',
                )}
                data-v2-id={v.id}
                data-id={v.id}
                data-vessel-key={v.key}
                data-selected={selected ? 'true' : 'false'}
                role="button"
                tabIndex={0}
                aria-label={`${v.name} #${v.id}${selected ? '（已选中）' : ''}`}
                aria-pressed={selected}
                title={`${v.name} #${v.id} · 单击选中，Shift 多选，双击属性，右键删除`}
                style={{
                  left: `calc(50% + ${box.left.toFixed(1)}px)`,
                  top: `calc(50% + ${box.top.toFixed(1)}px)`,
                  width: w,
                  height: h,
                }}
                onPointerDown={(e) => onHitPointerDown(e, v)}
                onDoubleClick={(e) => onHitDoubleClick(e, v)}
                onContextMenu={(e) => onHitContextMenu(e, v)}
                onPointerEnter={() => setHoverId(v.id)}
                onPointerLeave={() => setHoverId((cur) => (cur === v.id ? 0 : cur))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    actions.select(toggleSelection(selection, v.id, isAdditivePointer(e)))
                  }
                }}
              >
                {fallbackActive && (
                  <span className="v2-hitCard" aria-hidden="true">
                    <b>{v.name}</b>
                    <em>
                      {formatMl(amount)} · {v.chem.temperatureC.toFixed(0)} °C
                    </em>
                    {v.sealed && <i>已密封</i>}
                    {v.heat?.active && <i>加热中</i>}
                  </span>
                )}
                {selected && !fallbackActive && (
                  <span className="v2-hitTag" aria-hidden="true">
                    {v.name}
                    {amount > 0.05 ? ` · ${formatMl(amount)}` : ''}
                  </span>
                )}
                {recentFx && <span className={clsx('v2-hitFx', `is-${recentFx.kind}`)} aria-hidden="true" />}
              </div>
            )
          })}
        </div>

        {/* port handles (connect mode / connect panel) */}
        {showPorts && (
          <div className="v2-portsLayer" data-v2-ports="true">
            {layoutWorld.vessels.map((v) => {
              const box = boxes.get(v.id)
              if (!box) return null
              const ports = vesselPortsFor(layoutWorld, v)
              if (!ports.length) return null
              const chips = portChipLayout(box, ports.map((p) => p.id))
              return chips.map((chip, i) => {
                const port = ports[i]
                const isSource = connectSource?.vesselId === v.id && connectSource.portId === chip.id
                const connected = port.connectedEdgeIds.length > 0 || world.graph.edges.some((e) => (e.from.vesselId === v.id && e.from.portId === chip.id) || (e.to.vesselId === v.id && e.to.portId === chip.id))
                return (
                  <button
                    key={`${v.id}-${chip.id}`}
                    type="button"
                    className={clsx('v2-portChip', isSource && 'isSource', connected && 'isConnected')}
                    style={{ left: `calc(50% + ${chip.x}px)`, top: `calc(50% + ${chip.y}px)` }}
                    data-v2-port={chip.id}
                    data-v2-port-vessel={v.id}
                    data-v2-port-id={chip.id}
                    aria-label={`${v.name} 端口：${portLabel(chip.id, port.kind)}${connected ? '（已连接）' : ''}`}
                    title={`${v.name} · ${portLabel(chip.id, port.kind)} · 点击选为起点，拖到另一容器自动连接`}
                    onPointerDown={(e) => onPortPointerDown(e, v, port)}
                  >
                    {portShortLabel(chip.id, port.kind)}
                  </button>
                )
              })
            })}
          </div>
        )}

        {previewLine && viewport && (
          <svg className="v2-linkPreview" width={viewport.width} height={viewport.height} aria-hidden="true">
            <line x1={previewLine.x1} y1={previewLine.y1} x2={previewLine.x2} y2={previewLine.y2} />
            <circle cx={previewLine.x2} cy={previewLine.y2} r={4} />
          </svg>
        )}

        {/* top HUD: selection summary + time/zoom controls */}
        <div className="v2-benchTop">
          <div className={clsx('v2-selPill', primary && 'hasSelection')} aria-live="polite">
            {primary && primaryState ? (
              <>
                <span className="v2-swatch" style={{ background: primaryState.color ?? '#cfe6f5' }} aria-hidden="true" />
                <b className="v2-selName">{primary.name}</b>
                <span className="v2-selMeta v2-selId">#{primary.id}</span>
                <span className="v2-selDivider" aria-hidden="true" />
                <span className="v2-selMeta">{formatVolume(primaryState.volumeMl)}</span>
                <span className="v2-selMeta">
                  <Thermometer size={12} aria-hidden="true" /> {primaryState.temperatureC.toFixed(0)} °C
                </span>
                {picked.length > 1 && <span className="v2-tag isCount">已选 {picked.length} 件</span>}
                {primaryState.heating && (
                  <span className="v2-tag isHeat">
                    <Flame size={11} aria-hidden="true" /> 加热中
                  </span>
                )}
                {primaryState.sealed && (
                  <span className="v2-tag">
                    <Lock size={11} aria-hidden="true" /> 已密封
                  </span>
                )}
                {act.probeActive && (
                  <span className="v2-tag isSensor">
                    <Gauge size={11} aria-hidden="true" /> {sensorLabel(act.probeActive)}
                  </span>
                )}
              </>
            ) : (
              <>
                <MousePointer2 size={14} aria-hidden="true" />
                <span>点击容器选中 · Shift 多选 · 空白拖动平移</span>
              </>
            )}
          </div>

          <div className="v2-topRight">
            <div className="v2-timeBar" role="group" aria-label="时间控制">
              <button
                type="button"
                className={clsx('v2-chipBtn', paused && 'isActive')}
                data-v2-action="toggle-pause"
                aria-label={paused ? '继续实验' : '暂停实验'}
                aria-pressed={paused}
                title={paused ? '继续实验' : '暂停实验'}
                onClick={() => actions.setUi({ paused: !paused })}
              >
                {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
              </button>
              {[1, 2, 4].map((speed) => (
                <button
                  key={speed}
                  type="button"
                  className={clsx('v2-chipBtn v2-speedBtn', Math.abs(world.timeScale - speed) < 0.01 && !paused && 'isActive')}
                  data-v2-action={`speed-${speed}`}
                  aria-label={`${speed} 倍速`}
                  aria-pressed={Math.abs(world.timeScale - speed) < 0.01 && !paused}
                  title={`${speed} 倍速`}
                  onClick={() => {
                    actions.dispatch({ type: 'set-time-scale', timeScale: speed })
                    if (paused) actions.setUi({ paused: false })
                  }}
                >
                  {speed}x
                </button>
              ))}
              <button
                type="button"
                className="v2-chipBtn"
                data-v2-action="fast-forward"
                aria-label="快进 10 秒"
                title="快进 10 秒（推进至反应平衡）"
                onClick={() => actions.dispatch({ type: 'fast-forward', maxSeconds: 10 })}
              >
                <FastForward size={15} aria-hidden="true" />
              </button>
            </div>
            <div className="v2-zoomBar" role="group" aria-label="视图缩放">
              <button
                type="button"
                className="v2-chipBtn"
                data-v2-action="zoom-out"
                aria-label="缩小视图"
                title="缩小"
                onClick={() => zoomBy(1 / 1.15)}
              >
                <ZoomOut size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="v2-chipBtn v2-zoomPct"
                data-v2-action="reset-zoom"
                aria-label="重置缩放比例为 100%"
                title="点击重置为 100%"
                onClick={() => actions.setUi({ view: { ...view, zoom: 1 } })}
              >
                {Math.round(view.zoom * 100)}%
              </button>
              <button
                type="button"
                className="v2-chipBtn"
                data-v2-action="zoom-in"
                aria-label="放大视图"
                title="放大"
                onClick={() => zoomBy(1.15)}
              >
                <ZoomIn size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="v2-chipBtn"
                data-v2-action="reset-view"
                aria-label="复位视图"
                title="复位视图（居中并恢复 100%）"
                onClick={() => actions.setUi({ view: defaultView() })}
              >
                <Maximize size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {latestLog && world.vessels.length > 0 && (
          <div key={latestLog.id} className={clsx('v2-logTicker', `is-${latestLog.severity}`)} role="status" aria-live="polite">
            <span className="v2-logTime">{formatClock(latestLog.atMs)}</span>
            <span className="v2-logText">{latestLog.text}</span>
          </div>
        )}

        {world.vessels.length === 0 && (
          <div className="v2-benchEmpty" data-v2-empty="true">
            <span className="v2-benchEmptyIcon" aria-hidden="true">
              <FlaskConical size={34} />
            </span>
            <b>空白实验台</b>
            <p>从左侧「器材与试剂」添加器材和试剂，或直接从这里开始：</p>
            <ol className="v2-benchEmptySteps">
              <li>点击器材放到台面，点选容器后按「加试剂」</li>
              <li>选中容器后用底部操作条加热、密封、称量或倾倒</li>
              <li>双击容器查看属性；拖拽调整位置，右键或 Delete 删除</li>
            </ol>
            <div className="v2-benchEmptyActions">
              <button
                type="button"
                className="v2-btn v2-primary"
                data-v2-action="empty-add-beaker"
                aria-label="添加烧杯"
                onClick={() => addApparatus('beaker')}
              >
                <Plus size={15} aria-hidden="true" /> 添加烧杯
              </button>
              <button
                type="button"
                className="v2-btn"
                data-v2-action="empty-add-flask"
                aria-label="添加锥形瓶"
                onClick={() => addApparatus('flask')}
              >
                添加锥形瓶
              </button>
              <button
                type="button"
                className="v2-btn"
                data-v2-action="empty-add-tube"
                aria-label="添加试管"
                onClick={() => addApparatus('tube')}
              >
                添加试管
              </button>
            </div>
          </div>
        )}

        {/* bottom: contextual panels + action dock */}
        <div className="v2-bottom">
          {panel === 'quickAdd' && (
            <section className="v2-panel v2-panelWide" role="dialog" aria-label="快速添加器材">
              <header className="v2-panelHead">
                <b>快速添加器材</b>
                <button type="button" className="v2-panelClose" data-v2-action="close-panel" aria-label="关闭快速添加面板" onClick={closePanel}>
                  <X size={15} aria-hidden="true" />
                </button>
              </header>
              <div className="v2-quickGrid">
                {quickApparatusList().map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="v2-quickItem"
                    data-v2-action={`quick-add-${item.key}`}
                    aria-label={`添加${item.name}`}
                    title={`添加${item.name}`}
                    onClick={() => {
                      addApparatus(item.key)
                      setPanel(null)
                    }}
                  >
                    <FlaskConical size={15} aria-hidden="true" />
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {panel === 'indicator' && (
            <section className="v2-panel" role="dialog" aria-label="添加指示剂">
              <header className="v2-panelHead">
                <b>添加指示剂{primary ? ` · ${primary.name}` : ''}</b>
                <button type="button" className="v2-panelClose" data-v2-action="close-panel" aria-label="关闭指示剂面板" onClick={closePanel}>
                  <X size={15} aria-hidden="true" />
                </button>
              </header>
              <div className="v2-optionList">
                {INDICATOR_OPTIONS.map((ind) => (
                  <button
                    key={ind.id}
                    type="button"
                    className="v2-optionItem"
                    data-v2-action={`indicator-${ind.id}`}
                    aria-label={`加入${ind.name}`}
                    disabled={!primary}
                    onClick={() => {
                      if (!primary) return
                      actions.dispatch({ type: 'add-indicator', vesselId: primary.id, indicator: ind.id, mmol: 1 })
                      setPanel(null)
                    }}
                  >
                    <span className="v2-dot" style={{ background: ind.color }} aria-hidden="true" />
                    <span>{ind.name}</span>
                    {primary && primary.chem.indicators[ind.id] > 0 && <em>已加入</em>}
                  </button>
                ))}
              </div>
            </section>
          )}

          {panel === 'sensor' && (
            <section className="v2-panel" role="dialog" aria-label="传感器">
              <header className="v2-panelHead">
                <b>传感器{primary ? ` · ${primary.name}` : ''}</b>
                <button type="button" className="v2-panelClose" data-v2-action="close-panel" aria-label="关闭传感器面板" onClick={closePanel}>
                  <X size={15} aria-hidden="true" />
                </button>
              </header>
              <p className="v2-panelHint">同一容器一次接入一支探头；再次点击可移除。数据会记录到「传感器」面板与实验报告中。</p>
              <div className="v2-optionList">
                {SENSOR_OPTIONS.map((sensor) => {
                  const active = primary?.probe?.active === true && primary.probe.kind === sensor.id
                  return (
                    <button
                      key={sensor.id}
                      type="button"
                      className={clsx('v2-optionItem', active && 'isActive')}
                      data-v2-action={`sensor-${sensor.id}`}
                      aria-label={active ? `移除${sensor.name}传感器` : `接入${sensor.name}传感器`}
                      aria-pressed={active}
                      disabled={!primary}
                      onClick={() => {
                        if (!primary) return
                        actions.dispatch({ type: 'set-sensor', vesselId: primary.id, kind: sensor.id, active: !active })
                      }}
                    >
                      <span className="v2-dot isSensorDot" aria-hidden="true" />
                      <span>{sensor.name}</span>
                      {active && <em>已接入</em>}
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {panel === 'connect' && (
            <section className="v2-panel v2-panelWide" role="dialog" aria-label="连接与断开">
              <header className="v2-panelHead">
                <b>连接与断开</b>
                <button type="button" className="v2-panelClose" data-v2-action="close-panel" aria-label="关闭连接面板" onClick={closePanel}>
                  <X size={15} aria-hidden="true" />
                </button>
              </header>
              <p className="v2-panelHint">
                点击容器顶部的端口按钮选起点，再点另一容器的端口完成连接；也可把端口拖到目标容器上自动吸附。示例：锥形瓶 + 集气瓶 → 自动连接所选，即可收集气体；漏斗 + 烧杯 → 装配固定。
              </p>
              <div className="v2-connectTools">
                <label className="v2-field">
                  <span>连接类型</span>
                  <select
                    aria-label="连接类型"
                    value={connectKind}
                    onChange={(e) => setConnectKind(e.target.value as ConnectKindChoice)}
                  >
                    <option value="auto">自动判断</option>
                    {EDGE_KIND_OPTIONS.map((k) => (
                      <option key={k} value={k}>
                        {edgeKindLabel(k)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="v2-miniBtn"
                  data-v2-action="auto-connect"
                  aria-label="自动连接所选两件器材"
                  title="按住 Shift 选中两件器材后自动匹配端口"
                  disabled={picked.length < 2}
                  onClick={runAutoConnect}
                >
                  <Link2 size={14} aria-hidden="true" /> 自动连接所选
                </button>
                <button
                  type="button"
                  className={clsx('v2-miniBtn', !connectMode && 'isMuted')}
                  data-v2-action="toggle-connect-mode"
                  aria-label={connectMode ? '隐藏端口' : '显示端口'}
                  aria-pressed={connectMode}
                  onClick={() => {
                    setConnectMode((on) => !on)
                    setConnectSource(null)
                  }}
                >
                  <Cable size={14} aria-hidden="true" /> {connectMode ? '隐藏端口' : '显示端口'}
                </button>
                {connectSource && (
                  <button
                    type="button"
                    className="v2-miniBtn isDanger"
                    data-v2-action="cancel-connect"
                    aria-label="取消当前连接起点"
                    onClick={() => setConnectSource(null)}
                  >
                    <X size={14} aria-hidden="true" /> 取消起点
                  </button>
                )}
              </div>
              {connectSource && (
                <p className="v2-sourceHint">
                  起点：
                  {(() => {
                    const sv = world.vessels.find((v) => v.id === connectSource.vesselId)
                    return `${sv?.name ?? `#${connectSource.vesselId}`} · ${portLabel(connectSource.portId)}`
                  })()}
                  {' '}→ 请点击或拖动到另一容器的端口
                </p>
              )}
              <div className="v2-edgeList">
                {totalEdges === 0 ? (
                  <p className="v2-emptyLine">暂无连接。</p>
                ) : (
                  world.graph.edges.map((edge) => (
                    <div key={edge.id} className="v2-edgeRow">
                      <span className={clsx('v2-edgeKind', `is-${edge.kind}`)}>{edgeKindLabel(edge.kind)}</span>
                      <span className="v2-edgeText">{edgeLabel(world, edge)}</span>
                      <button
                        type="button"
                        className="v2-miniBtn isDanger"
                        data-v2-action="disconnect-edge"
                        data-edge-id={edge.id}
                        aria-label={`断开 ${edgeLabel(world, edge)}`}
                        onClick={() => {
                          if (actions.disconnect(edge.id)) actions.toast('已断开连接', 'info')
                        }}
                      >
                        <Unlink size={13} aria-hidden="true" /> 断开
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {panel === 'drain' && primary && (
            <section className="v2-panel" role="dialog" aria-label="分相放液">
              <header className="v2-panelHead">
                <b>分相放液 · {primary.name}</b>
                <button type="button" className="v2-panelClose" data-v2-action="close-panel" aria-label="关闭分相放液面板" onClick={closePanel}>
                  <X size={15} aria-hidden="true" />
                </button>
              </header>
              <p className="v2-panelHint">
                有机相 {(primary.chem.organic?.volumeMl ?? 0).toFixed(2)} mL（上层） · 水相 {(primary.chem.aqueous?.volumeMl ?? 0).toFixed(2)} mL（下层）
              </p>
              <div className="v2-formRow">
                <label className="v2-field">
                  <span>放出相</span>
                  <select aria-label="要放出的相" value={drainPhase} onChange={(e) => setDrainPhase(e.target.value as 'organic' | 'aqueous')}>
                    <option value="organic">有机相（上层）</option>
                    <option value="aqueous">水相（下层）</option>
                  </select>
                </label>
                <label className="v2-field">
                  <span>接收容器</span>
                  <select aria-label="放液接收容器" value={drainTargetId} onChange={(e) => setDrainTargetId(Number(e.target.value))}>
                    <option value={0}>不指定（排空）</option>
                    {world.vessels
                      .filter((v) => v.id !== primary.id)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} #{v.id}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="v2-field">
                  <span>体积 / mL</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    placeholder="全部"
                    aria-label="放出体积（毫升）"
                    value={drainVolume}
                    onChange={(e) => setDrainVolume(e.target.value)}
                  />
                </label>
              </div>
              <div className="v2-panelActions">
                <button type="button" className="v2-btn v2-primary" data-v2-action="drain-confirm" aria-label="确认分相放液" onClick={runDrain}>
                  放液
                </button>
                <button type="button" className="v2-btn" data-v2-action="drain-cancel" aria-label="取消分相放液" onClick={closePanel}>
                  取消
                </button>
              </div>
            </section>
          )}

          {panel === 'reset' && (
            <section className="v2-panel" role="dialog" aria-label="重置实验台">
              <header className="v2-panelHead">
                <b>重置实验台</b>
                <button type="button" className="v2-panelClose" data-v2-action="close-panel" aria-label="关闭重置确认" onClick={closePanel}>
                  <X size={15} aria-hidden="true" />
                </button>
              </header>
              <p className="v2-panelHint">将清空全部器材、试剂与日志，且无法撤销。</p>
              <div className="v2-panelActions">
                <button
                  type="button"
                  className="v2-btn v2-danger"
                  data-v2-action="confirm-reset"
                  aria-label="确认重置实验台"
                  onClick={() => {
                    actions.reset()
                    setPanel(null)
                    setConnectSource(null)
                    setConnectMode(false)
                  }}
                >
                  确认重置
                </button>
                <button type="button" className="v2-btn" data-v2-action="reset-cancel" aria-label="取消重置" onClick={closePanel}>
                  取消
                </button>
              </div>
            </section>
          )}

          <div className="v2-dock" role="toolbar" aria-label="台面操作">
            <div className="v2-dockRow">
              <DockButton action="add-species" label="加试剂" icon={<Sparkles size={17} />} disabled={!primary} title="向所选容器加入试剂" onClick={openAddSpecies} />
              <DockButton action="open-pour" label="倾倒" icon={<Droplets size={17} />} disabled={!primary} title="倾倒/转移液体或定量移取" onClick={openTransfer} />
              <DockButton action="quick-add" label="加器材" icon={<Plus size={17} />} active={panel === 'quickAdd'} title="快速添加常用器材" onClick={() => togglePanel('quickAdd')} />
              <span className="v2-dockSep" aria-hidden="true" />
              <DockButton
                action="toggle-heat"
                label={act.heating ? '停热' : '加热'}
                ariaLabel={act.heating ? '停止加热' : '加热所选容器'}
                icon={<Flame size={17} />}
                active={act.heating}
                disabled={!act.canHeat}
                title={!primary ? '请先选中一个可加热容器' : act.canHeat ? (act.heating ? '停止加热' : '加热（无热源时自动启用内置电热板）') : '该器材不可加热'}
                onClick={toggleHeat}
              />
              <DockButton
                action="seal-vessel"
                label={act.sealed ? '开盖' : '密封'}
                ariaLabel={act.sealed ? '打开容器盖' : '密封所选容器'}
                icon={act.sealed ? <LockOpen size={17} /> : <Lock size={17} />}
                active={act.sealed}
                disabled={!act.canSeal}
                title={!primary ? '请先选中一个容器' : act.sealed ? '打开容器盖' : '盖紧容器（收集气体前可防止泄漏）'}
                onClick={toggleSeal}
              />
              <DockButton action="clear-vessel" label="清空" icon={<Eraser size={17} />} disabled={!act.canClear} title="清空所选容器中的试剂" onClick={clearTarget} />
              <span className="v2-dockSep" aria-hidden="true" />
              <DockButton
                action="weigh"
                label="称量"
                icon={<Scale size={17} />}
                disabled={!act.canWeigh}
                title="称量所选容器（净质量）"
                onClick={() => {
                  if (!primary) return toastNoTarget()
                  actions.dispatch({ type: 'weigh', vesselId: primary.id })
                }}
              />
              <DockButton
                action="tare"
                label="去皮"
                icon={<Scale size={15} />}
                disabled={!act.canTare}
                title="将当前毛重设为皮重"
                onClick={() => {
                  if (!primary) return toastNoTarget()
                  actions.dispatch({ type: 'tare', vesselId: primary.id })
                }}
              />
              <span className="v2-dockSep" aria-hidden="true" />
              <DockButton action="indicator" label="指示剂" icon={<Droplets size={17} />} active={panel === 'indicator'} disabled={!act.canAddIndicator} title="添加酸碱指示剂" onClick={() => togglePanel('indicator')} />
              <DockButton action="sensor" label="传感器" icon={<Gauge size={17} />} active={panel === 'sensor' || !!act.probeActive} disabled={!act.canSetSensor} title="接入或移除传感器" onClick={() => togglePanel('sensor')} />
              <DockButton
                action="connect"
                label="连接"
                icon={<Cable size={17} />}
                active={connectMode || panel === 'connect'}
                disabled={!act.canConnect}
                title={act.canConnect ? '连接或断开器材端口' : '至少需要两件器材才能连接'}
                onClick={toggleConnectPanel}
              />
            </div>

            <div className="v2-dockRow v2-dockRowSecondary">
              <DockButton
                action="shake-separatory"
                label="振荡分液"
                icon={<RefreshCw size={16} />}
                disabled={!act.canShake}
                title={act.canShake ? '振荡分液漏斗促进萃取分层' : '请选中分液漏斗'}
                onClick={() => {
                  if (!primary) return toastNoTarget()
                  actions.dispatch({ type: 'shake-separatory', vesselId: primary.id })
                }}
              />
              <DockButton
                action="drain-phase"
                label="分相放液"
                icon={<Filter size={16} />}
                active={panel === 'drain'}
                disabled={!act.canDrain}
                title={act.canDrain ? '选择相与接收容器后放液' : '所选容器中没有可放出的液体'}
                onClick={openDrain}
              />
              <DockButton
                action="filter"
                label="过滤"
                icon={<Filter size={16} />}
                disabled={!act.canFilter}
                title={act.canFilter ? '过滤：先选混合物，再 Shift 选接收容器' : '请选中混合物，再按住 Shift 选中接收容器'}
                onClick={runFilter}
              />
              <DockButton
                action="distill"
                label="蒸馏"
                icon={<FlaskConical size={16} />}
                disabled={!act.canDistill}
                title={act.canDistill ? '蒸馏：先选蒸馏烧瓶，再 Shift 选接收瓶（需加热与完整装置）' : '请选中蒸馏烧瓶，再按住 Shift 选中接收瓶'}
                onClick={runDistill}
              />
              <span className="v2-dockSep" aria-hidden="true" />
              <DockButton
                action="flame-test"
                label="焰色"
                icon={<Flame size={16} />}
                disabled={!act.canFlameTest}
                title="焰色反应（需要含金属元素的样品）"
                onClick={() => {
                  if (!primary) return toastNoTarget()
                  actions.dispatch({ type: 'flame-test', vesselId: primary.id })
                }}
              />
              <DockButton
                action="splint-test"
                label="木条"
                icon={<Wind size={16} />}
                disabled={!act.canSplintTest}
                title="带火星木条检验氧气/可燃气体"
                onClick={() => {
                  if (!primary) return toastNoTarget()
                  actions.dispatch({ type: 'splint-test', vesselId: primary.id })
                }}
              />
              <DockButton
                action="ignite"
                label="点燃"
                icon={<Flame size={16} />}
                disabled={!act.canIgnite}
                title="点燃容器中的可燃物"
                onClick={() => {
                  if (!primary) return toastNoTarget()
                  actions.dispatch({ type: 'ignite', vesselId: primary.id })
                }}
              />
              {act.canFillToMark && (
                <DockButton
                  action="fill-to-mark"
                  label="定容"
                  icon={<Plus size={16} />}
                  title="在容量瓶中加水定容至刻度线"
                  onClick={() => {
                    if (!primary) return
                    actions.dispatch({ type: 'fill-to-mark', vesselId: primary.id })
                  }}
                />
              )}
              {act.canGrind && (
                <DockButton
                  action="grind"
                  label="研磨"
                  icon={<RefreshCw size={16} />}
                  title="研磨研钵中的固体"
                  onClick={() => {
                    if (!primary) return
                    actions.dispatch({ type: 'grind', vesselId: primary.id, strokes: 3 })
                  }}
                />
              )}
              {act.canPrepareFilter && (
                <DockButton
                  action="prepare-filter"
                  label="润湿滤纸"
                  icon={<Filter size={16} />}
                  title="折叠、润湿滤纸并贴壁（需漏斗上有滤纸、下方有接收容器、台面有玻璃棒）"
                  onClick={() => {
                    if (!primary) return
                    actions.dispatch({ type: 'prepare-filter', vesselId: primary.id })
                  }}
                />
              )}
              <span className="v2-dockSep" aria-hidden="true" />
              <DockButton action="undo" label="撤销" icon={<Undo2 size={16} />} compact disabled={!past.length} title="撤销上一步 (Ctrl+Z)" onClick={() => actions.undo()} />
              <DockButton action="redo" label="重做" icon={<Redo2 size={16} />} compact disabled={!future.length} title="重做 (Ctrl+Shift+Z)" onClick={() => actions.redo()} />
              <DockButton action="save" label="保存" icon={<Save size={16} />} compact title="保存实验 (Ctrl+S)" onClick={save} />
              <DockButton action="reset" label="重置" icon={<RotateCcw size={16} />} compact active={panel === 'reset'} title="重置实验台" onClick={() => togglePanel('reset')} />
            </div>
          </div>
        </div>
      </div>

      <AddSpeciesDialog
        open={addDialog.open}
        initialVesselId={addDialog.vesselId}
        onClose={() => setAddDialog({ open: false })}
      />
      <TransferDialog
        open={transferDialog.open}
        fromId={transferDialog.fromId}
        toId={transferDialog.toId}
        onClose={() => setTransferDialog({ open: false })}
      />
    </div>
  )
}

export default Bench
