import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowLeftRight, Check, FlaskConical, Search, X } from 'lucide-react'
import { ALL_SPECIES, defaultConcentrationOf, getSpecies, liquidVolume, saturationLimitM } from '../../core-sim'
import { actions, useV2 } from '../state/store'
import { findFreeSpot } from '../state/geometry'
import {
  GAS_ML_PER_MMOL,
  INPUT_MODE_LABELS,
  POUR_MODE_LABELS,
  SPECIES_PHASE_FILTERS,
  WATER_ML_PER_MMOL,
  addInputModeOf,
  amountFieldLabel,
  defaultAddForm,
  defaultTransferVolume,
  filterSpecies,
  formatConcentration,
  formatFormula,
  formatVolume,
  planAddSpecies,
  planPour,
  speciesPhaseLabel,
  transferableSolidTotals,
  trimNumber,
  type PourMode,
  type SpeciesPhaseFilter,
} from './logic'
import './panels.css'

function DialogShell({
  title,
  label,
  subtitle,
  onClose,
  children,
  footer,
  wide = true,
}: {
  title: string
  label?: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footer: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      onClose()
    }
    // Capture phase + stopImmediatePropagation so the app-level Escape handler does not
    // also clear the bench selection / drawer while a local dialog is closing.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return (
    <div
      className="v2-modal-backdrop v2-panelBackdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className={`v2-modal v2-panelDialog ${wide ? 'isWide' : ''}`} role="dialog" aria-modal="true" aria-label={label ?? title}>
        <header className="v2-modalHeader">
          <span className="v2-dialogIcon" aria-hidden="true">
            <FlaskConical size={17} />
          </span>
          <div className="v2-dialogHeading">
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="v2-close" aria-label="关闭" data-v2-action="dialog-close" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        <div className="v2-modalBody v2-dialogBody">{children}</div>
        <footer className="v2-modalFooter v2-dialogFooter">{footer}</footer>
      </div>
    </div>
  )
}

interface PlanHintsModel {
  preview?: string
  errors: string[]
  warnings: string[]
  limits?: { molarMass?: number; freeVolumeMl?: number; saturationM?: number; estimatedPressureKPa?: number }
}

function PlanHints({ plan }: { plan: PlanHintsModel }) {
  const limits = plan.limits ?? {}
  const hasLimits =
    limits.molarMass !== undefined ||
    limits.freeVolumeMl !== undefined ||
    limits.saturationM !== undefined ||
    limits.estimatedPressureKPa !== undefined
  return (
    <div className="v2-planBox" role="status" aria-live="polite">
      {plan.preview && <p className="v2-planPreview">{plan.preview}</p>}
      {hasLimits && (
        <div className="v2-planLimits">
          {limits.molarMass !== undefined && <span>摩尔质量 {trimNumber(limits.molarMass, 3)} g/mol</span>}
          {limits.freeVolumeMl !== undefined && <span>容器剩余容量 {formatVolume(limits.freeVolumeMl)}</span>}
          {limits.saturationM !== undefined && <span>25 °C 饱和浓度约 {formatConcentration(limits.saturationM)}</span>}
          {limits.estimatedPressureKPa !== undefined && <span>预计压强 {trimNumber(limits.estimatedPressureKPa, 0)} kPa</span>}
        </div>
      )}
      {plan.errors.map((message) => (
        <p key={message} className="v2-planError" role="alert">
          {message}
        </p>
      ))}
      {plan.warnings.map((message) => (
        <p key={message} className="v2-planWarn">
          {message}
        </p>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// AddSpeciesDialog
// ---------------------------------------------------------------------------

export interface AddSpeciesDialogProps {
  open: boolean
  initialVesselId?: number
  initialSpeciesId?: string
  onClose: () => void
}

/**
 * Add a reagent to a vessel. Solids are entered in grams, liquids in mL + mol/L,
 * gases in mmol or mL.
 */
export function AddSpeciesDialog({ open, initialVesselId, initialSpeciesId, onClose }: AddSpeciesDialogProps) {
  const world = useV2((s) => s.world)
  const seedSpecies = initialSpeciesId && getSpecies(initialSpeciesId) ? initialSpeciesId : ''
  const seedForm = seedSpecies ? defaultAddForm(seedSpecies) : null
  const [speciesId, setSpeciesId] = useState(seedSpecies)
  const [vesselId, setVesselId] = useState(initialVesselId ?? 0)
  const [query, setQuery] = useState('')
  const [pickerPhase, setPickerPhase] = useState<SpeciesPhaseFilter>('all')
  const [amount, setAmount] = useState(seedForm ? String(seedForm.amount) : '')
  const [conc, setConc] = useState(seedForm?.concentrationM !== undefined ? String(seedForm.concentrationM) : '')
  const [gasUnit, setGasUnit] = useState<'mmol' | 'mL'>(seedForm?.gasUnit ?? 'mmol')
  const [picking, setPicking] = useState(false)

  useEffect(() => {
    if (!open) return
    const state = useV2.getState()
    const currentWorld = state.world
    const selectedId = state.selection.at(-1) ?? currentWorld.selectedId
    const preferred =
      initialVesselId !== undefined && currentWorld.vessels.some((vessel) => vessel.id === initialVesselId)
        ? initialVesselId
        : currentWorld.vessels.find((vessel) => vessel.id === selectedId)?.id ?? currentWorld.vessels[0]?.id ?? 0
    setVesselId(preferred)
    setQuery('')
    setPickerPhase('all')
    setPicking(false)
    const nextSpecies = initialSpeciesId && getSpecies(initialSpeciesId) ? initialSpeciesId : ''
    setSpeciesId(nextSpecies)
    if (!nextSpecies) {
      setAmount('')
      setConc('')
      setGasUnit('mmol')
    }
  }, [open, initialVesselId, initialSpeciesId])

  useEffect(() => {
    if (!open || !speciesId) return
    const form = defaultAddForm(speciesId)
    setAmount(String(form.amount))
    setConc(form.concentrationM !== undefined ? String(form.concentrationM) : '')
    setGasUnit(form.gasUnit ?? 'mmol')
  }, [open, speciesId])

  const species = speciesId ? getSpecies(speciesId) : undefined
  const mode = addInputModeOf(species ?? speciesId)
  const vessel = world.vessels.find((item) => item.id === vesselId)

  const pickerResults = useMemo(() => {
    if (!open || (speciesId && !picking)) return []
    return filterSpecies(query, { phase: pickerPhase })
  }, [open, speciesId, picking, query, pickerPhase])
  const pickerShown = pickerResults.slice(0, 80)

  const amountNum = amount.trim() === '' ? Number.NaN : Number(amount)
  const concNum = conc.trim() === '' ? undefined : Number(conc)
  const plan = speciesId
    ? planAddSpecies(
        {
          speciesId,
          amount: amountNum,
          concentrationM: mode === 'liquid' && speciesId !== 'H2O' ? concNum : undefined,
          gasUnit,
        },
        vessel,
      )
    : null

  const saturation = speciesId ? saturationLimitM(speciesId) : Number.POSITIVE_INFINITY
  const defaultConc = speciesId && speciesId !== 'H2O' ? defaultConcentrationOf(speciesId) : undefined

  if (!open) return null

  const pickSpecies = (id: string) => {
    setSpeciesId(id)
    setPicking(false)
  }

  const quickAddBeaker = () => {
    const state = useV2.getState()
    const pos = findFreeSpot(state.world, 'beaker')
    const id = actions.addVessel('beaker', pos.x, pos.y)
    if (id !== null) setVesselId(id)
  }

  const confirm = () => {
    if (!plan || !plan.ok || !vessel) return
    const ok = actions.addSpecies(vessel.id, plan.speciesId, plan.options)
    if (!ok) return
    actions.toast(plan.preview || `已加入 ${plan.speciesName}`, 'success')
    if (useV2.getState().drawer) actions.setUi({ drawer: '' })
    onClose()
  }

  const quickAmount = mode === 'gas' ? gasUnit : mode === 'solid' ? 'g' : 'mL'

  return (
    <DialogShell
      title="添加药品"
      label="添加药品"
      subtitle={vessel ? `目标容器：#${vessel.id} ${vessel.name}` : '尚未选择目标容器'}
      onClose={onClose}
      footer={
        <>
          <span className="v2-dialogFooterHint">
            {plan && !plan.ok
              ? plan.errors[0] ?? '请完善添加参数'
              : mode === 'gas'
                ? '气体按 25 °C、101.325 kPa 换算'
                : mode === 'solid'
                  ? '固体按质量 g 输入，自动换算为 mmol'
                  : '液体按体积 mL 与浓度 mol/L 输入'}
          </span>
          <button type="button" className="v2-btn v2-ghost" data-v2-action="add-species-cancel" aria-label="取消添加" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="v2-btn v2-primary"
            data-v2-action="add-species-confirm"
            aria-label="确认添加"
            disabled={!plan || !plan.ok}
            onClick={confirm}
          >
            <Check size={15} aria-hidden="true" />
            确认添加
          </button>
        </>
      }
    >
      <div className="v2-addGrid">
        <div className="v2-addPicker">
          {species && !picking ? (
            <div className="v2-dialogSpeciesCard">
              <span className="v2-reagentSwatch isBig" style={{ background: species.colorHex ?? '#dbe8f5' }} aria-hidden="true" />
              <div className="v2-dialogSpeciesMain">
                <strong>{species.name}</strong>
                <span className="v2-dialogFormula">{formatFormula(species.formula)}</span>
                <span className="v2-dialogSpeciesMeta">
                  <span className={`v2-phaseTag is-${species.phase}`}>{speciesPhaseLabel(species.phase)}</span>
                  {species.group && <span>{species.group}</span>}
                  <span>{INPUT_MODE_LABELS[mode]}</span>
                </span>
                {species.aliases && species.aliases.length > 0 && (
                  <span className="v2-dialogAliases">别名：{species.aliases.slice(0, 4).join('、')}</span>
                )}
              </div>
              <button
                type="button"
                className="v2-btn v2-ghost v2-smallBtn"
                data-v2-action="add-species-change"
                aria-label="更换药品"
                onClick={() => {
                  setPicking(true)
                  setQuery('')
                }}
              >
                更换药品
              </button>
            </div>
          ) : (
            <div className="v2-pickerPane">
              <label className="v2-searchBox v2-dialogSearchBox">
                <Search size={15} aria-hidden="true" />
                <input
                  className="v2-dialog-search"
                  type="search"
                  autoFocus
                  aria-label="搜索药品"
                  placeholder="中文名 / 拼音 / 化学式 / 俗名，如 乙醇、yichun、C2H5OH"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <div className="v2-chipRow" role="group" aria-label="筛选药品相态">
                {SPECIES_PHASE_FILTERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`v2-chip ${pickerPhase === item.id ? 'isActive' : ''}`}
                    aria-pressed={pickerPhase === item.id}
                    data-v2-action={`add-species-phase-${item.id}`}
                    onClick={() => setPickerPhase(item.id)}
                  >
                    {item.label}
                    <span className="v2-chipCount">{item.count}</span>
                  </button>
                ))}
              </div>
              <p className="v2-pickerCount" role="status">
                共 {pickerResults.length} 种
                {pickerResults.length > pickerShown.length ? `，仅显示前 ${pickerShown.length} 种，请输入关键词缩小范围` : ''}
              </p>
              <div className="v2-pickerList" role="listbox" aria-label="药品候选列表">
                {pickerShown.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={item.id === speciesId}
                    className="v2-pickerItem"
                    data-v2-action="add-species-pick"
                    data-species-id={item.id}
                    aria-label={`选择药品：${item.name}（${item.formula}）`}
                    onClick={() => pickSpecies(item.id)}
                  >
                    <span className="v2-reagentSwatch" style={{ background: item.colorHex ?? '#dbe8f5' }} aria-hidden="true" />
                    <span className="v2-pickerName">{item.name}</span>
                    <span className="v2-pickerFormula">{formatFormula(item.formula)}</span>
                    <span className={`v2-phaseTag is-${item.phase}`}>{speciesPhaseLabel(item.phase)}</span>
                  </button>
                ))}
                {pickerShown.length === 0 && <p className="v2-empty">没有找到匹配的药品，试试中文名、拼音或化学式。</p>}
              </div>
            </div>
          )}
        </div>

        <div className="v2-addForm">
          <label className="v2-field">
            <span>目标容器</span>
            {world.vessels.length === 0 ? (
              <div className="v2-dialogInlineEmpty">
                <span>实验台上还没有容器。</span>
                <button
                  type="button"
                  className="v2-btn v2-smallBtn"
                  data-v2-action="add-species-quick-vessel"
                  aria-label="添加烧杯"
                  onClick={quickAddBeaker}
                >
                  添加烧杯
                </button>
              </div>
            ) : (
              <select aria-label="目标容器" value={vesselId} onChange={(event) => setVesselId(Number(event.target.value))}>
                {!vessel && <option value={0}>请选择容器</option>}
                {world.vessels.map((item) => (
                  <option key={item.id} value={item.id}>
                    #{item.id} {item.name}（剩余 {trimNumber(Math.max(0, item.capMl - liquidVolume(item)))} mL
                    {item.sealed ? ' · 已密封' : ''}）
                  </option>
                ))}
              </select>
            )}
          </label>

          {!species ? (
            <div className="v2-dialogEmpty">
              <p>请先在左侧选择一种药品。</p>
              <p className="v2-dialogHint">
                已收录 {ALL_SPECIES.length} 种常见无机与有机化学药品；支持中文名、拼音、首字母或化学式检索。
              </p>
            </div>
          ) : (
            <>
              <div className="v2-fieldHint">
                {INPUT_MODE_LABELS[mode]}
                {speciesId === 'H2O' && `：按体积加入纯水（18 mL ≈ 1000 mmol，按 ${WATER_ML_PER_MMOL} mL/mmol 换算）`}
                {mode === 'liquid' &&
                  speciesId !== 'H2O' &&
                  defaultConc !== undefined &&
                  `；常用储备浓度 ${formatConcentration(defaultConc)}${Number.isFinite(saturation) ? `，饱和浓度约 ${formatConcentration(saturation)}` : ''}`}
                {mode === 'solid' && `；摩尔质量 ${trimNumber(species.molarMass, 3)} g/mol`}
                {mode === 'gas' && `；25 °C 下 1 mmol ≈ ${GAS_ML_PER_MMOL} mL`}
              </div>

              <div className="v2-formGrid">
                <label className="v2-field">
                  <span>{amountFieldLabel(mode, gasUnit)}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    aria-label={
                      mode === 'solid'
                        ? '固体质量（克）'
                        : mode === 'liquid'
                          ? '液体体积（毫升）'
                          : gasUnit === 'mL'
                            ? '气体体积（毫升）'
                            : '气体物质的量（毫摩尔）'
                    }
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </label>
                {mode === 'liquid' && speciesId !== 'H2O' && (
                  <label className="v2-field">
                    <span>浓度（mol/L）</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      aria-label="浓度（mol/L）"
                      value={conc}
                      onChange={(event) => setConc(event.target.value)}
                    />
                  </label>
                )}
                {mode === 'gas' && (
                  <div className="v2-field">
                    <span>气体计量单位</span>
                    <div className="v2-segmented" role="group" aria-label="气体计量单位">
                      {(['mmol', 'mL'] as const).map((unit) => (
                        <button
                          key={unit}
                          type="button"
                          className={`v2-segBtn ${gasUnit === unit ? 'isActive' : ''}`}
                          aria-pressed={gasUnit === unit}
                          data-v2-action={`add-species-gas-unit-${unit}`}
                          onClick={() => setGasUnit(unit)}
                        >
                          {unit}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {mode === 'solid' && (
                <p className="v2-formulaLine">
                  物质的量 = 质量 ÷ 摩尔质量 × 1000 ={' '}
                  <strong>
                    {trimNumber(Number.isFinite(amountNum) ? (amountNum / Math.max(1e-9, species.molarMass)) * 1000 : 0, 3)} mmol
                  </strong>
                </p>
              )}
              {mode === 'liquid' && speciesId !== 'H2O' && (
                <p className="v2-formulaLine">
                  物质的量 = 体积 × 浓度 = <strong>{trimNumber(plan?.mmol ?? 0, 3)} mmol</strong>
                </p>
              )}
              {mode === 'liquid' && <p className="v2-formulaLine v2-footnote">输入单位：{quickAmount}；加入量将实时校验容器剩余容量与饱和浓度。</p>}

              {plan && <PlanHints plan={plan} />}
            </>
          )}
        </div>
      </div>
    </DialogShell>
  )
}

// ---------------------------------------------------------------------------
// TransferDialog (liquids AND dry solids)
// ---------------------------------------------------------------------------

export interface TransferDialogProps {
  open: boolean
  fromId?: number
  toId?: number
  onClose: () => void
}

/**
 * Pour / transfer liquids (mL) or dry solids (g / mmol) between two vessels.
 */
export function TransferDialog({ open, fromId, toId, onClose }: TransferDialogProps) {
  const world = useV2((s) => s.world)
  const [fromSel, setFromSel] = useState(0)
  const [toSel, setToSel] = useState(0)
  const [amount, setAmount] = useState('')
  const [mode, setMode] = useState<PourMode>('pour')

  useEffect(() => {
    if (!open) return
    const state = useV2.getState()
    const currentWorld = state.world
    const selectedId = state.selection.at(-1) ?? currentWorld.selectedId
    const hasContent = (vessel: (typeof currentWorld.vessels)[number]) =>
      (vessel.chem.aqueous?.volumeMl ?? 0) > 1e-9 ||
      (vessel.chem.organic?.volumeMl ?? 0) > 1e-9 ||
      transferableSolidTotals(vessel).mmol > 1e-6
    const vessels = currentWorld.vessels
    const preferredFrom =
      fromId !== undefined && vessels.some((vessel) => vessel.id === fromId)
        ? fromId
        : vessels.find((vessel) => vessel.id === selectedId && hasContent(vessel))?.id ??
          vessels.find((vessel) => hasContent(vessel))?.id ??
          vessels[0]?.id ??
          0
    const preferredTo =
      toId !== undefined && vessels.some((vessel) => vessel.id === toId) && toId !== preferredFrom
        ? toId
        : vessels.find((vessel) => vessel.id !== preferredFrom)?.id ?? 0
    setFromSel(preferredFrom)
    setToSel(preferredTo)
    setMode('pour')
    const fromVessel = vessels.find((vessel) => vessel.id === preferredFrom)
    const toVessel = vessels.find((vessel) => vessel.id === preferredTo)
    const suggested = defaultTransferVolume(fromVessel, toVessel)
    setAmount(suggested > 0 ? String(suggested) : '')
  }, [open, fromId, toId])

  const from = world.vessels.find((vessel) => vessel.id === fromSel)
  const to = world.vessels.find((vessel) => vessel.id === toSel)
  const amountNum = amount.trim() === '' ? Number.NaN : Number(amount)
  const plan = planPour(from, to, amountNum, mode)
  const isSolid = !!plan.isSolid

  if (!open) return null

  const changeFrom = (id: number) => {
    setFromSel(id)
    const nextFrom = world.vessels.find((vessel) => vessel.id === id)
    let nextToId = toSel
    if (id === toSel) {
      const alt = world.vessels.find((vessel) => vessel.id !== id)
      nextToId = alt?.id ?? 0
      setToSel(nextToId)
    }
    const suggested = defaultTransferVolume(nextFrom, world.vessels.find((vessel) => vessel.id === nextToId))
    if (suggested > 0) setAmount(String(suggested))
  }

  const swap = () => {
    setFromSel(toSel)
    setToSel(fromSel)
  }

  const quickAddBeaker = () => {
    const state = useV2.getState()
    const pos = findFreeSpot(state.world, 'beaker')
    const id = actions.addVessel('beaker', pos.x, pos.y)
    if (id === null) return
    if (!fromSel) setFromSel(id)
    else setToSel(id)
  }

  const confirm = () => {
    if (!plan.ok || !from || !to) return
    const cmdVal = isSolid ? (plan.commandVolumeMl ?? 10) : plan.volumeMl
    const ok = actions.pour(from.id, to.id, cmdVal, mode)
    if (!ok) return
    const msg = isSolid
      ? `已转移固体 ${trimNumber(plan.solidGrams ?? plan.volumeMl, 3)} g：${from.name} → ${to.name}`
      : `已${mode === 'pour' ? '倾倒' : '移取'} ${formatVolume(plan.volumeMl)}：${from.name} → ${to.name}`
    actions.toast(msg, 'success')
    if (useV2.getState().drawer) actions.setUi({ drawer: '' })
    onClose()
  }

  const targetOptions = world.vessels.filter((vessel) => vessel.id !== fromSel)

  const previewText =
    plan.ok && from && to
      ? isSolid
        ? `将${POUR_MODE_LABELS[mode]}固体约 ${trimNumber(plan.solidGrams ?? plan.volumeMl, 3)} g（${trimNumber(plan.solidMmol ?? 0, 2)} mmol）：${from.name} → ${to.name}`
        : `将${POUR_MODE_LABELS[mode]} ${formatVolume(plan.volumeMl)} ${plan.phaseLabel}：${from.name} → ${to.name}`
      : undefined

  return (
    <DialogShell
      title={isSolid ? '转移固体' : '倾倒 / 转移'}
      label="倾倒或转移"
      subtitle={
        from && to
          ? `${from.name} → ${to.name} · ${isSolid ? '按质量转移固体' : `按体积${POUR_MODE_LABELS[mode]}`}`
          : '选择源容器与目标容器'
      }
      onClose={onClose}
      footer={
        <>
          <span className="v2-dialogFooterHint">
            {plan.ok
              ? isSolid
                ? `将转移约 ${trimNumber(plan.solidGrams ?? plan.volumeMl, 3)} g 固体`
                : `将${POUR_MODE_LABELS[mode]} ${formatVolume(plan.volumeMl)} ${plan.phaseLabel}`
              : plan.errors[0] ?? '请选择容器并填写数值'}
          </span>
          <button type="button" className="v2-btn v2-ghost" data-v2-action="transfer-cancel" aria-label="取消倾倒" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="v2-btn v2-primary"
            data-v2-action="transfer-confirm"
            aria-label="确认转移"
            disabled={!plan.ok}
            onClick={confirm}
          >
            <Check size={15} aria-hidden="true" />
            {isSolid ? '确认转移' : '确认倾倒'}
          </button>
        </>
      }
    >
      {world.vessels.length < 2 && (
        <div className="v2-dialogInlineEmpty">
          <span>{world.vessels.length === 0 ? '实验台上还没有容器。' : '还需要一个接收容器才能转移。'}</span>
          <button type="button" className="v2-btn v2-smallBtn" data-v2-action="transfer-quick-vessel" aria-label="添加烧杯" onClick={quickAddBeaker}>
            添加烧杯
          </button>
        </div>
      )}

      <div className="v2-transferPickers">
        <label className="v2-field">
          <span>源容器（倒出）</span>
          <select aria-label="源容器" value={fromSel} onChange={(event) => changeFrom(Number(event.target.value))}>
            {!from && <option value={0}>请选择源容器</option>}
            {world.vessels.map((vessel) => {
              const liq = liquidVolume(vessel)
              const sol = transferableSolidTotals(vessel)
              const desc =
                liq > 1e-6
                  ? `液体 ${trimNumber(liq)} mL`
                  : sol.mmol > 1e-6
                    ? `固体 ${trimNumber(sol.grams, 2)} g`
                    : '空'
              return (
                <option key={vessel.id} value={vessel.id}>
                  #{vessel.id} {vessel.name}（{desc}）
                </option>
              )
            })}
          </select>
        </label>
        <button
          type="button"
          className="v2-swapBtn"
          aria-label="交换源容器和目标容器"
          data-v2-action="transfer-swap"
          title="交换源容器和目标容器"
          onClick={swap}
        >
          <ArrowLeftRight size={16} />
        </button>
        <label className="v2-field">
          <span>目标容器（接收）</span>
          <select aria-label="目标容器" value={toSel} onChange={(event) => setToSel(Number(event.target.value))}>
            {!to && <option value={0}>请选择目标容器</option>}
            {targetOptions.map((vessel) => (
              <option key={vessel.id} value={vessel.id}>
                #{vessel.id} {vessel.name}（剩余 {trimNumber(Math.max(0, vessel.capMl - liquidVolume(vessel)))} mL）
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="v2-transferControls">
        <div className="v2-field">
          <span>操作方式</span>
          <div className="v2-segmented" role="group" aria-label="操作方式">
            {(['pour', 'transfer'] as const).map((item) => (
              <button
                key={item}
                type="button"
                className={`v2-segBtn ${mode === item ? 'isActive' : ''}`}
                aria-pressed={mode === item}
                data-v2-action={`transfer-mode-${item}`}
                onClick={() => setMode(item)}
              >
                {item === 'pour' ? '倾倒' : '移取'}
              </button>
            ))}
          </div>
        </div>
        <label className="v2-field v2-volumeField">
          <span>{isSolid ? '转移质量（g）' : '倾倒体积（mL）'}</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            aria-label={isSolid ? '转移质量（克）' : '倾倒体积（毫升）'}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <div className="v2-quickRow" role="group" aria-label={isSolid ? '快速填入质量' : '快速填入体积'}>
          {isSolid ? (
            <>
              <button
                type="button"
                className="v2-chip"
                data-v2-action="transfer-quick-all"
                onClick={() => setAmount(plan.availableG ? String(Math.round(plan.availableG * 1000) / 1000) : '')}
              >
                全部（{trimNumber(plan.availableG ?? 0, 2)} g）
              </button>
              {[0.25, 0.5].map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  className="v2-chip"
                  data-v2-action={`transfer-quick-pct-${ratio * 100}`}
                  onClick={() => {
                    const g = (plan.availableG ?? 0) * ratio
                    setAmount(g > 0 ? String(Math.round(g * 1000) / 1000) : '')
                  }}
                >
                  {Math.round(ratio * 100)}%
                </button>
              ))}
            </>
          ) : (
            <>
              <button
                type="button"
                className="v2-chip"
                data-v2-action="transfer-quick-all"
                aria-label="填入全部可倾倒体积"
                onClick={() => setAmount(plan.maxMl > 0 ? String(plan.maxMl) : '')}
              >
                全部（{trimNumber(plan.maxMl)} mL）
              </button>
              {[5, 10, 25].map((value) => (
                <button
                  key={value}
                  type="button"
                  className="v2-chip"
                  data-v2-action={`transfer-quick-${value}`}
                  aria-label={`填入 ${value} 毫升`}
                  onClick={() => setAmount(String(value))}
                >
                  {value} mL
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {from && to && (
        <p className="v2-transferSummary">
          {isSolid ? (
            <>
              <strong>固体</strong> 可转移 {trimNumber(plan.availableG ?? 0, 3)} g（约 {trimNumber(plan.availableMmol ?? 0, 2)} mmol）
            </>
          ) : (
            <>
              <strong>{plan.phaseLabel}</strong> 可倾倒 {formatVolume(plan.availableMl)} · 目标剩余容量{' '}
              {Number.isFinite(plan.freeMl) ? formatVolume(plan.freeMl) : '不受限'} · 最多可{POUR_MODE_LABELS[mode]}{' '}
              {formatVolume(plan.maxMl)}
            </>
          )}
        </p>
      )}

      <PlanHints
        plan={{
          preview: previewText,
          errors: plan.errors,
          warnings: plan.warnings,
        }}
      />
    </DialogShell>
  )
}

export default AddSpeciesDialog
