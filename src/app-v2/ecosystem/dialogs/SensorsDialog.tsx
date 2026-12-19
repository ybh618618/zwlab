import { useEffect, useMemo, useState } from 'react'
import { Activity, Download, Eraser, Gauge, Play, Square } from 'lucide-react'
import { clearSensorSamples } from '../../../core-sim'
import { actions, useV2 } from '../../state/store'
import { Modal } from './Modal'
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

/** 传感器与数据曲线：通道列表 / 实时曲线 / 采样开关 / CSV & SVG 导出。 */
export function SensorsDialog() {
  const world = useV2((s) => s.world)
  const vessels = world.vessels
  const [vesselId, setVesselId] = useState<number>(() => world.vessels[0]?.id ?? 0)
  const [kind, setKind] = useState<SensorKind>('temperature')
  const [hidden, setHidden] = useState<Record<string, boolean>>({})
  const [preview, setPreview] = useState<{ format: 'csv' | 'svg'; text: string } | null>(null)
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (!vessels.some((vessel) => vessel.id === vesselId)) setVesselId(vessels[0]?.id ?? 0)
  }, [vessels, vesselId])

  const currentVessel = vessels.find((vessel) => vessel.id === vesselId) ?? vessels[0]
  const spec = sensorKindSpec(kind)
  const probeActive = !!currentVessel?.probe?.active && String(currentVessel.probe.kind) === kind
  const channels = useMemo(() => collectSensorChannels(world), [world])
  const visibleChannels = useMemo(() => channels.filter((channel) => !hidden[channel.channel]).map((channel) => channel.channel), [channels, hidden])
  const exportChannels = visibleChannels.length ? visibleChannels : channels.map((channel) => channel.channel)
  const chart = useMemo(() => buildSensorChart(world, { channels: visibleChannels }), [world, visibleChannels])
  const sampleTotal = channels.reduce((sum, channel) => sum + channel.count, 0)
  const hasSamples = sampleTotal > 0

  const toggleSampling = () => {
    if (!currentVessel) {
      setStatus('当前没有可接入传感器的容器，请先放置器材。')
      return
    }
    const next = !probeActive
    const ok = actions.dispatch({ type: 'set-sensor', vesselId: currentVessel.id, kind, active: next }, { select: currentVessel.id })
    if (ok) {
      setStatus(next ? `已开始采样：${currentVessel.name} · ${spec.label}（每 50 ms 记录一次）` : `已停止采样：${currentVessel.name} · ${spec.label}`)
      actions.toast(next ? '传感器已开启，开始记录数据' : '传感器已关闭', next ? 'success' : 'info')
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
    setStatus(downloaded ? `已导出 ${format.toUpperCase()}：${filename}` : `已生成 ${format.toUpperCase()} 预览，可复制下方内容保存。`)
  }

  const handleClear = () => {
    const latest = useV2.getState().world
    useV2.setState({ world: clearSensorSamples(latest) })
    setPreview(null)
    setStatus('已清空采样数据（保留传感器通道设置）。')
  }

  return (
    <Modal
      name="sensors"
      title="传感器与数据曲线"
      subtitle="温度 / pH / 压强 / 电导率 / 电压 · 采样记录在 WorldState.sensors 环形缓冲中"
      icon={<Gauge size={18} />}
      size="lg"
    >
      <div className="v2-sensorStatus">
        <span className={`v2-chip ${world.sensors.running ? 'isOk' : ''}`} data-v2-role="sensor-running">
          {world.sensors.running ? '采样中' : '未采样'}
        </span>
        <span className="v2-hint">
          {channels.length} 个通道 · 共 {sampleTotal} 个采样点 · 容量 {world.sensors.capacity} 点/通道
        </span>
      </div>

      <section className="v2-card">
        <div className="v2-sensorControls">
          <label className="v2-field">
            <span>容器</span>
            <select
              className="v2-input"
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
          </label>
          <label className="v2-field">
            <span>传感器</span>
            <select className="v2-input" aria-label="选择传感器类型" data-v2-role="sensor-kind" value={kind} onChange={(event) => setKind(event.target.value as SensorKind)} disabled={!vessels.length}>
              {SENSOR_KINDS.map((item) => (
                <option key={item.kind} value={item.kind}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={`v2-btn ${probeActive ? 'v2-danger' : 'v2-btnPrimary'}`}
            data-v2-action="sensor-toggle"
            aria-label={probeActive ? '停止采样' : '开始采样'}
            data-active={probeActive ? 'true' : 'false'}
            disabled={!currentVessel}
            onClick={toggleSampling}
          >
            {probeActive ? <Square size={14} /> : <Play size={14} />} {probeActive ? '停止采样' : '开始采样'}
          </button>
          <button type="button" className="v2-btn" data-v2-action="sensor-clear" aria-label="清空采样数据" disabled={!hasSamples} onClick={handleClear}>
            <Eraser size={14} /> 清空采样
          </button>
        </div>
        {!vessels.length ? <p className="v2-warnText">当前实验台没有容器。请先关闭本窗口，在左侧器材面板放置烧杯或锥形瓶后再开启采样。</p> : null}
        <p className="v2-hint">
          当前选择：{currentVessel ? `${currentVessel.name} #${currentVessel.id}` : '—'} · {spec.label}
          {probeActive ? '（正在采样）' : '（未采样）'}。开启后 core-sim 每步自动写入 samples；温度、压强等读数来自真实求解结果。
        </p>
      </section>

      <section className="v2-card">
        <div className="v2-cardHead">
          <h3>实时曲线</h3>
          <div className="v2-btnRow">
            <button type="button" className="v2-btn v2-btnSmall" data-v2-action="sensor-export-csv" aria-label="导出 CSV" disabled={!hasSamples} onClick={() => handleExport('csv')}>
              <Download size={14} /> 导出 CSV
            </button>
            <button type="button" className="v2-btn v2-btnSmall" data-v2-action="sensor-export-svg" aria-label="导出 SVG" disabled={!hasSamples} onClick={() => handleExport('svg')}>
              <Download size={14} /> 导出 SVG
            </button>
          </div>
        </div>
        <div className="v2-sensorChartWrap" data-v2-role="sensor-chart">
          {chart.hasData ? (
            <svg className="v2-sensorSvg" viewBox={`0 0 ${chart.width} ${chart.height}`} role="img" aria-label="传感器曲线图">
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
              {channels.length && !visibleChannels.length ? '已隐藏全部通道，请点击下方通道标签重新显示曲线。' : '尚无传感器采样数据。选择容器与传感器类型后点击“开始采样”，曲线会随模拟实时绘制。'}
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
                <em>{channel.count} 点</em>
              </button>
            ))}
          </div>
        ) : null}
        <ul className="v2-channelList" data-v2-role="sensor-channel-list">
          {channels.map((channel) => (
            <li key={channel.channel} className="v2-channelItem" data-v2-role="sensor-channel" data-sensor-channel={channel.channel}>
              <div>
                <strong>{channel.label}</strong>
                <span className="v2-channelMeta">
                  {channel.active ? '采样中 · ' : ''}
                  {channel.count} 点
                  {channel.min !== undefined && channel.max !== undefined ? ` · ${formatSensorValue(channel.kind, channel.min)} ~ ${formatSensorValue(channel.kind, channel.max)}` : ''}
                </span>
              </div>
              <span className="v2-channelLatest" data-v2-role="sensor-latest">
                {formatSensorValue(channel.kind, channel.latest)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {preview ? (
        <section className="v2-card">
          <div className="v2-cardHead">
            <h3>导出预览（{preview.format.toUpperCase()}）</h3>
            <span className="v2-hint">最近一次导出内容，可复制备用</span>
          </div>
          <pre className="v2-codePreview" data-v2-role="sensor-export-preview">
            {preview.text.slice(0, 6000)}
          </pre>
        </section>
      ) : null}

      {status ? (
        <p className="v2-statusText" role="status" data-v2-role="sensor-status">
          <Activity size={14} /> {status}
        </p>
      ) : null}
    </Modal>
  )
}
