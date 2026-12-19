import type { ApparatusEdge, ApparatusGraph, ApparatusPort, PortKind, WorldState, WorldVessel } from '../types'
import { getApparatus, portTemplates } from '../catalog/apparatus'

export type GraphState = Pick<WorldState, 'vessels' | 'graph'> & { metadata?: Record<string, unknown> }
export interface ConnectionCheck { ok: boolean; reason?: string }
export interface DistillationCheck extends ConnectionCheck { complete: boolean; missing?: string[]; condenserId?: number; thermometerId?: number; heatSourceId?: number }

const clonePort = (port: ApparatusPort): ApparatusPort => ({
  ...port,
  localPos: [...port.localPos] as [number, number, number],
  normal: [...port.normal] as [number, number, number],
  connectedEdgeIds: [...port.connectedEdgeIds],
})

export function defaultPortsFor(key: string): ApparatusPort[] {
  return portTemplates(key)
}

export function ensurePorts(graph: ApparatusGraph, vesselId: number, key: string): ApparatusGraph {
  if (graph.ports[vesselId]?.length) return graph
  return { ...graph, ports: { ...graph.ports, [vesselId]: defaultPortsFor(key) } }
}

export function syncGraphPorts(vessels: readonly WorldVessel[], graph: ApparatusGraph): ApparatusGraph {
  const ports: Record<number, ApparatusPort[]> = { ...graph.ports }
  const alive = new Set(vessels.map((v) => v.id))
  for (const id of Object.keys(ports)) {
    if (!alive.has(Number(id))) delete ports[Number(id)]
  }
  for (const vessel of vessels) {
    if (!ports[vessel.id]?.length) ports[vessel.id] = defaultPortsFor(vessel.key)
  }
  const edges = graph.edges.filter((edge) => alive.has(edge.from.vesselId) && alive.has(edge.to.vesselId))
  // Rebuild edge back-references deterministically from the authoritative edge list.
  for (const id of Object.keys(ports)) {
    for (const port of ports[Number(id)]) port.connectedEdgeIds = []
  }
  for (const edge of edges) {
    const from = ports[edge.from.vesselId]?.find((port) => port.id === edge.from.portId)
    const to = ports[edge.to.vesselId]?.find((port) => port.id === edge.to.portId)
    if (from && !from.connectedEdgeIds.includes(edge.id)) from.connectedEdgeIds.push(edge.id)
    if (to && !to.connectedEdgeIds.includes(edge.id)) to.connectedEdgeIds.push(edge.id)
  }
  return { ports, edges }
}

export function vesselPorts(state: Pick<WorldState, 'graph'>, vessel: Pick<WorldVessel, 'id' | 'key'>): ApparatusPort[] {
  return state.graph.ports[vessel.id]?.length ? state.graph.ports[vessel.id] : defaultPortsFor(vessel.key)
}

export function findPort(state: Pick<WorldState, 'graph'>, vessel: Pick<WorldVessel, 'id' | 'key'>, portId: string): ApparatusPort | undefined {
  return vesselPorts(state, vessel).find((port) => port.id === portId)
}

export function addEdge(graph: ApparatusGraph, edge: ApparatusEdge): ApparatusGraph {
  const copy: ApparatusGraph = {
    ports: Object.fromEntries(Object.entries(graph.ports).map(([id, ports]) => [Number(id), ports.map(clonePort)])),
    edges: graph.edges.map((e) => ({ ...e, from: { ...e.from }, to: { ...e.to } })),
  }
  if (!edge.id || !edge.from || !edge.to) throw new Error('连接边缺少端点信息')
  if (edge.from.vesselId === edge.to.vesselId) throw new Error('不能将容器连接到自身')
  const existingIndex = copy.edges.findIndex((e) => e.id === edge.id)
  if (existingIndex >= 0) copy.edges.splice(existingIndex, 1)
  const duplicate = copy.edges.find(
    (e) =>
      e.kind === edge.kind &&
      ((e.from.vesselId === edge.from.vesselId && e.from.portId === edge.from.portId && e.to.vesselId === edge.to.vesselId && e.to.portId === edge.to.portId) ||
        (edge.kind !== 'gas-tube' && e.from.vesselId === edge.to.vesselId && e.from.portId === edge.to.portId && e.to.vesselId === edge.from.vesselId && e.to.portId === edge.from.portId)),
  )
  if (duplicate) return syncGraphPortsFromEdges(copy)
  copy.edges.push({ ...edge, from: { ...edge.from }, to: { ...edge.to } })
  return syncGraphPortsFromEdges(copy)
}

function syncGraphPortsFromEdges(graph: ApparatusGraph): ApparatusGraph {
  for (const ports of Object.values(graph.ports)) {
    for (const port of ports) port.connectedEdgeIds = []
  }
  for (const edge of graph.edges) {
    const from = graph.ports[edge.from.vesselId]?.find((port) => port.id === edge.from.portId)
    const to = graph.ports[edge.to.vesselId]?.find((port) => port.id === edge.to.portId)
    if (from && !from.connectedEdgeIds.includes(edge.id)) from.connectedEdgeIds.push(edge.id)
    if (to && !to.connectedEdgeIds.includes(edge.id)) to.connectedEdgeIds.push(edge.id)
  }
  return graph
}

export function removeEdge(graph: ApparatusGraph, edgeId: string): ApparatusGraph {
  if (!graph.edges.some((edge) => edge.id === edgeId)) return graph
  return syncGraphPortsFromEdges({
    ports: Object.fromEntries(Object.entries(graph.ports).map(([id, ports]) => [Number(id), ports.map(clonePort)])),
    edges: graph.edges.filter((edge) => edge.id !== edgeId).map((edge) => ({ ...edge, from: { ...edge.from }, to: { ...edge.to } })),
  })
}

const GAS_EMIT_PORTS: PortKind[] = ['gas-out-short', 'sidearm', 'stopper-hole', 'opening']
const GAS_ACCEPT_PORTS: PortKind[] = ['gas-in-long', 'opening', 'stopper-hole', 'sidearm']

function liquidVolume(vessel: WorldVessel): number {
  return (vessel.chem.aqueous?.volumeMl ?? 0) + (vessel.chem.organic?.volumeMl ?? 0)
}

function hasLiquid(vessel: WorldVessel): boolean {
  return liquidVolume(vessel) > 0.05
}

export function validateConnection(state: GraphState, edge: ApparatusEdge): ConnectionCheck {
  const fromVessel = state.vessels.find((v) => v.id === edge.from.vesselId)
  const toVessel = state.vessels.find((v) => v.id === edge.to.vesselId)
  if (!fromVessel || !toVessel) return { ok: false, reason: '连接的容器不存在' }
  if (fromVessel.id === toVessel.id) return { ok: false, reason: '不能将容器连接到自身' }
  const from = findPort(state, fromVessel, edge.from.portId)
  const to = findPort(state, toVessel, edge.to.portId)
  if (!from) return { ok: false, reason: `${fromVessel.name} 没有端口 ${edge.from.portId}` }
  if (!to) return { ok: false, reason: `${toVessel.name} 没有端口 ${edge.to.portId}` }
  const fromSpec = getApparatus(fromVessel.key)
  const toSpec = getApparatus(toVessel.key)
  if (!fromSpec || !toSpec) return { ok: false, reason: '未知器材类型' }
  const sealedVessel = (vessel: WorldVessel, port: ApparatusPort) => vessel.sealed && port.kind !== 'stopper-hole' && port.kind !== 'probe-slot' && port.kind !== 'coolant-in' && port.kind !== 'coolant-out'
  if (sealedVessel(fromVessel, from)) return { ok: false, reason: `${fromVessel.name} 已盖紧，请先打开容器或使用塞孔连接` }
  if (sealedVessel(toVessel, to)) return { ok: false, reason: `${toVessel.name} 已盖紧，请先打开容器或使用塞孔连接` }

  const duplicate = state.graph.edges.find(
    (other) =>
      other.id !== edge.id &&
      other.kind === edge.kind &&
      other.from.vesselId === edge.from.vesselId &&
      other.from.portId === edge.from.portId &&
      other.to.vesselId === edge.to.vesselId &&
      other.to.portId === edge.to.portId,
  )
  if (duplicate) return { ok: false, reason: '这两个端口已经连接' }

  switch (edge.kind) {
    case 'gas-tube': {
      if (fromVessel.key === 'long' || toVessel.key === 'long') return { ok: false, reason: '长颈漏斗仅用于加液/液封，不能作为导气通道' }
      if (!GAS_EMIT_PORTS.includes(from.kind)) return { ok: false, reason: '该端口不能作为导气出口' }
      if (!GAS_ACCEPT_PORTS.includes(to.kind)) return { ok: false, reason: '该端口不能接入导气管' }
      if (fromVessel.key === 'sep') return { ok: false, reason: '分液漏斗不能直接作为导气出口，请通过瓶塞短管导气' }
      if (toVessel.key === 'gasWash' && edge.to.portId !== 'gas-in-long') return { ok: false, reason: '洗气瓶应长进短出：进气必须接长管' }
      if (fromVessel.key === 'gasWash' && edge.from.portId !== 'gas-out-short') return { ok: false, reason: '洗气瓶应长进短出：出气必须接短管' }
      if (fromVessel.key === 'gasBag' && edge.from.portId !== 'outlet') return { ok: false, reason: '集气囊应从出气阀导出气体' }
      if (toVessel.key === 'gasBag' && edge.to.portId !== 'inlet') return { ok: false, reason: '集气囊应从进气阀收集气体' }
      if (toVessel.sealed && edge.to.portId === 'opening') return { ok: false, reason: `${toVessel.name} 已密封，导管需通过塞孔接入` }
      return { ok: true }
    }
    case 'coolant-hose': {
      const coolIn = (vessel: WorldVessel, port: ApparatusPort) => vessel.key === 'condenser' && port.kind === 'coolant-in'
      const coolOut = (vessel: WorldVessel, port: ApparatusPort) => vessel.key === 'condenser' && port.kind === 'coolant-out'
      const inletOk = edge.to.portId === 'coolant-in' ? portKindIs(to, 'coolant-in') && fromVessel.key !== 'condenser' : false
      const outletOk = edge.from.portId === 'coolant-out' ? portKindIs(from, 'coolant-out') && toVessel.key !== 'condenser' : false
      if (coolIn(toVessel, to) && fromVessel.key === 'condenser') return { ok: false, reason: '冷却水应下进上出，请从冷凝管下端进水' }
      if (coolOut(fromVessel, from) && toVessel.key === 'condenser') return { ok: false, reason: '冷却水应下进上出，请从上端出水' }
      if (inletOk || outletOk) return { ok: true }
      if (from.kind === 'coolant-in' || from.kind === 'coolant-out' || to.kind === 'coolant-in' || to.kind === 'coolant-out')
        return { ok: false, reason: '冷却水应下进上出：进水接冷凝管下端，出水接上端' }
      return { ok: false, reason: '冷却水软管只能连接冷凝管的冷却水端口' }
    }
    case 'mount': {
      const support = (_vessel: WorldVessel, spec: ReturnType<typeof getApparatus>) => !!spec && (spec.supports || spec.role === 'clamp')
      const specialPaper = fromVessel.key === 'paper' || toVessel.key === 'paper'
      const thermometer = fromVessel.key === 'thermo' || toVessel.key === 'thermo'
      if (specialPaper) {
        const funnel = fromVessel.key === 'paper' ? toVessel : fromVessel
        if (funnel.key !== 'funnel') return { ok: false, reason: '滤纸只能放置在漏斗中' }
        return { ok: true }
      }
      if (thermometer) {
        const target = fromVessel.key === 'thermo' ? toVessel : fromVessel
        if (!(target.key === 'distill' || target.key === 'flask' || target.key === 'round' || target.key === 'beaker' || target.key === 'tube'))
          return { ok: false, reason: '温度计应插入反应容器或蒸馏烧瓶' }
        return { ok: true }
      }
      if (fromVessel.key === 'funnel' || toVessel.key === 'funnel' || fromVessel.key === 'buchner' || toVessel.key === 'buchner') {
        const other = (fromVessel.key === 'funnel' || fromVessel.key === 'buchner') ? toVessel : fromVessel
        if (!['beaker', 'flask', 'suction', 'evap', 'stand', 'ring', 'tripod', 'mesh', 'clip'].includes(other.key))
          return { ok: false, reason: '漏斗应架在烧杯/锥形瓶/吸滤瓶等接收容器或支撑装置上' }
        return { ok: true }
      }
      // Heat sources mount beneath vessels (lamp/burner/hotplate under a heated container).
      for (const [a, b] of [[fromVessel, toVessel], [toVessel, fromVessel]] as const) {
        const aSpec = getApparatus(a.key)
        const bSpec = getApparatus(b.key)
        if (aSpec?.heatSource && (bSpec?.heatable || bSpec?.vessel || bSpec?.supports)) return { ok: true }
      }
      const fromSupport = support(fromVessel, fromSpec)
      const toSupport = support(toVessel, toSpec)
      if (!fromSupport && !toSupport) return { ok: false, reason: '器材连接缺少铁架台/铁圈/铁夹等支撑件' }
      const otherOk = (_vessel: WorldVessel, spec: ReturnType<typeof getApparatus>, isSupport: boolean) =>
        isSupport ? !!spec && (spec.supports || spec.role === 'clamp' || spec.clampable || spec.vessel) : !!spec && (spec.clampable || spec.vessel)
      if (fromSupport && !otherOk(toVessel, toSpec, toSupport)) return { ok: false, reason: `${toVessel.name} 不能固定在支撑装置上` }
      if (toSupport && !otherOk(fromVessel, fromSpec, fromSupport)) return { ok: false, reason: `${fromVessel.name} 不能固定在支撑装置上` }
      return { ok: true }
    }
    case 'liquid-drop': {
      if (fromVessel.key === 'long') {
        if (!edge.submerged && !hasLiquid(toVessel)) return { ok: false, reason: '长颈漏斗下端未伸入液面（未形成液封）' }
        return { ok: true }
      }
      const drainPorts: PortKind[] = ['sidearm', 'opening', 'stopper-hole', 'probe-slot']
      if (!drainPorts.includes(from.kind) && !((fromVessel.key === 'funnel' || fromVessel.key === 'buchner') && edge.from.portId === 'stem')) {
        return { ok: false, reason: '该端口不能用于液体引流' }
      }
      return { ok: true }
    }
    case 'wire': {
      const electrical = new Set(['electro', 'ammeter', 'voltmeter', 'saltBridge'])
      const hasElectric = electrical.has(fromVessel.key) || electrical.has(toVessel.key)
      if (!hasElectric) return { ok: false, reason: '导线必须连接到电解装置、电流表、电压表或盐桥' }
      if (fromVessel.key === 'electro' && toVessel.key === 'electro') return { ok: false, reason: '不能将电解装置的导线直接短接' }
      const okPort = (port: ApparatusPort) => port.kind === 'probe-slot' || port.kind === 'opening' || port.kind === 'stopper-hole'
      if (!okPort(from) || !okPort(to)) return { ok: false, reason: '导线应接入容器内的电极或仪表接线柱' }
      return { ok: true }
    }
    default:
      return { ok: false, reason: '未知的连接类型' }
  }
}

function portKindIs(port: ApparatusPort, kind: PortKind): boolean {
  return port.kind === kind
}

function hasPortEdgeKind(state: GraphState, vesselId: number, portId: string, kinds: ApparatusEdge['kind'][]): boolean {
  return state.graph.edges.some(
    (edge) =>
      kinds.includes(edge.kind) &&
      ((edge.from.vesselId === vesselId && edge.from.portId === portId) || (edge.to.vesselId === vesselId && edge.to.portId === portId)),
  )
}

export function paperFittedTo(state: GraphState, funnel: WorldVessel): boolean {
  for (const edge of state.graph.edges) {
    if (edge.kind !== 'mount') continue
    const a = state.vessels.find((v) => v.id === edge.from.vesselId)
    const b = state.vessels.find((v) => v.id === edge.to.vesselId)
    if (!a || !b) continue
    if ((a.key === 'paper' && b.id === funnel.id) || (b.key === 'paper' && a.id === funnel.id)) return true
  }
  if (funnel.legacy && Array.isArray(funnel.legacy.paperIds) && (funnel.legacy.paperIds as number[]).length) return true
  if (funnel.legacy?.folded === true) return true
  for (const vessel of state.vessels) {
    if (vessel.key !== 'paper') continue
    if (vessel.legacy?.holder === funnel.id) return true
    if (vessel.holder === funnel.id) return true
  }
  return false
}

export function paperOnFunnel(state: GraphState, funnel: WorldVessel): WorldVessel | undefined {
  for (const edge of state.graph.edges) {
    if (edge.kind !== 'mount') continue
    if (edge.from.vesselId !== funnel.id && edge.to.vesselId !== funnel.id) continue
    const otherId = edge.from.vesselId === funnel.id ? edge.to.vesselId : edge.from.vesselId
    const other = state.vessels.find((v) => v.id === otherId)
    if (other?.key === 'paper') return other
  }
  return state.vessels.find((v) => v.key === 'paper' && (v.legacy?.holder === funnel.id || v.holder === funnel.id))
}

export function funnelOverReceiver(state: GraphState, funnel: WorldVessel, receiver: WorldVessel): boolean {
  if (receiver.key === 'funnel') return true
  if (funnel.holder === receiver.id || funnel.legacy?.holder === receiver.id) return true
  for (const edge of state.graph.edges) {
    if (edge.kind !== 'mount' && edge.kind !== 'liquid-drop') continue
    const a = edge.from.vesselId
    const b = edge.to.vesselId
    if ((a === funnel.id && b === receiver.id) || (b === funnel.id && a === receiver.id)) return true
  }
  return false
}

export interface FiltrationDiagnosis {
  ok: boolean
  reasons: string[]
  funnelId?: number
  paperId?: number
  receiverId?: number
}

/** Detailed filtration validation: funnel + folded/wet paper + wall contact + glass rod guidance. */
export function filtrationDiagnosis(state: GraphState, fromId: number, toId: number): FiltrationDiagnosis {
  const from = state.vessels.find((v) => v.id === fromId)
  const to = state.vessels.find((v) => v.id === toId)
  const reasons: string[] = []
  const legacyAssume = state.metadata?.migratedFrom === 1
  if (!from || !to) return { ok: false, reasons: ['过滤容器不存在'] }
  const sourceHasMaterial = liquidVolume(from) > 0 || from.chem.solids.length > 0 || Object.keys(from.chem.aqueous?.species ?? {}).length > 0
  if (!sourceHasMaterial) reasons.push('源容器中没有可过滤的混合物')
  if (to.key !== 'funnel' && !to.capMl) reasons.push('接收容器无效')
  const candidates = state.vessels.filter((v) => v.key === 'funnel')
  let chosen: WorldVessel | undefined
  if (to.key === 'funnel') chosen = to
  else chosen = candidates.find((funnel) => funnelOverReceiver(state, funnel, to))
  if (!chosen) {
    reasons.push('缺少漏斗或漏斗未架在接收容器上')
    return { ok: false, reasons, receiverId: to.id }
  }
  const paper = paperOnFunnel(state, chosen)
  const folded = paper?.legacy?.folded === true || chosen.legacy?.folded === true
  const wet = paper?.legacy?.wet === true || chosen.legacy?.wet === true || legacyAssume
  const wall = chosen.legacy?.touchingWall === true || legacyAssume
  const rodGuided = chosen.legacy?.rodGuided === true || legacyAssume ||
    state.vessels.some((v) => v.key === 'rod' && (v.holder === chosen!.id || state.graph.edges.some((e) => (e.from.vesselId === v.id && e.to.vesselId === chosen!.id) || (e.to.vesselId === v.id && e.from.vesselId === chosen!.id))))
  if (!paper && !(chosen.legacy?.folded === true && chosen.key === 'funnel')) reasons.push('缺少滤纸')
  if (!folded) reasons.push('滤纸未折叠')
  if (!wet) reasons.push('滤纸未润湿')
  if (!funnelOverReceiver(state, chosen, to)) reasons.push('漏斗下端未紧靠接收容器内壁')
  if (!wall) reasons.push('漏斗下端未贴壁')
  if (!rodGuided) reasons.push('缺少玻璃棒引流')
  const receiverId = to.key === 'funnel' && to.id === chosen.id
    ? state.vessels.find((v) => v.id !== chosen!.id && v.id !== paper?.id && state.graph.edges.some((e) => (e.kind === 'mount' || e.kind === 'liquid-drop') && ((e.from.vesselId === chosen!.id && e.to.vesselId === v.id) || (e.to.vesselId === chosen!.id && e.from.vesselId === v.id))))?.id
    : to.id
  return { ok: reasons.length === 0, reasons, funnelId: chosen.id, paperId: paper?.id, receiverId }
}

/** Filtering requires funnel + folded/wet filter paper + wall contact + glass rod guidance. */
export function validateFiltration(state: GraphState, fromId: number, toId: number): boolean {
  return filtrationDiagnosis(state, fromId, toId).ok
}

/** Condenser coolant must connect lower inlet and upper outlet with hoses (下进上出). */
export function coolantConnected(graph: Pick<ApparatusGraph, 'edges'>, vesselId: number): boolean {
  let inlet = false
  let outlet = false
  for (const edge of graph.edges) {
    if (edge.kind !== 'coolant-hose' && edge.kind !== 'gas-tube') continue
    if (edge.to.vesselId === vesselId && edge.to.portId === 'coolant-in') inlet = true
    if (edge.from.vesselId === vesselId && edge.from.portId === 'coolant-out') outlet = true
  }
  return inlet && outlet
}

function gasPathExists(state: GraphState, startId: number, endId: number, ignoredVesselId?: number): boolean {
  const adjacency = new Map<number, number[]>()
  for (const edge of state.graph.edges) {
    if (edge.kind !== 'gas-tube' && edge.kind !== 'liquid-drop') continue
    if (edge.from.vesselId === ignoredVesselId || edge.to.vesselId === ignoredVesselId) continue
    const list = adjacency.get(edge.from.vesselId) ?? []
    list.push(edge.to.vesselId)
    adjacency.set(edge.from.vesselId, list)
    const back = adjacency.get(edge.to.vesselId) ?? []
    back.push(edge.from.vesselId)
    adjacency.set(edge.to.vesselId, back)
  }
  const seen = new Set<number>([startId])
  const queue = [startId]
  while (queue.length) {
    const current = queue.shift()!
    if (current === endId) return true
    for (const next of adjacency.get(current) ?? []) {
      if (!seen.has(next)) {
        seen.add(next)
        queue.push(next)
      }
    }
  }
  return false
}

export function validateDistillation(state: GraphState, fromId: number, toId: number): DistillationCheck {
  const from = state.vessels.find((v) => v.id === fromId)
  const to = state.vessels.find((v) => v.id === toId)
  const missing: string[] = []
  if (!from) return { ok: false, complete: false, missing: ['蒸馏烧瓶'], reason: '找不到蒸馏烧瓶' }
  if (!to) return { ok: false, complete: false, missing: ['接收瓶'], reason: '找不到接收瓶' }
  if (from.key !== 'distill') missing.push('蒸馏烧瓶')
  if (!to.capMl || to.key === 'funnel' || to.key === 'paper') missing.push('接收瓶')

  // Heat source: either directly attached via heat state or mounted under the flask.
  let heatSourceId: number | undefined
  const mountedHeat = state.graph.edges.find((edge) => {
    if (edge.kind !== 'mount') return false
    const otherId = edge.from.vesselId === fromId ? edge.to.vesselId : edge.to.vesselId === fromId ? edge.from.vesselId : undefined
    if (otherId === undefined) return false
    const other = state.vessels.find((v) => v.id === otherId)
    return !!other && !!getApparatus(other.key)?.heatSource
  })
  if (from.heat?.sourceId) heatSourceId = from.heat.sourceId
  if (heatSourceId === undefined && mountedHeat) {
    heatSourceId = mountedHeat.from.vesselId === fromId ? mountedHeat.to.vesselId : mountedHeat.from.vesselId
  }
  const heatSource = heatSourceId !== undefined ? state.vessels.find((v) => v.id === heatSourceId) : undefined
  const heatOn = !!from.heat?.active || !!heatSource?.on
  if (!heatSource && !from.heat?.sourceKey && !from.heat?.active) missing.push('热源')

  // Thermometer: probe slot, mounted thermo vessel, or probe active on the flask.
  let thermometerId: number | undefined
  for (const edge of state.graph.edges) {
    if (edge.from.vesselId === fromId || edge.to.vesselId === fromId) {
      const otherId = edge.from.vesselId === fromId ? edge.to.vesselId : edge.from.vesselId
      const other = state.vessels.find((v) => v.id === otherId)
      if (other?.key === 'thermo') thermometerId = other.id
    }
  }
  if (thermometerId === undefined) {
    const thermo = state.vessels.find((v) => v.key === 'thermo' && v.holder === fromId)
    if (thermo) thermometerId = thermo.id
  }
  const probeOk = (from.probe?.kind === 'temperature' && from.probe.active) || thermometerId !== undefined
  if (!probeOk) missing.push('温度计')

  // Condenser must be connected to the distillation sidearm.
  let condenser: WorldVessel | undefined
  for (const edge of state.graph.edges) {
    if (edge.kind !== 'gas-tube') continue
    const a = edge.from.vesselId
    const b = edge.to.vesselId
    const otherId = a === fromId ? b : b === fromId ? a : undefined
    if (otherId === undefined) continue
    const other = state.vessels.find((v) => v.id === otherId)
    if (other?.key === 'condenser') condenser = other
  }
  if (!condenser) {
    condenser = state.vessels.find((v) => v.key === 'condenser' && v.holder === fromId)
  }
  if (!condenser) missing.push('冷凝管')
  const coolantOk = condenser ? coolantConnected(state.graph, condenser.id) : false
  if (condenser && !coolantOk) missing.push('冷却水下进上出')

  const receiverOk = condenser !== undefined && (gasPathExists(state, condenser.id, toId, fromId) || to.holder === condenser.id)
  if (!receiverOk) missing.push('接收瓶连接')

  const complete = missing.length === 0 && heatOn
  const ok = from.key === 'distill' && !!to.capMl && condenser !== undefined
  return {
    ok,
    complete,
    missing,
    reason: missing.length ? `蒸馏装置不完整：缺少${missing.join('、')}` : heatOn ? undefined : '蒸馏热源未开启',
    condenserId: condenser?.id,
    thermometerId,
    heatSourceId,
  }
}

export function isClampable(key: string): boolean {
  const spec = getApparatus(key)
  if (!spec) return false
  if (spec.clampable) return true
  return spec.vessel && !['water', 'bath', 'gasBag'].includes(key)
}

export function canSupportOnRing(key: string): boolean {
  return ['funnel', 'evap', 'crucible', 'mesh', 'paper'].includes(key) || isClampable(key)
}

/** Connected components formed by gas-tube edges (only components with 2+ vessels). */
export function connectedGasComponents(graph: Pick<ApparatusGraph, 'edges'>): number[][] {
  const adjacency = new Map<number, Set<number>>()
  for (const edge of graph.edges) {
    if (edge.kind !== 'gas-tube' && edge.kind !== 'wire') continue
    const add = (a: number, b: number) => {
      if (!adjacency.has(a)) adjacency.set(a, new Set())
      adjacency.get(a)!.add(b)
    }
    add(edge.from.vesselId, edge.to.vesselId)
    add(edge.to.vesselId, edge.from.vesselId)
  }
  const seen = new Set<number>()
  const components: number[][] = []
  for (const id of [...adjacency.keys()].sort((a, b) => a - b)) {
    if (seen.has(id)) continue
    const group: number[] = []
    const queue = [id]
    seen.add(id)
    while (queue.length) {
      const current = queue.shift()!
      group.push(current)
      for (const next of [...(adjacency.get(current) ?? [])].sort((a, b) => a - b)) {
        if (!seen.has(next)) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
    if (group.length > 1) components.push(group)
  }
  return components
}

const SUPPORT_BASES = new Set(['stand', 'tripod', 'bath'])
/** Follow mount edges upward to a stable support (stand / tripod / bath). */
export function supportChainOf(state: Pick<WorldState, 'vessels' | 'graph'>, vesselId: number): number[] | null {
  const chain: number[] = [vesselId]
  const visited = new Set<number>([vesselId])
  let current = vesselId
  for (let depth = 0; depth < 12; depth++) {
    const vessel = state.vessels.find((v) => v.id === current)
    if (!vessel) return null
    if (SUPPORT_BASES.has(vessel.key)) return chain
    const mountEdges = state.graph.edges.filter((edge) => edge.kind === 'mount' && (edge.from.vesselId === current || edge.to.vesselId === current))
    let next: number | undefined
    for (const edge of mountEdges) {
      const otherId = edge.from.vesselId === current ? edge.to.vesselId : edge.from.vesselId
      const other = state.vessels.find((v) => v.id === otherId)
      if (!other || visited.has(other.id)) continue
      const spec = getApparatus(other.key)
      if (spec && (spec.supports || spec.role === 'clamp')) {
        next = other.id
        break
      }
    }
    if (next === undefined) return null
    visited.add(next)
    chain.push(next)
    current = next
  }
  return null
}

/** Transitive gas neighbors of a vessel (through stopper/condenser/wash bottle). */
export function gasReach(graph: Pick<ApparatusGraph, 'edges'>, startId: number): Set<number> {
  const adjacency = new Map<number, number[]>()
  for (const edge of graph.edges) {
    if (edge.kind !== 'gas-tube') continue
    const list = adjacency.get(edge.from.vesselId) ?? []
    list.push(edge.to.vesselId)
    adjacency.set(edge.from.vesselId, list)
    const back = adjacency.get(edge.to.vesselId) ?? []
    back.push(edge.from.vesselId)
    adjacency.set(edge.to.vesselId, back)
  }
  const seen = new Set<number>([startId])
  const queue = [startId]
  while (queue.length) {
    const current = queue.shift()!
    for (const next of adjacency.get(current) ?? []) {
      if (!seen.has(next)) {
        seen.add(next)
        queue.push(next)
      }
    }
  }
  seen.delete(startId)
  return seen
}

export function incomingGasEdges(graph: Pick<ApparatusGraph, 'edges'>, vesselId: number): ApparatusEdge[] {
  return graph.edges.filter((edge) => edge.kind === 'gas-tube' && edge.to.vesselId === vesselId)
}

export function outgoingGasEdges(graph: Pick<ApparatusGraph, 'edges'>, vesselId: number): ApparatusEdge[] {
  return graph.edges.filter((edge) => edge.kind === 'gas-tube' && edge.from.vesselId === vesselId)
}

export function hasPort(state: GraphState, vesselId: number, portId: string): boolean {
  const vessel = state.vessels.find((v) => v.id === vesselId)
  return !!vessel && !!findPort(state, vessel, portId)
}

export function portIsFree(state: GraphState, vesselId: number, portId: string): boolean {
  return !hasPortEdgeKind(state, vesselId, portId, ['gas-tube', 'coolant-hose', 'liquid-drop', 'wire', 'mount'])
}
