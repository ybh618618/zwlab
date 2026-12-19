import type { SimEvent, WorldState } from '../../core-sim'
import type { V2EquationEntry, V2Fx, V2LogEntry } from '../contracts'

export const LOG_CAPACITY = 500
export const EVENT_CAPACITY = 80
export const FX_TTL_MS = 3500
export const EQUATION_TTL_MS = 12000
export const MAX_FX_PER_VESSEL = 6

let logSeq = 0

function vesselNameOf(world: Pick<WorldState, 'vessels'>, id?: number): string {
  if (id === undefined) return '实验台'
  return world.vessels.find((v) => v.id === id)?.name ?? `#${id}`
}

const LOG_EVENT_TYPES = new Set<SimEvent['type']>([
  'notice',
  'compliance-violation',
  'reaction-start',
  'reaction-complete',
  'reaction-progress',
  'precipitation',
  'dissolution',
  'phase-boil',
  'gas-evolve',
  'gas-flow',
  'flow',
  'suck-back-alert',
  'vessel-crack',
  'glass-crack',
  'explosion',
  'spill',
  'phase-split',
  'extraction',
  'heating',
  'stopcock',
])

const DANGER_TYPES = new Set<SimEvent['type']>(['explosion', 'vessel-crack', 'glass-crack', 'suck-back-alert'])
const WARNING_TYPES = new Set<SimEvent['type']>(['spill', 'stopcock'])

function fallbackMessage(event: SimEvent, world: Pick<WorldState, 'vessels'>): string {
  const name = vesselNameOf(world, event.vesselId)
  switch (event.type) {
    case 'reaction-start': return `${name}：反应开始`
    case 'reaction-complete': return `${name}：反应完成`
    case 'reaction-progress': return `${name}：反应进行中${event.ruleId ? `（${event.ruleId}）` : ''}`
    case 'precipitation': return `${name}：出现沉淀`
    case 'dissolution': return `${name}：固体溶解`
    case 'phase-boil': return `${name}：液体沸腾`
    case 'gas-evolve': return `${name}：产生气体`
    case 'gas-flow': return `${name}：气体流动`
    case 'flow': return `${name}：液体流动`
    case 'suck-back-alert': return `${name}：发生倒吸，请立即断开导管`
    case 'vessel-crack':
    case 'glass-crack': return `${name}：玻璃仪器破裂`
    case 'explosion': return `${name}：发生爆炸`
    case 'spill': return `${name}：液体溢出`
    case 'phase-split': return `${name}：液体分层`
    case 'extraction': return `${name}：萃取完成`
    case 'heating': return `${name}：${event.data?.active === false ? '停止加热' : '开始加热'}`
    case 'stopcock': return `${name}：旋塞状态改变`
    case 'compliance-violation': return `${name}：操作不规范`
    default: return `${name}：${event.type}`
  }
}

/** Convert one simulation event into a log entry, or null when it is not worth logging. */
export function eventToLog(event: SimEvent, world: Pick<WorldState, 'vessels'>): V2LogEntry | null {
  if (!LOG_EVENT_TYPES.has(event.type)) return null
  // Reaction progress ticks can be very frequent; only keep meaningful extents.
  if (event.type === 'reaction-progress' && (event.amountMmol ?? 0) <= 1e-5 && !event.message) return null
  const text = event.message || fallbackMessage(event, world)
  if (!text) return null
  const severity: V2LogEntry['severity'] = event.severity === 'danger' || event.severity === 'warning'
    ? event.severity
    : DANGER_TYPES.has(event.type)
      ? 'danger'
      : WARNING_TYPES.has(event.type)
        ? 'warning'
        : 'info'
  return {
    id: `log-${Math.round(event.atMs)}-${logSeq++}`,
    atMs: event.atMs,
    text,
    severity,
    vesselId: event.vesselId,
  }
}

const FX_BY_TYPE: Partial<Record<SimEvent['type'], V2Fx['kind']>> = {
  precipitation: 'precipitate',
  'gas-evolve': 'bubble',
  dissolution: 'bubble',
  'phase-boil': 'bubble',
  'gas-flow': 'gas',
  flow: 'flow',
  extraction: 'flow',
  'phase-split': 'flow',
  spill: 'smoke',
  'suck-back-alert': 'flash',
  explosion: 'flash',
  'vessel-crack': 'flash',
  'glass-crack': 'flash',
  'reaction-start': 'flash',
}

interface FlameColorData {
  element?: string
  hex?: string
  color?: string
}

const EQUATION_ARROW_RE = /[→⇌=]|-->|->|<=>/

function extractFlameEntry(data: Record<string, unknown> | undefined): FlameColorData | undefined {
  if (!data) return undefined
  const raw = data.flameColors
  if (Array.isArray(raw) && raw.length > 0) {
    const first = raw[0]
    if (first && typeof first === 'object') {
      const item = first as FlameColorData
      return {
        ...(typeof item.element === 'string' ? { element: item.element } : {}),
        ...(typeof item.hex === 'string' ? { hex: item.hex } : {}),
        ...(typeof item.color === 'string' ? { color: item.color } : {}),
      }
    }
  }
  if (typeof data.flameElement === 'string') {
    return { element: data.flameElement }
  }
  return undefined
}

/** Visual effect(s) associated with an event (only for events tied to a vessel). */
export function eventToFxList(event: SimEvent, now = Date.now()): { vesselId: number; fx: V2Fx }[] {
  if (event.vesselId === undefined) return []
  const out: { vesselId: number; fx: V2Fx }[] = []

  // Flame-test notice events carry element & flame color metadata.
  if (event.type === 'notice' || event.type === 'reaction-start' || event.type === 'reaction-progress') {
    const flame = extractFlameEntry(event.data)
    if (flame) {
      const color = flame.hex ?? (typeof event.data?.color === 'string' ? event.data.color : undefined)
      out.push({
        vesselId: event.vesselId,
        fx: {
          kind: 'flame',
          at: now,
          ...(flame.element ? { element: flame.element } : {}),
          ...(color && color.startsWith('#') ? { color } : {}),
        },
      })
      if (event.type === 'notice') return out
    }
    if (event.type === 'notice' && event.data?.ignite) {
      out.push({ vesselId: event.vesselId, fx: { kind: 'flame', at: now } })
      return out
    }
    if (event.type === 'reaction-start' && event.data?.sparks) {
      out.push({ vesselId: event.vesselId, fx: { kind: 'flash', at: now, variant: 'spark' } })
    }
  }

  let kind: V2Fx['kind'] | undefined = FX_BY_TYPE[event.type]
  let variant: string | undefined

  if (event.type === 'phase-boil') {
    kind = 'bubble'
    variant = 'boil'
  } else if (event.type === 'spill') {
    kind = 'smoke'
    variant = 'mist'
  } else if (event.type === 'explosion') {
    kind = 'flash'
    variant = 'explosion'
  } else if (event.type === 'vessel-crack' || event.type === 'glass-crack') {
    kind = 'flash'
    variant = 'crack'
  } else if (event.type === 'heating') {
    if (event.data?.active === false) return out
    kind = 'heat'
  } else if (event.type === 'temperature-change') {
    const temp = typeof event.data?.temperatureC === 'number' ? event.data.temperatureC : 0
    if (temp >= 80) kind = 'heat'
    else if (temp <= 5) kind = 'cold'
  }

  if (event.type === 'reaction-start' && event.data?.gas) {
    out.push({ vesselId: event.vesselId, fx: { kind: 'bubble', at: now } })
  }
  if (event.type === 'reaction-start' && event.data?.precipitate) {
    out.push({ vesselId: event.vesselId, fx: { kind: 'precipitate', at: now } })
  }

  if (!kind) return out
  const color = typeof event.data?.color === 'string' && event.data.color.startsWith('#') ? event.data.color : undefined
  out.push({
    vesselId: event.vesselId,
    fx: {
      kind,
      at: now,
      ...(color ? { color } : {}),
      ...(variant ? { variant } : {}),
    },
  })

  // Explosions produce simultaneous smoke + flash.
  if (event.type === 'explosion') {
    out.push({ vesselId: event.vesselId, fx: { kind: 'smoke', at: now, variant: 'smoke' } })
  }
  return out
}

/** Primary visual effect associated with an event (backward-compatible single-FX helper). */
export function eventToFx(event: SimEvent): { vesselId: number; fx: V2Fx } | null {
  const list = eventToFxList(event)
  return list.at(-1) ?? null
}

/** Extract a balanced equation and concise phenomenon summary from a simulation event. */
export function eventToEquation(
  event: SimEvent,
  world: Pick<WorldState, 'vessels'>,
  now = Date.now(),
  existing?: V2EquationEntry,
): { vesselId: number; entry: V2EquationEntry } | null {
  if (event.vesselId === undefined) return null
  const dataEq = typeof event.data?.equation === 'string' ? event.data.equation.trim() : ''
  const rawMsg = (event.message ?? '').trim()
  const stripVesselPrefix = (text: string) => {
    const name = vesselNameOf(world, event.vesselId)
    if (name && text.startsWith(`${name}：`)) return text.slice(name.length + 1).trim()
    if (name && text.startsWith(`${name} `)) return text.slice(name.length + 1).trim()
    return text
  }

  if (event.type === 'reaction-progress') {
    const msgEq = !dataEq && rawMsg && EQUATION_ARROW_RE.test(rawMsg) ? stripVesselPrefix(rawMsg) : ''
    const equation = dataEq || msgEq
    if (equation) {
      return {
        vesselId: event.vesselId,
        entry: {
          equation,
          summary: existing && now - existing.at <= EQUATION_TTL_MS && existing.summary ? existing.summary : '反应进行中',
          at: now,
        },
      }
    }
    if (event.data?.gasWash && rawMsg) {
      return {
        vesselId: event.vesselId,
        entry: { equation: existing?.equation ?? '', summary: stripVesselPrefix(rawMsg), at: now },
      }
    }
    return null
  }

  if (event.type === 'precipitation') {
    const summary = rawMsg ? stripVesselPrefix(rawMsg) : '生成沉淀'
    return {
      vesselId: event.vesselId,
      entry: { equation: dataEq || existing?.equation || '', summary, at: now },
    }
  }
  if (event.type === 'gas-evolve') {
    const summary = rawMsg ? stripVesselPrefix(rawMsg) : '产生气体'
    return {
      vesselId: event.vesselId,
      entry: { equation: dataEq || existing?.equation || '', summary, at: now },
    }
  }
  if (event.type === 'extraction') {
    const summary = rawMsg ? stripVesselPrefix(rawMsg) : '萃取分层'
    return {
      vesselId: event.vesselId,
      entry: { equation: existing?.equation ?? '', summary, at: now },
    }
  }
  if (event.type === 'phase-boil') {
    const summary = rawMsg ? stripVesselPrefix(rawMsg) : '液体沸腾'
    return {
      vesselId: event.vesselId,
      entry: { equation: existing?.equation ?? '', summary, at: now },
    }
  }
  if (event.type === 'phase-split') {
    const summary = rawMsg ? stripVesselPrefix(rawMsg) : '液相分层'
    return {
      vesselId: event.vesselId,
      entry: { equation: existing?.equation ?? '', summary, at: now },
    }
  }
  return null
}

function isShatterEvent(event: SimEvent): boolean {
  if (event.vesselId === undefined) return false
  if (event.type === 'vessel-crack' || event.type === 'glass-crack') return true
  if (event.type === 'explosion') return true
  return false
}

function mergeVesselFx(existing: readonly V2Fx[] | undefined, next: V2Fx): V2Fx[] {
  const list = existing ? [...existing] : []
  const idx = list.findIndex((item) => item.kind === next.kind)
  if (idx >= 0) list[idx] = next
  else list.push(next)
  if (list.length > MAX_FX_PER_VESSEL) list.splice(0, list.length - MAX_FX_PER_VESSEL)
  return list
}

export interface EventAccumulatorState {
  world: WorldState
  logs: V2LogEntry[]
  fx: Record<number, V2Fx>
  fxMap?: Record<number, V2Fx[]>
  equations?: Record<number, V2EquationEntry>
  shatterMap?: Record<number, number>
  events: SimEvent[]
}

export interface EventAccumulatorResult {
  logs: V2LogEntry[]
  fx: Record<number, V2Fx>
  fxMap: Record<number, V2Fx[]>
  equations: Record<number, V2EquationEntry>
  shatterMap: Record<number, number>
  events: SimEvent[]
}

/** Merge incoming simulation events into logs, transient fx/fxMap, equations, shatterMap, and recent-event ring. */
export function appendEvents(state: EventAccumulatorState, incoming: readonly SimEvent[], now = Date.now()): EventAccumulatorResult {
  const logs = [...state.logs]
  const fx = { ...state.fx }
  const fxMap: Record<number, V2Fx[]> = {}
  if (state.fxMap) {
    for (const [k, list] of Object.entries(state.fxMap)) fxMap[Number(k)] = list
  }
  const equations = { ...(state.equations ?? {}) }
  const shatterMap = { ...(state.shatterMap ?? {}) }

  for (const event of incoming) {
    const log = eventToLog(event, state.world)
    if (log) {
      const duplicate = logs.slice(0, 8).some((entry) => entry.text === log.text && Math.abs(entry.atMs - log.atMs) < 1200)
      if (!duplicate) logs.unshift(log)
    }

    const effects = eventToFxList(event, now)
    for (const effect of effects) {
      fx[effect.vesselId] = effect.fx
      fxMap[effect.vesselId] = mergeVesselFx(fxMap[effect.vesselId], effect.fx)
    }

    const eq = eventToEquation(event, state.world, now, event.vesselId !== undefined ? equations[event.vesselId] : undefined)
    if (eq) equations[eq.vesselId] = eq.entry

    if (isShatterEvent(event) && event.vesselId !== undefined) {
      shatterMap[event.vesselId] = now
    }
  }

  if (logs.length > LOG_CAPACITY) logs.length = LOG_CAPACITY
  return {
    logs,
    fx,
    fxMap,
    equations,
    shatterMap,
    events: incoming.length ? [...incoming, ...state.events].slice(0, EVENT_CAPACITY) : state.events,
  }
}

/** Drop stale one-shot fx entries so emitters stop after a short burst. */
export function pruneFx(fx: Record<number, V2Fx>, now = Date.now(), ttl = FX_TTL_MS): Record<number, V2Fx> {
  let changed = false
  const next: Record<number, V2Fx> = {}
  for (const [key, value] of Object.entries(fx)) {
    if (now - value.at <= ttl) next[Number(key)] = value
    else changed = true
  }
  return changed ? next : fx
}

/** Drop stale entries inside multi-FX map. */
export function pruneFxMap(fxMap: Record<number, V2Fx[]>, now = Date.now(), ttl = FX_TTL_MS): Record<number, V2Fx[]> {
  let changed = false
  const next: Record<number, V2Fx[]> = {}
  for (const [key, list] of Object.entries(fxMap)) {
    const alive = list.filter((value) => now - value.at <= ttl)
    if (alive.length !== list.length) changed = true
    if (alive.length > 0) next[Number(key)] = alive
  }
  return changed ? next : fxMap
}

/** Drop stale equation/phenomenon overlays. */
export function pruneEquations(
  equations: Record<number, V2EquationEntry>,
  now = Date.now(),
  ttl = EQUATION_TTL_MS,
): Record<number, V2EquationEntry> {
  let changed = false
  const next: Record<number, V2EquationEntry> = {}
  for (const [key, value] of Object.entries(equations)) {
    if (now - value.at <= ttl) next[Number(key)] = value
    else changed = true
  }
  return changed ? next : equations
}

/** Build a synthetic SimEvent-shaped event for UI toasts/tests without duplicating shapes. */
export function noticeEvent(atMs: number, message: string, severity: V2LogEntry['severity'] = 'info', vesselId?: number): SimEvent {
  return { type: 'notice', atMs, message, severity, ...(vesselId !== undefined ? { vesselId } : {}) }
}
