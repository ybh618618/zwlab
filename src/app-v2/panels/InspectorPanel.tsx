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
  Eye,
  EyeOff,
  Flame,
  FlaskConical,
  Lock,
  LockOpen,
  Microscope,
  RotateCw,
  Scale,
  Sparkles,
  Sun,
  Trash2,
  TriangleAlert,
  Wind,
  Zap,
} from 'lucide-react'
import { getApparatus, liquidVolume, organicDensityOf, type Command, type StopcockState, type WorldState, type WorldVessel } from '../../core-sim'
import { actions, useV2 } from '../state/store'
import { isMeasured, phaseOrderOf, vesselColor } from '../state/selectors'
import type { V2LogEntry } from '../contracts'
import {
  BATCH_NUDGE_STEP,
  INDICATOR_CHOICES,
  SENSOR_CHOICES,
  apparatusCategoryLabel,
  candidateTargets,
  emptyInspectorHint,
  formatConcentration,
  formatFormula,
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

const STOPCOCK_OPTIONS: { state: StopcockState; label: string }[] = [
  { state: 'closed', label: '关' },
  { state: 'half-drop', label: '半滴' },
  { state: 'slow', label: '慢滴' },
  { state: 'fast', label: '快滴' },
  { state: 'stream', label: '连续' },
]

const ROTATE_PRESETS: { angle: number; label: string }[] = [
  { angle: -15, label: '-15°' },
  { angle: 0, label: '0°' },
  { angle: 45, label: '+45°' },
  { angle: 180, label: '180°' },
]

const STOPCOCK_KEYS = new Set(['buret', 'rubberBuret', 'sep'])

function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function approxVolumeLabel(ml: number): string {
  if (ml <= 0.05) return '无明显液体'
  if (ml < 5) return '少量液体'
  const rounded = ml >= 100 ? Math.round(ml / 10) * 10 : Math.round(ml / 5) * 5
  return `≈ ${Math.max(5, rounded)} mL`
}

function fallbackWorld(vessels: WorldVessel[]): WorldState {
  return {
    schemaVersion: 2,
    name: '',
    timeMs: 0,
    timeScale: 1,
    sequence: 0,
    vessels,
    graph: { ports: {}, edges: [] },
    selectedId: 0,
    fumeHood: false,
    exposure: { concentrationPpm: 0, toxicMmol: 0, fumeHood: false, shieldedVessels: [] },
    compliance: [],
    sensors: { running: false, channels: [], samples: {}, capacity: 0 },
  }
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
  observationMode = false,
  world,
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
  observationMode?: boolean
  world?: WorldState
}) {
  const effectiveWorld = world ?? fallbackWorld(vessels)
  const summary = summarizeVessel(vessel)
  const status = vesselStatus(vessel)
  const readings = sensorReadings(vessel)
  const spec = getApparatus(vessel.key)
  const targets = candidateTargets(vessels, vessel.id)
  const target = targets.find((item) => item.id === targetId) ?? targets[0]
  const targetValue = target?.id ?? 0
  const act = (command: Command) => actions.dispatch(command, { select: vessel.id })

  const [labelDraft, setLabelDraft] = useState(vessel.name)
  useEffect(() => {
    setLabelDraft(vessel.name)
  }, [vessel.id, vessel.name])

  const commitRename = () => {
    const trimmed = labelDraft.trim()
    if (!trimmed || trimmed === vessel.name) {
      setLabelDraft(vessel.name)
      return
    }
    actions.renameVessel(vessel.id, trimmed)
  }

  const toggleSeal = () => actions.sealVessel(vessel.id, !vessel.sealed)

  const toggleHeat = () => {
    if (vessel.heat?.active) {
      actions.toggleHeat(vessel.id, false)
      return
    }
    const supportsTargetC = vessel.key === 'hotplate' || vessel.key === 'bath' || builtInHeat
    if (supportsTargetC) {
      const parsed = Number(heatTarget)
      const targetC = Number.isFinite(parsed) && parsed > 0 ? Math.min(600, parsed) : undefined
      actions.toggleHeat(vessel.id, true, targetC !== undefined ? { targetC } : undefined)
    } else {
      actions.toggleHeat(vessel.id, true)
    }
  }

  const toggleSensor = (kind: (typeof SENSOR_CHOICES)[number]['kind']) => {
    const active = readings.probeActive && readings.probeKind === kind
    act({ type: 'set-sensor', vesselId: vessel.id, kind, active: !active })
  }

  const hasFunnelOnBench = vessels.some((v) => v.key === 'funnel' || v.key === 'buchner')
  const hasFilterPaperOnBench =
    vessels.some((v) => v.key === 'paper') ||
    vessels.some((v) => (v.key === 'funnel' || v.key === 'buchner') && v.legacy?.prepared === true)

  const runFilter = () => {
    if (!target) return
    actions.dispatch(
      {
        type: 'filter',
        fromId: vessel.id,
        toId: target.id,
        hasFunnel: hasFunnelOnBench,
        hasFilterPaper: hasFilterPaperOnBench,
      },
      { select: target.id },
    )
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
  const showStopcock = STOPCOCK_KEYS.has(vessel.key)
  const isElectroCapable = vessel.key === 'electro' || status.hasAqueous
  const isElectrolyzing = vessel.legacy?.electrolyzing === true
  const isLightOn = vessel.legacy?.light === true
  const gasValves = (vessel.legacy?.gasValves as { inlet?: boolean; outlet?: boolean } | undefined) ?? { inlet: true, outlet: true }
  const isGasBag = vessel.key === 'gasBag'

  // Observation-mode measurement gates
  const tempOk = !observationMode || isMeasured(vessel, 'temperature', effectiveWorld)
  const phOk = !observationMode || isMeasured(vessel, 'ph', effectiveWorld)
  const pressureOk = !observationMode || isMeasured(vessel, 'pressure', effectiveWorld)
  const condOk = !observationMode || isMeasured(vessel, 'conductivity', effectiveWorld)
  const voltOk = !observationMode || isMeasured(vessel, 'voltage', effectiveWorld)
  const massOk = !observationMode || isMeasured(vessel, 'mass', effectiveWorld)

  // Density-accurate phase ordering for separatory funnels
  const phaseOrder = hasBothPhases ? phaseOrderOf(vessel) : null
  const aqIsBottom = phaseOrder ? phaseOrder.bottom === 'aqueous' : true
  const orgIsBottom = phaseOrder ? phaseOrder.bottom === 'organic' : false
  const aqDensity = vessel.chem.aqueous?.density && vessel.chem.aqueous.density > 0 ? vessel.chem.aqueous.density : 1
  const orgDensity = (() => {
    const org = vessel.chem.organic
    if (!org) return 0.9
    if (Number.isFinite(org.density) && org.density > 0) return org.density
    const topSpecies = Object.entries(org.species).sort((a, b) => b[1] - a[1])[0]?.[0]
    return topSpecies ? organicDensityOf(topSpecies) : 0.9
  })()

  const liquidColor = vesselColor(vessel)
  const normAngle = Math.round(((vessel.angle % 360) + 540) % 360 - 180)

  const aqueousBtnLabel = hasBothPhases
    ? aqIsBottom
      ? '放出水相（下层·下口）'
      : '倒出水相（上层·上口）'
    : '放出水相'
  const organicBtnLabel = hasBothPhases
    ? orgIsBottom
      ? '放出有机相（下层·下口）'
      : '倒出有机相（上层·上口）'
    : '放出有机相'

  return (
    <div className="v2-inspectorDetail">
      <div className="v2-vesselHead">
        <div className="v2-vesselTitle">
          <span className="v2-vesselIcon" aria-hidden="true">
            <Beaker size={18} />
          </span>
          <div className="v2-vesselTitleText">
            <div className="v2-renameRow">
              <input
                type="text"
                className="v2-renameInput"
                data-v2-action="inspector-rename"
                aria-label="容器名称或标签"
                value={labelDraft}
                maxLength={60}
                onChange={(event) => setLabelDraft(event.target.value)}
                onBlur={commitRename}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.currentTarget.blur()
                  }
                }}
              />
              <small>#{vessel.id}</small>
            </div>
            <p>
              {apparatusCategoryLabel(spec?.category ?? '')}
              {spec?.help ? ` · ${spec.help}` : ` · ${vessel.key}`}
            </p>
          </div>
          <button
            type="button"
            className="v2-microBtn"
            data-v2-action="inspector-open-micro"
            aria-label="打开微观视角"
            title="查看溶液微观离子/分子"
            onClick={() => actions.openMicro(vessel.id)}
          >
            <Microscope size={14} aria-hidden="true" />
            <span>微观</span>
          </button>
        </div>

        <div className="v2-statusChips" aria-label="容器状态">
          <span className={`v2-statusChip ${status.sealed ? 'isSealed' : ''}`} data-status="seal">
            {status.sealed ? '已密封' : '敞口'}
          </span>
          <span className={`v2-statusChip ${status.heating ? 'isWarm' : ''}`} data-status="heat">
            {status.heating ? `加热中${status.heatTargetC && !observationMode ? ` → ${trimNumber(status.heatTargetC, 0)} °C` : ''}` : '未加热'}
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
          {isElectrolyzing && (
            <span className="v2-statusChip isWarm" data-status="electrolysis">
              电解中
            </span>
          )}
          {isLightOn && (
            <span className="v2-statusChip isWarm" data-status="light">
              光照中
            </span>
          )}
          {status.probeActive && (
            <span className="v2-statusChip isProbe" data-status="probe">
              {sensorLabel(status.probeKind ?? '')}探头
            </span>
          )}
        </div>
      </div>

      {/* Metrics grid (observation-aware!) */}
      <div className="v2-statGrid" aria-label={observationMode ? '宏观观察与已测数据' : '实时数据'}>
        <div className={`v2-stat ${!tempOk ? 'isUnmeasured' : ''}`} data-metric="temperature">
          <span>温度</span>
          {tempOk ? (
            <strong>{trimNumber(readings.temperatureC, 1)} °C</strong>
          ) : (
            <strong className="v2-unmeasuredText">未测量 · 放温度计</strong>
          )}
        </div>
        <div className="v2-stat" data-metric="volume">
          <span>{observationMode ? '目测液量' : '液体体积'}</span>
          <strong>
            {observationMode
              ? approxVolumeLabel(status.liquidMl)
              : `${trimNumber(status.liquidMl)} / ${trimNumber(status.capMl)} mL`}
          </strong>
        </div>
        <div className={`v2-stat ${!pressureOk ? 'isUnmeasured' : ''}`} data-metric="pressure">
          <span>压强</span>
          {pressureOk ? (
            <strong>{trimNumber(readings.pressureKPa, 1)} kPa</strong>
          ) : (
            <strong className="v2-unmeasuredText">未测量 · 接压强计</strong>
          )}
        </div>
        <div className={`v2-stat ${!massOk ? 'isUnmeasured' : ''}`} data-metric="mass">
          <span>净质量</span>
          {massOk ? (
            <strong>{trimNumber(status.netMassG, 3)} g</strong>
          ) : (
            <strong className="v2-unmeasuredText">未测量 · 放天平</strong>
          )}
        </div>
        <div className={`v2-stat ${!phOk ? 'isUnmeasured' : ''}`} data-metric="ph">
          <span>pH</span>
          {phOk ? (
            <strong>{readings.ph !== null ? trimNumber(readings.ph, 2) : '—'}</strong>
          ) : (
            <strong className="v2-unmeasuredText">未测量 · 放pH计/试纸</strong>
          )}
        </div>
        <div className={`v2-stat ${!condOk ? 'isUnmeasured' : ''}`} data-metric="conductivity">
          <span>电导率</span>
          {condOk ? (
            <strong>{readings.hasAqueous ? `${trimNumber(readings.conductivity, 2)} mS/cm` : '—'}</strong>
          ) : (
            <strong className="v2-unmeasuredText">未测量 · 接电流表</strong>
          )}
        </div>
        <div className={`v2-stat ${!voltOk ? 'isUnmeasured' : ''}`} data-metric="voltage">
          <span>电压</span>
          {voltOk ? (
            <strong>{trimNumber(readings.voltage, 2)} V</strong>
          ) : (
            <strong className="v2-unmeasuredText">未测量 · 接电压表</strong>
          )}
        </div>
        <div className="v2-stat" data-metric="free">
          <span>{observationMode ? '倾角 / 状态' : '剩余容量'}</span>
          <strong>{observationMode ? `${normAngle}° · ${status.sealed ? '密封' : '敞口'}` : `${trimNumber(status.freeMl)} mL`}</strong>
        </div>
      </div>

      {massOk && (
        <p className="v2-massLine">
          毛重 {trimNumber(status.grossMassG, 3)} g · 皮重 {trimNumber(status.tareG, 3)} g
          {!observationMode ? ` · 剩余空间 ${trimNumber(status.headspaceMl)} mL` : ''}
        </p>
      )}
      {status.reading && (
        <p className="v2-reading" role="status" aria-label="实验现象">
          观察：{status.reading}
        </p>
      )}

      {/* Phase / Observation section */}
      <section className="v2-inspSection" aria-label={observationMode ? '宏观现象' : '相态组成'}>
        <header className="v2-sectionHead">
          <h3>{observationMode ? '宏观现象' : '相态组成'}</h3>
          <span>
            {observationMode
              ? '真实观察模式'
              : summary.isEmpty
                ? '空容器'
                : `液体 ${trimNumber(summary.totalLiquidMl)} mL · ${trimNumber(summary.totalMmol, 3)} mmol`}
          </span>
        </header>

        {observationMode ? (
          <div className="v2-obsCard">
            {summary.isEmpty ? (
              <p className="v2-empty">肉眼观察：容器内部为空。</p>
            ) : (
              <ul className="v2-obsList">
                {status.hasLiquid && (
                  <li>
                    <span className="v2-obsDot" style={{ background: liquidColor ?? '#d9f1fb' }} aria-hidden="true" />
                    <span>
                      液相：{approxVolumeLabel(status.liquidMl)}
                      {hasBothPhases
                        ? `，出现明显分层（下层${phaseOrder?.bottom === 'organic' ? '有机相' : '水相'}，上层${phaseOrder?.top === 'organic' ? '有机相' : '水相'}）`
                        : ''}
                    </span>
                  </li>
                )}
                {summary.solids.length > 0 && (
                  <li>
                    <span className="v2-obsDot isSolid" aria-hidden="true" />
                    <span>固相：可见沉淀或未溶解固体（{summary.solids.map((s) => MORPHOLOGY_LABELS[s.morphology]).filter((v, i, a) => a.indexOf(v) === i).join('、')}）</span>
                  </li>
                )}
                {summary.gas.length > 0 && (
                  <li>
                    <span className="v2-obsDot isGas" aria-hidden="true" />
                    <span>气相：有气体存在{status.sealed ? '（密闭容器内）' : '（敞口中缓慢逸散）'}</span>
                  </li>
                )}
                {summary.indicators.length > 0 && (
                  <li>
                    <span className="v2-obsDot" style={{ background: summary.indicators[0].colorHex }} aria-hidden="true" />
                    <span>指示剂显色：{summary.indicators.map((i) => `${i.name}呈${i.color}`).join('、')}</span>
                  </li>
                )}
              </ul>
            )}
            <p className="v2-obsHint">精确组分与 mol 浓度已隐藏。请放置温度计/pH计/天平测量，或切换右上角「教学数据」。</p>
          </div>
        ) : (
          <>
            {summary.isEmpty && <p className="v2-empty">容器为空。从器材栏选择药品，或使用下方操作开始实验。</p>}

            {summary.aqueous.volumeMl > 1e-9 && (
              <div className="v2-phaseBlock" data-phase="aqueous">
                <div className="v2-phaseHead">
                  <strong>
                    水相
                    {hasBothPhases && <em className="v2-layerTag">{aqIsBottom ? '下层' : '上层'}</em>}
                  </strong>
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
                      <small>{formatFormula(row.formula)}</small>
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
                  <strong>
                    有机相
                    {hasBothPhases && <em className="v2-layerTag">{orgIsBottom ? '下层' : '上层'}</em>}
                  </strong>
                  <span>
                    {formatVolume(summary.organic.volumeMl)}
                    {hasBothPhases ? ` · ρ≈${trimNumber(orgDensity, 2)}` : ''}
                  </span>
                </div>
                {summary.organic.rows.map((row) => (
                  <div key={row.id} className="v2-speciesRow" data-species-id={row.id}>
                    <span className="v2-speciesSwatch" style={{ background: row.colorHex ?? '#f3e2bf' }} aria-hidden="true" />
                    <span className="v2-speciesName">
                      {row.name}
                      <small>{formatFormula(row.formula)}</small>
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
                        {formatFormula(row.formula)} · {MORPHOLOGY_LABELS[row.morphology]}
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
                      <small>{formatFormula(row.formula)}</small>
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
          </>
        )}
      </section>

      {/* Vessel operations */}
      <section className="v2-inspSection" aria-label="容器操作">
        <header className="v2-sectionHead">
          <h3>容器操作</h3>
          <span>密封 · 加热 · 搅拌 · 倾斜</span>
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
            data-v2-action="inspector-stir"
            aria-label="搅拌混合"
            onClick={() => actions.stir(vessel.id)}
          >
            <RotateCw size={14} aria-hidden="true" />
            搅拌
          </button>
          <button
            type="button"
            className="v2-actBtn"
            data-v2-action="inspector-weigh"
            aria-label="称量"
            onClick={() => actions.weigh(vessel.id)}
          >
            <Scale size={14} aria-hidden="true" />
            称量
          </button>
          <button
            type="button"
            className="v2-actBtn"
            data-v2-action="inspector-tare"
            aria-label="去皮"
            onClick={() => actions.tare(vessel.id)}
          >
            <Scale size={14} aria-hidden="true" />
            去皮
          </button>
          <button
            type="button"
            className="v2-actBtn"
            data-v2-action="inspector-clear"
            aria-label="清空"
            onClick={() => actions.clearVessel(vessel.id)}
          >
            <Eraser size={14} aria-hidden="true" />
            清空
          </button>
        </div>

        {/* Stopcock control for burets & separatory funnels */}
        {showStopcock && (
          <div className="v2-opGroup" role="group" aria-label="旋塞流速">
            <div className="v2-opLabel">旋塞控制</div>
            <div className="v2-segRow">
              {STOPCOCK_OPTIONS.map((opt) => {
                const active = (vessel.stopcock ?? 'closed') === opt.state
                return (
                  <button
                    key={opt.state}
                    type="button"
                    className={`v2-miniSeg ${active ? 'isActive' : ''}`}
                    aria-pressed={active}
                    data-v2-action={`inspector-stopcock-${opt.state}`}
                    onClick={() => actions.setStopcock(vessel.id, opt.state)}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Tilt / rotate presets */}
        <div className="v2-opGroup" role="group" aria-label="倾斜与旋转">
          <div className="v2-opLabel">倾角 / 倒置（当前 {normAngle}°）</div>
          <div className="v2-segRow">
            {ROTATE_PRESETS.map((preset) => {
              const active = Math.abs(normAngle - preset.angle) < 2 || (preset.angle === 180 && Math.abs(Math.abs(normAngle) - 180) < 2)
              return (
                <button
                  key={preset.angle}
                  type="button"
                  className={`v2-miniSeg ${active ? 'isActive' : ''}`}
                  aria-pressed={active}
                  data-v2-action={`inspector-rotate-${preset.angle}`}
                  onClick={() => actions.rotateVessel(vessel.id, preset.angle)}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Gas bag valves */}
        {isGasBag && (
          <div className="v2-opGroup" role="group" aria-label="气囊阀门">
            <div className="v2-opLabel">气囊进出气阀</div>
            <div className="v2-actionGrid">
              <button
                type="button"
                className={`v2-actBtn ${gasValves.inlet ? 'isActive' : ''}`}
                aria-pressed={!!gasValves.inlet}
                data-v2-action="inspector-valve-inlet"
                onClick={() => actions.setGasValves(vessel.id, !gasValves.inlet, !!gasValves.outlet)}
              >
                <Wind size={14} aria-hidden="true" />
                进气阀：{gasValves.inlet ? '开' : '关'}
              </button>
              <button
                type="button"
                className={`v2-actBtn ${gasValves.outlet ? 'isActive' : ''}`}
                aria-pressed={!!gasValves.outlet}
                data-v2-action="inspector-valve-outlet"
                onClick={() => actions.setGasValves(vessel.id, !!gasValves.inlet, !gasValves.outlet)}
              >
                <Wind size={14} aria-hidden="true" />
                出气阀：{gasValves.outlet ? '开' : '关'}
              </button>
            </div>
          </div>
        )}

        {/* Electrolysis & photochemical light toggles */}
        <div className="v2-actionGrid" role="group" aria-label="外场条件">
          {isElectroCapable && (
            <button
              type="button"
              className={`v2-actBtn ${isElectrolyzing ? 'isActive' : ''}`}
              aria-pressed={isElectrolyzing}
              data-v2-action="inspector-electrolysis"
              onClick={() => actions.setElectrolysis(vessel.id, !isElectrolyzing)}
            >
              <Zap size={14} aria-hidden="true" />
              {isElectrolyzing ? '停止电解' : '接通电解'}
            </button>
          )}
          <button
            type="button"
            className={`v2-actBtn ${isLightOn ? 'isActive' : ''}`}
            aria-pressed={isLightOn}
            data-v2-action="inspector-light"
            onClick={() => actions.setLight(vessel.id, !isLightOn)}
          >
            <Sun size={14} aria-hidden="true" />
            {isLightOn ? '关闭光照' : '开启光照'}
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
          {(vessel.key === 'hotplate' || vessel.key === 'bath' || builtInHeat) && (
            <label className="v2-inlineNum">
              <span>目标温度</span>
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
          )}
          <span className="v2-heatHint">
            {builtInHeat ? '快捷加热已开启' : '请将酒精灯、喷灯、电热板或水浴锅置于容器下方'}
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
                onClick={() => actions.addIndicator(vessel.id, indicator.id, 1)}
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
              onClick={() => actions.flameTest(vessel.id)}
            >
              <Sparkles size={14} aria-hidden="true" />
              焰色反应
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-splint"
              aria-label="带火星木条检验"
              onClick={() => actions.splintTest(vessel.id)}
            >
              <Flame size={14} aria-hidden="true" />
              带火星木条
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-ignite"
              aria-label="点燃"
              onClick={() => actions.ignite(vessel.id)}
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
        {!observationMode && (
          <p className="v2-sensorLine" role="status">
            pH {readings.ph !== null ? trimNumber(readings.ph, 2) : '—'} · 电导率{' '}
            {readings.hasAqueous ? `${trimNumber(readings.conductivity, 2)} mS/cm` : '—'} · 电压{' '}
            {trimNumber(readings.voltage, 2)} V · 电流 {trimNumber(readings.current, 3)} mA · 压强{' '}
            {trimNumber(readings.pressureKPa, 1)} kPa
          </p>
        )}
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
          {hasBothPhases && (
            <div className="v2-layerIndicator" role="status">
              <span className="v2-layerBand isTop">
                上层：{phaseOrder?.top === 'organic' ? `有机相 (ρ≈${trimNumber(orgDensity, 2)})` : `水相 (ρ≈${trimNumber(aqDensity, 2)})`} · 上口倒出
              </span>
              <span className="v2-layerBand isBottom">
                下层：{phaseOrder?.bottom === 'organic' ? `有机相 (ρ≈${trimNumber(orgDensity, 2)})` : `水相 (ρ≈${trimNumber(aqDensity, 2)})`} · 下口放出
              </span>
            </div>
          )}
          <div className="v2-actionGrid">
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-shake"
              aria-label="摇匀"
              disabled={!hasBothPhases}
              title={hasBothPhases ? '振荡萃取并静置分层' : '需要同时含水相和有机相才能振荡萃取'}
              onClick={() => actions.shakeSeparatory(vessel.id)}
            >
              <Droplet size={14} aria-hidden="true" />
              摇匀
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-drain-aqueous"
              aria-label={aqueousBtnLabel}
              disabled={summary.aqueous.volumeMl <= 1e-9}
              onClick={() => drain('aqueous')}
            >
              {aqueousBtnLabel}
            </button>
            <button
              type="button"
              className="v2-actBtn"
              data-v2-action="inspector-drain-organic"
              aria-label={organicBtnLabel}
              disabled={summary.organic.volumeMl <= 1e-9}
              onClick={() => drain('organic')}
            >
              {organicBtnLabel}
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
              title={
                hasFunnelOnBench && hasFilterPaperOnBench
                  ? '使用实验台漏斗与滤纸过滤'
                  : '请先在实验台放置漏斗（或布氏漏斗）与滤纸'
              }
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
          {!target && <p className="v2-selectHint">过滤 / 蒸馏需要接收容器：请先在实验台添加烧杯或锥形瓶。</p>}
          {target && (!hasFunnelOnBench || !hasFilterPaperOnBench) && (
            <p className="v2-selectHint">提示：过滤需实验台上已摆放漏斗与滤纸。</p>
          )}
        </div>
      </section>
    </div>
  )
}

/**
 * Observation-aware Inspector Panel.
 * Reads the selected WorldVessel from the v2 store, supports switching between 真实观察 and 教学数据,
 * and exposes full real controls (stopcock, stir, rotate, electrolysis, light, gas valves, rename, microView).
 */
export function InspectorPanel() {
  const world = useV2((s) => s.world)
  const selection = useV2((s) => s.selection)
  const logs = useV2((s) => s.logs)
  const builtInHeat = useV2((s) => s.builtInHeat)
  const observationMode = useV2((s) => s.observationMode)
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
          <span className="v2-panelSub">{selected.length ? `已选 ${selected.length} 个` : '未选中'}</span>
        </div>
        <button
          type="button"
          className={`v2-obsToggle ${observationMode ? 'isActive' : ''}`}
          data-v2-action="toggle-observation-mode"
          aria-pressed={observationMode}
          aria-label={observationMode ? '当前为真实观察模式，点击切换教学数据' : '当前为教学数据模式，点击切换真实观察'}
          title={observationMode ? '切换为教学数据（显示精确数值）' : '切换为真实观察（隐藏未测量参数）'}
          onClick={() => actions.toggleObservationMode()}
        >
          {observationMode ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
          <span>{observationMode ? '真实观察' : '教学数据'}</span>
        </button>
        {selected.length > 0 && (
          <button
            type="button"
            className="v2-btn v2-ghost v2-smallBtn"
            aria-label="取消选择"
            data-v2-action="inspector-clear-selection"
            onClick={() => actions.select([])}
          >
            取消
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
            observationMode={observationMode}
            world={world}
          />
        ) : (
          <EmptyVesselView vesselCount={world.vessels.length} logs={logs} />
        )}
      </div>
    </section>
  )
}

export default InspectorPanel
