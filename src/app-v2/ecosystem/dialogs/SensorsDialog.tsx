import { useEffect, useMemo, useState } from 'react'
import { Activity, Download, Eraser, Gauge, Maximize2, Minimize2, Play, Square, X } from 'lucide-react'
import { clearSensorSamples } from '../../../core-sim'
import { actions, useV2 } from '../../state/store'
import {
  SENSOR_KINDS,
  buildSensorChart,
  collectSensorChannels,
  exportSensorText,
  formatSensorValue,
  sensorKindSpec,
  type SensorKind,
} from '../sensors'
import { downloadTextFile, safeFileName } from '../dom'

/** 非阻塞实时传感器浮窗：通道开关 / 实时 SVG 曲线 / 采样控制 / CSV & SVG 导出 / 清空记录。 */
export function SensorsPanel() {
  const world = useV2((s) => s.world)
  const dialog = useV2((s) => s.dialog)
  const vessels = world.vessels
  const [vesselId, setVesselId] = useState<number>(() => world.vessels[0]?.id ?? 0)
  const [kind, setKind] = useState<SensorKind>('temperature')
  const [hidden, setHidden] = useState<Record<string, boolean>>({})
  const [preview, setPreview] = useState<{ format: 'csv' | 'svg'; text: string } | null>(null)
  const [status, setStatus] = useState('')
  const [minimized, setMinimized] = useState(false)

  useEffect(() => {
    if (!vessels.some((vessel) => vessel.id === vesselId)) setVesselId(vessels[0]?.id ?? 0)
  }, [vessels, vesselId])

  const currentVessel = vessels.find((vessel) => vessel.id === vesselId) ?? vessels[0]
  const spec = sensorKindSpec(kind)
  const probeActive = !!currentVessel?.probe?.active && String(currentVessel.probe.kind) === kind
  const channels = useMemo(() => collectSensorChannels(world), [world])
  const visibleChannels = useMemo(
    () => channels.filter((channel) => !hidden[channel.channel]).map((channel) => channel.channel),
    [channels, hidden],
  )
  const exportChannels = visibleChannels.length ? visibleChannels : channels.map((channel) => channel.channel)
  const chart = useMemo(() => buildSensorChart(world, { channels: visibleChannels, width: 520, height: 185 }), [world, visibleChannels])
  const sampleTotal = channels.reduce((sum, channel) => sum + channel.count, 0)
  const hasSamples = sampleTotal > 0

  const close = () => {
    actions.setUi({
      sensorsPanelOpen: false,
      ...(dialog === 'sensors' ? { dialog: null } : {}),
    })
  }

  const toggleSampling = () => {
    if (!currentVessel) {
      setStatus('当前没有可接入传感器的容器，请先放置器材。')
      return
    }
    const next = !probeActive
    const ok = actions.dispatch({ type: 'set-sensor', vesselId: currentVessel.id, kind, active: next }, { select: currentVessel.id })
    if (ok) {
      setStatus(next ? `已开始记录：${currentVessel.name} · ${spec.label}` : `已停止记录：${currentVessel.name} · ${spec.label}`)
      actions.toast(next ? '传感器已开启，正在实时记录' : '传感器已关闭', next ? 'success' : 'info')
    }
  }

  const handleExport = (format: 'csv' | 'svg') => {
    const result = exportSensorText(world, format, exportChannels)
    if (!result.ok) {
      setStatus(result.errors[0] ?? '导出失败')
      setPreview(null)
      return
    }
    const filename = `${safeFileName(world.name, 'zhiwei-lab')}-传感器数据.${format}`
    const mime = format === 'csv' ? 'text/csv;charset=utf-8' : 'image/svg+xml;charset=utf-8'
    const downloaded = downloadTextFile(filename, result.text, mime)
    setPreview({ format, text: result.text })
    setStatus(downloaded ? `已导出 ${format.toUpperCase()}：${filename}` : `已生成 ${format.toUpperCase()} 预览，可复制保存。`)
  }

  const handleClear = () => {
    const latest = useV2.getState().world
    useV2.setState({ world: clearSensorSamples(latest) })
    setPreview(null)
    setStatus('已清空历史记录（保留传感器通道设置）。')
  }

  return (
    <aside
      className={`v2-floatPanel v2-sensorsPanel ${minimized ? 'isMinimized' : ''}`}
      aria-label="实时传感器曲线"
      data-v2-panel="sensors"
      data-v2-dialog="sensors"
    >
      <header className="v2-floatHead">
        <div className="v2-floatTitle">
          <span className="v2-floatIcon" aria-hidden="true">
            <Gauge size={15} />
          </span>
          <div>
            <strong>实时传感器</strong>
            <span className="v2-floatSub">
              {world.sensors.running ? '记录中' : '待机'} · {channels.length} 通道 · {sampleTotal} 点
            </span>
          </div>
        </div>
        <div className="v2-floatActions">
          <button
            type="button"
            className="v2-floatIconBtn"
            aria-label={minimized ? '展开传感器面板' : '收起传感器面板'}
            onClick={() => setMinimized((v) => !v)}
          >
            {minimized ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
          </button>
          <button
            type="button"
            className="v2-floatIconBtn"
            aria-label="关闭传感器面板"
            data-v2-action="dialog-close"
            onClick={close}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {!minimized && (
        <div className="v2-floatBody">
          <div className="v2-sensorControlsCompact">
            <select
              className="v2-input v2-inputSm"
              aria-label="选择采样容器"
              data-v2-role="sensor-vessel"
              value={currentVessel?.id ?? 0}
              onChange={(event) => setVesselId(Number(event.target.value))}
              disabled={!vessels.length}
            >
              {vessels.length === 0 ? <option value={0}>（暂无容器）</option> : null}
              {vessels.map((vessel) => (
                <option key={vessel.id} value={vessel.id}>
                  {vessel.name} #{vessel.id}
                </option>
              ))}
            </select>
            <select
              className="v2-input v2-inputSm"
              aria-label="选择传感器类型"
              data-v2-role="sensor-kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as SensorKind)}
              disabled={!vessels.length}
            >
              {SENSOR_KINDS.map((item) => (
                <option key={item.kind} value={item.kind}>
                  {item.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={`v2-btn v2-btnSmall ${probeActive ? 'v2-danger' : 'v2-btnPrimary'}`}
              data-v2-action="sensor-toggle"
              aria-label={probeActive ? '停止记录' : '开始记录'}
              data-active={probeActive ? 'true' : 'false'}
              disabled={!currentVessel}
              onClick={toggleSampling}
            >
              {probeActive ? <Square size={13} /> : <Play size={13} />} {probeActive ? '停止' : '开始记录'}
            </button>
            <button
              type="button"
              className="v2-btn v2-btnSmall"
              data-v2-action="sensor-clear"
              aria-label="清空记录"
              disabled={!hasSamples}
              onClick={handleClear}
              title="清空采样记录"
            >
              <Eraser size={13} /> 清空
            </button>
          </div>

          <div className="v2-sensorChartWrap" data-v2-role="sensor-chart">
            {chart.hasData ? (
              <svg className="v2-sensorSvg" viewBox={`0 0 ${chart.width} ${chart.height}`} role="img" aria-label="传感器实时曲线图">
                <g className="v2-chartGrid">
                  {chart.yTicks.map((tick) => (
                    <g key={`y-${tick.value}`}>
                      <line x1={chart.pad.left} x2={chart.width - chart.pad.right} y1={tick.y} y2={tick.y} />
                      <text x={chart.pad.left - 8} y={tick.y + 4} textAnchor="end">
                        {tick.value.toFixed(2)}
                      </text>
                    </g>
                  ))}
                  {chart.xTicks.map((tick, index) => (
                    <g key={`x-${index}`}>
                      <line x1={tick.x} x2={tick.x} y1={chart.pad.top} y2={chart.height - chart.pad.bottom} />
                      <text x={tick.x} y={chart.height - 10} textAnchor="middle">
                        {(tick.value / 1000).toFixed(1)} s
                      </text>
                    </g>
                  ))}
                </g>
                {chart.series.map((series) =>
                  series.points.length > 1 ? (
                    <polyline
                      key={series.channel}
                      fill="none"
                      stroke={series.color}
                      strokeWidth={2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={series.points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')}
                    />
                  ) : (
                    series.points.map((point, index) => <circle key={`${series.channel}-${index}`} cx={point.x} cy={point.y} r={3} fill={series.color} />)
                  ),
                )}
              </svg>
            ) : (
              <div className="v2-empty" data-v2-role="sensor-empty">
                {channels.length && !visibleChannels.length
                  ? '已隐藏全部通道，点击下方标签重新显示曲线。'
                  : '选择容器与传感器类型后点击“开始记录”。你可以继续在实验台上倾倒、加热或旋开活塞，曲线将同步更新。'}
              </div>
            )}
          </div>

          {channels.length ? (
            <div className="v2-channelChips" data-v2-role="sensor-channels">
              {channels.map((channel) => (
                <button
                  key={channel.channel}
                  type="button"
                  className={`v2-channelChip ${hidden[channel.channel] ? 'isOff' : ''}`}
                  aria-pressed={!hidden[channel.channel]}
                  aria-label={`显示 ${channel.label} 曲线`}
                  onClick={() => setHidden((prev) => ({ ...prev, [channel.channel]: !prev[channel.channel] }))}
                >
                  <i aria-hidden="true" style={{ background: channel.color }} />
                  <span>{channel.label}</span>
                  <em>{formatSensorValue(channel.kind, channel.latest)}</em>
                </button>
              ))}
            </div>
          ) : null}

          <div className="v2-floatFooterRow">
            <span className="v2-hint">
              {status ? (
                <span className="v2-inlineStatus" role="status" data-v2-role="sensor-status">
                  <Activity size={12} /> {status}
                </span>
              ) : (
                `容量上限 ${world.sensors.capacity} 点/通道`
              )}
            </span>
            <div className="v2-btnRow">
              <button
                type="button"
                className="v2-btn v2-btnSmall"
                data-v2-action="sensor-export-csv"
                aria-label="导出 CSV"
                disabled={!hasSamples}
                onClick={() => handleExport('csv')}
              >
                <Download size={13} /> CSV
              </button>
              <button
                type="button"
                className="v2-btn v2-btnSmall"
                data-v2-action="sensor-export-svg"
                aria-label="导出 SVG"
                disabled={!hasSamples}
                onClick={() => handleExport('svg')}
              >
                <Download size={13} /> SVG
              </button>
            </div>
          </div>

          {preview ? (
            <details className="v2-details" open>
              <summary>导出预览（{preview.format.toUpperCase()}）</summary>
              <pre className="v2-codePreview" data-v2-role="sensor-export-preview">
                {preview.text.slice(0, 6000)}
              </pre>
            </details>
          ) : null}
        </div>
      )}
    </aside>
  )
}

export const SensorsDialog = SensorsPanel
export default SensorsPanel
