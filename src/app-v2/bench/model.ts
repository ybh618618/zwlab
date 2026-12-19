import {
  defaultPortsFor,
  getApparatus,
  isHeatSourceKey,
  validateConnection,
  type ApparatusEdge,
  type ApparatusPort,
  type WorldState,
  type WorldVessel,
} from '../../core-sim'

/** Shared bench view state (kept in V2UiState.view). */
export interface BenchView {
  x: number
  y: number
  zoom: number
}

export const DEFAULT_VIEW: BenchView = { x: 0, y: 0, zoom: 1 }
export const ZOOM_MIN = 0.25
export const ZOOM_MAX = 2.5
export const DRAG_SNAP = 5
export const BENCH_X_MIN = -540
export const BENCH_X_MAX = 540
export const BENCH_Y_MIN = 24
export const BENCH_Y_MAX = 300

export type EdgeKind = ApparatusEdge['kind']
export type SensorKind = 'temperature' | 'ph' | 'pressure' | 'conductivity' | 'voltage'
export type PortRef = { vesselId: number; portId: string }

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

export function round(n: number, digits = 2): number {
  const f = 10 ** digits
  return Math.round(n * f) / f
}

/**
 * Design scale for the bench: keeps vessels readable and on-screen for both a
 * desktop centre pane (~640-900 px wide) and a phone (~390 px wide).
 * Effective renderer scale = baseScale * uiView.zoom.
 */
export function benchBaseScale(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1
  const mobile = width < 640
  const designW = mobile ? 640 : 760
  const designH = mobile ? 600 : 460
  const padX = mobile ? 8 : 24
  const padY = mobile ? 170 : 150
  return clamp(Math.min((width - padX) / designW, (height - padY) / designH), 0.25, 1.25)
}

/** Convert UI view + base scale into the view consumed by buildBenchPoses/vesselBox. */
export function effectiveView(view: BenchView, base: number): BenchView {
  return { x: view.x, y: view.y, zoom: clamp(base * view.zoom, 0.1, 4) }
}

/**
 * Zoom around a screen point (offset from the stage centre, in px).
 * Mirrors the old desk zoom math so the point under the cursor stays put.
 */
export function zoomViewAt(view: BenchView, nextZoom: number, offsetX: number, offsetY: number, base: number): BenchView {
  const zoom = clamp(round(nextZoom, 3), ZOOM_MIN, ZOOM_MAX)
  if (Math.abs(zoom - view.zoom) < 1e-6) return view
  const k = 1 / zoom - 1 / view.zoom
  const scaleBase = Math.max(0.05, base)
  return {
    x: round(view.x + (offsetX / scaleBase) * k, 5),
    y: round(view.y + (offsetY / scaleBase) * k, 5),
    zoom,
  }
}

/** Pan the bench by a pointer delta in px (drag right => content moves right). */
export function panViewByPixels(view: BenchView, dxPx: number, dyPx: number, effectiveScale: number): BenchView {
  const s = Math.max(0.05, effectiveScale)
  return { x: round(view.x + dxPx / s, 5), y: round(view.y + dyPx / s, 5), zoom: view.zoom }
}

/** Screen position (relative to stage centre) -> bench units. Round-trips with vesselBox. */
export function screenToBench(
  offsetX: number,
  offsetY: number,
  view: BenchView,
  effectiveScale: number,
): { x: number; y: number } {
  const s = Math.max(0.05, effectiveScale)
  return { x: offsetX / s - view.x, y: offsetY / s - view.y }
}

/** Vessel position after dragging by a pixel delta, snapped to a tidy grid and clamped on stage. */
export function dragVesselPosition(
  start: { x: number; y: number },
  dxPx: number,
  dyPx: number,
  effectiveScale: number,
  snap: number = DRAG_SNAP,
): { x: number; y: number } {
  const s = Math.max(0.05, effectiveScale)
  const step = snap > 0 ? snap : 1
  const rawX = start.x + dxPx / s
  const rawY = start.y + dyPx / s
  return {
    x: clamp(Math.round(rawX / step) * step, BENCH_X_MIN, BENCH_X_MAX),
    y: clamp(Math.round(rawY / step) * step, BENCH_Y_MIN, BENCH_Y_MAX),
  }
}

/** Preview world used while dragging so the 3D bench follows the pointer (and tilt) before the single undoable command. */
export function previewMoveWorld(
  world: WorldState,
  vesselId: number,
  x: number,
  y: number,
  angle?: number,
): WorldState {
  return {
    ...world,
    vessels: world.vessels.map((v) =>
      v.id === vesselId
        ? { ...v, x, y, ...(angle !== undefined ? { angle } : {}) }
        : v,
    ),
  }
}

/** Snap a coordinate for click-to-place / quick add. */
export function snapBenchCoord(n: number, step: number = DRAG_SNAP): number {
  const s = step > 0 ? step : 1
  return Math.round(n / s) * s
}

// ---------------- Selection ----------------

/** Plain click selects only this vessel; Shift/Ctrl/Command toggles it in the current selection. */
export function toggleSelection(current: readonly number[], id: number, additive: boolean): number[] {
  if (!additive) return [id]
  return current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
}

export function pruneSelection(selection: readonly number[], vessels: readonly WorldVessel[]): number[] {
  const alive = new Set(vessels.map((v) => v.id))
  return selection.filter((id) => alive.has(id))
}

export function selectedVessels(world: WorldState, selection: readonly number[]): WorldVessel[] {
  const byId = new Map(world.vessels.map((v) => [v.id, v]))
  const out: WorldVessel[] = []
  for (const id of selection) {
    const v = byId.get(id)
    if (v) out.push(v)
  }
  return out
}

/** Last selected vessel is the primary target for single-vessel actions. */
export function primarySelection(world: WorldState, selection: readonly number[]): WorldVessel | undefined {
  const picked = selectedVessels(world, selection)
  return picked.at(-1)
}

/**
 * Right-click delete semantics: deleting a vessel that is part of a multi-selection
 * removes the whole selection; otherwise only the clicked vessel is removed.
 */
export function deleteTargets(selection: readonly number[], clickedId: number): number[] {
  if (selection.length > 1 && selection.includes(clickedId)) return [...selection]
  return [clickedId]
}

export function isAdditivePointer(e: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }): boolean {
  return !!(e.shiftKey || e.ctrlKey || e.metaKey)
}

// ---------------- Vessel summaries ----------------

export function vesselLiquidVolume(v: WorldVessel): number {
  return (v.chem.aqueous?.volumeMl ?? 0) + (v.chem.organic?.volumeMl ?? 0)
}

export function vesselGasTotalMmol(v: WorldVessel): number {
  let total = 0
  for (const value of Object.values(v.chem.gasMmol)) total += value
  return total
}

export function vesselHasLiquid(v: WorldVessel): boolean {
  return vesselLiquidVolume(v) > 0.05
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function formatMl(ml: number): string {
  if (!Number.isFinite(ml)) return '0 mL'
  if (ml >= 100) return `${ml.toFixed(0)} mL`
  if (ml >= 10) return `${ml.toFixed(1)} mL`
  if (ml >= 0.1) return `${ml.toFixed(2)} mL`
  return `${ml.toFixed(3)} mL`
}

// ---------------- Action gating ----------------

export interface BenchActionState {
  target?: WorldVessel
  targetCount: number
  heating: boolean
  sealed: boolean
  probeActive?: SensorKind
  canHeat: boolean
  canSeal: boolean
  canClear: boolean
  canWeigh: boolean
  canTare: boolean
  canShake: boolean
  canDrain: boolean
  canPour: boolean
  canFilter: boolean
  canDistill: boolean
  canFlameTest: boolean
  canSplintTest: boolean
  canIgnite: boolean
  canFillToMark: boolean
  canGrind: boolean
  canPrepareFilter: boolean
  canConnect: boolean
  canAddIndicator: boolean
  canSetSensor: boolean
  edges: ApparatusEdge[]
}

export function benchActionState(world: WorldState, selection: readonly number[]): BenchActionState {
  const picked = selectedVessels(world, selection)
  const target = picked.at(-1)
  const spec = target ? getApparatus(target.key) : undefined
  const heatSource = target ? isHeatSourceKey(target.key) : false
  const liquid = target ? vesselLiquidVolume(target) : 0
  const edges = target ? world.graph.edges.filter((e) => e.from.vesselId === target.id || e.to.vesselId === target.id) : []
  const probe = target?.probe?.active ? (target.probe.kind as SensorKind) : undefined
  return {
    target,
    targetCount: picked.length,
    heating: !!target && (heatSource ? !!target.on : !!target.heat?.active),
    sealed: !!target?.sealed,
    probeActive: probe,
    canHeat: !!target && (!!spec?.heatable || heatSource),
    canSeal: !!target && !!spec?.sealable,
    canClear: !!target,
    canWeigh: !!target,
    canTare: !!target,
    canShake: target?.key === 'sep',
    canDrain: !!target && liquid > 0.05,
    canPour: !!target && liquid > 0.05,
    canFilter: picked.length >= 2,
    canDistill: picked.length >= 2,
    canFlameTest: !!target,
    canSplintTest: !!target,
    canIgnite: !!target,
    canFillToMark: target?.key === 'vol',
    canGrind: target?.key === 'mortar' && target.chem.solids.length > 0,
    canPrepareFilter: target?.key === 'funnel',
    canConnect: world.vessels.length >= 2,
    canAddIndicator: !!target,
    canSetSensor: !!target,
    edges,
  }
}

// ---------------- Ports & connections ----------------

export const PORT_LABELS: Record<string, string> = {
  mouth: '瓶口',
  stopper: '塞孔',
  probe: '探头孔',
  sidearm: '支管',
  'gas-in-long': '长管进气',
  'gas-out-short': '短管出气',
  'coolant-in': '冷却水进',
  'coolant-out': '冷却水出',
  stem: '下端管口',
  tip: '尖嘴',
  top: '顶部',
  end0: '接口 A',
  end1: '接口 B',
  anode: '阳极',
  cathode: '阴极',
  inlet: '进气阀',
  outlet: '出气阀',
  hole: '塞孔',
  'hole-long': '长管孔',
  'hole-short': '短管孔',
  cover: '盖口',
  grip: '夹持位',
  arm: '夹臂',
  rod: '立柱',
  base: '底座',
  'neck-a': '颈口 A',
  'neck-b': '颈口 B',
  'vapor-in': '蒸气入口',
  'vapor-out': '蒸气出口',
  spout: '壶嘴',
  bowl: '口部',
  center: '中心',
  plunger: '活塞',
  dropper: '滴管口',
}

const PORT_KIND_LABELS: Record<string, string> = {
  opening: '瓶口',
  'stopper-hole': '塞孔',
  sidearm: '支管',
  'gas-in-long': '长管进气',
  'gas-out-short': '短管出气',
  'coolant-in': '冷却水进',
  'coolant-out': '冷却水出',
  'clamp-socket': '夹持位',
  'base-support': '支撑位',
  'probe-slot': '探头位',
}

export function portLabel(portId: string, kind?: string): string {
  return PORT_LABELS[portId] ?? (kind ? PORT_KIND_LABELS[kind] : undefined) ?? portId
}

const PORT_SHORT_LABELS: Record<string, string> = {
  mouth: '口',
  stopper: '塞',
  probe: '探',
  sidearm: '支',
  'gas-in-long': '长',
  'gas-out-short': '短',
  'coolant-in': '冷进',
  'coolant-out': '冷出',
  stem: '下口',
  tip: '尖',
  top: '顶',
  end0: 'A',
  end1: 'B',
  anode: '阳',
  cathode: '阴',
  inlet: '进',
  outlet: '出',
  hole: '孔',
  'hole-long': '长孔',
  'hole-short': '短孔',
  cover: '盖',
  grip: '夹',
  arm: '臂',
  rod: '柱',
  base: '座',
  'neck-a': 'A',
  'neck-b': 'B',
  'vapor-in': '汽进',
  'vapor-out': '汽出',
  spout: '嘴',
  bowl: '口',
  center: '中',
  plunger: '塞',
  dropper: '滴',
}

export function portShortLabel(portId: string, kind?: string): string {
  return PORT_SHORT_LABELS[portId] ?? (kind ? PORT_KIND_LABELS[kind]?.slice(0, 2) : undefined) ?? portId.slice(0, 2)
}

export const EDGE_KIND_OPTIONS: EdgeKind[] = ['gas-tube', 'liquid-drop', 'mount', 'coolant-hose', 'wire']

export const EDGE_KIND_LABELS: Record<EdgeKind, string> = {
  'gas-tube': '导气管',
  'liquid-drop': '液体引流',
  mount: '装配固定',
  'coolant-hose': '冷却水软管',
  wire: '导线',
}

export function edgeKindLabel(kind: EdgeKind): string {
  return EDGE_KIND_LABELS[kind] ?? kind
}

/** Ports for a vessel; falls back to the core-sim template when the graph has not been synced yet. */
export function vesselPortsFor(world: Pick<WorldState, 'graph'>, vessel: Pick<WorldVessel, 'id' | 'key'>): ApparatusPort[] {
  const ports = world.graph.ports[vessel.id]
  return ports && ports.length ? ports : defaultPortsFor(vessel.key)
}

export function portKindOf(world: Pick<WorldState, 'graph'>, vessel: Pick<WorldVessel, 'id' | 'key'>, portId: string): string | undefined {
  return vesselPortsFor(world, vessel).find((p) => p.id === portId)?.kind
}

export interface PortChipPosition {
  id: string
  x: number
  y: number
}

/**
 * Port handles sit in a row just above the vessel's top edge.
 * Coordinates are stage-centre relative px, matching vesselBox left/top.
 */
export function portChipLayout(
  box: { left: number; top: number; width: number; height: number },
  portIds: readonly string[],
): PortChipPosition[] {
  const n = portIds.length
  if (!n) return []
  const spacing = n <= 1 ? 0 : clamp(box.width / n, 24, 36)
  const y = box.top - box.height - 16
  return portIds.map((id, i) => ({
    id,
    x: round(box.left + (i - (n - 1) / 2) * spacing, 1),
    y: round(y, 1),
  }))
}

/**
 * Best connection kind for a pair of ports. Chemically meaningful defaults first:
 * cooling water, wires, gas handling, funnel/paper/thermometer mounting, liquid drops.
 */
export function preferredEdgeKind(
  from: Pick<WorldVessel, 'key'>,
  fromPort: Pick<ApparatusPort, 'id' | 'kind'>,
  to: Pick<WorldVessel, 'key'>,
  toPort: Pick<ApparatusPort, 'id' | 'kind'>,
): EdgeKind {
  const keys = new Set([from.key, to.key])
  if ([fromPort.kind, toPort.kind].some((k) => k === 'coolant-in' || k === 'coolant-out')) return 'coolant-hose'
  if (keys.has('electro')) return 'wire'
  if ([fromPort.kind, toPort.kind].some((k) => k === 'gas-in-long' || k === 'gas-out-short')) return 'gas-tube'
  if (keys.has('paper')) return 'mount'
  if (keys.has('thermo')) return 'mount'
  if (keys.has('funnel')) return 'mount'
  if (keys.has('long') || keys.has('sep')) return 'liquid-drop'
  if (keys.has('gasWash') || keys.has('gasBag') || keys.has('jar')) return 'gas-tube'
  if (fromPort.kind === 'sidearm' || toPort.kind === 'sidearm') return 'gas-tube'
  return 'gas-tube'
}

export function edgeCandidates(
  from: Pick<WorldVessel, 'key'>,
  fromPort: Pick<ApparatusPort, 'id' | 'kind'>,
  to: Pick<WorldVessel, 'key'>,
  toPort: Pick<ApparatusPort, 'id' | 'kind'>,
): EdgeKind[] {
  const preferred = preferredEdgeKind(from, fromPort, to, toPort)
  return [preferred, ...EDGE_KIND_OPTIONS.filter((k) => k !== preferred)]
}

export function makeEdgeId(from: PortRef, to: PortRef, kind: EdgeKind, taken?: Iterable<string>): string {
  const base = `edge-${from.vesselId}-${from.portId}-${to.vesselId}-${to.portId}-${kind}`
  const used = new Set(taken ?? [])
  if (!used.has(base)) return base
  let n = 2
  while (used.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

export function buildEdge(world: WorldState, from: PortRef, to: PortRef, kind: EdgeKind, submerged?: boolean): ApparatusEdge {
  return {
    id: makeEdgeId(from, to, kind, world.graph.edges.map((e) => e.id)),
    kind,
    from: { ...from },
    to: { ...to },
    sealed: true,
    ...(submerged !== undefined ? { submerged } : {}),
  }
}

export interface ConnectionSuggestion {
  edge?: ApparatusEdge
  kind?: EdgeKind
  reason?: string
}

/** Try to connect two specific ports; kind 'auto' picks the first valid chemistry-aware kind. */
export function suggestConnection(world: WorldState, from: PortRef, to: PortRef, kind: EdgeKind | 'auto' = 'auto'): ConnectionSuggestion {
  const fromVessel = world.vessels.find((v) => v.id === from.vesselId)
  const toVessel = world.vessels.find((v) => v.id === to.vesselId)
  if (!fromVessel || !toVessel) return { reason: '连接的容器不存在' }
  if (fromVessel.id === toVessel.id) return { reason: '不能将容器连接到自身' }
  const fromPort = vesselPortsFor(world, fromVessel).find((p) => p.id === from.portId)
  const toPort = vesselPortsFor(world, toVessel).find((p) => p.id === to.portId)
  if (!fromPort) return { reason: `${fromVessel.name} 没有端口 ${from.portId}` }
  if (!toPort) return { reason: `${toVessel.name} 没有端口 ${to.portId}` }
  const kinds = kind === 'auto' ? edgeCandidates(fromVessel, fromPort, toVessel, toPort) : [kind]
  let firstReason = ''
  for (const k of kinds) {
    // Long-neck funnels need their stem submerged; declare it when the target holds liquid.
    const submerged = k === 'liquid-drop' && (fromVessel.key === 'long' || toVessel.key === 'long') ? true : undefined
    const edge = buildEdge(world, from, to, k, submerged)
    const check = validateConnection(world, edge)
    if (check.ok) return { edge, kind: k }
    if (!firstReason) firstReason = check.reason ?? '连接无效'
  }
  return { reason: firstReason || '这两个端口无法连接' }
}

function portOrder(vessel: WorldVessel, port: ApparatusPort, asSource: boolean): number {
  const order: Record<string, number> = asSource
    ? {
        'gas-out-short': 0,
        sidearm: 1,
        mouth: 2,
        opening: 3,
        stopper: 4,
        'stopper-hole': 5,
        anode: 0,
        cathode: 1,
        'coolant-out': 0,
        'coolant-in': 1,
        stem: 0,
        tip: 2,
        end0: 0,
        end1: 2,
      }
    : {
        'gas-in-long': 0,
        opening: 1,
        mouth: 2,
        stopper: 3,
        'stopper-hole': 4,
        sidearm: 5,
        cathode: 0,
        anode: 0,
        'coolant-in': 0,
        'coolant-out': 1,
        probe: 6,
        'probe-slot': 6,
      }
  if (vessel.key === 'gasWash') return port.kind === 'gas-out-short' ? 0 : port.kind === 'gas-in-long' ? 0 : 5
  if (vessel.key === 'gasBag') return port.id === (asSource ? 'outlet' : 'inlet') ? 0 : 5
  if (vessel.key === 'sep' && asSource) return port.id === 'stem' ? 0 : 4
  if (vessel.key === 'paper' && !asSource) return port.id === 'center' ? 0 : 5
  return order[port.id] ?? order[port.kind] ?? 8
}

export function edgeLabel(world: WorldState, edge: ApparatusEdge): string {
  const from = world.vessels.find((v) => v.id === edge.from.vesselId)
  const to = world.vessels.find((v) => v.id === edge.to.vesselId)
  const fromText = from ? `${from.name}·${portLabel(edge.from.portId, portKindOf(world, from, edge.from.portId))}` : `#${edge.from.vesselId}·${edge.from.portId}`
  const toText = to ? `${to.name}·${portLabel(edge.to.portId, portKindOf(world, to, edge.to.portId))}` : `#${edge.to.vesselId}·${edge.to.portId}`
  return `${fromText} → ${toText}`
}

export function edgesForVessel(world: WorldState, vesselId: number): ApparatusEdge[] {
  return world.graph.edges.filter((e) => e.from.vesselId === vesselId || e.to.vesselId === vesselId)
}

/**
 * Choose the best ports automatically between two vessels (used by the "自动连接" button
 * and by drag-to-connect release on a vessel). Tries chemistry-aware kinds first.
 */
export function autoConnectVessels(world: WorldState, fromVesselId: number, toVesselId: number, kind: EdgeKind | 'auto' = 'auto'): ConnectionSuggestion {
  const fromVessel = world.vessels.find((v) => v.id === fromVesselId)
  const toVessel = world.vessels.find((v) => v.id === toVesselId)
  if (!fromVessel || !toVessel) return { reason: '连接的容器不存在' }
  if (fromVessel.id === toVessel.id) return { reason: '不能将容器连接到自身' }
  const fromPorts = [...vesselPortsFor(world, fromVessel)].sort((a, b) => portOrder(fromVessel, a, true) - portOrder(fromVessel, b, true))
  const toPorts = [...vesselPortsFor(world, toVessel)].sort((a, b) => portOrder(toVessel, a, false) - portOrder(toVessel, b, false))
  let firstReason = ''
  for (const fp of fromPorts) {
    for (const tp of toPorts) {
      const result = suggestConnection(world, { vesselId: fromVessel.id, portId: fp.id }, { vesselId: toVessel.id, portId: tp.id }, kind)
      if (result.edge) return result
      if (!firstReason && result.reason) firstReason = result.reason
    }
  }
  return { reason: firstReason || '这两件器材之间没有可用的连接方式' }
}

// ---------------- Quick add / indicators / sensors ----------------

export const QUICK_APPARATUS_KEYS = [
  'beaker',
  'flask',
  'tube',
  'cylinder',
  'lamp',
  'jar',
  'funnel',
  'sep',
  'distill',
  'evap',
  'stand',
  'dropper',
  'rod',
  'paper',
  'gasWash',
  'wide',
  'hotplate',
  'mortar',
] as const

export interface QuickApparatusItem {
  key: string
  name: string
  group: string
}

export function quickApparatusList(): QuickApparatusItem[] {
  const out: QuickApparatusItem[] = []
  for (const key of QUICK_APPARATUS_KEYS) {
    const spec = getApparatus(key)
    if (spec) out.push({ key, name: spec.name, group: spec.group })
  }
  return out
}

export const INDICATOR_OPTIONS = [
  { id: 'phenol', name: '酚酞', color: '#e2558f' },
  { id: 'litmus', name: '紫色石蕊', color: '#8a5cd6' },
  { id: 'methyl', name: '甲基橙', color: '#e08a1e' },
  { id: 'universal', name: '通用指示剂', color: '#3f9d6b' },
] as const

export const SENSOR_OPTIONS: ReadonlyArray<{ id: SensorKind; name: string; unit: string }> = [
  { id: 'temperature', name: '温度', unit: '°C' },
  { id: 'ph', name: 'pH', unit: '' },
  { id: 'pressure', name: '压强', unit: 'kPa' },
  { id: 'conductivity', name: '电导率', unit: 'mS/cm' },
  { id: 'voltage', name: '电压', unit: 'V' },
]

export function sensorLabel(kind: string): string {
  return SENSOR_OPTIONS.find((s) => s.id === kind)?.name ?? kind
}

/** Physical bench bounds used to clamp pan/zoom resets. */
export function defaultView(): BenchView {
  return { ...DEFAULT_VIEW }
}

/** True when a keyboard event originates from an editable control (so Bench shortcuts should ignore it). */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false
  const el = target as { tagName?: string; isContentEditable?: boolean }
  const tag = (el.tagName ?? '').toUpperCase()
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true
}

export interface FreeSpotBounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/** Wider placement region than core-sim's default; keeps vessels inside the visible bench on phone + desktop. */
export const FREE_SPOT_BOUNDS: FreeSpotBounds = { minX: -390, maxX: 390, minY: 28, maxY: 200 }

/**
 * Pick a non-overlapping bottom-center anchor for a new apparatus. Scans front rows first
 * and spreads outward from the centre so quick-added vessels stay visible and clickable.
 */
export function freeSpotFor(
  world: Pick<WorldState, 'vessels'>,
  key: string,
  bounds: FreeSpotBounds = FREE_SPOT_BOUNDS,
): { x: number; y: number } {
  const spec = getApparatus(key)
  const w = spec?.width ?? 130
  const h = spec?.height ?? 120
  const gap = 16
  const boxes = world.vessels.map((v) => {
    const s = getApparatus(v.key)
    const bw = s?.width ?? 130
    const bh = s?.height ?? 120
    return { left: v.x - bw / 2, right: v.x + bw / 2, top: v.y - bh, bottom: v.y }
  })
  const fits = (x: number, y: number): boolean => {
    if (x - w / 2 < bounds.minX || x + w / 2 > bounds.maxX) return false
    if (y > bounds.maxY || y - h < -360) return false
    const l = x - w / 2
    const r = x + w / 2
    const t = y - h
    const b = y
    return !boxes.some((bx) => l < bx.right + gap && r > bx.left - gap && t < bx.bottom + gap && b > bx.top - gap)
  }
  for (let y = bounds.maxY; y >= bounds.minY; y -= 24) {
    for (let off = 0; off <= Math.max(Math.abs(bounds.minX), Math.abs(bounds.maxX)); off += 24) {
      for (const x of off === 0 ? [0] : [off, -off]) {
        const sx = snapBenchCoord(x, 5)
        const sy = snapBenchCoord(y, 5)
        if (fits(sx, sy)) return { x: sx, y: sy }
      }
    }
  }
  const n = world.vessels.length
  const fallbackX = snapBenchCoord((n % 2 === 0 ? 1 : -1) * (120 + (n % 4) * 30), 5)
  return { x: clamp(fallbackX, bounds.minX + w / 2, bounds.maxX - w / 2), y: bounds.maxY }
}


/**
 * Visible bench region in world units for the current pan/zoom so quick-added vessels
 * land on-screen on both desktop and phone. Returns null when the pane is too small.
 */
export function placementBounds(
  viewport: { width: number; height: number },
  view: BenchView,
  effectiveZoom: number,
): FreeSpotBounds | null {
  if (!(viewport.width > 0) || !(viewport.height > 0) || !(effectiveZoom > 0)) return null
  const mobile = viewport.width < 640
  const halfW = (viewport.width / 2 - (mobile ? 8 : 16)) / effectiveZoom
  const halfH = (viewport.height / 2 - (mobile ? 76 : 84)) / effectiveZoom
  const cx = -view.x
  const cy = -view.y
  const minX = Math.max(-520, cx - halfW + 12)
  const maxX = Math.min(520, cx + halfW - 12)
  const maxY = Math.min(220, cy + halfH - 8)
  const minY = Math.max(-20, cy - halfH + 190)
  if (maxX - minX < 90) return null
  return { minX, maxX, minY: Math.min(minY, maxY), maxY }
}

// ---------------- NB Direct Physical Manipulation ----------------

export const STOPCOCK_OPTIONS: ReadonlyArray<{ id: 'closed' | 'half-drop' | 'slow' | 'fast' | 'stream'; label: string }> = [
  { id: 'closed', label: '关' },
  { id: 'half-drop', label: '半滴' },
  { id: 'slow', label: '慢' },
  { id: 'fast', label: '快' },
  { id: 'stream', label: '流' },
]

export const TOOL_KEYS = new Set([
  'matchstick',
  'match',
  'rod',
  'splint',
  'flame',
  'thermo',
  'meter',
  'ph',
  'litmus',
  'dropper',
  'brush',
  'cobaltGlass',
])

const CONTAINER_KEYS = new Set([
  'beaker',
  'flask',
  'tube',
  'sideTube',
  'round',
  'flat',
  'twoNeck',
  'distill',
  'evap',
  'crucible',
  'jar',
  'vol',
  'cylinder',
  'bottle',
  'wide',
  'amber',
  'dripBottle',
  'wash',
  'gasWash',
  'combust',
  'mortar',
  'water',
  'sep',
])

const DROP_SOURCE_KEYS = new Set(['buret', 'rubberBuret', 'sep', 'funnel', 'long'])

const RECEIVING_CONTAINER_KEYS = new Set([
  'beaker',
  'flask',
  'tube',
  'sideTube',
  'round',
  'flat',
  'twoNeck',
  'distill',
  'cylinder',
  'jar',
  'vol',
  'bottle',
  'wide',
  'amber',
  'evap',
  'mortar',
])

const SUPPORT_KEYS = new Set(['balance', 'beam', 'tripod', 'mesh', 'hotplate', 'bath', 'stand', 'ring', 'buretClamp'])

export const OPENABLE_KEYS = new Set(['bottle', 'wide', 'amber', 'jar', 'flask', 'round', 'distill', 'twoNeck', 'gasWash', 'sep'])

export function isToolKey(key: string): boolean {
  return TOOL_KEYS.has(key)
}

export function isOpenableKey(key: string): boolean {
  return OPENABLE_KEYS.has(key)
}

export function isContainerKey(key: string): boolean {
  return CONTAINER_KEYS.has(key) || !!getApparatus(key)?.vessel
}

export function vesselTotalSolidMmol(v: WorldVessel): number {
  let total = 0
  for (const s of v.chem.solids) {
    if (!s.coatingOn && s.mmol > 1e-6) total += s.mmol
  }
  return total
}

export function vesselHasSolids(v: WorldVessel): boolean {
  return vesselTotalSolidMmol(v) > 1e-5
}

export function vesselHasPourableContent(v: WorldVessel): boolean {
  return vesselHasLiquid(v) || vesselHasSolids(v)
}

/** Convert browser client coordinates into clamped bench world coordinates. */
export function worldFromClientPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  effView: BenchView,
): { x: number; y: number } {
  const offX = clientX - rect.left - rect.width / 2
  const offY = clientY - rect.top - rect.height / 2
  const raw = screenToBench(offX, offY, effView, effView.zoom)
  return {
    x: clamp(snapBenchCoord(raw.x, 5), BENCH_X_MIN, BENCH_X_MAX),
    y: clamp(snapBenchCoord(raw.y, 5), BENCH_Y_MIN, BENCH_Y_MAX),
  }
}

export interface SnapTarget {
  x: number
  y: number
  targetId: number
  targetName: string
  edgeKind: 'mount' | 'liquid-drop'
  label: string
}

/** Compute NB magnetic spatial snapping for supports, clamps, balances, funnels, and drop-sources. */
export function computeSnapTarget(
  world: Pick<WorldState, 'vessels'>,
  dragging: Pick<WorldVessel, 'id' | 'key'>,
  rawX: number,
  rawY: number,
): SnapTarget | null {
  const dKey = dragging.key
  let best: (SnapTarget & { dist: number }) | null = null

  const consider = (cand: SnapTarget, dist: number) => {
    if (!best || dist < best.dist) {
      best = { ...cand, dist }
    }
  }

  for (const t of world.vessels) {
    if (t.id === dragging.id) continue
    const tSpec = getApparatus(t.key)
    const tH = tSpec?.height ?? 110
    const dx = Math.abs(rawX - t.x)

    // Filter paper snaps into funnel cone
    if (dKey === 'paper' && t.key === 'funnel') {
      const targetY = t.y - Math.round(tH * 0.42)
      const dist = Math.hypot(rawX - t.x, rawY - targetY)
      if (dx <= 68 && Math.abs(rawY - targetY) <= 72) {
        consider(
          {
            x: t.x,
            y: targetY,
            targetId: t.id,
            targetName: t.name,
            edgeKind: 'mount',
            label: `松手放入 ${t.name}`,
          },
          dist,
        )
      }
      continue
    }

    // Drop sources (buret / sep / funnel / long) align directly above a receiving container or clamp onto stand
    if (DROP_SOURCE_KEYS.has(dKey)) {
      if (t.key === 'stand' || t.key === 'buretClamp' || t.key === 'ring') {
        const snapX = t.key === 'stand' ? t.x + 28 : t.x
        const snapY = clamp(Math.round(rawY / 5) * 5, BENCH_Y_MIN, Math.max(BENCH_Y_MIN, t.y - 48))
        const dist = Math.hypot(rawX - snapX, rawY - snapY)
        if (Math.abs(rawX - snapX) <= 74 && rawY <= t.y + 10 && rawY >= t.y - tH - 60) {
          consider(
            {
              x: clamp(snapX, BENCH_X_MIN, BENCH_X_MAX),
              y: snapY,
              targetId: t.id,
              targetName: t.name,
              edgeKind: 'mount',
              label: `松手固定至 ${t.name}`,
            },
            dist,
          )
        }
      } else if (RECEIVING_CONTAINER_KEYS.has(t.key)) {
        const snapY = clamp(Math.round(t.y - tH - 22), BENCH_Y_MIN, BENCH_Y_MAX)
        const dist = Math.hypot(rawX - t.x, rawY - snapY)
        if (dx <= 66 && rawY < t.y - 20 && rawY >= t.y - tH - 120) {
          consider(
            {
              x: t.x,
              y: snapY,
              targetId: t.id,
              targetName: t.name,
              edgeKind: 'liquid-drop',
              label: `松手对准 ${t.name} 滴加`,
            },
            dist,
          )
        }
      }
      continue
    }

    // Heat sources snap centered directly beneath a supported/heatable vessel, tripod, or mesh
    if (isHeatSourceKey(dKey) && dKey !== 'bath' && dKey !== 'hotplate') {
      const canHeatAbove = t.key === 'tripod' || t.key === 'mesh' || (isContainerKey(t.key) && !!tSpec?.heatable)
      if (canHeatAbove && dx <= 64 && rawY >= t.y - 10 && rawY <= t.y + 110) {
        const snapY = clamp(Math.round(t.y + (t.key === 'tripod' ? 6 : 62)), BENCH_Y_MIN, BENCH_Y_MAX)
        const dist = Math.hypot(rawX - t.x, rawY - snapY)
        consider(
          {
            x: t.x,
            y: snapY,
            targetId: t.id,
            targetName: t.name,
            edgeKind: 'mount',
            label: `松手置于 ${t.name} 下方加热`,
          },
          dist,
        )
      }
      continue
    }

    // Containers snap onto balances, tripods, wire gauze, hotplates, water baths, stands/rings
    if (isContainerKey(dKey) && !SUPPORT_KEYS.has(dKey)) {
      if (t.key === 'balance' || t.key === 'beam') {
        const snapY = clamp(Math.round(t.y - 24), BENCH_Y_MIN, BENCH_Y_MAX)
        const dist = Math.hypot(rawX - t.x, rawY - snapY)
        if (dx <= 68 && rawY >= t.y - 105 && rawY <= t.y + 20) {
          consider(
            {
              x: t.x,
              y: snapY,
              targetId: t.id,
              targetName: t.name,
              edgeKind: 'mount',
              label: `松手放上 ${t.name} 称量`,
            },
            dist,
          )
        }
      } else if (t.key === 'mesh' || t.key === 'tripod' || t.key === 'hotplate' || t.key === 'bath') {
        const off = t.key === 'tripod' ? Math.round(tH * 0.62) : t.key === 'hotplate' ? 28 : t.key === 'bath' ? 18 : 8
        const snapY = clamp(Math.round(t.y - off), BENCH_Y_MIN, BENCH_Y_MAX)
        const dist = Math.hypot(rawX - t.x, rawY - snapY)
        if (dx <= 68 && rawY >= t.y - tH - 60 && rawY <= t.y + 18) {
          consider(
            {
              x: t.x,
              y: snapY,
              targetId: t.id,
              targetName: t.name,
              edgeKind: 'mount',
              label: `松手架于 ${t.name} 上`,
            },
            dist,
          )
        }
      } else if (t.key === 'stand' || t.key === 'ring' || t.key === 'buretClamp') {
        const snapX = t.key === 'stand' ? t.x + 28 : t.x
        const snapY = clamp(Math.round(t.y - 68), BENCH_Y_MIN, BENCH_Y_MAX)
        const dist = Math.hypot(rawX - snapX, rawY - snapY)
        if (Math.abs(rawX - snapX) <= 64 && rawY >= t.y - tH - 20 && rawY <= t.y + 12) {
          consider(
            {
              x: clamp(snapX, BENCH_X_MIN, BENCH_X_MAX),
              y: snapY,
              targetId: t.id,
              targetName: t.name,
              edgeKind: 'mount',
              label: `松手固定至 ${t.name}`,
            },
            dist,
          )
        }
      }
    }
  }

  if (!best) return null
  const result = best as SnapTarget & { dist: number }
  return {
    x: result.x,
    y: result.y,
    targetId: result.targetId,
    targetName: result.targetName,
    edgeKind: result.edgeKind,
    label: result.label,
  }
}

export interface PourTarget {
  target: WorldVessel
  side: 'left' | 'right'
  tiltDeg: number
  parkX: number
  parkY: number
  label: string
}

/** Detect when a dragged vessel holding liquid or solids hovers over another open container to pour. */
export function findPourTarget(
  world: Pick<WorldState, 'vessels'>,
  source: WorldVessel,
  rawX: number,
  rawY: number,
): PourTarget | null {
  if (isToolKey(source.key) || source.key === 'dropper') return null
  if (source.key === 'long') return null
  if (!vesselHasPourableContent(source)) return null
  let best: { target: WorldVessel; dist: number } | null = null
  for (const t of world.vessels) {
    if (t.id === source.id) continue
    if (t.sealed) continue
    if (!isContainerKey(t.key) && t.key !== 'funnel' && t.key !== 'long') continue
    if (isHeatSourceKey(t.key)) continue
    const tH = getApparatus(t.key)?.height ?? 110
    const dx = Math.abs(rawX - t.x)
    if (dx <= 76 && rawY <= t.y + 12 && rawY >= t.y - tH - 92) {
      const dist = Math.hypot(rawX - t.x, rawY - (t.y - tH * 0.6))
      if (!best || dist < best.dist) best = { target: t, dist }
    }
  }
  if (!best) return null
  const t = best.target
  const side: 'left' | 'right' = rawX <= t.x ? 'left' : 'right'
  const tiltDeg = side === 'left' ? 38 : -38
  const offset = Math.max(76, ((getApparatus(t.key)?.width ?? 100) + (getApparatus(source.key)?.width ?? 100)) * 0.48)
  const parkX = clamp(snapBenchCoord(t.x + (side === 'left' ? -offset : offset), 5), BENCH_X_MIN, BENCH_X_MAX)
  const parkY = clamp(snapBenchCoord(t.y - 34, 5), BENCH_Y_MIN, BENCH_Y_MAX)
  return {
    target: t,
    side,
    tiltDeg,
    parkX,
    parkY,
    label: `松手倾倒至 ${t.name}`,
  }
}

export interface ToolTarget {
  target: WorldVessel
  label: string
}

export function toolDropLabel(tool: WorldVessel, target: WorldVessel): string | null {
  const k = tool.key
  if (k === 'matchstick') {
    if (isHeatSourceKey(target.key)) return `松手点燃 ${target.name}`
    if (isContainerKey(target.key)) return `松手引燃 ${target.name}`
    return null
  }
  if (k === 'match' || k === 'splint') {
    if (isHeatSourceKey(target.key)) return `松手点燃 ${target.name}`
    if (isContainerKey(target.key)) return `松手木条检验 ${target.name}`
    return null
  }
  if (k === 'rod') return isContainerKey(target.key) ? `松手搅拌 ${target.name}` : null
  if (k === 'flame') return isContainerKey(target.key) ? `松手焰色反应 · ${target.name}` : null
  if (k === 'thermo') return isContainerKey(target.key) ? `松手测温 · ${target.name}` : null
  if (k === 'meter') return isContainerKey(target.key) ? `松手接入 pH 计 · ${target.name}` : null
  if (k === 'ph') return isContainerKey(target.key) ? `松手用 pH 试纸测 ${target.name}` : null
  if (k === 'litmus') return isContainerKey(target.key) ? `松手用石蕊试纸测 ${target.name}` : null
  if (k === 'dropper') {
    if (!isContainerKey(target.key)) return null
    return vesselHasLiquid(tool) ? `松手向 ${target.name} 滴入 1 滴` : `松手从 ${target.name} 吸取液体`
  }
  if (k === 'brush') return isContainerKey(target.key) ? `松手清洗 ${target.name}` : null
  return null
}

/** Find a compatible vessel underneath a dragged laboratory tool. */
export function findToolTarget(
  world: Pick<WorldState, 'vessels'>,
  tool: WorldVessel,
  rawX: number,
  rawY: number,
): ToolTarget | null {
  if (!isToolKey(tool.key) || tool.key === 'cobaltGlass') return null
  let best: (ToolTarget & { dist: number }) | null = null
  for (const t of world.vessels) {
    if (t.id === tool.id) continue
    const label = toolDropLabel(tool, t)
    if (!label) continue
    const tH = getApparatus(t.key)?.height ?? 110
    const dx = Math.abs(rawX - t.x)
    if (dx <= 66 && rawY <= t.y + 18 && rawY >= t.y - tH - 58) {
      const dist = Math.hypot(rawX - t.x, rawY - (t.y - tH * 0.5))
      if (!best || dist < best.dist) best = { target: t, label, dist }
    }
  }
  return best ? { target: best.target, label: best.label } : null
}


