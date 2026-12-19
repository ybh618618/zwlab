import { exportSensorCSV, exportSensorSVG, sensorChannels } from '../../core-sim'
import type { SensorSample, WorldState } from '../../core-sim'
import { formatNumber } from './settings'

export type SensorKind = 'temperature' | 'ph' | 'pressure' | 'conductivity' | 'voltage'

export interface SensorKindSpec {
  kind: SensorKind
  label: string
  unit: string
  color: string
  digits: number
}

export const SENSOR_KINDS: SensorKindSpec[] = [
  { kind: 'temperature', label: '温度', unit: '°C', color: '#e0623d', digits: 1 },
  { kind: 'ph', label: 'pH', unit: '', color: '#2f7d32', digits: 2 },
  { kind: 'pressure', label: '压强', unit: 'kPa', color: '#7c4dcc', digits: 1 },
  { kind: 'conductivity', label: '电导率', unit: 'mS/cm', color: '#1677c8', digits: 3 },
  { kind: 'voltage', label: '电压', unit: 'V', color: '#c08a00', digits: 3 },
]

export function sensorKindSpec(kind: string): SensorKindSpec {
  return SENSOR_KINDS.find((item) => item.kind === kind) ?? { kind: 'temperature', label: kind || '传感器', unit: '', color: '#64748b', digits: 2 }
}

export function parseSensorChannel(channel: string): { kind: string; vesselId: number } {
  const [kind, rawId] = channel.split(':')
  return { kind: kind ?? '', vesselId: Number(rawId ?? 0) || 0 }
}

/** Primary numeric reading of one sample for its channel kind. */
export function primaryValue(kind: string, sample: SensorSample): number | undefined {
  switch (kind) {
    case 'temperature': return sample.temperatureC
    case 'ph': return sample.ph
    case 'pressure': return sample.pressureKPa
    case 'conductivity': return sample.conductivity
    case 'voltage': return sample.voltage
    case 'current': return sample.current
    default: return undefined
  }
}

export function formatSensorValue(kind: string, value: number | undefined, scientific = false): string {
  if (value === undefined || !Number.isFinite(value)) return '—'
  const spec = sensorKindSpec(kind)
  return `${formatNumber(value, scientific, spec.digits)}${spec.unit ? ` ${spec.unit}` : ''}`
}

export interface SensorChannelInfo {
  channel: string
  kind: string
  vesselId: number
  label: string
  vesselName: string
  unit: string
  color: string
  samples: SensorSample[]
  latest?: number
  min?: number
  max?: number
  count: number
  active: boolean
}

/** Union of channels with samples, registered channels and active probes, sorted by vessel then kind. */
export function collectSensorChannels(world: Pick<WorldState, 'sensors' | 'vessels'>): SensorChannelInfo[] {
  const names = new Set<string>([
    ...sensorChannels(world),
    ...(world.sensors.channels ?? []),
    ...world.vessels.filter((v) => v.probe?.active).map((v) => `${v.probe!.kind}:${v.id}`),
  ])
  const infos: SensorChannelInfo[] = []
  for (const channel of names) {
    const { kind, vesselId } = parseSensorChannel(channel)
    const samples = world.sensors.samples[channel] ?? []
    const values = samples.map((sample) => primaryValue(kind, sample)).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    const vessel = world.vessels.find((item) => item.id === vesselId)
    const spec = sensorKindSpec(kind)
    const vesselName = vessel?.name ?? `容器 ${vesselId}`
    infos.push({
      channel,
      kind,
      vesselId,
      label: `${vesselName} · ${spec.label}`,
      vesselName,
      unit: spec.unit,
      color: spec.color,
      samples,
      ...(values.length ? { latest: values[values.length - 1], min: Math.min(...values), max: Math.max(...values) } : {}),
      count: samples.length,
      active: !!vessel?.probe?.active && String(vessel.probe.kind) === kind,
    })
  }
  const order = new Map<string, number>(SENSOR_KINDS.map((item, index) => [item.kind, index]))
  infos.sort((a, b) => a.vesselId - b.vesselId || (order.get(a.kind) ?? 99) - (order.get(b.kind) ?? 99))
  return infos
}

export interface SensorChartPoint { t: number; v: number; x: number; y: number }
export interface SensorChartSeries { channel: string; kind: string; label: string; color: string; points: SensorChartPoint[] }
export interface SensorChartModel {
  width: number
  height: number
  pad: { left: number; right: number; top: number; bottom: number }
  series: SensorChartSeries[]
  minT: number
  maxT: number
  minV: number
  maxV: number
  yTicks: Array<{ value: number; y: number }>
  xTicks: Array<{ value: number; x: number }>
  hasData: boolean
}

export interface SensorChartOptions { width?: number; height?: number; channels?: string[]; selected?: string[] }

/** Build a pure chart model for the sensors dialog from recorded ring-buffer samples. */
export function buildSensorChart(world: Pick<WorldState, 'sensors' | 'vessels'>, opts: SensorChartOptions = {}): SensorChartModel {
  const width = opts.width ?? 680
  const height = opts.height ?? 240
  const pad = { left: 52, right: 18, top: 22, bottom: 34 }
  const allow = opts.selected ?? opts.channels
  const infos = collectSensorChannels(world).filter((info) => !allow || allow.includes(info.channel))
  const raw = infos.map((info) => ({
    info,
    points: info.samples
      .map((sample) => ({ t: sample.t, v: primaryValue(info.kind, sample) }))
      .filter((point): point is { t: number; v: number } => typeof point.v === 'number' && Number.isFinite(point.v)),
  }))
  const allT = raw.flatMap((item) => item.points.map((point) => point.t))
  const allV = raw.flatMap((item) => item.points.map((point) => point.v))
  const hasData = allT.length > 0
  const minT = hasData ? Math.min(...allT) : 0
  const maxT = hasData ? Math.max(...allT) : 1
  let minV = hasData ? Math.min(...allV) : 0
  let maxV = hasData ? Math.max(...allV) : 1
  if (maxV - minV < 1e-9) { minV -= 1; maxV += 1 }
  const spanT = Math.max(1e-9, maxT - minT)
  const spanV = Math.max(1e-9, maxV - minV)
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const xOf = (t: number) => pad.left + ((t - minT) / spanT) * innerW
  const yOf = (v: number) => pad.top + (1 - (v - minV) / spanV) * innerH
  const series: SensorChartSeries[] = raw.map(({ info, points }) => ({
    channel: info.channel,
    kind: info.kind,
    label: info.label,
    color: info.color,
    points: points.map((point) => ({ ...point, x: xOf(point.t), y: yOf(point.v) })),
  }))
  const yTicks = [0, 1, 2, 3, 4].map((i) => {
    const value = minV + (spanV * i) / 4
    return { value, y: yOf(value) }
  })
  const xTicks = [0, 0.5, 1].map((f) => {
    const value = minT + spanT * f
    return { value, x: xOf(value) }
  })
  return { width, height, pad, series, minT, maxT, minV, maxV, yTicks, xTicks, hasData }
}

/** CSV export delegated to core-sim sensors.exportSensorCSV. */
export function sensorCSV(world: Pick<WorldState, 'sensors'>, channels?: string | string[]): string {
  return exportSensorCSV(world, channels)
}

/** SVG export delegated to core-sim sensors.exportSensorSVG. */
export function sensorSVG(world: Pick<WorldState, 'sensors'>, opts: { channels?: string[]; width?: number; height?: number; title?: string } = {}): string {
  return exportSensorSVG(world, opts)
}

export interface SensorExportResult { ok: boolean; text: string; errors: string[] }

/** Text-only export helper (useful for previews and tests). */
export function exportSensorText(world: Pick<WorldState, 'sensors'>, format: 'csv' | 'svg', channels?: string[]): SensorExportResult {
  try {
    const available = sensorChannels(world)
    const selected = channels?.length ? channels.filter((channel) => available.includes(channel)) : available
    if (!selected.length) return { ok: false, text: '', errors: ['尚无传感器采样数据，无法导出'] }
    return { ok: true, text: format === 'csv' ? exportSensorCSV(world, selected) : exportSensorSVG(world, { channels: selected }), errors: [] }
  } catch (error) {
    return { ok: false, text: '', errors: [error instanceof Error ? error.message : String(error)] }
  }
}
