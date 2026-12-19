import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import clsx from 'clsx'
import {
  Box,
  Cable,
  Copy,
  Droplets,
  Eraser,
  Eye,
  FastForward,
  Filter,
  Flame,
  FlaskConical,
  Gauge,
  Glasses,
  Link2,
  Lock,
  LockOpen,
  Maximize,
  Microscope,
  MousePointer2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Thermometer,
  Trash2,
  Unlink,
  Wind,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { computePH, indicatorColorName, isHeatSourceKey, type ApparatusPort, type StopcockState, type WorldVessel } from '../../core-sim'
import { Bench3D } from '../../renderer-3d/Bench3D'
import type { BenchSceneHandle } from '../../renderer-3d/benchScene'
import type { OrbitState } from '../../renderer-3d/sceneManager'
import { actions, useV2 } from '../state/store'
import { buildBenchPoses } from '../state/poses'
import { formatVolume, phaseOrderOf, vesselBox, vesselState } from '../state/selectors'
import { AddSpeciesDialog, TransferDialog } from '../panels/dialogs'
import type { V2ShelfDrag } from '../contracts'
import {
  BENCH_X_MAX,
  BENCH_X_MIN,
  BENCH_Y_MAX,
  BENCH_Y_MIN,
  EDGE_KIND_OPTIONS,
  STOPCOCK_OPTIONS,
  ZOOM_MAX,
  ZOOM_MIN,
  autoConnectVessels,
  benchActionState,
  benchBaseScale,
  clamp,
  computeSnapTarget,
  defaultView,
  dragVesselPosition,
  edgeKindLabel,
  edgeLabel,
  effectiveView,
  findPourTarget,
  findToolTarget,
  formatClock,
  formatMl,
  isAdditivePointer,
  isContainerKey,
  isEditableTarget,
  isOpenableKey,
  isToolKey,
  panViewByPixels,
  portChipLayout,
  portLabel,
  portShortLabel,
  previewMoveWorld,
  selectedVessels,
  sensorLabel,
  suggestConnection,
  toggleSelection,
  vesselHasLiquid,
  vesselHasSolids,
  vesselLiquidVolume,
  vesselPortsFor,
  vesselTotalSolidMmol,
  worldFromClientPoint,
  zoomViewAt,
  type BenchView,
  type EdgeKind,
  type PourTarget,
  type PortRef,
  type SnapTarget,
  type ToolTarget,
} from './model'
import './bench.css'

type PanelName = 'connect' | 'drain' | 'reset' | null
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

interface PourHandleState {
  fromId: number
  toId: number
  isSolid: boolean
  maxAmount: number
  amount: number
  autoCommit: boolean
}

interface ContextMenuState {
  vesselId: number
  x: number
  y: number
}

interface RenameState {
  vesselId: number
  name: string
  label: string
}

interface ScreenRect {
  centerX: number
  bottomY: number
  topY: number
  width: number
  height: number
}

const DEFAULT_ORBIT: OrbitState = { yaw: 0, pitch: 0.08, zoom: 1 }

function playFoley(action: 'place' | 'snap' | 'pour' | 'stir' | 'ignite' | 'drop') {
  const s = useV2.getState()
  if (!s.sound) return
  void import('../state/audio')
    .then((mod) => mod.triggerFoley(action, undefined, undefined, s.sound))
    .catch(() => {})
}

export function Bench() {
  const world = useV2((s) => s.world)
  const selection = useV2((s) => s.selection)
  const view = useV2((s) => s.view)
  const fx = useV2((s) => s.fx)
  const fxMap = useV2((s) => s.fxMap)
  const equations = useV2((s) => s.equations)
  const shatterMap = useV2((s) => s.shatterMap)
  const stirMap = useV2((s) => s.stirMap)
  const shelfDrag = useV2((s) => s.shelfDrag)
  const logs = useV2((s) => s.logs)
  const paused = useV2((s) => s.paused)
  const reducedMotion = useV2((s) => s.reducedMotion)
  const theme = useV2((s) => s.theme)
  const background = useV2((s) => s.background)
  const cameraMode = useV2((s) => s.cameraMode)
  const cobaltGlass = useV2((s) => s.cobaltGlass)
  const observationMode = useV2((s) => s.observationMode)
  const showEquations = useV2((s) => s.showEquations)

  const stageRef = useRef<HTMLDivElement>(null)
  const miniToolbarRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<BenchSceneHandle | null>(null)
  const dragRef = useRef<DragInfo | null>(null)
  const panRef = useRef<PanInfo | null>(null)
  const connMovedRef = useRef(false)
  const orbitRef = useRef<OrbitState>(DEFAULT_ORBIT)

  const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null)
  const [webgl, setWebgl] = useState<boolean | null>(null)
  const [canvasKey, setCanvasKey] = useState(0)
  const [fallback2d, setFallback2d] = useState(false)
  const [panel, setPanel] = useState<PanelName>(null)
  const [hoverId, setHoverId] = useState(0)
  const [multiSelectMode, setMultiSelectMode] = useState(false)
  const [orbitTick, setOrbitTick] = useState(0)
  const [isOrbited, setIsOrbited] = useState(false)

  const [dragPreview, setDragPreview] = useState<{ id: number; x: number; y: number; angle?: number } | null>(null)
  const [activePourTarget, setActivePourTarget] = useState<PourTarget | null>(null)
  const [activeSnapTarget, setActiveSnapTarget] = useState<SnapTarget | null>(null)
  const [activeToolTarget, setActiveToolTarget] = useState<ToolTarget | null>(null)
  const [pourHandle, setPourHandle] = useState<PourHandleState | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [renameModal, setRenameModal] = useState<RenameState | null>(null)

  const [connectMode, setConnectMode] = useState(false)
  const [connectSource, setConnectSource] = useState<PortRef | null>(null)
  const [connectKind, setConnectKind] = useState<ConnectKindChoice>('auto')
  const [connDrag, setConnDrag] = useState<ConnDrag | null>(null)
  const [cursor, setCursor] = useState({ x: 0, y: 0 })

  const [addDialog, setAddDialog] = useState<{ open: boolean; vesselId?: number; speciesId?: string }>({ open: false })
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
      if (width > 0 && height > 0) {
        setViewport((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }))
      }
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
    () => (dragPreview ? previewMoveWorld(world, dragPreview.id, dragPreview.x, dragPreview.y, dragPreview.angle) : world),
    [world, dragPreview],
  )
  const posed = useMemo(
    () =>
      buildBenchPoses(layoutWorld, selection, fxMap, {
        view: effView,
        reducedMotion,
        cobaltGlass,
        fxMap,
        shatterMap,
        stirMap,
      }),
    [layoutWorld, selection, fxMap, effView, reducedMotion, cobaltGlass, shatterMap, stirMap],
  )
  const boxes = useMemo(() => {
    const map = new Map<number, ReturnType<typeof vesselBox>>()
    for (const v of layoutWorld.vessels) map.set(v.id, vesselBox(v, effView))
    return map
  }, [layoutWorld, effView])

  // Compute screen coordinates (top-left relative) synced with 3D camera orbit when orbited.
  const screenRects = useMemo(() => {
    const map = new Map<number, ScreenRect>()
    const halfW = (viewport?.width ?? 0) / 2
    const halfH = (viewport?.height ?? 0) / 2
    const handle = sceneRef.current
    const useProj = isOrbited && !!handle && webgl === true && !fallback2d
    for (const v of layoutWorld.vessels) {
      const box = boxes.get(v.id)
      if (!box) continue
      if (useProj && handle) {
        const bPt = handle.projectToScreen(box.left, -box.top, 0)
        const tPt = handle.projectToScreen(box.left, -box.top + box.height, 0)
        const lPt = handle.projectToScreen(box.left - box.width * 0.5, -box.top + box.height * 0.5, 0)
        const rPt = handle.projectToScreen(box.left + box.width * 0.5, -box.top + box.height * 0.5, 0)
        if (bPt && tPt) {
          const projH = Math.max(22, Math.abs(bPt.y - tPt.y))
          const projW = lPt && rPt ? Math.max(22, Math.abs(rPt.x - lPt.x)) : Math.max(22, box.width)
          map.set(v.id, {
            centerX: bPt.x,
            bottomY: bPt.y,
            topY: tPt.y,
            width: projW,
            height: projH,
          })
          continue
        }
      }
      map.set(v.id, {
        centerX: halfW + box.left,
        bottomY: halfH + box.top,
        topY: halfH + box.top - box.height,
        width: Math.max(22, box.width),
        height: Math.max(22, box.height),
      })
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutWorld, boxes, viewport, isOrbited, orbitTick, webgl, fallback2d])

  const latestLog = logs[0]
  const fallbackActive = webgl === false || fallback2d
  const showPorts = connectMode || panel === 'connect' || !!connectSource

  const effectiveBg = theme === 'dark' ? '深色' : background
  const settings = useMemo(
    () => ({ background: effectiveBg, scale: effView.zoom, x: view.x, y: view.y, zoom: view.zoom }),
    [effectiveBg, effView.zoom, view.x, view.y, view.zoom],
  )

  const reset3DView = useCallback(() => {
    actions.setUi({ view: defaultView() })
    sceneRef.current?.resetView()
    orbitRef.current = DEFAULT_ORBIT
    setIsOrbited(false)
    setOrbitTick((t) => t + 1)
  }, [])

  // Listen to global 'v2-reset-view' (from App.tsx `R` shortcut)
  useEffect(() => {
    const onReset = () => reset3DView()
    window.addEventListener('v2-reset-view', onReset)
    return () => window.removeEventListener('v2-reset-view', onReset)
  }, [reset3DView])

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

  const autoConnectPair = useCallback((aId: number, bId: number, preferredKind: ConnectKindChoice = 'auto') => {
    const cur = useV2.getState().world
    const first = autoConnectVessels(cur, aId, bId, preferredKind)
    const res = first.edge ? first : autoConnectVessels(cur, bId, aId, preferredKind)
    if (res.edge) {
      actions.connect(res.edge)
      return true
    }
    return false
  }, [])

  // ---- NB Shelf Drop Listener ('v2-shelf-drop') ----
  useEffect(() => {
    const onShelfDrop = (ev: Event) => {
      const detail = (ev as CustomEvent<V2ShelfDrag>).detail
      if (!detail || !stageRef.current) return
      const rect = stageRef.current.getBoundingClientRect()
      if (
        detail.clientX < rect.left ||
        detail.clientX > rect.right ||
        detail.clientY < rect.top ||
        detail.clientY > rect.bottom
      ) {
        return
      }
      const st = useV2.getState()
      const { x: wx, y: wy } = worldFromClientPoint(detail.clientX, detail.clientY, rect, effView)

      if (detail.kind === 'apparatus') {
        const snap = computeSnapTarget(st.world, { id: -1, key: detail.key }, wx, wy)
        const px = snap ? snap.x : wx
        const py = snap ? snap.y : wy
        const newId = actions.addVessel(detail.key, px, py)
        if (newId !== null && snap) {
          const connected = autoConnectPair(newId, snap.targetId, snap.edgeKind)
          if (!connected && snap.edgeKind === 'liquid-drop') {
            autoConnectPair(newId, snap.targetId, 'mount')
          }
          playFoley('snap')
          actions.toast(`已放置并吸附至 ${snap.targetName}`, 'success')
        }
        return
      }

      if (detail.kind === 'reagent') {
        const hitEl = document.elementFromPoint(detail.clientX, detail.clientY)?.closest<HTMLElement>('[data-v2-id]')
        const hitId = hitEl ? Number(hitEl.dataset.v2Id) : 0
        if (hitId && st.world.vessels.some((v) => v.id === hitId)) {
          actions.select([hitId])
          setAddDialog({ open: true, vesselId: hitId, speciesId: detail.key })
          return
        }
        const newId = actions.spawnReagentBottle(detail.key, wx, wy)
        if (newId !== null) {
          actions.toast(`已在台面放置「${detail.label}」试剂瓶`, 'success')
        }
      }
    }
    window.addEventListener('v2-shelf-drop', onShelfDrop)
    return () => window.removeEventListener('v2-shelf-drop', onShelfDrop)
  }, [effView, autoConnectPair])

  // Close context menu on outside click / scroll
  useEffect(() => {
    if (!contextMenu) return
    const close = () => setContextMenu(null)
    window.addEventListener('pointerdown', close, true)
    return () => window.removeEventListener('pointerdown', close, true)
  }, [contextMenu])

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
        setPourHandle(null)
        setContextMenu(null)
        setRenameModal(null)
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
            x: clamp(v.x + dx, BENCH_X_MIN, BENCH_X_MAX),
            y: clamp(v.y + dy, BENCH_Y_MIN, BENCH_Y_MAX),
          })
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---- wheel zoom ----
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const target = e.target as Element | null
      if (
        target?.closest(
          '.v2-panel, .v2-bottomBar, .v2-benchTop, .v2-benchEmpty, .v2-webglGate, .v2-pourHandle, .v2-contextMenu, .v2-miniToolbar, .v2-modal-backdrop',
        )
      ) {
        return
      }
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

  // ---- direct lab tool interaction executor ----
  const executeToolOnVessel = useCallback(
    (tool: WorldVessel, target: WorldVessel) => {
      const k = tool.key
      if (k === 'matchstick') {
        if (isHeatSourceKey(target.key)) {
          const ok = actions.toggleHeat(target.id, true)
          if (ok) {
            playFoley('ignite')
            actions.toast(`已点燃 ${target.name}`, 'success')
          }
          return
        }
        actions.ignite(target.id)
        return
      }
      if (k === 'match' || k === 'splint') {
        if (isHeatSourceKey(target.key)) {
          actions.toggleHeat(target.id, true)
          playFoley('ignite')
          actions.toast(`已点燃 ${target.name}`, 'success')
          return
        }
        actions.splintTest(target.id)
        return
      }
      if (k === 'rod') {
        actions.stir(target.id, 1.5)
        playFoley('stir')
        actions.toast(`已搅拌 ${target.name}`, 'info')
        return
      }
      if (k === 'flame') {
        actions.flameTest(target.id)
        return
      }
      if (k === 'thermo') {
        actions.setSensor(target.id, 'temperature', true)
        autoConnectPair(tool.id, target.id, 'mount')
        actions.toast(`已连接温度传感器至 ${target.name}`, 'success')
        return
      }
      if (k === 'meter') {
        actions.setSensor(target.id, 'ph', true)
        autoConnectPair(tool.id, target.id, 'mount')
        actions.toast(`已接入 pH 计至 ${target.name}`, 'success')
        return
      }
      if (k === 'ph' || k === 'litmus') {
        const ind = k === 'ph' ? 'universal' : 'litmus'
        const ph = computePH(target)
        actions.addIndicator(target.id, ind, 1)
        if (ph !== null && Number.isFinite(ph)) {
          const colorText = indicatorColorName(ind, ph)
          actions.toast(
            `${k === 'ph' ? 'pH 试纸' : '石蕊试纸'}：pH ≈ ${ph.toFixed(1)}（${colorText}）`,
            'info',
          )
        } else {
          actions.toast(`已用${k === 'ph' ? 'pH 试纸' : '石蕊试纸'}检测 ${target.name}`, 'info')
        }
        return
      }
      if (k === 'dropper') {
        const toolVol = vesselLiquidVolume(tool)
        const tgtVol = vesselLiquidVolume(target)
        if (toolVol <= 0.01 && tgtVol > 0.05) {
          actions.pour(target.id, tool.id, Math.min(2, tgtVol), 'transfer')
          playFoley('drop')
          actions.toast(`已吸取 ${Math.min(2, tgtVol).toFixed(1)} mL 液体`, 'info')
        } else if (toolVol > 0.01) {
          actions.drip(tool.id, target.id, 1, false)
          playFoley('drop')
        } else {
          actions.toast(`${target.name} 中没有可吸取的液体`, 'info')
        }
        return
      }
      if (k === 'brush') {
        actions.clearVessel(target.id)
        actions.toast(`已清洗 ${target.name}`, 'success')
      }
    },
    [autoConnectPair],
  )

  // ---- stage pointer handlers ----
  const onStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const target = e.target as Element
    if (
      target.closest(
        '[data-v2-id], .v2-portsLayer, .v2-bottomBar, .v2-benchTop, .v2-panel, .v2-benchEmpty, .v2-webglGate, .v2-miniToolbar, .v2-pourHandle, .v2-contextMenu, .v2-modal-backdrop',
      )
    ) {
      return
    }
    setContextMenu(null)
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
      const dragged = world.vessels.find((v) => v.id === d.id)

      if (dragged) {
        // Priority 1: Direct Lab Tool drop onto compatible vessel
        if (isToolKey(dragged.key)) {
          const toolTgt = findToolTarget(world, dragged, pos.x, pos.y)
          setActiveToolTarget(toolTgt)
          setActivePourTarget(null)
          setActiveSnapTarget(null)
          setDragPreview({ id: d.id, x: pos.x, y: pos.y })
          return
        }
        // Priority 2: NB Drag-to-Pour over another open container
        const pourTgt = findPourTarget(world, dragged, pos.x, pos.y)
        if (pourTgt) {
          setActivePourTarget(pourTgt)
          setActiveSnapTarget(null)
          setActiveToolTarget(null)
          setDragPreview({ id: d.id, x: pos.x, y: pos.y, angle: pourTgt.tiltDeg })
          return
        }
        // Priority 3: NB Magnetic Spatial Snapping
        const snapTgt = computeSnapTarget(world, dragged, pos.x, pos.y)
        if (snapTgt) {
          setActiveSnapTarget(snapTgt)
          setActivePourTarget(null)
          setActiveToolTarget(null)
          setDragPreview({ id: d.id, x: snapTgt.x, y: snapTgt.y })
          return
        }
      }

      setActivePourTarget(null)
      setActiveSnapTarget(null)
      setActiveToolTarget(null)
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
      const dragged = world.vessels.find((v) => v.id === d.id)
      const curTool = activeToolTarget
      const curPour = activePourTarget
      const curSnap = activeSnapTarget

      setDragPreview(null)
      setActiveToolTarget(null)
      setActivePourTarget(null)
      setActiveSnapTarget(null)

      if (!d.moved) {
        // Clicking cobaltGlass toggles the spectral filter immediately!
        if (dragged?.key === 'cobaltGlass') {
          actions.toggleCobaltGlass()
          actions.toast(cobaltGlass ? '已移开蓝色钴玻璃' : '已启用蓝色钴玻璃滤光片', 'info')
        }
        return
      }

      if (dragged && curTool) {
        executeToolOnVessel(dragged, curTool.target)
        return
      }

      if (dragged && curPour) {
        // Park neatly beside/above B and open NB inline vertical Pour Handle!
        actions.dispatch({ type: 'move-vessel', vesselId: d.id, x: curPour.parkX, y: curPour.parkY })
        if (dragged.angle !== 0) {
          actions.rotateVessel(d.id, 0)
        }
        const hasLiq = vesselHasLiquid(dragged)
        const maxLiq = vesselLiquidVolume(dragged)
        const totalSolid = vesselTotalSolidMmol(dragged)
        const isSolid = !hasLiq && totalSolid > 1e-5
        const maxAmount = isSolid ? 10 : Math.max(0.1, Number(maxLiq.toFixed(1)))
        const defaultAmt = isSolid ? 5 : Number(Math.min(maxLiq, Math.max(1, maxLiq >= 25 ? 20 : maxLiq * 0.5)).toFixed(1))
        setPourHandle({
          fromId: d.id,
          toId: curPour.target.id,
          isSolid,
          maxAmount,
          amount: defaultAmt,
          autoCommit: false,
        })
        return
      }

      if (dragged && curSnap) {
        actions.dispatch({ type: 'move-vessel', vesselId: d.id, x: curSnap.x, y: curSnap.y })
        const connected = autoConnectPair(d.id, curSnap.targetId, curSnap.edgeKind)
        if (!connected && curSnap.edgeKind === 'liquid-drop') {
          autoConnectPair(d.id, curSnap.targetId, 'mount')
        }
        playFoley('snap')
        actions.toast(`已吸附至 ${curSnap.targetName}`, 'success')
        return
      }

      actions.dispatch({ type: 'move-vessel', vesselId: d.id, x: pos.x, y: pos.y })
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
        setPourHandle(null)
      }
    }
  }

  // ---- hit layer handlers ----
  const onHitPointerDown = (e: ReactPointerEvent<HTMLDivElement>, v: WorldVessel) => {
    if (e.button !== 0) return
    e.stopPropagation()
    setContextMenu(null)
    if (isAdditivePointer(e) || multiSelectMode) {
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

  const onHitContextMenu = (e: React.MouseEvent<HTMLDivElement>, v: WorldVessel) => {
    e.preventDefault()
    e.stopPropagation()
    actions.select([v.id])
    const rect = stageRef.current?.getBoundingClientRect()
    const rawX = rect ? e.clientX - rect.left : e.clientX
    const rawY = rect ? e.clientY - rect.top : e.clientY
    const maxW = (rect?.width ?? 800) - 188
    const maxH = (rect?.height ?? 600) - 290
    setContextMenu({
      vesselId: v.id,
      x: Math.max(8, Math.min(maxW, rawX)),
      y: Math.max(8, Math.min(maxH, rawY)),
    })
  }

  const onHitDoubleClick = (e: React.MouseEvent<HTMLDivElement>, v: WorldVessel) => {
    e.stopPropagation()
    actions.select([v.id])
    if (typeof window !== 'undefined' && window.innerWidth < 760) {
      actions.setUi({ drawer: 'inspector' })
    } else {
      actions.toggleInspector(true)
    }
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

  // ---- action helpers ----
  const openAddSpecies = (vesselId?: number, speciesId?: string) => {
    const id = vesselId ?? primary?.id
    if (!id) return actions.toast('请先选中一个容器', 'info')
    setContextMenu(null)
    setAddDialog({ open: true, vesselId: id, speciesId })
  }

  const openTransfer = (fromId?: number, toId?: number) => {
    const fId = fromId ?? picked[0]?.id
    if (!fId) return actions.toast('请先选中一个容器', 'info')
    const tId = toId ?? (picked.length >= 2 ? picked[1].id : undefined)
    setContextMenu(null)
    setTransferDialog({ open: true, fromId: fId, toId: tId })
  }

  const openDrainFor = (v: WorldVessel) => {
    if (!vesselHasLiquid(v)) {
      actions.toast('所选容器中没有可放出的液体', 'info')
      return
    }
    const order = phaseOrderOf(v)
    const defaultPhase = order ? order.bottom : (v.chem.organic?.volumeMl ?? 0) > 0 ? 'organic' : 'aqueous'
    setDrainPhase(defaultPhase)
    setDrainTargetId(0)
    setDrainVolume('')
    setPanel('drain')
    setConnectMode(false)
    setConnectSource(null)
  }

  const runDrain = () => {
    if (!primary) return
    const volume = Number.parseFloat(drainVolume)
    actions.drainPhase(
      primary.id,
      drainPhase,
      drainTargetId || undefined,
      Number.isFinite(volume) && volume > 0 ? volume : undefined,
    )
    setPanel(null)
  }

  const commitPourHandle = (amt?: number) => {
    if (!pourHandle) return
    const val = amt ?? pourHandle.amount
    if (val <= 0) return
    const ok = actions.pour(pourHandle.fromId, pourHandle.toId, val, 'pour')
    if (ok) {
      playFoley('pour')
      setPourHandle(null)
    }
  }

  const runAutoConnect = () => {
    if (picked.length < 2) {
      actions.toast('请先选中两件需要连接的器材（可点左上角「多选」）', 'info')
      return
    }
    const ok = autoConnectPair(picked[0].id, picked[1].id, connectKind)
    if (ok) actions.toast(`已连接 ${picked[0].name} ↔ ${picked[1].name}`, 'success')
    else actions.toast('这两件器材之间没有可用的连接方式', 'danger')
  }

  const zoomBy = (factor: number) => {
    const next = clamp(view.zoom * factor, ZOOM_MIN, ZOOM_MAX)
    actions.setUi({ view: zoomViewAt(view, next, 0, 0, base) })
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

  // ---- shelf drag ghost preview geometry ----
  let shelfGhostPos: { x: number; y: number; targetId: number; label: string } | null = null
  if (shelfDrag && stageRef.current) {
    const rect = stageRef.current.getBoundingClientRect()
    if (
      shelfDrag.clientX >= rect.left &&
      shelfDrag.clientX <= rect.right &&
      shelfDrag.clientY >= rect.top &&
      shelfDrag.clientY <= rect.bottom
    ) {
      const { x: wx, y: wy } = worldFromClientPoint(shelfDrag.clientX, shelfDrag.clientY, rect, effView)
      if (shelfDrag.kind === 'apparatus') {
        const snap = computeSnapTarget(world, { id: -1, key: shelfDrag.key }, wx, wy)
        shelfGhostPos = {
          x: shelfDrag.clientX - rect.left,
          y: shelfDrag.clientY - rect.top,
          targetId: snap?.targetId ?? 0,
          label: snap ? `${shelfDrag.label} · ${snap.label}` : `松手放置 ${shelfDrag.label}`,
        }
      } else {
        const hitEl = document.elementFromPoint(shelfDrag.clientX, shelfDrag.clientY)?.closest<HTMLElement>('[data-v2-id]')
        const hitId = hitEl ? Number(hitEl.dataset.v2Id) : 0
        const hitV = hitId ? world.vessels.find((v) => v.id === hitId) : undefined
        shelfGhostPos = {
          x: shelfDrag.clientX - rect.left,
          y: shelfDrag.clientY - rect.top,
          targetId: hitV?.id ?? 0,
          label: hitV ? `松手加入 ${hitV.name}` : `松手放置「${shelfDrag.label}」试剂瓶`,
        }
      }
    }
  }

  // ---- floating mini-toolbar position for single selected vessel ----
  const showMiniToolbar =
    selection.length === 1 &&
    !!primary &&
    !dragPreview &&
    !pourHandle &&
    !contextMenu &&
    !connectMode &&
    !panel &&
    !!viewport
  const primaryRect = primary ? screenRects.get(primary.id) : undefined
  const miniEstHalf = viewport ? Math.min(240, viewport.width * 0.46) : 120
  const miniToolbarPos =
    showMiniToolbar && primaryRect && viewport
      ? {
          left: clamp(primaryRect.centerX, miniEstHalf + 8, Math.max(miniEstHalf + 8, viewport.width - miniEstHalf - 8)),
          top:
            primaryRect.topY < 104
              ? clamp(primaryRect.bottomY + 10, 52, Math.max(52, viewport.height - 108))
              : clamp(primaryRect.topY - 50, 52, Math.max(52, viewport.height - 108)),
        }
      : null

  // Exact DOM-measured clamping so wide mini-toolbars (e.g. buret/sep) never clip off any edge.
  useLayoutEffect(() => {
    const el = miniToolbarRef.current
    if (!el || !viewport || !primaryRect || !showMiniToolbar) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const pad = 8
    const halfW = w / 2
    const minLeft = Math.min(viewport.width / 2, halfW + pad)
    const maxLeft = Math.max(minLeft, viewport.width - halfW - pad)
    const clampedLeft = clamp(primaryRect.centerX, minLeft, maxLeft)
    const preferTop = primaryRect.topY - h - 10
    const maxTop = Math.max(52, viewport.height - h - 62)
    const clampedTop = preferTop < 52 ? clamp(primaryRect.bottomY + 10, 52, maxTop) : clamp(preferTop, 52, maxTop)
    el.style.left = `${clampedLeft.toFixed(1)}px`
    el.style.top = `${clampedTop.toFixed(1)}px`
  })

  // ---- pour handle anchor (flips left if right side is tight, never clips) ----
  const pourSource = pourHandle ? world.vessels.find((v) => v.id === pourHandle.fromId) : undefined
  const pourDest = pourHandle ? world.vessels.find((v) => v.id === pourHandle.toId) : undefined
  const pourDestRect = pourDest ? screenRects.get(pourDest.id) : undefined
  const pourHandleW = 162
  const pourHandlePos =
    pourHandle && pourDestRect && viewport
      ? (() => {
          const rightX = pourDestRect.centerX + pourDestRect.width * 0.55 + 14
          const leftX = pourDestRect.centerX - pourDestRect.width * 0.55 - pourHandleW - 14
          const chosenX = rightX + pourHandleW > viewport.width - 10 && leftX >= 10 ? leftX : rightX
          return {
            left: clamp(chosenX, 10, Math.max(10, viewport.width - pourHandleW - 10)),
            top: clamp(pourDestRect.topY - 10, 54, Math.max(54, viewport.height - 310)),
          }
        })()
      : null

  // ---- one-click empty bench starter kit: acid-base titration ----
  const addStarterTitration = () => {
    const standId = actions.addVessel('stand', -45, 210)
    const clampId = actions.addVessel('buretClamp', -10, 5)
    const buretId = actions.addVessel('buret', 20, 20)
    const flaskId = actions.addVessel('flask', 20, 210)
    if (standId && clampId) {
      actions.connect({
        id: `edge-mount-${standId}-${clampId}`,
        kind: 'mount',
        sealed: false,
        from: { vesselId: standId, portId: 'rod' },
        to: { vesselId: clampId, portId: 'arm' },
      })
    }
    if (clampId && buretId) {
      actions.connect({
        id: `edge-mount-${clampId}-${buretId}`,
        kind: 'mount',
        sealed: false,
        from: { vesselId: clampId, portId: 'grip' },
        to: { vesselId: buretId, portId: 'mouth' },
      })
    }
    if (buretId) {
      actions.addSpecies(buretId, 'H2O', { volumeMl: 25 })
      actions.addSpecies(buretId, 'HCl', { mmol: 2.5 })
    }
    if (flaskId) {
      actions.addSpecies(flaskId, 'H2O', { volumeMl: 20 })
      actions.addSpecies(flaskId, 'NaOH', { mmol: 2 })
      actions.addIndicator(flaskId, 'phenol', 0.02)
      actions.setSensor(flaskId, 'ph', true)
    }
    if (buretId && flaskId) {
      actions.connect({
        id: `edge-liquid-drop-${buretId}-${flaskId}`,
        kind: 'liquid-drop',
        sealed: false,
        from: { vesselId: buretId, portId: 'tip' },
        to: { vesselId: flaskId, portId: 'mouth' },
      })
      actions.select([buretId])
    }
    playFoley('snap')
    actions.toast('已放入酸碱滴定装置（酸式滴定管 + 锥形瓶含酚酞）', 'success')
  }

  const ctxVessel = contextMenu ? world.vessels.find((v) => v.id === contextMenu.vesselId) : undefined
  const primaryPhaseOrder = primary ? phaseOrderOf(primary) : null
  const totalEdges = world.graph.edges.length
  const nowWall = Date.now()

  return (
    <div
      className={clsx(
        'v2-bench',
        fallbackActive && 'isFallback',
        connectMode && 'isConnecting',
        cobaltGlass && 'isCobalt',
        world.fumeHood && 'isFumeHood',
      )}
      data-v2-bench="true"
      data-webgl={webgl === null ? 'loading' : webgl ? 'ok' : 'failed'}
      data-connect-mode={connectMode ? 'true' : 'false'}
      data-fume-hood={world.fumeHood ? 'true' : 'false'}
      data-cobalt-glass={cobaltGlass ? 'true' : 'false'}
    >
      <div
        ref={stageRef}
        className="v2-benchStage"
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerUp}
        onContextMenu={(e) => {
          if ((e.target as Element).closest('.v2-bottomBar, .v2-panel, .v2-benchTop, .v2-benchEmpty, .v2-miniToolbar, .v2-pourHandle')) {
            return
          }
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
            cobaltGlass={cobaltGlass}
            fumeHood={world.fumeHood}
            cameraMode={cameraMode}
            onReady={(api) => {
              sceneRef.current = api
            }}
            onOrbitChange={(orbit) => {
              orbitRef.current = orbit
              const orbited =
                Math.abs(orbit.yaw) > 0.01 || Math.abs(orbit.pitch - 0.08) > 0.03 || Math.abs(orbit.zoom - 1) > 0.02
              setIsOrbited(orbited)
              setOrbitTick((t) => t + 1)
            }}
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

        {/* DOM hit layer: synced with 3D projection when camera is orbited */}
        <div className={clsx('v2-hitLayer', fallbackActive && 'isFallback')} data-v2-hitlayer="true">
          {layoutWorld.vessels.map((v) => {
            const sr = screenRects.get(v.id)
            if (!sr) return null
            const selected = selection.includes(v.id)
            const isHovered = hoverId === v.id
            const isDragging = dragPreview?.id === v.id
            const isPourTgt = activePourTarget?.target.id === v.id
            const isSnapTgt = activeSnapTarget?.targetId === v.id
            const isToolTgt = activeToolTarget?.target.id === v.id
            const isShelfTgt = shelfGhostPos?.targetId === v.id
            const fxEntry = fx[v.id]
            const recentFx = fxEntry && nowWall - fxEntry.at < 1400 ? fxEntry : undefined
            const amount = vesselLiquidVolume(v)
            const targetLabel = isPourTgt
              ? activePourTarget?.label
              : isToolTgt
                ? activeToolTarget?.label
                : isSnapTgt
                  ? activeSnapTarget?.label
                  : undefined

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
                  isPourTgt && 'isPourTarget',
                  isSnapTgt && 'isSnapTarget',
                  isToolTgt && 'isToolTarget',
                  isShelfTgt && 'isShelfTarget',
                )}
                data-v2-id={v.id}
                data-id={v.id}
                data-vessel-key={v.key}
                data-selected={selected ? 'true' : 'false'}
                role="button"
                tabIndex={0}
                aria-label={`${v.name} #${v.id}${selected ? '（已选中）' : ''}`}
                aria-pressed={selected}
                title={`${v.name} #${v.id} · 单击选中，拖拽移动/倾倒/吸附，双击详情，右键菜单`}
                style={{
                  left: `${sr.centerX.toFixed(1)}px`,
                  top: `${sr.bottomY.toFixed(1)}px`,
                  width: sr.width,
                  height: sr.height,
                }}
                onPointerDown={(e) => onHitPointerDown(e, v)}
                onDoubleClick={(e) => onHitDoubleClick(e, v)}
                onContextMenu={(e) => onHitContextMenu(e, v)}
                onPointerEnter={() => setHoverId(v.id)}
                onPointerLeave={() => setHoverId((cur) => (cur === v.id ? 0 : cur))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    actions.select(toggleSelection(selection, v.id, isAdditivePointer(e) || multiSelectMode))
                  }
                }}
              >
                {fallbackActive && (
                  <span className="v2-hitCard" aria-hidden="true">
                    <b>{v.name}</b>
                    <em>
                      {formatMl(amount)} · {observationMode ? '—' : `${v.chem.temperatureC.toFixed(0)} °C`}
                    </em>
                    {v.sealed && <i>已密封</i>}
                    {v.heat?.active && <i>加热中</i>}
                  </span>
                )}
                {targetLabel && (
                  <span className={clsx('v2-dropHint', isPourTgt && 'isPour', isToolTgt && 'isTool')} aria-live="polite">
                    {targetLabel}
                  </span>
                )}
                {!targetLabel && selected && !fallbackActive && !showMiniToolbar && (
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

        {/* Live Floating Chemical Equation & Phenomenon Pills */}
        {showEquations && viewport && (
          <div className="v2-eqLayer" aria-hidden="true">
            {layoutWorld.vessels.map((v) => {
              const eq = equations[v.id]
              if (!eq) return null
              const sr = screenRects.get(v.id)
              if (!sr) return null
              const yOffset = showMiniToolbar && primary?.id === v.id ? 66 : 16
              const eqHalf = Math.min(138, viewport.width * 0.42)
              const eqLeft = clamp(sr.centerX, eqHalf + 8, Math.max(eqHalf + 8, viewport.width - eqHalf - 8))
              const eqTop = clamp(sr.topY - yOffset, 56, Math.max(56, viewport.height - 74))
              return (
                <div
                  key={`eq-${v.id}`}
                  className="v2-eqPill"
                  style={{ left: `${eqLeft.toFixed(1)}px`, top: `${eqTop.toFixed(1)}px` }}
                >
                  <strong>{eq.equation}</strong>
                  {eq.summary && <span>{eq.summary}</span>}
                </div>
              )
            })}
          </div>
        )}

        {/* NB Floating Contextual Mini-Toolbar beside Selected Vessel */}
        {showMiniToolbar && primary && miniToolbarPos && (
          <div
            ref={miniToolbarRef}
            className="v2-miniToolbar"
            data-v2-mini-toolbar="true"
            role="toolbar"
            aria-label={`${primary.name} 快捷操作`}
            style={{ left: `${miniToolbarPos.left}px`, top: `${miniToolbarPos.top}px` }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {/* Stopcock pill bar for buret / rubberBuret / sep */}
            {(primary.key === 'buret' || primary.key === 'rubberBuret' || primary.key === 'sep') && (
              <div className="v2-stopcockBar" role="group" aria-label="旋塞开度">
                {STOPCOCK_OPTIONS.map((opt) => {
                  const active = (primary.stopcock ?? 'closed') === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={clsx('v2-scBtn', active && 'isActive')}
                      data-v2-action={`stopcock-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => actions.setStopcock(primary.id, opt.id as StopcockState)}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            )}

            {/* Separatory funnel actions with density-accurate phaseOrderOf labels */}
            {primary.key === 'sep' && (
              <>
                <button
                  type="button"
                  className="v2-mtBtn"
                  data-v2-action="shake-separatory"
                  onClick={() => actions.shakeSeparatory(primary.id)}
                >
                  <RefreshCw size={13} /> 振荡萃取
                </button>
                <button
                  type="button"
                  className="v2-mtBtn"
                  data-v2-action="drain-bottom"
                  onClick={() => {
                    const phase = primaryPhaseOrder?.bottom ?? 'aqueous'
                    openDrainFor(primary)
                    setDrainPhase(phase)
                  }}
                >
                  <Filter size={13} /> 下口放液({primaryPhaseOrder?.bottom === 'organic' ? '有机相' : '水相'})
                </button>
                <button
                  type="button"
                  className="v2-mtBtn"
                  data-v2-action="drain-top"
                  onClick={() => {
                    const phase = primaryPhaseOrder?.top ?? 'organic'
                    openDrainFor(primary)
                    setDrainPhase(phase)
                  }}
                >
                  <Droplets size={13} /> 上口倒出({primaryPhaseOrder?.top === 'organic' ? '有机相' : '水相'})
                </button>
              </>
            )}

            {/* Heat devices */}
            {isHeatSourceKey(primary.key) && (
              <button
                type="button"
                className={clsx('v2-mtBtn', (primary.on || primary.heat?.active) && 'isActiveHeat')}
                data-v2-action="toggle-heat"
                onClick={() => actions.toggleHeat(primary.id, !(primary.on || primary.heat?.active))}
              >
                <Flame size={13} /> {primary.on || primary.heat?.active ? '熄灭/关闭' : '点燃/开启'}
              </button>
            )}

            {/* Electrolysis */}
            {primary.key === 'electro' && (
              <button
                type="button"
                className={clsx('v2-mtBtn', primary.on && 'isActive')}
                data-v2-action="toggle-electro"
                onClick={() => actions.setElectrolysis(primary.id, !primary.on)}
              >
                <Zap size={13} /> {primary.on ? '断电' : '通电'}
              </button>
            )}

            {/* Test tube quick tilts */}
            {primary.key === 'tube' && (
              <div className="v2-tiltGroup" role="group" aria-label="试管倾角">
                {[
                  { deg: -15, label: '-15°' },
                  { deg: 0, label: '0°' },
                  { deg: 45, label: '+45°' },
                ].map((t) => (
                  <button
                    key={t.deg}
                    type="button"
                    className={clsx('v2-scBtn', Math.abs((primary.angle ?? 0) - t.deg) < 2 && 'isActive')}
                    data-v2-action={`tilt-${t.deg}`}
                    title={t.deg === -15 ? '固体加热微微向下倾斜' : t.deg === 45 ? '液体加热约 45°' : '竖直回正'}
                    onClick={() => actions.rotateVessel(primary.id, t.deg)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}

            {/* Seal/unseal for openable vessels */}
            {isOpenableKey(primary.key) && (
              <button
                type="button"
                className={clsx('v2-mtBtn', primary.sealed && 'isActive')}
                data-v2-action="seal-vessel"
                onClick={() => actions.sealVessel(primary.id, !primary.sealed)}
              >
                {primary.sealed ? <LockOpen size={13} /> : <Lock size={13} />} {primary.sealed ? '开盖' : '盖紧'}
              </button>
            )}

            {/* Apparatus-specific quick actions */}
            {primary.key === 'vol' && (
              <button type="button" className="v2-mtBtn" data-v2-action="fill-to-mark" onClick={() => actions.fillToMark(primary.id)}>
                <Plus size={13} /> 定容
              </button>
            )}
            {primary.key === 'mortar' && vesselHasSolids(primary) && (
              <button type="button" className="v2-mtBtn" data-v2-action="grind" onClick={() => actions.grind(primary.id, 3)}>
                <RefreshCw size={13} /> 研磨
              </button>
            )}
            {primary.key === 'funnel' && (
              <button
                type="button"
                className="v2-mtBtn"
                data-v2-action="prepare-filter"
                onClick={() => actions.prepareFilter(primary.id)}
              >
                <Filter size={13} /> 润湿滤纸
              </button>
            )}

            {/* Common quick pills for containers */}
            {isContainerKey(primary.key) && (
              <>
                <button type="button" className="v2-mtBtn" data-v2-action="add-species" onClick={() => openAddSpecies(primary.id)}>
                  <Sparkles size={13} /> 加试剂
                </button>
                <button type="button" className="v2-mtBtn" data-v2-action="open-pour" onClick={() => openTransfer(primary.id)}>
                  <Droplets size={13} /> 倾倒
                </button>
                {vesselHasLiquid(primary) && (
                  <button
                    type="button"
                    className="v2-mtBtn"
                    data-v2-action="stir"
                    onClick={() => {
                      actions.stir(primary.id, 1.4)
                      playFoley('stir')
                    }}
                  >
                    <RefreshCw size={13} /> 搅拌
                  </button>
                )}
                <button
                  type="button"
                  className="v2-mtBtn"
                  data-v2-action="mt-micro"
                  onClick={() => actions.openMicro(primary.id)}
                >
                  <Microscope size={13} /> 微观
                </button>
              </>
            )}

            <button
              type="button"
              className="v2-mtBtn"
              data-v2-action="mt-details"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 760) actions.setUi({ drawer: 'inspector' })
                else actions.toggleInspector(true)
              }}
            >
              <SlidersHorizontal size={13} /> 详情
            </button>
            {isContainerKey(primary.key) && (
              <button
                type="button"
                className="v2-mtBtn"
                data-v2-action="clear-vessel"
                title="清空内容"
                onClick={() => actions.clearVessel(primary.id)}
              >
                <Eraser size={13} /> 清空
              </button>
            )}
            <button
              type="button"
              className="v2-mtBtn isDanger"
              data-v2-action="delete-vessel"
              title="删除器材"
              onClick={() => {
                actions.removeVessel(primary.id)
                actions.toast(`已删除 ${primary.name}，可撤销`, 'info')
              }}
            >
              <Trash2 size={13} />
            </button>
          </div>
        )}

        {/* NB Inline Vertical Pour Handle */}
        {pourHandle && pourSource && pourDest && pourHandlePos && (
          <div
            className="v2-pourHandle"
            data-v2-pour-handle="true"
            role="dialog"
            aria-label={`倾倒至 ${pourDest.name}`}
            style={{ left: `${pourHandlePos.left}px`, top: `${pourHandlePos.top}px` }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <header className="v2-pourHead">
              <b>
                {pourSource.name} → {pourDest.name}
              </b>
              <button
                type="button"
                className="v2-panelClose"
                aria-label="取消倾倒"
                onClick={() => setPourHandle(null)}
              >
                <X size={13} />
              </button>
            </header>
            <div className="v2-pourValue">
              {pourHandle.isSolid
                ? `${Math.round((pourHandle.amount / 10) * 100)}% 固体`
                : `${pourHandle.amount.toFixed(1)} mL`}
              {pourHandle.isSolid && (
                <span> ≈ {((vesselTotalSolidMmol(pourSource) * pourHandle.amount) / 10).toFixed(2)} mmol</span>
              )}
            </div>
            <div className="v2-pourBody">
              <div className="v2-pourSliderWrap">
                <input
                  type="range"
                  className="v2-verticalSlider"
                  aria-label={pourHandle.isSolid ? '倾倒固体比例' : '倾倒体积（毫升）'}
                  min={pourHandle.isSolid ? 1 : Math.min(0.5, pourHandle.maxAmount)}
                  max={pourHandle.maxAmount}
                  step={pourHandle.isSolid ? 1 : 0.5}
                  value={pourHandle.amount}
                  onChange={(e) => setPourHandle((cur) => (cur ? { ...cur, amount: Number(e.target.value) } : null))}
                  onPointerUp={() => {
                    if (pourHandle.autoCommit) commitPourHandle()
                  }}
                />
              </div>
              <div className="v2-pourPills">
                {(pourHandle.isSolid
                  ? [
                      { label: '20%', val: 2 },
                      { label: '50%', val: 5 },
                      { label: '全部', val: 10 },
                    ]
                  : [
                      { label: '5', val: Math.min(5, pourHandle.maxAmount) },
                      { label: '10', val: Math.min(10, pourHandle.maxAmount) },
                      { label: '25', val: Math.min(25, pourHandle.maxAmount) },
                      { label: '50', val: Math.min(50, pourHandle.maxAmount) },
                      { label: '全部', val: pourHandle.maxAmount },
                    ]
                ).map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className={clsx('v2-pourPill', Math.abs(pourHandle.amount - p.val) < 0.05 && 'isActive')}
                    onClick={() => {
                      setPourHandle((cur) => (cur ? { ...cur, amount: p.val } : null))
                      if (pourHandle.autoCommit) commitPourHandle(p.val)
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="v2-pourExact">
              <input
                type="number"
                min={0.1}
                max={pourHandle.maxAmount}
                step={pourHandle.isSolid ? 1 : 0.5}
                value={pourHandle.amount}
                aria-label="精确输入倾倒量"
                onChange={(e) => {
                  const n = Number(e.target.value)
                  if (Number.isFinite(n)) {
                    setPourHandle((cur) => (cur ? { ...cur, amount: clamp(n, 0.1, cur.maxAmount) } : null))
                  }
                }}
              />
              <span>{pourHandle.isSolid ? '档(1-10)' : 'mL'}</span>
            </div>
            <label className="v2-pourAuto">
              <input
                type="checkbox"
                checked={pourHandle.autoCommit}
                onChange={(e) => setPourHandle((cur) => (cur ? { ...cur, autoCommit: e.target.checked } : null))}
              />
              松手即倒
            </label>
            <button
              type="button"
              className="v2-btn v2-primary v2-pourConfirm"
              data-v2-action="pour-handle-confirm"
              onClick={() => commitPourHandle()}
            >
              确认倾倒
            </button>
          </div>
        )}

        {/* NB Shelf Drag Ghost Preview */}
        {shelfGhostPos && (
          <div
            className={clsx('v2-shelfGhost', shelfGhostPos.targetId > 0 && 'isSnapped')}
            style={{ left: `${shelfGhostPos.x}px`, top: `${shelfGhostPos.y}px` }}
            aria-hidden="true"
          >
            <FlaskConical size={16} />
            <span>{shelfGhostPos.label}</span>
          </div>
        )}

        {/* Port handles (connect mode / connect panel) */}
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
                const connected =
                  port.connectedEdgeIds.length > 0 ||
                  world.graph.edges.some(
                    (e) =>
                      (e.from.vesselId === v.id && e.from.portId === chip.id) ||
                      (e.to.vesselId === v.id && e.to.portId === chip.id),
                  )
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

        {/* Right-Click Context Menu (NEVER instant-delete!) */}
        {contextMenu && ctxVessel && (
          <div
            className="v2-contextMenu"
            role="menu"
            aria-label={`${ctxVessel.name} 操作菜单`}
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="v2-ctxHead">
              {ctxVessel.name} <span>#{ctxVessel.id}</span>
            </div>
            <button type="button" role="menuitem" className="v2-ctxItem" onClick={() => openAddSpecies(ctxVessel.id)}>
              <Sparkles size={14} /> 加入试剂
            </button>
            <button type="button" role="menuitem" className="v2-ctxItem" onClick={() => openTransfer(ctxVessel.id)}>
              <Droplets size={14} /> 倾倒 / 转移
            </button>
            <div className="v2-ctxSep" />
            <div className="v2-ctxRotateRow">
              <span>旋转</span>
              <button
                type="button"
                className="v2-ctxMini"
                onClick={() => {
                  actions.rotateVessel(ctxVessel.id, (ctxVessel.angle ?? 0) + 15)
                  setContextMenu(null)
                }}
              >
                +15°
              </button>
              <button
                type="button"
                className="v2-ctxMini"
                onClick={() => {
                  actions.rotateVessel(ctxVessel.id, (ctxVessel.angle ?? 0) - 15)
                  setContextMenu(null)
                }}
              >
                -15°
              </button>
              <button
                type="button"
                className="v2-ctxMini"
                onClick={() => {
                  actions.rotateVessel(ctxVessel.id, 180)
                  setContextMenu(null)
                }}
              >
                180°
              </button>
              <button
                type="button"
                className="v2-ctxMini"
                onClick={() => {
                  actions.rotateVessel(ctxVessel.id, 0)
                  setContextMenu(null)
                }}
              >
                回正
              </button>
            </div>
            <button
              type="button"
              role="menuitem"
              className="v2-ctxItem"
              onClick={() => {
                setRenameModal({
                  vesselId: ctxVessel.id,
                  name: ctxVessel.name,
                  label: ctxVessel.labels?.top ?? '',
                })
                setContextMenu(null)
              }}
            >
              <Tag size={14} /> 重命名 / 贴标签
            </button>
            <button
              type="button"
              role="menuitem"
              className="v2-ctxItem"
              onClick={() => {
                actions.openMicro(ctxVessel.id)
                setContextMenu(null)
              }}
            >
              <Microscope size={14} /> 打开微观离子视图
            </button>
            <button
              type="button"
              role="menuitem"
              className="v2-ctxItem"
              onClick={() => {
                actions.select([ctxVessel.id])
                if (typeof window !== 'undefined' && window.innerWidth < 760) actions.setUi({ drawer: 'inspector' })
                else actions.toggleInspector(true)
                setContextMenu(null)
              }}
            >
              <SlidersHorizontal size={14} /> 打开属性面板
            </button>
            <button
              type="button"
              role="menuitem"
              className="v2-ctxItem"
              onClick={() => {
                actions.duplicateVessel(ctxVessel.id)
                setContextMenu(null)
              }}
            >
              <Copy size={14} /> 复制器材
            </button>
            <div className="v2-ctxSep" />
            <button
              type="button"
              role="menuitem"
              className="v2-ctxItem"
              onClick={() => {
                actions.clearVessel(ctxVessel.id)
                setContextMenu(null)
              }}
            >
              <Eraser size={14} /> 清空内容
            </button>
            <button
              type="button"
              role="menuitem"
              className="v2-ctxItem isDanger"
              onClick={() => {
                actions.removeVessel(ctxVessel.id)
                actions.toast(`已删除 ${ctxVessel.name}，可撤销`, 'info')
                setContextMenu(null)
              }}
            >
              <Trash2 size={14} /> 删除器材
            </button>
          </div>
        )}

        {/* Rename / Label Inline Popover */}
        {renameModal && (
          <div
            className="v2-modal-backdrop"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setRenameModal(null)
            }}
          >
            <div className="v2-panel v2-renameBox" role="dialog" aria-modal="true" aria-label="重命名与贴标签">
              <header className="v2-panelHead">
                <b>重命名 / 贴标签</b>
                <button type="button" className="v2-panelClose" aria-label="关闭" onClick={() => setRenameModal(null)}>
                  <X size={15} />
                </button>
              </header>
              <div className="v2-formStack">
                <label className="v2-field">
                  <span>器材名称</span>
                  <input
                    type="text"
                    value={renameModal.name}
                    onChange={(e) => setRenameModal((cur) => (cur ? { ...cur, name: e.target.value } : null))}
                  />
                </label>
                <label className="v2-field">
                  <span>瓶身标签（可选，显示在 3D 容器表面）</span>
                  <input
                    type="text"
                    placeholder="如：1.0 M NaOH 标准液"
                    value={renameModal.label}
                    onChange={(e) => setRenameModal((cur) => (cur ? { ...cur, label: e.target.value } : null))}
                  />
                </label>
              </div>
              <div className="v2-panelActions">
                <button type="button" className="v2-btn" onClick={() => setRenameModal(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className="v2-btn v2-primary"
                  onClick={() => {
                    if (renameModal.name.trim()) actions.renameVessel(renameModal.vesselId, renameModal.name.trim())
                    actions.setDisplayFlags(renameModal.vesselId, { topLabel: renameModal.label.trim() })
                    actions.toast('已更新名称与标签', 'success')
                    setRenameModal(null)
                  }}
                >
                  保存
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Top Minimal HUD */}
        <div className="v2-benchTop">
          <div className={clsx('v2-selPill', primary && 'hasSelection')} aria-live="polite">
            {primary && primaryState ? (
              <>
                <span className="v2-swatch" style={{ background: primaryState.color ?? '#cfe6f5' }} aria-hidden="true" />
                <b className="v2-selName">{primary.name}</b>
                <span className="v2-selMeta">{formatVolume(primaryState.volumeMl)}</span>
                {!observationMode && (
                  <span className="v2-selMeta">
                    <Thermometer size={12} aria-hidden="true" /> {primaryState.temperatureC.toFixed(0)} °C
                  </span>
                )}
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
                <span>拖拽右侧器材到实验台 · 拖向容器倾倒/吸附 · 右键菜单</span>
              </>
            )}
          </div>

          <div className="v2-topRight">
            <button
              type="button"
              className={clsx('v2-chipPill', multiSelectMode && 'isActive')}
              data-v2-action="toggle-multiselect"
              aria-pressed={multiSelectMode}
              title="触屏/点击多选模式（无需按住 Shift）"
              onClick={() => setMultiSelectMode((m) => !m)}
            >
              多选{multiSelectMode ? '中' : ''}
            </button>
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
            <div className="v2-benchEmptyRow">
              <span className="v2-benchEmptyIcon" aria-hidden="true">
                <FlaskConical size={22} />
              </span>
              <div className="v2-benchEmptyText">
                <b>自由实验台已就绪</b>
                <p>从右侧器材栏拖入或点击仪器与药品，也可一键体验：</p>
              </div>
            </div>
            <div className="v2-benchEmptyActions">
              <button
                type="button"
                className="v2-btn v2-primary"
                data-v2-action="empty-add-beaker"
                onClick={() => actions.addVessel('beaker')}
              >
                <Plus size={14} /> 放入烧杯
              </button>
              <button
                type="button"
                className="v2-btn v2-starterBtn"
                data-v2-action="empty-add-lamp"
                onClick={() => actions.addVessel('lamp')}
              >
                <Flame size={14} /> 放入酒精灯
              </button>
              <button
                type="button"
                className="v2-btn v2-starterBtn"
                data-v2-action="empty-add-titration"
                onClick={addStarterTitration}
              >
                <Droplets size={14} /> 放入酸碱滴定装置
              </button>
            </div>
          </div>
        )}

        {/* Bottom Contextual Panels + Sleek Single-Row NB Bench Bar */}
        <div className="v2-bottom">
          {panel === 'connect' && (
            <section className="v2-panel v2-panelWide" role="dialog" aria-label="连接与断开">
              <header className="v2-panelHead">
                <b>端口连线</b>
                <button type="button" className="v2-panelClose" data-v2-action="close-panel" aria-label="关闭连接面板" onClick={closePanel}>
                  <X size={15} />
                </button>
              </header>
              <p className="v2-panelHint">点击容器顶部端口选起点，再点或拖到另一容器端口连接；也支持在多选两件器材后一键自动连接。</p>
              <div className="v2-connectTools">
                <label className="v2-field">
                  <span>连接类型</span>
                  <select value={connectKind} onChange={(e) => setConnectKind(e.target.value as ConnectKindChoice)}>
                    <option value="auto">自动判断</option>
                    {EDGE_KIND_OPTIONS.map((k) => (
                      <option key={k} value={k}>
                        {edgeKindLabel(k)}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="v2-miniBtn" data-v2-action="auto-connect" disabled={picked.length < 2} onClick={runAutoConnect}>
                  <Link2 size={14} /> 自动连接所选
                </button>
                {connectSource && (
                  <button type="button" className="v2-miniBtn isDanger" onClick={() => setConnectSource(null)}>
                    <X size={14} /> 取消起点
                  </button>
                )}
              </div>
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
                        onClick={() => {
                          if (actions.disconnect(edge.id)) actions.toast('已断开连接', 'info')
                        }}
                      >
                        <Unlink size={13} /> 断开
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
                  <X size={15} />
                </button>
              </header>
              {(() => {
                const order = phaseOrderOf(primary)
                const orgPos = order ? (order.bottom === 'organic' ? '下层' : '上层') : '有机相'
                const aqPos = order ? (order.bottom === 'aqueous' ? '下层' : '上层') : '水相'
                return (
                  <>
                    <p className="v2-panelHint">
                      有机相 {(primary.chem.organic?.volumeMl ?? 0).toFixed(2)} mL（{orgPos}） · 水相{' '}
                      {(primary.chem.aqueous?.volumeMl ?? 0).toFixed(2)} mL（{aqPos}）
                    </p>
                    <div className="v2-formRow">
                      <label className="v2-field">
                        <span>放出相</span>
                        <select value={drainPhase} onChange={(e) => setDrainPhase(e.target.value as 'organic' | 'aqueous')}>
                          <option value="organic">有机相（{orgPos}）</option>
                          <option value="aqueous">水相（{aqPos}）</option>
                        </select>
                      </label>
                      <label className="v2-field">
                        <span>接收容器</span>
                        <select value={drainTargetId} onChange={(e) => setDrainTargetId(Number(e.target.value))}>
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
                          value={drainVolume}
                          onChange={(e) => setDrainVolume(e.target.value)}
                        />
                      </label>
                    </div>
                  </>
                )
              })()}
              <div className="v2-panelActions">
                <button type="button" className="v2-btn v2-primary" data-v2-action="drain-confirm" onClick={runDrain}>
                  放液
                </button>
                <button type="button" className="v2-btn" onClick={closePanel}>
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
                  <X size={15} />
                </button>
              </header>
              <p className="v2-panelHint">将清空当前实验台上的器材与记录（支持撤销）。</p>
              <div className="v2-panelActions">
                <button
                  type="button"
                  className="v2-btn v2-danger"
                  data-v2-action="confirm-reset"
                  onClick={() => {
                    actions.reset()
                    closePanel()
                  }}
                >
                  确认重置
                </button>
                <button type="button" className="v2-btn" onClick={closePanel}>
                  取消
                </button>
              </div>
            </section>
          )}

          {/* Single-row compact NB bottom bar */}
          <div className="v2-bottomBar" role="toolbar" aria-label="实验台控制">
            <div className="v2-barGroup">
              <button
                type="button"
                className={clsx('v2-barBtn', paused && 'isActive')}
                data-v2-action="toggle-pause"
                aria-label={paused ? '继续模拟' : '暂停模拟'}
                aria-pressed={paused}
                title={paused ? '继续 (Space)' : '暂停 (Space)'}
                onClick={() => actions.togglePause()}
              >
                {paused ? <Play size={14} /> : <Pause size={14} />}
              </button>
              {[1, 2, 4].map((speed) => (
                <button
                  key={speed}
                  type="button"
                  className={clsx('v2-barBtn v2-barSpeed', Math.abs(world.timeScale - speed) < 0.01 && !paused && 'isActive')}
                  data-v2-action={`speed-${speed}`}
                  onClick={() => {
                    actions.setTimeScale(speed)
                    if (paused) actions.setPaused(false)
                  }}
                >
                  {speed}x
                </button>
              ))}
              <button
                type="button"
                className="v2-barBtn"
                data-v2-action="fast-forward"
                title="快进 10 秒"
                onClick={() => actions.fastForward(10)}
              >
                <FastForward size={14} />
              </button>
            </div>

            <span className="v2-barSep" aria-hidden="true" />

            <div className="v2-barGroup">
              <button
                type="button"
                className={clsx('v2-barBtn v2-barTextBtn', world.fumeHood && 'isFumeActive')}
                data-v2-action="toggle-fume-hood"
                aria-pressed={world.fumeHood}
                title="开关实验室通风橱"
                onClick={() => actions.toggleFumeHood()}
              >
                <Wind size={14} />
                <span>通风橱</span>
              </button>
              <button
                type="button"
                className={clsx('v2-barBtn v2-barTextBtn', cobaltGlass && 'isCobaltActive')}
                data-v2-action="toggle-cobalt"
                aria-pressed={cobaltGlass}
                title="蓝色钴玻璃（焰色观察钾紫光）"
                onClick={() => actions.toggleCobaltGlass()}
              >
                <Glasses size={14} />
                <span>蓝钴玻璃</span>
              </button>
              <button
                type="button"
                className={clsx('v2-barBtn v2-barTextBtn', observationMode && 'isActive')}
                data-v2-action="toggle-observation"
                aria-pressed={observationMode}
                title="真实观察模式（隐藏未测量的 pH/温度/质量）"
                onClick={() => actions.toggleObservationMode()}
              >
                <Eye size={14} />
                <span>观察模式</span>
              </button>
              <button
                type="button"
                className={clsx('v2-barBtn v2-barTextBtn', showEquations && 'isActive')}
                data-v2-action="toggle-equations"
                aria-pressed={showEquations}
                title="台面悬浮化学方程式"
                onClick={() => actions.toggleEquations()}
              >
                <Sigma size={14} />
                <span>悬浮方程式</span>
              </button>
              <button
                type="button"
                className={clsx('v2-barBtn v2-barTextBtn', (connectMode || panel === 'connect') && 'isActive')}
                data-v2-action="connect"
                aria-pressed={connectMode || panel === 'connect'}
                title="显示端口并连接导管/导线"
                onClick={toggleConnectPanel}
              >
                <Cable size={14} />
                <span>端口连线</span>
              </button>
            </div>

            <span className="v2-barSep" aria-hidden="true" />

            <div className="v2-barGroup">
              <button
                type="button"
                className="v2-barBtn v2-barTextBtn"
                data-v2-action="toggle-camera-mode"
                title="切换透视 / 正交视角"
                onClick={() => actions.setCameraMode(cameraMode === 'perspective' ? 'orthographic' : 'perspective')}
              >
                <Box size={14} />
                <span>{cameraMode === 'perspective' ? '透视' : '正交'}</span>
              </button>
              <button
                type="button"
                className="v2-barBtn"
                data-v2-action="reset-view"
                title="视角回正 (R)"
                onClick={reset3DView}
              >
                <Maximize size={14} />
              </button>
            </div>

            <span className="v2-barSep" aria-hidden="true" />

            <div className="v2-barGroup">
              <button type="button" className="v2-barBtn" data-v2-action="zoom-out" title="缩小" onClick={() => zoomBy(1 / 1.15)}>
                <ZoomOut size={14} />
              </button>
              <button
                type="button"
                className="v2-barBtn v2-barZoom"
                data-v2-action="reset-zoom"
                title="重置为 100%"
                onClick={() => actions.setUi({ view: { ...view, zoom: 1 } })}
              >
                {Math.round(view.zoom * 100)}%
              </button>
              <button type="button" className="v2-barBtn" data-v2-action="zoom-in" title="放大" onClick={() => zoomBy(1.15)}>
                <ZoomIn size={14} />
              </button>
            </div>

            <span className="v2-barSep" aria-hidden="true" />

            <button
              type="button"
              className={clsx('v2-barBtn v2-barTextBtn isResetBtn', panel === 'reset' && 'isActive')}
              data-v2-action="reset"
              title="重置实验台（支持撤销）"
              onClick={() => setPanel((cur) => (cur === 'reset' ? null : 'reset'))}
            >
              <RotateCcw size={14} />
              <span>重置</span>
            </button>
          </div>
        </div>
      </div>

      <AddSpeciesDialog
        open={addDialog.open}
        initialVesselId={addDialog.vesselId}
        initialSpeciesId={addDialog.speciesId}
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
