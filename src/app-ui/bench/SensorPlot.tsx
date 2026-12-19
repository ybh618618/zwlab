import { useMemo, useState } from 'react'
import { useLab, set } from '../state'
import { clearSensorSamples } from '../state/simulation'
import { downloadTextFile } from '../console/report'

const CHANNELS = [
  { key: 'temperatureC', label: '温度 °C', color: '#ef6b52' },
  { key: 'ph', label: 'pH', color: '#2b8aee' },
  { key: 'pressureKPa', label: '压强 kPa', color: '#7b5bd6' },
  { key: 'conductivity', label: '电导 mS/cm', color: '#1a9d7a' },
  { key: 'voltage', label: '电压 V', color: '#d18a17' },
] as const

export function SensorPlot() {
  const { sensorSamples, sensorRecording, sensorChannels, lab } = useLab()
  const [channelSet, setChannelSet] = useState<string[]>([...sensorChannels])
  const active = CHANNELS.filter((c) => channelSet.includes(c.key))
  const W = 560,
    H = 240,
    PAD = 34
  const bounds = useMemo(() => {
    const xs = sensorSamples.map((s) => s.t)
    const minX = xs.length ? Math.min(...xs) : 0
    const maxX = xs.length ? Math.max(...xs) : 1
    const range: Record<string, [number, number]> = {}
    for (const c of active) {
      const vals = sensorSamples.map((s) => s[c.key] as number | undefined).filter((n): n is number => typeof n === 'number')
      const lo = vals.length ? Math.min(...vals) : 0
      const hi = vals.length ? Math.max(...vals) : 1
      range[c.key] = [lo, hi === lo ? lo + 1 : hi]
    }
    return { minX, maxX: maxX === minX ? maxX + 1 : maxX, range }
  }, [sensorSamples, active.map((c) => c.key).join(',')])
  const x = (t: number) => PAD + ((t - bounds.minX) / (bounds.maxX - bounds.minX)) * (W - PAD - 10)
  const y = (key: string, value: number) => {
    const [lo, hi] = bounds.range[key] || [0, 1]
    return H - PAD - ((value - lo) / (hi - lo)) * (H - PAD - 14)
  }
  const latest = sensorSamples.at(-1)
  return (
    <div className="sensorPanel">
      <div className="sensorBar">
        <strong>多通道传感器记录仪</strong>
        <button
          type="button"
          className={sensorRecording ? 'primary' : ''}
          aria-pressed={sensorRecording}
          onClick={() => set({ sensorRecording: !sensorRecording })}
        >
          {sensorRecording ? '停止记录' : '开始记录'}
        </button>
        <button type="button" onClick={() => clearSensorSamples()}>
          清空数据
        </button>
        <button
          type="button"
          onClick={() => {
            const header = ['t_s', ...CHANNELS.map((c) => c.key)].join(',')
            const rows = sensorSamples.map((s) => [s.t, ...CHANNELS.map((c) => s[c.key] ?? '')].join(','))
            downloadTextFile(`${lab.name || '实验'}-传感器.csv`, [header, ...rows].join('\n'), 'text/csv;charset=utf-8')
          }}
        >
          导出 CSV
        </button>
      </div>
      <div className="sensorChannels">
        {CHANNELS.map((c) => (
          <label key={c.key} style={{ color: c.color }}>
            <input
              type="checkbox"
              checked={channelSet.includes(c.key)}
              onChange={(e) => {
                const next = e.currentTarget.checked
                  ? [...new Set([...channelSet, c.key])]
                  : channelSet.filter((k) => k !== c.key)
                setChannelSet(next)
                set({ sensorChannels: next as any })
              }}
            />
            {c.label}
          </label>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="sensorPlot" role="img" aria-label="传感器曲线">
        <rect x="0" y="0" width={W} height={H} rx="10" fill="#f8fbff" stroke="#dce8f6" />
        <line x1={PAD} y1={H - PAD} x2={W - 10} y2={H - PAD} stroke="#a9bcd3" />
        <line x1={PAD} y1="10" x2={PAD} y2={H - PAD} stroke="#a9bcd3" />
        {active.map((c) => {
          const pts = sensorSamples
            .filter((s) => typeof s[c.key] === 'number')
            .map((s) => `${x(s.t).toFixed(1)},${y(c.key, s[c.key] as number).toFixed(1)}`)
            .join(' ')
          return pts ? <polyline key={c.key} points={pts} fill="none" stroke={c.color} strokeWidth="2" /> : null
        })}
        <text x={PAD + 4} y={H - 10} fontSize="11" fill="#5d7390">
          t / s（{sensorSamples.length} 个采样点）
        </text>
      </svg>
      <div className="sensorLegend">
        {active.map((c) => (
          <span key={c.key} style={{ color: c.color }}>
            {c.label}
            {latest && typeof latest[c.key] === 'number' ? `：${latest[c.key]}` : ''}
          </span>
        ))}
      </div>
      <p className="muted">开启记录后，仿真主循环每 0.5 秒采样一次；所有数据均为教学近似，不代表真实测量。</p>
    </div>
  )
}
