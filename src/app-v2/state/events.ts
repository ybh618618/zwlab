import type { SimEvent, WorldState } from '../../core-sim'
import type { V2Fx, V2LogEntry } from '../contracts'

export const LOG_CAPACITY = 500
export const EVENT_CAPACITY = 80
export const FX_TTL_MS = 3500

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

/** Visual effect associated with an event (only for events tied to a vessel). */
export function eventToFx(event: SimEvent): { vesselId: number; fx: V2Fx } | null {
  if (event.vesselId === undefined) return null
  let kind: V2Fx['kind'] | undefined = FX_BY_TYPE[event.type]
  if (event.type === 'heating') {
    if (event.data?.active === false) return null
    kind = 'heat'
  }
  if (event.type === 'temperature-change') {
    const temp = typeof event.data?.temperatureC === 'number' ? event.data.temperatureC : 0
    if (temp >= 80) kind = 'heat'
  }
  if (!kind) return null
  const color = typeof event.data?.color === 'string' ? event.data.color : undefined
  return { vesselId: event.vesselId, fx: { kind, at: Date.now(), ...(color ? { color } : {}) } }
}

export interface EventAccumulatorState {
  world: WorldState
  logs: V2LogEntry[]
  fx: Record<number, V2Fx>
  events: SimEvent[]
}

export interface EventAccumulatorResult {
  logs: V2LogEntry[]
  fx: Record<number, V2Fx>
  events: SimEvent[]
}

/** Merge incoming simulation events into logs, transient fx and the recent-event ring. */
export function appendEvents(state: EventAccumulatorState, incoming: readonly SimEvent[]): EventAccumulatorResult {
  const logs = [...state.logs]
  const fx = { ...state.fx }
  for (const event of incoming) {
    const log = eventToLog(event, state.world)
    if (log) {
      const duplicate = logs.slice(0, 8).some((entry) => entry.text === log.text && Math.abs(entry.atMs - log.atMs) < 1200)
      if (!duplicate) logs.unshift(log)
    }
    const effect = eventToFx(event)
    if (effect) fx[effect.vesselId] = effect.fx
  }
  if (logs.length > LOG_CAPACITY) logs.length = LOG_CAPACITY
  return { logs, fx, events: incoming.length ? [...incoming, ...state.events].slice(0, EVENT_CAPACITY) : state.events }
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

/** Build a synthetic SimEvent-shaped event for UI toasts/tests without duplicating shapes. */
export function noticeEvent(atMs: number, message: string, severity: V2LogEntry['severity'] = 'info', vesselId?: number): SimEvent {
  return { type: 'notice', atMs, message, severity, ...(vesselId !== undefined ? { vesselId } : {}) }
}
