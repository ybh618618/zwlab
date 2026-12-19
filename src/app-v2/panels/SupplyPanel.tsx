import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Atom,
  Beaker,
  Brush,
  Cable,
  CircleDot,
  CookingPot,
  Droplet,
  Flame,
  FlaskConical,
  FlaskRound,
  Funnel,
  Gauge,
  Grip,
  Heater,
  Microscope,
  Pipette,
  Plug,
  Plus,
  Search,
  Sparkles,
  SprayCan,
  Square,
  Syringe,
  TestTube,
  TestTubes,
  Thermometer,
  Timer,
  Waves,
  Wind,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { APPARATUS_SPECS, defaultConcentrationOf } from '../../core-sim'
import { actions, useV2 } from '../state/store'
import { findFreeSpot } from '../state/geometry'
import {
  APPARATUS_CATEGORIES,
  APPARATUS_TOTAL,
  ORGANIC_TOTAL,
  SPECIES_GROUPS,
  SPECIES_PHASE_FILTERS,
  SPECIES_TOTAL,
  ION_FILTERS,
  apparatusCategoryLabel,
  filterApparatus,
  filterSpecies,
  filterSummary,
  formatConcentration,
  speciesPhaseLabel,
  type SpeciesPhaseFilter,
} from './logic'
import type { ApparatusCategory } from '../../core-sim'
import { AddSpeciesDialog } from './dialogs'
import './panels.css'

type SupplyTab = 'apparatus' | 'reagents'

const APPARATUS_ICONS: Record<string, LucideIcon> = {
  beaker: Beaker,
  tube: TestTube,
  sideTube: TestTube,
  flask: FlaskConical,
  flat: FlaskConical,
  twoNeck: FlaskConical,
  round: FlaskRound,
  distill: FlaskRound,
  evap: CookingPot,
  crucible: CookingPot,
  water: Waves,
  bottle: FlaskConical,
  amber: FlaskConical,
  wide: FlaskConical,
  dripBottle: FlaskConical,
  jar: FlaskConical,
  gasWash: FlaskConical,
  gasBag: Wind,
  combust: Flame,
  cylinder: Gauge,
  vol: FlaskConical,
  buret: TestTube,
  rubberBuret: TestTube,
  pipette: Pipette,
  dropper: Pipette,
  balance: Gauge,
  beam: Gauge,
  thermo: Thermometer,
  clock: Timer,
  lamp: Flame,
  burner: Flame,
  hotplate: Heater,
  bath: CookingPot,
  spoon: Brush,
  tweezers: Grip,
  wash: SprayCan,
  long: Funnel,
  syringe: Syringe,
  rack: TestTubes,
  stand: Wrench,
  tripod: Wrench,
  mesh: Square,
  ring: CircleDot,
  tongs: Grip,
  clip: Grip,
  buretClamp: Grip,
  rod: Brush,
  brush: Brush,
  mortar: CookingPot,
  matchstick: Flame,
  funnel: Funnel,
  sep: Funnel,
  condenser: Thermometer,
  paper: Square,
  suction: FlaskConical,
  wire: Cable,
  hose: Cable,
  glass: CircleDot,
  stopper: Plug,
  capTube: Plug,
  glassCap: Square,
  electro: Zap,
  ph: Microscope,
  meter: Gauge,
  splint: Flame,
  litmus: Droplet,
  flame: Sparkles,
  match: Flame,
  smell: Wind,
  breath: Wind,
}

const CATEGORY_ICONS: Record<ApparatusCategory, LucideIcon> = {
  container: Beaker,
  measuring: Gauge,
  heating: Flame,
  transfer: Pipette,
  separation: Funnel,
  gas: Wind,
  support: Wrench,
  connection: Cable,
  testing: Microscope,
  auxiliary: Brush,
}

function apparatusIcon(key: string, category: ApparatusCategory): LucideIcon {
  return APPARATUS_ICONS[key] ?? CATEGORY_ICONS[category] ?? Atom
}

/**
 * Left-hand shelf: apparatus (all 70 core-sim APPARATUS_SPECS) and reagents
 * (all 416 core-sim ALL_SPECIES, including the 44 organic / supporting reagents).
 * Clicking an apparatus drops it on a free bench spot; clicking a reagent opens AddSpeciesDialog.
 */
export function SupplyPanel() {
  const world = useV2((s) => s.world)
  const selection = useV2((s) => s.selection)
  const drawer = useV2((s) => s.drawer)
  const [tab, setTab] = useState<SupplyTab>('apparatus')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<ApparatusCategory | 'all'>('all')
  const [phase, setPhase] = useState<SpeciesPhaseFilter>('all')
  const [group, setGroup] = useState('all')
  const [ion, setIon] = useState('all')
  const [addDialog, setAddDialog] = useState<{ speciesId: string; vesselId?: number } | null>(null)
  const rootRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    rootRef.current?.scrollTo?.({ top: 0 })
  }, [tab])

  const selectedId = selection.at(-1) ?? world.selectedId
  const selectedVessel = world.vessels.find((vessel) => vessel.id === selectedId)

  const apparatus = useMemo(() => filterApparatus(query, category), [query, category])
  const species = useMemo(() => filterSpecies(query, { phase, group, ion }), [query, phase, group, ion])

  const switchTab = (next: SupplyTab) => {
    setTab(next)
    setQuery('')
  }

  const handleAddVessel = (key: string) => {
    const spec = APPARATUS_SPECS[key]
    const pos = findFreeSpot(world, key)
    const id = actions.addVessel(key, pos.x, pos.y)
    if (id !== null) {
      actions.toast(`已添加${spec?.name ?? key}`, 'success')
      if (drawer) actions.setUi({ drawer: '' })
    }
  }

  const openAddSpecies = (speciesId: string) => {
    setAddDialog({ speciesId, vesselId: selectedVessel?.id })
  }

  return (
    <section className="v2-supply" aria-label="器材与试剂" ref={rootRef}>
      <header className="v2-panelHead">
        <div className="v2-panelTitle">
          <h2>器材与试剂</h2>
          <span className="v2-panelSub">core-sim 目录</span>
        </div>
        <div className="v2-supplyTabs" role="tablist" aria-label="器材与试剂切换">
          <button
            type="button"
            role="tab"
            id="v2-supply-tab-apparatus"
            aria-selected={tab === 'apparatus'}
            aria-controls="v2-supply-panel"
            className={`v2-supplyTab ${tab === 'apparatus' ? 'isActive' : ''}`}
            data-v2-action="supply-tab-apparatus"
            onClick={() => switchTab('apparatus')}
          >
            器材
            <span className="v2-tabCount">{APPARATUS_TOTAL}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="v2-supply-tab-reagents"
            aria-selected={tab === 'reagents'}
            aria-controls="v2-supply-panel"
            className={`v2-supplyTab ${tab === 'reagents' ? 'isActive' : ''}`}
            data-v2-action="supply-tab-reagents"
            onClick={() => switchTab('reagents')}
          >
            试剂
            <span className="v2-tabCount">{SPECIES_TOTAL}</span>
          </button>
        </div>
        <label className="v2-searchBox">
          <Search size={15} aria-hidden="true" />
          <input
            className="v2-supply-search"
            type="search"
            value={query}
            aria-label={tab === 'apparatus' ? '搜索器材' : '搜索试剂'}
            placeholder={tab === 'apparatus' ? '搜索器材：名称 / 类别…' : '搜索试剂：中文 / 拼音 / 化学式 / 俗名…'}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button
              type="button"
              className="v2-searchClear"
              aria-label="清空搜索"
              data-v2-action="supply-search-clear"
              onClick={() => setQuery('')}
            >
              <X size={13} />
            </button>
          )}
        </label>
      </header>

      <div className="v2-supplyBody" id="v2-supply-panel" role="tabpanel" aria-labelledby={tab === 'apparatus' ? 'v2-supply-tab-apparatus' : 'v2-supply-tab-reagents'}>
        {tab === 'apparatus' ? (
          <>
            <div className="v2-chipRow" role="group" aria-label="器材类别">
              {APPARATUS_CATEGORIES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`v2-chip ${category === item.id ? 'isActive' : ''}`}
                  aria-pressed={category === item.id}
                  data-v2-action={`supply-category-${item.id}`}
                  onClick={() => setCategory(item.id)}
                >
                  {item.label}
                  <span className="v2-chipCount">{item.count}</span>
                </button>
              ))}
            </div>
            <p className="v2-supplyCount" role="status">
              共 {apparatus.length} 件器材 · 点击卡片放到实验台空位
            </p>
            {apparatus.length === 0 ? (
              <p className="v2-empty">没有匹配的器材，试试“烧杯”“漏斗”，或切换类别。</p>
            ) : (
              <div className="v2-apparatusGrid" aria-label="器材列表">
                {apparatus.map(({ key, spec }) => {
                  const Icon = apparatusIcon(key, spec.category)
                  const isVessel = spec.vessel
                  return (
                    <button
                      key={key}
                      type="button"
                      className="v2-apparatus-card"
                      data-v2-action="add-apparatus"
                      data-apparatus-key={key}
                      aria-label={`添加器材：${spec.name}`}
                      title={spec.help ?? spec.name}
                      onClick={() => handleAddVessel(key)}
                    >
                      <span className="v2-apparatusIcon" aria-hidden="true">
                        <Icon size={20} strokeWidth={1.8} />
                      </span>
                      <span className="v2-apparatusName">{spec.name}</span>
                      <span className="v2-apparatusMeta">
                        {isVessel && spec.cap > 0 ? `${spec.cap} mL` : apparatusCategoryLabel(spec.category)}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="v2-chipRow" role="group" aria-label="试剂相态与有机筛选">
              {SPECIES_PHASE_FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`v2-chip ${phase === item.id ? 'isActive' : ''}`}
                  aria-pressed={phase === item.id}
                  data-v2-action={`supply-phase-${item.id}`}
                  onClick={() => setPhase(item.id)}
                >
                  {item.label}
                  <span className="v2-chipCount">{item.count}</span>
                </button>
              ))}
            </div>
            <div className="v2-selectRow">
              <label className="v2-selectBox">
                <span>类别</span>
                <select
                  aria-label="按类别筛选试剂"
                  value={group}
                  onChange={(event) => setGroup(event.target.value)}
                >
                  <option value="all">全部类别</option>
                  {SPECIES_GROUPS.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="v2-selectBox">
                <span>离子</span>
                <select aria-label="按离子筛选试剂" value={ion} onChange={(event) => setIon(event.target.value)}>
                  {ION_FILTERS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}（{item.count}）
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {phase === 'organic' && (
              <p className="v2-organicNote">
                有机 / 配套试剂共 {ORGANIC_TOTAL} 种（core-sim ORGANIC_SPECIES：烃、醇、醛、酸、酯、糖类与有机合成配套试剂），不再是旧版 313 种的无机清单。
              </p>
            )}
            <p className="v2-supplyCount" role="status">
              {filterSummary(species.length, query, { phase, group, ion })}
              {selectedVessel ? ` · 选中容器：${selectedVessel.name}` : ' · 未选中容器（点击后可选择目标容器）'}
            </p>
            {species.length === 0 ? (
              <p className="v2-empty">没有匹配的试剂。支持中文名、俗名、拼音/首字母（如 yichun）、化学式（如 C2H5OH）与离子筛选。</p>
            ) : (
              <div className="v2-reagentGrid" aria-label="试剂列表">
                {species.map((spec) => {
                  const showConcentration = spec.phase === 'aq' || spec.phase === 'l' || spec.phase === 'org'
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      className="v2-reagent-card"
                      data-v2-action="add-reagent"
                      data-species-id={spec.id}
                      data-species-phase={spec.phase}
                      aria-label={`选择试剂：${spec.name}（${spec.formula}）`}
                      title={`${spec.name} · ${spec.formula} · ${speciesPhaseLabel(spec.phase)}${spec.aliases?.length ? ' · 别名：' + spec.aliases.join('、') : ''}`}
                      onClick={() => openAddSpecies(spec.id)}
                    >
                      <span
                        className="v2-reagentSwatch"
                        style={{ background: spec.colorHex ?? '#dbe8f5' }}
                        aria-hidden="true"
                      />
                      <span className="v2-reagentMain">
                        <span className="v2-reagentTop">
                          <strong className="v2-reagentName">{spec.name}</strong>
                          <span className="v2-reagentFormula">{spec.formula}</span>
                        </span>
                        <span className="v2-reagentMeta">
                          <span className={`v2-phaseTag is-${spec.phase}`}>{speciesPhaseLabel(spec.phase)}</span>
                          {spec.group && <span>{spec.group}</span>}
                          {showConcentration && spec.id !== 'H2O' && (
                            <span>{formatConcentration(defaultConcentrationOf(spec.id))}</span>
                          )}
                        </span>
                      </span>
                      <Plus size={14} className="v2-reagentPlus" aria-hidden="true" />
                    </button>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>

      <AddSpeciesDialog
        open={!!addDialog}
        initialSpeciesId={addDialog?.speciesId}
        initialVesselId={addDialog?.vesselId}
        onClose={() => setAddDialog(null)}
      />
    </section>
  )
}

export default SupplyPanel
