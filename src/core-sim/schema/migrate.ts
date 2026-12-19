import { z } from 'zod'
import { apparatusGraphSchema, worldStateSchema, worldVesselSchema, edgeSchema, portSchema, complianceRecordSchema, sensorSampleSchema, exposureSchema } from './state'
import type { ApparatusEdge, ApparatusGraph, LiquidPhaseState, SolidEntry, WorldState, WorldVessel } from '../types'
import { getApparatus, isContainerKey, portTemplates } from '../catalog/apparatus'
import { chemicals as legacyChemicals } from '../catalog/legacyChemistry'
import { addEdge, syncGraphPorts } from '../graph/index'
import { LEGACY_RULE_INDEX_TO_KEY } from '../catalog/rules'

export interface V1VesselLike {
  id?: unknown
  key?: unknown
  name?: unknown
  x?: unknown
  y?: unknown
  angle?: unknown
  temp?: unknown
  cap?: unknown
  vol?: unknown
  mix?: unknown
  indicator?: unknown
  sealed?: unknown
  on?: unknown
  to?: unknown
  stock?: unknown
  folded?: unknown
  hoseEnds?: unknown
  linkedBy?: unknown
  holder?: unknown
  heatSource?: unknown
  slot?: unknown
  elapsed?: unknown
  reading?: unknown
  gasValves?: unknown
  outletPosition?: unknown
  outletStopper?: unknown
  gasRate?: unknown
  topLabel?: unknown
  bottomLabel?: unknown
  showEquation?: unknown
  showParameters?: unknown
  dropperTarget?: unknown
  scoopSource?: unknown
  heatReached?: unknown
  capPosition?: unknown
}

interface V1Lab {
  version?: unknown
  name?: unknown
  serial?: unknown
  items?: unknown
  selected?: unknown
  logs?: unknown
  lesson?: unknown
  passed?: unknown
  task?: unknown
  textbook?: unknown
  curve?: unknown
  notes?: unknown
}

export interface MigrationOptions {
  legacyRuleMap?: readonly string[]
}

/** Rule keys for legacy numeric rule ids (stable semantic V2 ids from catalog/rules.ts). */
let legacyRuleMap: readonly string[] = LEGACY_RULE_INDEX_TO_KEY
export function configureLegacyRuleMap(map: readonly string[]): void {
  legacyRuleMap = map
}

const deepCopy = <T>(value: T): T => {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value) } catch { /* fall through */ }
  }
  return JSON.parse(JSON.stringify(value)) as T
}

const finite = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback
const positive = (value: unknown, fallback = 0): number => Math.max(0, finite(value, fallback))
const asString = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback)
const asId = (value: unknown): number | undefined => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined)

const LEGACY_INDICATORS = new Set(['litmus', 'phenol', 'methyl', 'universal'])

function speciesLegacyPhase(id: string): 'aq' | 'l' | 's' | 'g' | 'org' | undefined {
  const entry = (legacyChemicals as Record<string, { phase?: string } | undefined>)[id]
  if (entry?.phase === 'aq' || entry?.phase === 'l' || entry?.phase === 's' || entry?.phase === 'g') return entry.phase
  if (id.endsWith(':g')) return 'g'
  if (id.endsWith(':s')) return 's'
  if (id.endsWith(':aq')) return 'aq'
  return undefined
}

function legacyMorphology(id: string): SolidEntry['morphology'] {
  const name = (legacyChemicals as Record<string, { name?: string } | undefined>)[id]?.name ?? ''
  if (name.includes('粉') || name.includes('末')) return 'powder'
  if (name.includes('絮')) return 'floc'
  if (name.includes('粒')) return 'granule'
  if (['Al', 'Cu', 'Mg', 'C', 'Na', 'K', 'Ca', 'Ag', 'Au', 'Pb', 'Sn', 'Ba', 'Si', 'Li', 'Ni', 'Rb', 'Cs', 'Sr', 'Ra', 'La', 'Ce', 'Eu', 'Yb', 'Fe:piece'].includes(id)) return 'strip'
  if (id.includes(':')) return 'powder'
  return 'crystal'
}

function ruleKeyFor(index: unknown, mapping: readonly string[]): string | undefined {
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return undefined
  return mapping[index] ?? `legacy-rule-${index}`
}

function legacyPortId(vessel: WorldVessel, preferred: string[]): string {
  const ports = portTemplates(vessel.key)
  for (const id of preferred) if (ports.some((port) => port.id === id)) return id
  return ports[0]?.id ?? 'mouth'
}

export function migrateV1ToV2(input: unknown, opts: MigrationOptions = {}): WorldState {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('v1 存档格式无效')
  const lab = deepCopy(input) as V1Lab
  if (!Array.isArray(lab.items)) throw new Error('v1 存档缺少器材列表')
  const ruleMap = opts.legacyRuleMap ?? (legacyRuleMap.length ? legacyRuleMap : [])
  const items = lab.items as V1VesselLike[]
  const validItems = items.filter((item): item is V1VesselLike => !!item && typeof item === 'object')
  const sourceById = new Map<number, V1VesselLike>()
  for (const item of validItems) {
    const id = asId(item.id)
    if (id !== undefined && !sourceById.has(id)) sourceById.set(id, item)
  }

  const vessels: WorldVessel[] = []
  const skippedIds: number[] = []
  const tubeIds = new Set<number>()
  for (const item of validItems) {
    const id = asId(item.id)
    const key = asString(item.key)
    if (id === undefined || !isContainerKey(key) && !getApparatus(key)) {
      if (id !== undefined) skippedIds.push(id)
      continue
    }
    if (key === 'hose' || key === 'wire' || key === 'capTube') {
      tubeIds.add(id)
      continue
    }
    if (key === 'label' || !getApparatus(key)) {
      skippedIds.push(id)
      continue
    }
    const spec = getApparatus(key)!
    const temp = finite(item.temp, 25)
    const capMl = positive(item.cap, spec.cap)
    const vol = Math.min(positive(item.vol, 0), capMl || 5000)
    const mix = item.mix && typeof item.mix === 'object' && !Array.isArray(item.mix) ? (item.mix as Record<string, unknown>) : {}
    const aqueousSpecies: Record<string, number> = {}
    const organicSpecies: Record<string, number> = {}
    const gasMmol: Record<string, number> = {}
    const solids: SolidEntry[] = []
    let hasAqueous = false
    let hasOrganic = false
    for (const [speciesId, rawAmount] of Object.entries(mix)) {
      const amount = Number(rawAmount)
      if (!Number.isFinite(amount) || amount <= 0) continue
      const phase = speciesLegacyPhase(speciesId) ?? (['CCl4', 'CHCl3', 'CH2Cl2', 'C6H6', 'C7H8', 'C6H12', 'C6H14', 'CH3COOC2H5', 'CH3COOCH3', 'C2H5OC2H5', 'C2H5Br', 'C6H5Br', 'C6H5NO2', 'Br2:CCl4', 'I2:CCl4'].includes(speciesId) ? 'l' : undefined)
      if (phase === 'g') {
        gasMmol[speciesId] = (gasMmol[speciesId] ?? 0) + amount
      } else if (phase === 's') {
        solids.push({ speciesId, mmol: amount, morphology: legacyMorphology(speciesId), surfaceAreaFactor: 1, settlingProgress: 0 })
      } else if (phase === 'l' && speciesId !== 'H2O' && speciesId !== 'H2O2') {
        organicSpecies[speciesId] = (organicSpecies[speciesId] ?? 0) + amount
        hasOrganic = true
      } else {
        aqueousSpecies[speciesId] = (aqueousSpecies[speciesId] ?? 0) + amount
        hasAqueous = true
      }
    }
    if (vol > 0 && !hasAqueous && !hasOrganic) hasAqueous = solids.length === 0 && Object.keys(gasMmol).length === 0
    const aqueous: LiquidPhaseState | undefined = hasAqueous
      ? { solvent: 'water', volumeMl: vol, density: 1, species: aqueousSpecies }
      : undefined
    const orgVol = Object.entries(organicSpecies).reduce((sum, [id, amount]) => {
      const legacyEntry = (legacyChemicals as Record<string, { density?: number; molarMass?: number } | undefined>)[id]
      const density = legacyEntry?.density && legacyEntry.density > 0 ? legacyEntry.density : (id === 'CCl4' ? 1.594 : id === 'CHCl3' ? 1.489 : id === 'C6H6' ? 0.879 : 1.0)
      const mm = legacyEntry?.molarMass && legacyEntry.molarMass > 0 ? legacyEntry.molarMass : 100
      return sum + (amount * mm) / (1000 * density)
    }, 0)
    const orgDensity = orgVol > 0 ? Object.entries(organicSpecies).reduce((sum, [id, amount]) => {
      const legacyEntry = (legacyChemicals as Record<string, { density?: number; molarMass?: number } | undefined>)[id]
      const mm = legacyEntry?.molarMass && legacyEntry.molarMass > 0 ? legacyEntry.molarMass : 100
      return sum + (amount * mm) / 1000
    }, 0) / orgVol : 1.0
    const organic: LiquidPhaseState | undefined = hasOrganic
      ? { solvent: 'organic', volumeMl: Math.max(0.01, orgVol), density: orgDensity, species: organicSpecies }
      : undefined
    const headspaceMl = Math.max(0, capMl - vol)
    const airMmol = headspaceMl > 0 && temp > -273 ? (headspaceMl * 101.325) / (8.314462618 * (temp + 273.15)) : 0
    const indicator = asString(item.indicator)
    const indicators: Record<string, number> = {}
    if (indicator && LEGACY_INDICATORS.has(indicator)) indicators[indicator] = 1
    if (indicator && !LEGACY_INDICATORS.has(indicator)) {
      for (const [name, label] of Object.entries({ litmus: '石蕊', phenol: '酚酞', methyl: '甲基橙', universal: '通用' })) {
        if (indicator.includes(label)) indicators[name] = 1
      }
    }
    const sealed = item.sealed === true
    const vessel: WorldVessel = {
      id,
      key,
      name: asString(item.name, spec.name),
      x: finite(item.x, 0),
      y: finite(item.y, 0),
      angle: finite(item.angle, 0),
      capMl,
      sealed,
      chem: {
        temperatureC: temp,
        pressureKPa: 101.325,
        aqueous,
        organic,
        solids,
        gasMmol,
        indicators,
        airMmol,
        headspaceMl,
      },
      stock: typeof item.stock === 'string' ? item.stock : undefined,
      labels: { top: asString(item.topLabel) || undefined, bottom: asString(item.bottomLabel) || undefined },
      showEquation: item.showEquation === true || undefined,
      showParameters: item.showParameters === true || undefined,
      on: item.on === true ? true : undefined,
      elapsedMs: typeof item.elapsed === 'number' ? positive(item.elapsed) : undefined,
    }
    const holder = asId(item.holder)
    if (holder !== undefined && holder !== id && sourceById.has(holder)) vessel.holder = holder
    const legacy: Record<string, unknown> = {}
    if (item.folded === true) legacy.folded = true
    if (item.reading !== undefined) legacy.reading = item.reading
    if (item.heatReached === true) legacy.heatReached = true
    if (item.gasValves && typeof item.gasValves === 'object') legacy.gasValves = deepCopy(item.gasValves)
    if (item.outletPosition && typeof item.outletPosition === 'object') legacy.outletPosition = deepCopy(item.outletPosition)
    if (typeof item.outletStopper === 'boolean') legacy.outletStopper = item.outletStopper
    if (typeof item.gasRate === 'number') legacy.gasRate = item.gasRate
    if (item.capPosition && typeof item.capPosition === 'object') legacy.capPosition = deepCopy(item.capPosition)
    if (item.slot !== undefined) legacy.slot = item.slot
    if (item.to !== undefined) legacy.to = item.to
    if (Object.keys(legacy).length) vessel.legacy = legacy
    const heatSource = asId(item.heatSource)
    if (heatSource !== undefined && sourceById.has(heatSource) && heatSource !== id) {
      const sourceItem = sourceById.get(heatSource)!
      const sourceSpec = getApparatus(asString(sourceItem.key))
      vessel.heat = {
        active: !!sourceItem.on,
        sourceKey: asString(sourceItem.key),
        sourceId: heatSource,
        powerW: sourceSpec?.heatSource?.powerW,
        targetC: sourceSpec?.heatSource?.maxC,
        hasMesh: validItems.some((other) => asString(other.key) === 'mesh' && (asId(other.holder) === heatSource || asId(other.holder) === id)),
        elapsedS: 0,
      }
    }
    vessels.push(vessel)
  }

  // Build graph ports for every migrated vessel.
  const ports: Record<number, ReturnType<typeof portTemplates>> = {}
  for (const vessel of vessels) ports[vessel.id] = portTemplates(vessel.key)
  let graph: ApparatusGraph = { ports, edges: [] }

  const vesselById = new Map(vessels.map((vessel) => [vessel.id, vessel]))
  let edgeSeq = 0
  const nextEdgeId = () => `mig-${++edgeSeq}`
  const pushEdge = (edge: ApparatusEdge) => {
    try { graph = addEdge(graph, edge) } catch { /* skip malformed legacy edge */ }
  }
  const sourcePort = (vessel: WorldVessel) =>
    vessel.key === 'gasBag' ? legacyPortId(vessel, ['outlet']) : vessel.key === 'gasWash' ? legacyPortId(vessel, ['gas-out-short']) : legacyPortId(vessel, ['sidearm', 'mouth', 'opening'])
  const targetPort = (vessel: WorldVessel) =>
    vessel.key === 'gasBag' ? legacyPortId(vessel, ['inlet']) : vessel.key === 'gasWash' ? legacyPortId(vessel, ['gas-in-long']) : legacyPortId(vessel, ['mouth', 'opening', 'sidearm'])

  // Legacy `to` links: direct gas routes (gas bag outlet etc.).
  for (const item of validItems) {
    const fromId = asId(item.id)
    const toId = asId(item.to)
    if (fromId === undefined || toId === undefined) continue
    if (tubeIds.has(fromId) || tubeIds.has(toId)) continue
    const from = vesselById.get(fromId)
    const to = vesselById.get(toId)
    if (!from || !to) continue
    if (item.linkedBy !== undefined && asId(item.linkedBy) !== undefined) continue
    pushEdge({ id: nextEdgeId(), kind: 'gas-tube', from: { vesselId: from.id, portId: sourcePort(from) }, to: { vesselId: to.id, portId: targetPort(to) }, sealed: item.outletStopper === true })
  }

  // Legacy hose/wire/capTube vessels with hoseEnds => graph edges between target vessels.
  for (const item of validItems) {
    const tubeId = asId(item.id)
    if (tubeId === undefined || !tubeIds.has(tubeId)) continue
    if (!Array.isArray(item.hoseEnds)) continue
    const ends = item.hoseEnds as Array<{ target?: unknown; stopper?: unknown } | undefined>
    const a = asId(ends[0]?.target)
    const b = asId(ends[1]?.target)
    if (a === undefined || b === undefined || a === b) continue
    const from = vesselById.get(a)
    const to = vesselById.get(b)
    if (!from || !to) continue
    const key = asString(item.key)
    if (key === 'wire' || key === 'hose' || key === 'capTube') {
      pushEdge({ id: nextEdgeId(), kind: 'gas-tube', from: { vesselId: from.id, portId: sourcePort(from) }, to: { vesselId: to.id, portId: targetPort(to) }, sealed: ends[1]?.stopper === true })
    } else {
      pushEdge({ id: nextEdgeId(), kind: 'gas-tube', from: { vesselId: from.id, portId: sourcePort(from) }, to: { vesselId: to.id, portId: targetPort(to) }, sealed: ends[1]?.stopper === true })
    }
  }

  // Legacy holder links => mount edges.
  for (const item of validItems) {
    const childId = asId(item.id)
    const parentId = asId(item.holder)
    if (childId === undefined || parentId === undefined || childId === parentId) continue
    const child = vesselById.get(childId)
    const parent = vesselById.get(parentId)
    if (!child || !parent) continue
    const childPort = child.key === 'paper' ? 'center' : legacyPortId(child, ['mouth', 'opening', 'bowl', 'top', 'arm'])
    const parentPort = parent.key === 'stand' ? legacyPortId(parent, ['rod']) : legacyPortId(parent, ['top', 'mouth', 'base', 'arm', 'opening'])
    pushEdge({ id: nextEdgeId(), kind: 'mount', from: { vesselId: child.id, portId: childPort }, to: { vesselId: parent.id, portId: parentPort }, sealed: false })
  }

  // Conditional port sync (drops edges pointing at skipped vessels).
  graph = syncGraphPorts(vessels, graph)

  const rawLogs = Array.isArray(lab.logs) ? (lab.logs as Array<Record<string, unknown>>) : []
  const logs = rawLogs
    .filter((entry) => !!entry && typeof entry === 'object')
    .slice(-500)
    .map((entry) => {
      const vesselId = asId(entry.vessel)
      const ruleKey = ruleKeyFor(entry.rule, ruleMap)
      return {
        time: asString(entry.time),
        text: asString(entry.text),
        type: asString(entry.type, 'info'),
        ...(ruleKey !== undefined ? { ruleKey } : {}),
        ...(vesselId !== undefined && vesselById.has(vesselId) ? { vesselId } : {}),
      }
    })

  const selectedId = asId(lab.selected) ?? vessels[0]?.id ?? 0
  const lessonKey = lab.lesson !== undefined ? ruleKeyFor(lab.lesson, ruleMap) ?? String(lab.lesson) : undefined
  const textbook = lab.textbook && typeof lab.textbook === 'object' ? deepCopy(lab.textbook) : undefined
  const curve = lab.curve && typeof lab.curve === 'object' ? deepCopy(lab.curve) : undefined

  const state: WorldState = {
    schemaVersion: 2,
    name: asString(lab.name, '自由实验').slice(0, 120),
    timeMs: 0,
    timeScale: 1,
    sequence: Math.max(positive(lab.serial), ...vessels.map((v) => v.id), ...skippedIds),
    vessels,
    graph,
    selectedId: vesselById.has(selectedId) ? selectedId : vessels[0]?.id ?? 0,
    fumeHood: false,
    exposure: { concentrationPpm: 0, toxicMmol: 0, fumeHood: false, shieldedVessels: [] },
    compliance: [],
    sensors: { running: false, channels: [], samples: {}, capacity: 2000 },
    ...(lab.task !== undefined ? { taskId: `legacy-task-${String(lab.task)}` } : {}),
    ...(textbook && typeof (textbook as { id?: unknown }).id === 'string' ? { lesson: (textbook as { id: string }).id } : lessonKey !== undefined ? { lesson: lessonKey } : {}),
    notes: asString(lab.notes).slice(0, 20000) || undefined,
    metadata: {
      migratedFrom: 1,
      legacyLogs: logs,
      skippedIds,
      ...(lab.passed !== undefined ? { legacyPassed: lab.passed } : {}),
      ...(lessonKey !== undefined ? { legacyLesson: lessonKey } : {}),
      ...(lab.lesson !== undefined ? { legacyLessonIndex: lab.lesson } : {}),
      ...(lab.task !== undefined ? { legacyTask: lab.task } : {}),
      ...(textbook ? { textbook } : {}),
      ...(curve ? { legacyCurve: curve } : {}),
    },
  }
  return state
}

export interface ParseWorldOptions {
  tolerant?: boolean
  /** Optional strict callback for reporting isolated malformed vessels. */
  onSkip?: (reason: string, index: number) => void
}

export function isV2State(input: unknown): input is WorldState {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const value = input as Record<string, unknown>
  if (value.schemaVersion !== 2) return false
  if (!Array.isArray(value.vessels)) return false
  if (!value.graph || typeof value.graph !== 'object' || !Array.isArray((value.graph as { edges?: unknown }).edges)) return false
  return true
}

function normalizeParsed(state: WorldState): WorldState {
  // JSON parse turns numeric port keys into strings; normalize and re-sync back references.
  const ports: Record<number, WorldState['graph']['ports'][number]> = {}
  for (const [key, value] of Object.entries(state.graph.ports ?? {})) {
    const id = Number(key)
    if (Number.isFinite(id)) ports[id] = value
  }
  const graph = syncGraphPorts(state.vessels, { ports, edges: state.graph.edges })
  return { ...state, graph, vessels: state.vessels.map((v) => ({ ...v, chem: { ...v.chem, solids: [...v.chem.solids], gasMmol: { ...v.chem.gasMmol }, indicators: { ...v.chem.indicators } } })) }
}

/** Parse and validate a v2 WorldState. Strict by default; tolerant mode isolates bad vessels one by one. */
export function parseWorldState(input: unknown, opts: ParseWorldOptions = {}): WorldState {
  const tolerant = opts.tolerant === true
  if (!tolerant) {
    const parsed = worldStateSchema.parse(input) as unknown as WorldState
    return normalizeParsed(parsed)
  }
  if (!isV2State(input)) throw new Error('不是有效的 v2 存档')
  const candidate = input as unknown as Record<string, unknown>
  const kept: WorldVessel[] = []
  const rawVessels = Array.isArray(candidate.vessels) ? candidate.vessels : []
  rawVessels.forEach((raw, index) => {
    const result = worldVesselSchema.safeParse(raw)
    if (result.success) kept.push(result.data as unknown as WorldVessel)
    else opts.onSkip?.(result.error.issues[0]?.message ?? '无效容器', index)
  })
  const alive = new Set(kept.map((v) => v.id))
  const rawEdges = Array.isArray((candidate.graph as { edges?: unknown }).edges) ? ((candidate.graph as { edges: unknown[] }).edges as unknown[]) : []
  const edges: ApparatusEdge[] = []
  rawEdges.forEach((raw, index) => {
    const result = edgeSchema.safeParse(raw)
    if (!result.success) { opts.onSkip?.(result.error.issues[0]?.message ?? '无效连接', index); return }
    const edge = result.data as ApparatusEdge
    if (alive.has(edge.from.vesselId) && alive.has(edge.to.vesselId)) edges.push(edge)
    else opts.onSkip?.('连接引用了已损坏的容器', index)
  })
  const rawPorts = (candidate.graph as { ports?: Record<string, unknown> }).ports ?? {}
  const ports: Record<number, WorldState['graph']['ports'][number]> = {}
  for (const [key, value] of Object.entries(rawPorts)) {
    const id = Number(key)
    if (!Number.isFinite(id) || !alive.has(id)) continue
    const parsedPorts = z.array(portSchema).safeParse(value)
    if (parsedPorts.success) ports[id] = parsedPorts.data as unknown as WorldState['graph']['ports'][number]
  }
  const rawCompliance = Array.isArray(candidate.compliance) ? candidate.compliance : []
  const compliance = rawCompliance
    .map((raw) => complianceRecordSchema.safeParse(raw))
    .filter((result) => result.success)
    .map((result) => (result as z.ZodSafeParseSuccess<z.infer<typeof complianceRecordSchema>>).data)
    .slice(-1000)
  const rawSensors = candidate.sensors && typeof candidate.sensors === 'object' ? (candidate.sensors as Record<string, unknown>) : {}
  const capacity = Math.max(1, Math.floor(finite(rawSensors.capacity, 2000)))
  const sampleRecord: Record<string, unknown[]> = {}
  if (rawSensors.samples && typeof rawSensors.samples === 'object') {
    for (const [channel, samples] of Object.entries(rawSensors.samples as Record<string, unknown>)) {
      if (!Array.isArray(samples)) continue
      sampleRecord[channel] = samples
        .map((raw) => sensorSampleSchema.safeParse(raw))
        .filter((result) => result.success)
        .map((result) => (result as z.ZodSafeParseSuccess<z.infer<typeof sensorSampleSchema>>).data)
        .slice(-Math.min(capacity, 20000))
    }
  }
  const sequenceFromVessels = kept.reduce((max, v) => Math.max(max, v.id), 0)
  const rebuilt: Record<string, unknown> = {
    ...candidate,
    schemaVersion: 2,
    sequence: Math.max(0, Math.floor(finite(candidate.sequence, 0)), sequenceFromVessels),
    selectedId: alive.has(finite(candidate.selectedId, 0)) ? finite(candidate.selectedId, 0) : kept[0]?.id ?? 0,
    vessels: kept,
    graph: { ports, edges },
    compliance,
    sensors: {
      running: rawSensors.running === true,
      channels: Array.isArray(rawSensors.channels) ? rawSensors.channels.filter((c): c is string => typeof c === 'string') : [],
      samples: sampleRecord,
      capacity,
    },
  }
  const exposure = exposureSchema.safeParse(candidate.exposure)
  if (!exposure.success) rebuilt.exposure = { concentrationPpm: 0, toxicMmol: 0, fumeHood: false, shieldedVessels: [] }
  else rebuilt.exposure = { ...exposure.data, shieldedVessels: exposure.data.shieldedVessels.filter((id) => alive.has(id)) }
  if (rebuilt.fumeHood === undefined) rebuilt.fumeHood = false
  const parsed = worldStateSchema.parse(rebuilt) as unknown as WorldState
  return normalizeParsed(parsed)
}

export type UpgradeResult =
  | { ok: true; state: WorldState; migrated: boolean; skipped?: number }
  | { ok: false; error: string; quarantined?: true }

/** Upgrade any legacy or v2 save. Never throws: malformed saves are quarantined with a reason. */
export function upgradeSave(input: unknown): UpgradeResult {
  try {
    if (isV2State(input)) {
      let skipped = 0
      const state = parseWorldState(input, { tolerant: true, onSkip: () => { skipped++ } })
      return { ok: true, state, migrated: false, skipped }
    }
    if (input && typeof input === 'object' && !Array.isArray(input)) {
      const candidate = input as V1Lab & { version?: unknown }
      if (candidate.version === 1 || Array.isArray(candidate.items)) {
        const state = migrateV1ToV2(candidate)
        return { ok: true, state: parseWorldState(state, { tolerant: true }), migrated: true }
      }
    }
    return { ok: false, error: '无法识别的存档版本', quarantined: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error), quarantined: true }
  }
}

export function quarantineSave(input: unknown): { reason: string; raw: unknown } {
  const result = upgradeSave(input)
  return { reason: result.ok ? '' : result.error, raw: deepCopy(input) }
}

// Keep the Zod schema re-export handy for storage layers.
export { worldStateSchema, apparatusGraphSchema }
