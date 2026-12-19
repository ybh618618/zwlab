import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Beaker,
  Droplet,
  Eraser,
  Flame,
  FlaskConical,
  Lock,
  LockOpen,
  Scale,
  Sparkles,
  Trash2,
  TriangleAlert,
  Zap,
} from 'lucide-react'
import { getApparatus, liquidVolume, type Command, type WorldVessel } from '../../core-sim'
import { actions, useV2 } from '../state/store'
import type { V2LogEntry } from '../contracts'
import {
  BATCH_NUDGE_STEP,
  INDICATOR_CHOICES,
  SENSOR_CHOICES,
  apparatusCategoryLabel,
  candidateTargets,
  emptyInspectorHint,
  formatConcentration,
  formatMmol,
  formatVolume,
  nudgeTargets,
  sensorLabel,
  sensorReadings,
  summarizeSelection,
  summarizeVessel,
  trimNumber,
  vesselStatus,
  type SolidRow,
} from './logic'
import './panels.css'

const MORPHOLOGY_LABELS: Record<SolidRow['morphology'], string> = {
  powder: '粉末',
  crystal: '晶体',
  floc: '絮状',
  granule: '颗粒',
  strip: '条状',
  foil: '箔片',
  block: '块状',
  coating: '镀层',
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function EmptyVesselView({ vesselCount, logs }: { vesselCount: number; logs: V2LogEntry[] }) {
  return (
    <div className="v2-inspectorEmpty">
      <div className="v2-emptyCard">
        <span className="v2-emptyIcon" aria-hidden="true">
          <FlaskConical size={22} />
        </span>
        <h3>未选中容器</h3>
        <p>{emptyInspectorHint(vesselCount)}</p>
      </div>
      <section className="v2-inspSection" aria-label="实验日志">
        <header className="v2-sectionHead">
          <h3>实验日志</h3>
          <span>{logs.length} 条</span>
        </header>
        {logs.length === 0 ? (
          <p className="v2-empty">还没有操作记录。向容器加入试剂或开始加热后，这里会实时记录现象与提示。</p>
        ) : (
          <ol className="v2-logList">
            {logs.slice(0, 30).map((entry) => (
              <li key={entry.id} className={`v2-logItem is-${entry.severity}`} data-vessel-id={entry.vesselId}>
                <span className="v2-logTime">{formatClock(entry.atMs)}</span>
                <span className="v2-logText">{entry.text}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

export function MultiVesselView({ vessels }: { vessels: WorldVessel[] }) {
  const summary = summarizeSelection(vessels)
  const removeAll = () => {
    for (const vessel of vessels) actions.removeVessel(vessel.id)
  }
  const nudge = (dx: number, dy: number) => {
    for (const target of nudgeTargets(vessels, dx, dy)) actions.moveVessel(target.id, target.x, target.y)
  }
  return (
    <div className="v2-inspectorMulti">
      <div className="v2-emptyCard v2-multiCard">
        <h3>已选中 {summary.count} 个容器</h3>
        <p>{summary.names.join('、')}</p>
        <div className="v2-statGrid">
          <div className="v2-stat">
            <span>容器数</span>
            <strong>{summary.count}</strong>
          </div>
          <div className="v2-stat">
            <span>液体总量</span>
            <strong>{trimNumber(summary.liquidMl)} mL</strong>
          </div>
          <div className="v2-stat">
            <span>物种数</span>
            <strong>{summary.speciesCount}</strong>
          </div>
          <div className="v2-stat">
            <span>溶质/固体/气体</span>
            <strong>{trimNumber(summary.totalMmol, 3)} mmol</strong>
          </div>
        </div>
        <div className="v2-opGroup" role="group" aria-label="批量操作">
          <div className="v2-opLabel">批量操作</div>
          <div className="v2-actionGrid">
            <button
              type="button"
              className="v2-actBtn isDanger"
              data-v2-action="inspector-batch-remove"
              aria-label={`批量删除所选（${summary.count} 个容器）`}
              onClick={removeAll}
            >
              <Trash2 size={14} aria-hidden="true" />
              批量删除
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-batch-left"
              aria-label="批量左移"
              onClick={() => nudge(-BATCH_NUDGE_STEP, 0)}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              左移
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-batch-right"
              aria-label="批量右移"
              onClick={() => nudge(BATCH_NUDGE_STEP, 0)}
            >
              <ArrowRight size={14} aria-hidden="true" />
              右移
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-batch-up"
              aria-label="批量上移"
              onClick={() => nudge(0, -BATCH_NUDGE_STEP)}
            >
              <ArrowUp size={14} aria-hidden="true" />
              上移
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-batch-down"
              aria-label="批量下移"
              onClick={() => nudge(0, BATCH_NUDGE_STEP)}
            >
              <ArrowDown size={14} aria-hidden="true" />
              下移
            </button>
          </div>
        </div>
        <p className="v2-selectHint">提示：单击下方任一容器可单独查看详情；移动按钮每次平移 {BATCH_NUDGE_STEP} 单位。</p>
        <div className="v2-vesselChips" role="group" aria-label="选中的容器">
          {vessels.map((vessel) => (
            <button
              key={vessel.id}
              type="button"
              className="v2-chip"
              data-v2-action={`inspector-pick-${vessel.id}`}
              aria-label={`查看${vessel.name}`}
              onClick={() => actions.select([vessel.id])}
            >
              #{vessel.id} {vessel.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export function VesselDetailView({
  vessel,
  vessels,
  targetId,
  setTargetId,
  heatTarget,
  setHeatTarget,
  distillVolume,
  setDistillVolume,
  builtInHeat,
}: {
  vessel: WorldVessel
  vessels: WorldVessel[]
  targetId: number
  setTargetId: (id: number) => void
  heatTarget: string
  setHeatTarget: (value: string) => void
  distillVolume: string
  setDistillVolume: (value: string) => void
  builtInHeat: boolean
}) {
  const summary = summarizeVessel(vessel)
  const status = vesselStatus(vessel)
  const readings = sensorReadings(vessel)
  const spec = getApparatus(vessel.key)
  const targets = candidateTargets(vessels, vessel.id)
  const target = targets.find((item) => item.id === targetId) ?? targets[0]
  const targetValue = target?.id ?? 0
  const act = (command: Command) => actions.dispatch(command, { select: vessel.id })

  const toggleSeal = () => act({ type: 'seal-vessel', vesselId: vessel.id, sealed: !vessel.sealed })
  const toggleHeat = () => {
    if (vessel.heat?.active) {
      actions.toggleHeat(vessel.id, false)
      return
    }
    if (builtInHeat) {
      const parsed = Number(heatTarget)
      actions.toggleHeat(vessel.id, true, {
        powerW: 300,
        targetC: Number.isFinite(parsed) && parsed > 0 ? Math.min(600, parsed) : 120,
        hasMesh: true,
      })
    } else {
      actions.toggleHeat(vessel.id, true)
    }
  }
  const toggleSensor = (kind: (typeof SENSOR_CHOICES)[number]['kind']) => {
    const active = readings.probeActive && readings.probeKind === kind
    act({ type: 'set-sensor', vesselId: vessel.id, kind, active: !active })
  }
  const runFilter = () => {
    if (!target) return
    const full = Math.max(0.001, vessel.chem.aqueous?.volumeMl ?? 0, vessel.chem.organic?.volumeMl ?? 0)
    actions.pour(vessel.id, target.id, full, 'filter')
  }
  const runDistill = () => {
    if (!target) return
    const parsed = Number(distillVolume)
    actions.pour(vessel.id, target.id, Number.isFinite(parsed) && parsed > 0 ? parsed : 50, 'distill')
  }
  const drain = (phase: 'aqueous' | 'organic') =>
    act({ type: 'drain-phase', vesselId: vessel.id, phase, toId: target?.id || undefined })
  const hasBothPhases = summary.aqueous.volumeMl > 1e-9 && summary.organic.volumeMl > 1e-9
  const canDistill = vessel.key === 'distill'

  return (
    <div className="v2-inspectorDetail">
      <div className="v2-vesselHead">
        <div className="v2-vesselTitle">
          <span className="v2-vesselIcon" aria-hidden="true">
            <Beaker size={18} />
          </span>
          <div className="v2-vesselTitleText">
            <h3>
              {vessel.name}
              <small>#{vessel.id}</small>
            </h3>
            <p>
              {apparatusCategoryLabel(spec?.category ?? '')}
              {spec?.help ? ` · ${spec.help}` : ` · ${vessel.key}`}
            </p>
          </div>
        </div>
        <div className="v2-statusChips" aria-label="容器状态">
          <span className={`v2-statusChip ${status.sealed ? 'isSealed' : ''}`} data-status="seal">
            {status.sealed ? '已密封' : '敞口'}
          </span>
          <span className={`v2-statusChip ${status.heating ? 'isWarm' : ''}`} data-status="heat">
            {status.heating ? `加热中${status.heatTargetC ? ` → ${trimNumber(status.heatTargetC, 0)} °C` : ''}` : '未加热'}
          </span>
          {status.cracked && (
            <span className="v2-statusChip isDanger" data-status="cracked">
              <TriangleAlert size={11} aria-hidden="true" />
              已破损
            </span>
          )}
          {status.boilingChips && (
            <span className="v2-statusChip" data-status="chips">
              含沸石
            </span>
          )}
          {status.ignited && (
            <span className="v2-statusChip isWarm" data-status="ignited">
              已点燃
            </span>
          )}
          {status.probeActive && (
            <span className="v2-statusChip isProbe" data-status="probe">
              {sensorLabel(status.probeKind ?? '')}探头
            </span>
          )}
        </div>
      </div>

      <div className="v2-statGrid" aria-label="实时数据">
        <div className="v2-stat" data-metric="temperature">
          <span>温度</span>
          <strong>{trimNumber(readings.temperatureC, 1)} °C</strong>
        </div>
        <div className="v2-stat" data-metric="volume">
          <span>液体体积</span>
          <strong>
            {trimNumber(status.liquidMl)} / {trimNumber(status.capMl)} mL
          </strong>
        </div>
        <div className="v2-stat" data-metric="pressure">
          <span>压强</span>
          <strong>{trimNumber(readings.pressureKPa, 1)} kPa</strong>
        </div>
        <div className="v2-stat" data-metric="mass">
          <span>净质量</span>
          <strong>{trimNumber(status.netMassG, 3)} g</strong>
        </div>
        <div className="v2-stat" data-metric="ph">
          <span>pH</span>
          <strong>{readings.ph !== null ? trimNumber(readings.ph, 2) : '—'}</strong>
        </div>
        <div className="v2-stat" data-metric="conductivity">
          <span>电导率</span>
          <strong>{readings.hasAqueous ? `${trimNumber(readings.conductivity, 2)} mS/cm` : '—'}</strong>
        </div>
        <div className="v2-stat" data-metric="voltage">
          <span>电压</span>
          <strong>{trimNumber(readings.voltage, 2)} V</strong>
        </div>
        <div className="v2-stat" data-metric="free">
          <span>剩余容量</span>
          <strong>{trimNumber(status.freeMl)} mL</strong>
        </div>
      </div>
      <p className="v2-massLine">
        毛重 {trimNumber(status.grossMassG, 3)} g · 皮重 {trimNumber(status.tareG, 3)} g · 剩余空间 {trimNumber(status.headspaceMl)} mL
      </p>
      {status.reading && (
        <p className="v2-reading" role="status" aria-label="实验现象">
          观察：{status.reading}
        </p>
      )}

      <section className="v2-inspSection" aria-label="相态组成">
        <header className="v2-sectionHead">
          <h3>相态组成</h3>
          <span>{summary.isEmpty ? '空容器' : `液体 ${trimNumber(summary.totalLiquidMl)} mL · ${trimNumber(summary.totalMmol, 3)} mmol`}</span>
        </header>
        {summary.isEmpty && <p className="v2-empty">容器为空。从左侧试剂库点击试剂，或使用下方操作开始实验。</p>}

        {summary.aqueous.volumeMl > 1e-9 && (
          <div className="v2-phaseBlock" data-phase="aqueous">
            <div className="v2-phaseHead">
              <strong>水相</strong>
              <span>
                {formatVolume(summary.aqueous.volumeMl)}
                {summary.aqueous.rows.length === 0 ? ' · 纯水' : ` · 水 ${trimNumber(summary.aqueous.waterMmol)} mmol`}
              </span>
            </div>
            {summary.aqueous.rows.map((row) => (
              <div key={row.id} className="v2-speciesRow" data-species-id={row.id}>
                <span className="v2-speciesSwatch" style={{ background: row.colorHex ?? '#cfe3f7' }} aria-hidden="true" />
                <span className="v2-speciesName">
                  {row.name}
                  <small>{row.formula}</small>
                </span>
                <span className="v2-speciesAmount">{formatMmol(row.mmol)}</span>
                <span className="v2-speciesConc">{formatConcentration(row.concentrationM)}</span>
              </div>
            ))}
            {summary.aqueous.rows.length === 0 && (
              <p className="v2-phaseNote">
                纯水 {formatVolume(summary.aqueous.volumeMl)}（{formatMmol(summary.aqueous.waterMmol)}）
              </p>
            )}
          </div>
        )}

        {summary.organic.volumeMl > 1e-9 && (
          <div className="v2-phaseBlock" data-phase="organic">
            <div className="v2-phaseHead">
              <strong>有机相</strong>
              <span>{formatVolume(summary.organic.volumeMl)}</span>
            </div>
            {summary.organic.rows.map((row) => (
              <div key={row.id} className="v2-speciesRow" data-species-id={row.id}>
                <span className="v2-speciesSwatch" style={{ background: row.colorHex ?? '#f3e2bf' }} aria-hidden="true" />
                <span className="v2-speciesName">
                  {row.name}
                  <small>{row.formula}</small>
                </span>
                <span className="v2-speciesAmount">{formatMmol(row.mmol)}</span>
                <span className="v2-speciesConc">{formatConcentration(row.concentrationM)}</span>
              </div>
            ))}
            {summary.organic.rows.length === 0 && <p className="v2-phaseNote">有机溶剂 {formatVolume(summary.organic.volumeMl)}</p>}
          </div>
        )}

        {summary.solids.length > 0 && (
          <div className="v2-phaseBlock" data-phase="solids">
            <div className="v2-phaseHead">
              <strong>固相</strong>
              <span>{summary.solids.length} 种</span>
            </div>
            {summary.solids.map((row, index) => (
              <div key={`${row.id}-${index}`} className="v2-speciesRow" data-species-id={row.id}>
                <span className="v2-speciesSwatch isSolid" aria-hidden="true" />
                <span className="v2-speciesName">
                  {row.name}
                  <small>
                    {row.formula} · {MORPHOLOGY_LABELS[row.morphology]}
                    {row.coated ? ' · 镀层' : ''}
                    {row.residue ? ' · 残留' : ''}
                  </small>
                </span>
                <span className="v2-speciesAmount">{formatMmol(row.mmol)}</span>
                <span className="v2-speciesConc">{trimNumber(row.grams, 3)} g</span>
              </div>
            ))}
          </div>
        )}

        {summary.gas.length > 0 && (
          <div className="v2-phaseBlock" data-phase="gas">
            <div className="v2-phaseHead">
              <strong>气相</strong>
              <span>{summary.gas.length} 种</span>
            </div>
            {summary.gas.map((row) => (
              <div key={row.id} className="v2-speciesRow" data-species-id={row.id}>
                <span className="v2-speciesSwatch" style={{ background: row.colorHex ?? '#e6eef7' }} aria-hidden="true" />
                <span className="v2-speciesName">
                  {row.name}
                  <small>{row.formula}</small>
                </span>
                <span className="v2-speciesAmount">{formatMmol(row.mmol)}</span>
                <span className="v2-speciesConc">{formatVolume(row.volumeMl)}</span>
              </div>
            ))}
          </div>
        )}

        {summary.indicators.length > 0 && (
          <div className="v2-phaseBlock" data-phase="indicators">
            <div className="v2-phaseHead">
              <strong>指示剂</strong>
              <span>{summary.indicators.length} 种</span>
            </div>
            {summary.indicators.map((row) => (
              <div key={row.id} className="v2-speciesRow" data-species-id={row.id}>
                <span className="v2-speciesSwatch" style={{ background: row.colorHex }} aria-hidden="true" />
                <span className="v2-speciesName">
                  {row.name}
                  <small>{row.color}</small>
                </span>
                <span className="v2-speciesAmount">{formatMmol(row.mmol)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="v2-inspSection" aria-label="容器操作">
        <header className="v2-sectionHead">
          <h3>容器操作</h3>
          <span>开盖 · 加热 · 称量 · 清空</span>
        </header>
        <div className="v2-actionGrid" role="group" aria-label="容器操作">
          <button
            type="button"
            className={`v2-actBtn ${status.sealed ? 'isActive' : ''}`}
            data-v2-action="inspector-seal"
            aria-label={status.sealed ? '开盖' : '密封'}
            aria-pressed={status.sealed}
            onClick={toggleSeal}
          >
            {status.sealed ? <LockOpen size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
            {status.sealed ? '开盖' : '密封'}
          </button>
          <button
            type="button"
            className={`v2-actBtn ${status.heating ? 'isActive' : ''}`}
            data-v2-action="inspector-heat"
            aria-label={status.heating ? '停止加热' : '加热'}
            aria-pressed={status.heating}
            onClick={toggleHeat}
          >
            <Flame size={14} aria-hidden="true" />
            {status.heating ? '停止加热' : '加热'}
          </button>
          <button
            type="button"
            className="v2-actBtn"
            data-v2-action="inspector-weigh"
            aria-label="称量"
            onClick={() => act({ type: 'weigh', vesselId: vessel.id })}
          >
            <Scale size={14} aria-hidden="true" />
            称量
          </button>
          <button
            type="button"
            className="v2-actBtn"
            data-v2-action="inspector-tare"
            aria-label="去皮"
            onClick={() => act({ type: 'tare', vesselId: vessel.id })}
          >
            <Scale size={14} aria-hidden="true" />
            去皮
          </button>
          <button
            type="button"
            className="v2-actBtn"
            data-v2-action="inspector-clear"
            aria-label="清空"
            onClick={() => act({ type: 'clear-vessel', vesselId: vessel.id })}
          >
            <Eraser size={14} aria-hidden="true" />
            清空
          </button>
          <button
            type="button"
            className="v2-actBtn isDanger"
            data-v2-action="inspector-remove"
            aria-label="移除"
            onClick={() => actions.removeVessel(vessel.id)}
          >
            <Trash2 size={14} aria-hidden="true" />
            移除
          </button>
        </div>
        <div className="v2-heatRow">
          <label className="v2-inlineNum">
            <span>加热目标</span>
            <input
              type="number"
              min={0}
              max={600}
              step={5}
              aria-label="加热目标温度（摄氏度）"
              value={heatTarget}
              onChange={(event) => setHeatTarget(event.target.value)}
            />
            <span>°C</span>
          </label>
          <span className="v2-heatHint">
            {builtInHeat ? '未外接热源时使用内置电热板（300 W）' : '需先将酒精灯 / 电热板放在容器下方'}
          </span>
        </div>
      </section>

      <section className="v2-inspSection" aria-label="检验与显色">
        <header className="v2-sectionHead">
          <h3>检验与显色</h3>
          <span>指示剂 · 焰色 · 木条 · 点燃</span>
        </header>
        <div className="v2-opGroup" role="group" aria-label="指示剂">
          <div className="v2-opLabel">指示剂</div>
          <div className="v2-actionGrid">
            {INDICATOR_CHOICES.map((indicator) => (
              <button
                key={indicator.id}
                type="button"
                className="v2-actBtn"
                data-v2-action={`inspector-indicator-${indicator.id}`}
                aria-label={`加入${indicator.name}`}
                title={`${indicator.name}：酸性 ${indicator.acidColor} / 碱性 ${indicator.baseColor}`}
                onClick={() => act({ type: 'add-indicator', vesselId: vessel.id, indicator: indicator.id, mmol: 1 })}
              >
                <span
                  className="v2-indDot"
                  style={{ background: `linear-gradient(135deg, ${indicator.acidHex}, ${indicator.baseHex})` }}
                  aria-hidden="true"
                />
                {indicator.name}
              </button>
            ))}
          </div>
        </div>
        <div className="v2-opGroup" role="group" aria-label="性质检验">
          <div className="v2-opLabel">性质检验</div>
          <div className="v2-actionGrid">
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-flame"
              aria-label="焰色反应"
              onClick={() => act({ type: 'flame-test', vesselId: vessel.id })}
            >
              <Sparkles size={14} aria-hidden="true" />
              焰色反应
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-splint"
              aria-label="带火星木条检验"
              onClick={() => act({ type: 'splint-test', vesselId: vessel.id })}
            >
              <Flame size={14} aria-hidden="true" />
              带火星木条
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-ignite"
              aria-label="点燃"
              onClick={() => act({ type: 'ignite', vesselId: vessel.id })}
            >
              <Zap size={14} aria-hidden="true" />
              点燃
            </button>
          </div>
        </div>
      </section>

      <section className="v2-inspSection" aria-label="传感器">
        <header className="v2-sectionHead">
          <h3>传感器</h3>
          <span>{readings.probeActive ? `当前：${sensorLabel(readings.probeKind ?? '')}` : '未接入探头'}</span>
        </header>
        <div className="v2-actionGrid" role="group" aria-label="传感器探头">
          {SENSOR_CHOICES.map((item) => {
            const active = readings.probeActive && readings.probeKind === item.kind
            return (
              <button
                key={item.kind}
                type="button"
                className={`v2-actBtn ${active ? 'isActive' : ''}`}
                aria-pressed={active}
                data-v2-action={`inspector-sensor-${item.kind}`}
                aria-label={active ? `移除${item.label}传感器` : `接入${item.label}传感器`}
                onClick={() => toggleSensor(item.kind)}
              >
                <Activity size={14} aria-hidden="true" />
                {active ? `移除${item.label}` : `接入${item.label}`}
              </button>
            )
          })}
        </div>
        <p className="v2-sensorLine" role="status">
          pH {readings.ph !== null ? trimNumber(readings.ph, 2) : '—'} · 电导率{' '}
          {readings.hasAqueous ? `${trimNumber(readings.conductivity, 2)} mS/cm` : '—'} · 电压{' '}
          {trimNumber(readings.voltage, 2)} V · 电流 {trimNumber(readings.current, 3)} mA · 压强{' '}
          {trimNumber(readings.pressureKPa, 1)} kPa
        </p>
      </section>

      <section className="v2-inspSection" aria-label="分离与转移">
        <header className="v2-sectionHead">
          <h3>分离与转移</h3>
          <span>摇匀 · 分相放液 · 过滤 · 蒸馏</span>
        </header>
        <label className="v2-field v2-inlineField">
          <span>接收容器</span>
          <select aria-label="接收容器" value={targetValue} onChange={(event) => setTargetId(Number(event.target.value))}>
            <option value={0}>不选（放出的液体弃去）</option>
            {targets.map((item) => (
              <option key={item.id} value={item.id}>
                #{item.id} {item.name}（剩余 {trimNumber(Math.max(0, item.capMl - liquidVolume(item)))} mL）
              </option>
            ))}
          </select>
        </label>
        <div className="v2-opGroup" role="group" aria-label="分液与萃取">
          <div className="v2-opLabel">分液与萃取</div>
          <div className="v2-actionGrid">
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-shake"
              aria-label="摇匀"
              disabled={!hasBothPhases}
              title={hasBothPhases ? '振荡萃取并静置分层' : '需要同时含水相和有机相才能振荡萃取'}
              onClick={() => act({ type: 'shake-separatory', vesselId: vessel.id })}
            >
              <Droplet size={14} aria-hidden="true" />
              摇匀
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-drain-aqueous"
              aria-label="放出水相"
              disabled={summary.aqueous.volumeMl <= 1e-9}
              onClick={() => drain('aqueous')}
            >
              放出水相
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-drain-organic"
              aria-label="放出有机相"
              disabled={summary.organic.volumeMl <= 1e-9}
              onClick={() => drain('organic')}
            >
              放出有机相
            </button>
          </div>
        </div>
        <div className="v2-opGroup" role="group" aria-label="过滤与蒸馏">
          <div className="v2-opLabel">过滤与蒸馏</div>
          <div className="v2-inlineRow">
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-filter"
              aria-label="过滤"
              disabled={!target}
              title="需要漏斗、折叠润湿的滤纸与玻璃棒引流"
              onClick={runFilter}
            >
              过滤
            </button>
            <label className="v2-inlineNum">
              <span>蒸馏体积</span>
              <input
                type="number"
                min={0}
                step="any"
                aria-label="蒸馏体积（毫升）"
                value={distillVolume}
                onChange={(event) => setDistillVolume(event.target.value)}
              />
              <span>mL</span>
            </label>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-distill"
              aria-label="蒸馏"
              disabled={!target}
              title={canDistill ? '需要完整蒸馏装置与加热' : '需先在蒸馏烧瓶中搭建完整蒸馏装置'}
              onClick={runDistill}
            >
              蒸馏
            </button>
          </div>
          {!target && <p className="v2-selectHint">过滤 / 蒸馏需要一个接收容器：请先在实验台添加烧杯或锥形瓶。</p>}
        </div>
      </section>
    </div>
  )
}

/**
 * Right-hand inspector. Reads the selected WorldVessel straight from the v2 store:
 * status chips, core-sim sensor readings, phase-grouped species (aqueous / organic /
 * solids / gas / indicators) and dispatch-only operations.
 */
export function InspectorPanel() {
  const world = useV2((s) => s.world)
  const selection = useV2((s) => s.selection)
  const logs = useV2((s) => s.logs)
  const builtInHeat = useV2((s) => s.builtInHeat)
  const [targetId, setTargetId] = useState(0)
  const [heatTarget, setHeatTarget] = useState('120')
  const [distillVolume, setDistillVolume] = useState('50')
  const rootRef = useRef<HTMLElement | null>(null)

  const selectedIds = selection.length ? selection : world.selectedId ? [world.selectedId] : []
  const selected = selectedIds
    .map((id) => world.vessels.find((vessel) => vessel.id === id))
    .filter((vessel): vessel is WorldVessel => !!vessel)
  const selectionKey = selectedIds.join(',')
  const firstId = selected[0]?.id ?? 0

  useEffect(() => {
    rootRef.current?.scrollTo?.({ top: 0 })
    if (!firstId) return
    const state = useV2.getState()
    const other = state.world.vessels.find((vessel) => vessel.id !== firstId)
    setTargetId(other?.id ?? 0)
  }, [selectionKey, firstId])

  const multi = selected.length > 1
  const single = selected.length === 1 ? selected[0] : undefined

  return (
    <section className="v2-inspector" aria-label="属性与记录" ref={rootRef}>
      <header className="v2-panelHead">
        <div className="v2-panelTitle">
          <h2>属性与记录</h2>
          <span className="v2-panelSub">{selected.length ? `已选 ${selected.length} 个容器` : '未选中容器'}</span>
        </div>
        {selected.length > 0 && (
          <button
            type="button"
            className="v2-btn v2-ghost v2-smallBtn"
            aria-label="取消选择"
            data-v2-action="inspector-clear-selection"
            onClick={() => actions.select([])}
          >
            取消选择
          </button>
        )}
      </header>
      <div className="v2-inspectorBody">
        {multi ? (
          <MultiVesselView vessels={selected} />
        ) : single ? (
          <VesselDetailView
            vessel={single}
            vessels={world.vessels}
            targetId={targetId}
            setTargetId={setTargetId}
            heatTarget={heatTarget}
            setHeatTarget={setHeatTarget}
            distillVolume={distillVolume}
            setDistillVolume={setDistillVolume}
            builtInHeat={builtInHeat}
          />
        ) : (
          <EmptyVesselView vesselCount={world.vessels.length} logs={logs} />
        )}
      </div>
    </section>
  )
}

export default InspectorPanel
