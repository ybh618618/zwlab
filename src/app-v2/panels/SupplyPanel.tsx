import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  Atom,
  Beaker,
  ChevronsRight,
  CircleDot,
  Droplet,
  Filter,
  Flame,
  FlaskConical,
  FlaskRound,
  Funnel,
  Gauge,
  LayoutGrid,
  Leaf,
  Microscope,
  Package,
  Pipette,
  Scale,
  Search,
  Sparkles,
  Star,
  TestTube2,
  Wind,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import {
  APPARATUS_SPECS,
  ORGANIC_SPECIES,
  defaultConcentrationOf,
  type ApparatusSpec,
  type CoreSpeciesSpec,
} from '../../core-sim'
import { cachedThumbnail, requestThumbnail } from '../../renderer-3d/thumbnails'
import type { RendererVessel } from '../../renderer-3d/types'
import { actions, useV2 } from '../state/store'
import { findFreeSpot } from '../state/geometry'
import type { V2ShelfDrag } from '../contracts'
import { ApparatusArtworkSvg, KitPreviewSvg } from './ApparatusSvg'
import {
  APPARATUS_TOTAL,
  INDICATOR_CHOICES,
  NB_APPARATUS_CATEGORIES,
  NB_KIT_CATEGORIES,
  NB_PHASE_PILLS,
  NB_QUICK_KITS,
  NB_REAGENT_CATEGORIES,
  SPECIES_TOTAL,
  apparatusCategoryLabel,
  bottleKindOf,
  filterNbApparatus,
  filterNbKits,
  filterNbSpecies,
  formatFormula,
  placeQuickKit,
  speciesPhaseLabel,
  trimNumber,
  type BottleKind,
  type IndicatorChoice,
  type NbApparatusCategoryId,
  type NbQuickKitCategory,
  type NbPhasePill,
  type NbQuickKit,
  type NbQuickKitId,
  type NbReagentCategoryId,
} from './logic'
import { AddSpeciesDialog } from './dialogs'
import './panels.css'

type SupplyTab = 'apparatus' | 'reagents' | 'kits'

/** Custom DOM event dispatched on `window` when a shelf card drag finishes. */
export const SHELF_DROP_EVENT = 'v2-shelf-drop'
const DRAG_THRESHOLD_PX = 6

const NB_APP_RAIL_ICONS: Record<NbApparatusCategoryId, LucideIcon> = {
  common: Star,
  container: Beaker,
  'heating-support': Flame,
  measuring: Gauge,
  separation: Filter,
  'gas-connection': Wind,
  'transfer-testing': Microscope,
  electro: Zap,
}

const NB_REAGENT_RAIL_ICONS: Record<NbReagentCategoryId, LucideIcon> = {
  common: Star,
  单质: Atom,
  氧化物: CircleDot,
  酸: FlaskConical,
  碱: FlaskRound,
  盐: Sparkles,
  有机物: Leaf,
  indicators: Droplet,
}

const NB_KIT_RAIL_ICONS: Record<NbQuickKitCategory, LucideIcon> = {
  all: LayoutGrid,
  titration: Pipette,
  heating: Flame,
  gas: Wind,
  separation: Funnel,
}

/** Skeuomorphic NB-style reagent container SVG (narrow/amber bottle, wide solid jar, gas jar). */
function ReagentBottleSvg({ kind, color, label }: { kind: BottleKind; color?: string; label: string }) {
  const fill = color && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : kind === 'gas' ? '#d8f1eb' : '#cbe5fa'
  const isLightFill = fill.toLowerCase() === '#ffffff' || fill.toLowerCase() === '#fafafa' || fill.toLowerCase() === '#f8fafc'
  const liquidColor = isLightFill ? '#cbe5fa' : fill
  const shortLabel = label.length > 6 ? label.slice(0, 5) : label

  if (kind === 'gas') {
    return (
      <svg className="v2-bottleSvg is-gas" viewBox="0 0 48 56" width="50" height="56" aria-hidden="true">
        <rect x="10" y="7" width="28" height="3.8" rx="1.2" fill="#b7d3e8" stroke="#1e4d7b" strokeWidth="1.2" />
        <path
          d="M12 11 H36 V49 Q36 52 33 52 H15 Q12 52 12 49 Z"
          fill="#edf6fc"
          fillOpacity="0.82"
          stroke="#1e4d7b"
          strokeWidth="1.35"
        />
        <ellipse cx="24" cy="29" rx="9" ry="14" fill={liquidColor} fillOpacity="0.54" />
        <ellipse cx="20" cy="23" rx="5" ry="7" fill={liquidColor} fillOpacity="0.38" />
        <rect x="14.5" y="13.5" width="2.6" height="33" rx="1.3" fill="#ffffff" fillOpacity="0.82" />
        <rect x="13" y="34" width="22" height="11" rx="1.5" fill="#fffdf7" stroke="#b5c6d6" strokeWidth="0.8" />
        <text x="24" y="42" textAnchor="middle" fontSize="6.2" fontWeight="700" fill="#1e3448">
          {shortLabel}
        </text>
      </svg>
    )
  }

  if (kind === 'wide') {
    return (
      <svg className="v2-bottleSvg is-wide" viewBox="0 0 48 56" width="50" height="56" aria-hidden="true">
        <path d="M16 4 H32 L30.5 11 H17.5 Z" fill="#dce6ef" stroke="#1e4d7b" strokeWidth="1.2" />
        <rect x="14.5" y="10.5" width="19" height="4.5" rx="1.2" fill="#e9f1f7" stroke="#1e4d7b" strokeWidth="1.2" />
        <path
          d="M14 15 H34 Q38 16.5 38 21 V48 Q38 52 34 52 H14 Q10 52 10 48 V21 Q10 16.5 14 15 Z"
          fill="#eef6fc"
          fillOpacity="0.86"
          stroke="#1e4d7b"
          strokeWidth="1.35"
        />
        <path
          d="M11.5 41 Q17 34.5 24 36.5 Q31 34 36.5 40.5 V48 Q36.5 50.5 33.8 50.5 H14.2 Q11.5 50.5 11.5 48 Z"
          fill={liquidColor}
          fillOpacity="0.92"
        />
        <circle cx="18" cy="44" r="1.4" fill="#000000" fillOpacity="0.16" />
        <circle cx="27" cy="42" r="1.2" fill="#ffffff" fillOpacity="0.34" />
        <circle cx="31" cy="45.5" r="1.5" fill="#000000" fillOpacity="0.14" />
        <rect x="12.5" y="20" width="2.8" height="27" rx="1.4" fill="#ffffff" fillOpacity="0.8" />
        <rect x="11.5" y="24" width="25" height="12" rx="1.5" fill="#fffdf7" stroke="#b5c6d6" strokeWidth="0.8" />
        <text x="24" y="32.2" textAnchor="middle" fontSize="6.1" fontWeight="700" fill="#1e3448">
          {shortLabel}
        </text>
      </svg>
    )
  }

  const isAmber = kind === 'amber'
  const glassStroke = isAmber ? '#5b320e' : '#1e4d7b'
  const glassBg = isAmber ? '#a86022' : '#edf6fc'
  const glassOpacity = isAmber ? 0.92 : 0.84
  const stopperFill = isAmber ? '#7c471b' : '#dce7f0'

  return (
    <svg className={`v2-bottleSvg ${isAmber ? 'is-amber' : 'is-narrow'}`} viewBox="0 0 48 56" width="50" height="56" aria-hidden="true">
      <path d="M19.5 3.5 H28.5 L27.5 10 H20.5 Z" fill={stopperFill} stroke={glassStroke} strokeWidth="1.1" />
      <rect x="18" y="9.5" width="12" height="6.5" rx="1.2" fill={isAmber ? '#8f521d' : '#e6f0f8'} stroke={glassStroke} strokeWidth="1.2" />
      <path
        d="M18 16 H30 L30.8 19.5 Q37 22 37 27.5 V48 Q37 52 33 52 H15 Q11 52 11 48 V27.5 Q11 22 17.2 19.5 Z"
        fill={glassBg}
        fillOpacity={glassOpacity}
        stroke={glassStroke}
        strokeWidth="1.35"
      />
      <path
        d="M12.3 33 Q24 35 35.7 33 V48 Q35.7 50.6 33 50.6 H15 Q12.3 50.6 12.3 48 Z"
        fill={liquidColor}
        fillOpacity={isAmber ? 0.44 : 0.72}
      />
      <ellipse cx="24" cy="33" rx="11.5" ry="1.6" fill="#ffffff" fillOpacity={isAmber ? 0.22 : 0.5} />
      <rect x="13.5" y="25" width="2.6" height="22" rx="1.3" fill="#ffffff" fillOpacity={isAmber ? 0.36 : 0.84} />
      <rect x="12.5" y="27.5" width="23" height="12.5" rx="1.5" fill="#fffdf6" stroke={isAmber ? '#7c532d' : '#b5c6d6'} strokeWidth="0.8" />
      <text x="24" y="36" textAnchor="middle" fontSize="6.1" fontWeight="700" fill="#1d3247">
        {shortLabel}
      </text>
    </svg>
  )
}

function DropperIndicatorSvg({ color }: { color: string }) {
  return (
    <svg className="v2-bottleSvg is-dropper" viewBox="0 0 48 56" width="50" height="56" aria-hidden="true">
      <rect x="20.5" y="2.5" width="7" height="7" rx="3.2" fill="#d94a38" stroke="#8e2c20" strokeWidth="1" />
      <rect x="19" y="9" width="10" height="5" rx="1.2" fill="#e2ecf5" stroke="#1e4d7b" strokeWidth="1.2" />
      <path
        d="M18 14 H30 L35 24 V48 Q35 52 31 52 H17 Q13 52 13 48 V24 Z"
        fill="#eef6fc"
        fillOpacity="0.86"
        stroke="#1e4d7b"
        strokeWidth="1.35"
      />
      <path d="M14.2 33 Q24 35 33.8 33 V48 Q33.8 50.6 31 50.6 H17 Q14.2 50.6 14.2 48 Z" fill={color} fillOpacity="0.8" />
      <rect x="15.2" y="24" width="2.4" height="22" rx="1.2" fill="#ffffff" fillOpacity="0.82" />
    </svg>
  )
}

function phaseBadgeText(spec: CoreSpeciesSpec): string {
  if (spec.id === 'H2O') return '纯水'
  if (spec.phase === 's') return '固'
  if (spec.phase === 'g') return '气'
  if (spec.id.includes(':conc')) return '浓'
  const conc = defaultConcentrationOf(spec.id)
  if (spec.phase === 'org') return '有机'
  if (Number.isFinite(conc) && conc > 0) return `${trimNumber(conc, conc >= 10 ? 0 : 1)}M`
  return speciesPhaseLabel(spec.phase)
}

function startShelfDrag(
  event: ReactPointerEvent<HTMLElement>,
  payload: Omit<V2ShelfDrag, 'clientX' | 'clientY'>,
  suppressClickRef: { current: boolean },
) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  const startX = event.clientX
  const startY = event.clientY
  let dragging = false
  suppressClickRef.current = false

  const onMove = (moveEvent: PointerEvent) => {
    const dist = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY)
    if (!dragging && dist <= DRAG_THRESHOLD_PX) return
    dragging = true
    suppressClickRef.current = true
    actions.setUi({
      shelfDrag: {
        ...payload,
        clientX: moveEvent.clientX,
        clientY: moveEvent.clientY,
      },
    })
  }

  const cleanup = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
  }

  const onUp = (upEvent: PointerEvent) => {
    cleanup()
    if (!dragging) return
    const detail: V2ShelfDrag = {
      ...payload,
      clientX: upEvent.clientX,
      clientY: upEvent.clientY,
    }
    window.dispatchEvent(new CustomEvent(SHELF_DROP_EVENT, { detail }))
    actions.setUi({ shelfDrag: null })
    // Clear click suppression shortly after pointerup so keyboard/future clicks still work.
    window.setTimeout(() => {
      suppressClickRef.current = false
    }, 80)
  }

  const onCancel = () => {
    cleanup()
    if (dragging) actions.setUi({ shelfDrag: null })
    suppressClickRef.current = false
  }

  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}

function thumbVesselFor(key: string, spec: ApparatusSpec): RendererVessel {
  return {
    id: 1,
    key,
    cap: spec.cap || 100,
    vol: key === 'wash' ? spec.cap * 0.6 : 0,
    temp: 25,
    sealed: false,
    on: false,
    folded: false,
    gasMmol: {},
  }
}

function useApparatusThumbnail(key: string, spec: ApparatusSpec, enabled: boolean) {
  const [url, setUrl] = useState<string | undefined>(() =>
    enabled && typeof window !== 'undefined' ? cachedThumbnail(key) : undefined,
  )

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setUrl(undefined)
      return
    }
    const existing = cachedThumbnail(key)
    if (existing) {
      setUrl(existing)
      return
    }
    let cancelled = false
    const dispose = requestThumbnail(key, thumbVesselFor(key, spec), (nextUrl) => {
      if (!cancelled) setUrl(nextUrl)
    })
    return () => {
      cancelled = true
      dispose?.()
    }
  }, [key, spec, enabled])

  return url
}

function ApparatusCard({
  apparatusKey,
  spec,
  prefer3d,
  onAdd,
}: {
  apparatusKey: string
  spec: ApparatusSpec
  prefer3d: boolean
  onAdd: (key: string) => void
}) {
  const url = useApparatusThumbnail(apparatusKey, spec, prefer3d)
  const suppressClickRef = useRef(false)
  const badge = spec.vessel && spec.cap > 0 ? `${spec.cap} mL` : apparatusCategoryLabel(spec.category)

  return (
    <button
      type="button"
      className="v2-apparatus-card v2-nbAppCard"
      data-v2-action="add-apparatus"
      data-apparatus-key={apparatusKey}
      aria-label={`添加仪器：${spec.name}`}
      title={spec.help ? `${spec.name}：${spec.help}` : spec.name}
      onPointerDown={(event) =>
        startShelfDrag(event, { kind: 'apparatus', key: apparatusKey, label: spec.name }, suppressClickRef)
      }
      onClick={() => {
        if (suppressClickRef.current) return
        onAdd(apparatusKey)
      }}
    >
      <span className="v2-nbThumbBox" aria-hidden="true">
        {prefer3d && url ? (
          <img className="v2-nbThumbImg" src={url} alt="" draggable={false} />
        ) : (
          <ApparatusArtworkSvg apparatusKey={apparatusKey} category={spec.category} size={62} />
        )}
      </span>
      <span className="v2-apparatusName">{spec.name}</span>
      <span className="v2-apparatusMeta">{badge}</span>
    </button>
  )
}

function ReagentBottleCard({
  spec,
  onCardClick,
  onSpawnBottle,
}: {
  spec: CoreSpeciesSpec
  onCardClick: (speciesId: string) => void
  onSpawnBottle: (speciesId: string) => void
}) {
  const suppressClickRef = useRef(false)
  const kind = bottleKindOf(spec)
  const formulaSub = formatFormula(spec.formula)
  const badge = phaseBadgeText(spec)

  return (
    <div
      className="v2-nbReagentTile"
      data-species-id={spec.id}
      data-species-phase={spec.phase}
    >
      <button
        type="button"
        className="v2-reagent-card v2-nbReagentCard"
        data-v2-action="add-reagent"
        data-species-id={spec.id}
        data-species-phase={spec.phase}
        aria-label={`选择药品：${spec.name}（${spec.formula}）`}
        title={`${spec.name} · ${formulaSub} · ${speciesPhaseLabel(spec.phase)}${spec.aliases?.length ? ' · 别名：' + spec.aliases.join('、') : ''}`}
        onPointerDown={(event) =>
          startShelfDrag(event, { kind: 'reagent', key: spec.id, label: spec.name }, suppressClickRef)
        }
        onClick={() => {
          if (suppressClickRef.current) return
          onCardClick(spec.id)
        }}
      >
        <span className="v2-nbBottleWrap" aria-hidden="true">
          <ReagentBottleSvg kind={kind} color={spec.colorHex} label={spec.formula} />
          <span className={`v2-nbPhasePill is-${spec.phase}`}>{badge}</span>
        </span>
        <span className="v2-reagentName v2-nbReagentName">{spec.name}</span>
        <span className="v2-reagentFormula v2-nbReagentFormula">{formulaSub}</span>
      </button>
      <button
        type="button"
        className="v2-nbSpawnBtn"
        data-v2-action="spawn-reagent-bottle"
        data-species-id={spec.id}
        aria-label={`放置${spec.name}试剂瓶到实验台`}
        title="直接放试剂瓶到实验台"
        onClick={(event) => {
          event.stopPropagation()
          onSpawnBottle(spec.id)
        }}
      >
        放瓶
      </button>
    </div>
  )
}

function IndicatorBottleCard({
  indicator,
  onAddIndicator,
}: {
  indicator: IndicatorChoice
  onAddIndicator: (indicator: IndicatorChoice) => void
}) {
  return (
    <button
      type="button"
      className="v2-reagent-card v2-nbReagentCard is-indicator"
      data-v2-action="add-indicator-shelf"
      data-indicator-id={indicator.id}
      aria-label={`加入指示剂：${indicator.name}`}
      title={`${indicator.name}：酸性 ${indicator.acidColor} / 碱性 ${indicator.baseColor}`}
      onClick={() => onAddIndicator(indicator)}
    >
      <span className="v2-nbBottleWrap" aria-hidden="true">
        <DropperIndicatorSvg color={indicator.baseHex} />
        <span className="v2-nbPhasePill is-aq">指示剂</span>
      </span>
      <span className="v2-reagentName v2-nbReagentName">{indicator.name}</span>
      <span className="v2-reagentFormula v2-nbReagentFormula">
        {indicator.acidColor} / {indicator.baseColor}
      </span>
    </button>
  )
}

function QuickKitCard({
  kit,
  onPlace,
}: {
  kit: NbQuickKit
  onPlace: (kitId: NbQuickKitId) => void
}) {
  return (
    <button
      type="button"
      className="v2-nbKitCard"
      data-v2-action="place-quick-kit"
      data-kit-id={kit.id}
      aria-label={`放置套组：${kit.name}`}
      onClick={() => onPlace(kit.id)}
    >
      <span className="v2-nbKitArt" aria-hidden="true">
        <KitPreviewSvg kitId={kit.id} />
      </span>
      <span className="v2-nbKitBody">
        <span className="v2-nbKitTitleRow">
          <span className="v2-nbKitName">{kit.name}</span>
          <span className="v2-nbKitBadge">{kit.vesselCount} 件</span>
        </span>
        <span className="v2-nbKitItems">{kit.items}</span>
        <span className="v2-nbKitDetail">{kit.detail}</span>
        <span className="v2-nbKitCta">一键放入实验台</span>
      </span>
    </button>
  )
}

/**
 * NB-style collapsible right-side apparatus, reagent & quick-kit shelf.
 * Matches the approved NB prototype:
 * - Clean underline 3-tab bar (仪器 / 药品 / 套组)
 * - Left 66px vertical icon+label category rail with integrated `>>` collapse toggle at top
 * - High-contrast crisp SVG glassware artwork on pure white rounded cards (never invisible on light backgrounds)
 * - Click-to-place, "放瓶" quick bottle spawn, 5 quick-assembly bench kits, and >6px drag-from-shelf
 */
export function SupplyPanel() {
  const world = useV2((s) => s.world)
  const selection = useV2((s) => s.selection)
  const drawer = useV2((s) => s.drawer)
  const shelfCollapsed = useV2((s) => s.shelfCollapsed)

  const [tab, setTab] = useState<SupplyTab>('apparatus')
  const [query, setQuery] = useState('')
  const [appCat, setAppCat] = useState<NbApparatusCategoryId>('common')
  const [reagCat, setReagCat] = useState<NbReagentCategoryId>('common')
  const [kitCat, setKitCat] = useState<NbQuickKitCategory>('all')
  const [phasePill, setPhasePill] = useState<NbPhasePill>('all')
  const [prefer3d, setPrefer3d] = useState(false)
  const [addDialog, setAddDialog] = useState<{ speciesId: string; vesselId?: number } | null>(null)
  const gridRef = useRef<HTMLDivElement | null>(null)

  // Keep reference to ORGANIC_SPECIES for catalogue integrity & count display.
  const organicCount = ORGANIC_SPECIES.length

  useEffect(() => {
    gridRef.current?.scrollTo?.({ top: 0 })
  }, [tab, appCat, reagCat, kitCat, phasePill])

  const selectedId = selection.at(-1) ?? world.selectedId
  const selectedVessel = world.vessels.find((vessel) => vessel.id === selectedId)

  const apparatus = useMemo(() => filterNbApparatus(query, appCat), [query, appCat])
  const species = useMemo(() => filterNbSpecies(query, reagCat, phasePill), [query, reagCat, phasePill])
  const kits = useMemo(() => filterNbKits(query, kitCat), [query, kitCat])
  const showIndicators =
    tab === 'reagents' && reagCat === 'indicators' && !query.trim() && (phasePill === 'all' || phasePill === 'liq')

  const switchTab = (next: SupplyTab) => {
    setTab(next)
    setQuery('')
  }

  const handleAddVessel = useCallback(
    (key: string) => {
      const spec = APPARATUS_SPECS[key]
      const pos = findFreeSpot(world, key)
      const id = actions.addVessel(key, pos.x, pos.y)
      if (id !== null) {
        actions.toast(`已添加${spec?.name ?? key}`, 'success')
        if (drawer) actions.setUi({ drawer: '' })
      }
    },
    [world, drawer],
  )

  const handleSpawnBottle = useCallback(
    (speciesId: string) => {
      const id = actions.spawnReagentBottle(speciesId)
      if (id !== null) {
        const name = useV2.getState().world.vessels.find((v) => v.id === id)?.name
        actions.toast(`已在实验台放置${name ?? '试剂瓶'}`, 'success')
        if (drawer) actions.setUi({ drawer: '' })
      }
    },
    [drawer],
  )

  const handleReagentClick = useCallback(
    (speciesId: string) => {
      if (selectedVessel) {
        setAddDialog({ speciesId, vesselId: selectedVessel.id })
      } else {
        handleSpawnBottle(speciesId)
      }
    },
    [selectedVessel, handleSpawnBottle],
  )

  const handleAddIndicator = useCallback(
    (indicator: IndicatorChoice) => {
      if (!selectedVessel) {
        actions.toast(`请先选中一个容器，再滴加${indicator.name}`, 'info')
        return
      }
      const ok = actions.addIndicator(selectedVessel.id, indicator.id, 1)
      if (ok) actions.toast(`已向${selectedVessel.name}滴加${indicator.name}`, 'success')
    },
    [selectedVessel],
  )

  const handlePlaceKit = useCallback(
    (kitId: NbQuickKitId) => {
      const existing = useV2.getState().world.vessels
      const offsetSlot = existing.length > 0 ? ((existing.length % 3) - 1) * 140 : 0
      const result = placeQuickKit(
        kitId,
        {
          addVessel: actions.addVessel,
          connect: actions.connect,
          addSpecies: actions.addSpecies,
          addIndicator: actions.addIndicator,
          dispatch: actions.dispatch,
        },
        { x: offsetSlot, y: 196 },
      )
      if (result?.ok) {
        actions.toast(`已放置「${result.kit.name}」（连接 ${result.connected} 处接口）`, 'success')
        if (drawer) actions.setUi({ drawer: '' })
      }
    },
    [drawer],
  )

  const searchPlaceholder =
    tab === 'apparatus' ? '搜索仪器名称…' : tab === 'reagents' ? '中文 / 拼音 / 化学式…' : '搜索快速装配套组…'
  const searchLabel = tab === 'apparatus' ? '搜索仪器' : tab === 'reagents' ? '搜索药品' : '搜索套组'
  const activeTabId =
    tab === 'apparatus' ? 'v2-supply-tab-apparatus' : tab === 'reagents' ? 'v2-supply-tab-reagents' : 'v2-supply-tab-kits'

  return (
    <section
      className={`v2-supply v2-nbShelf ${shelfCollapsed ? 'isCollapsed' : ''}`}
      aria-label="仪器与药品栏"
    >
      <div className="v2-nbShelfInner">
        <header className="v2-panelHead v2-nbShelfHead">
          <div className="v2-nbUnderlineTabs" role="tablist" aria-label="仪器、药品与套组切换">
            <button
              type="button"
              role="tab"
              id="v2-supply-tab-apparatus"
              aria-selected={tab === 'apparatus'}
              aria-controls="v2-supply-panel"
              className={`v2-nbUnderlineTab ${tab === 'apparatus' ? 'isActive' : ''}`}
              data-v2-action="supply-tab-apparatus"
              onClick={() => switchTab('apparatus')}
            >
              <Beaker size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>仪器</span>
              <span className="v2-tabCount">{APPARATUS_TOTAL}</span>
            </button>
            <button
              type="button"
              role="tab"
              id="v2-supply-tab-reagents"
              aria-selected={tab === 'reagents'}
              aria-controls="v2-supply-panel"
              className={`v2-nbUnderlineTab ${tab === 'reagents' ? 'isActive' : ''}`}
              data-v2-action="supply-tab-reagents"
              onClick={() => switchTab('reagents')}
            >
              <TestTube2 size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>药品</span>
              <span className="v2-tabCount">{SPECIES_TOTAL}</span>
            </button>
            <button
              type="button"
              role="tab"
              id="v2-supply-tab-kits"
              aria-selected={tab === 'kits'}
              aria-controls="v2-supply-panel"
              className={`v2-nbUnderlineTab ${tab === 'kits' ? 'isActive' : ''}`}
              data-v2-action="supply-tab-kits"
              onClick={() => switchTab('kits')}
            >
              <Package size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>套组</span>
              <span className="v2-tabCount">{NB_QUICK_KITS.length}</span>
            </button>
          </div>

          <label className="v2-searchBox v2-nbSearchBox">
            <Search size={14} aria-hidden="true" />
            <input
              className="v2-supply-search"
              type="search"
              value={query}
              aria-label={searchLabel}
              placeholder={searchPlaceholder}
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

          {tab === 'reagents' && (
            <div className="v2-nbPhaseRow" role="group" aria-label="药品相态筛选">
              {NB_PHASE_PILLS.map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  className={`v2-nbPhaseBtn ${phasePill === pill.id ? 'isActive' : ''}`}
                  aria-pressed={phasePill === pill.id}
                  data-v2-action={`supply-phase-${pill.id}`}
                  onClick={() => setPhasePill(pill.id)}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}
        </header>

        <div className="v2-nbShelfBody" id="v2-supply-panel" role="tabpanel" aria-labelledby={activeTabId}>
          {/* Left 66px vertical icon+label category rail with integrated >> collapse button */}
          <nav
            className="v2-nbCatRail"
            aria-label={tab === 'apparatus' ? '仪器分类' : tab === 'reagents' ? '药品分类' : '套组分类'}
          >
            <button
              type="button"
              className="v2-nbRailCollapse"
              data-v2-action="toggle-shelf"
              aria-label="收起器材栏"
              title="收起器材栏"
              onClick={() => actions.toggleShelf()}
            >
              <ChevronsRight size={17} strokeWidth={2.1} aria-hidden="true" />
            </button>

            <div className="v2-nbRailDivider" aria-hidden="true" />

            {tab === 'apparatus'
              ? NB_APPARATUS_CATEGORIES.map((item) => {
                  const Icon = NB_APP_RAIL_ICONS[item.id] ?? Scale
                  const active = !query.trim() && appCat === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`v2-nbCatItem ${active ? 'isActive' : ''}`}
                      aria-pressed={active}
                      data-v2-action={`supply-category-${item.id}`}
                      onClick={() => {
                        setQuery('')
                        setAppCat(item.id)
                      }}
                    >
                      <Icon size={16} strokeWidth={active ? 2.15 : 1.75} aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  )
                })
              : tab === 'reagents'
                ? NB_REAGENT_CATEGORIES.map((item) => {
                    const Icon = NB_REAGENT_RAIL_ICONS[item.id] ?? Atom
                    const active = !query.trim() && reagCat === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`v2-nbCatItem ${active ? 'isActive' : ''}`}
                        aria-pressed={active}
                        data-v2-action={`supply-reagent-cat-${item.id}`}
                        onClick={() => {
                          setQuery('')
                          setReagCat(item.id)
                        }}
                      >
                        <Icon size={16} strokeWidth={active ? 2.15 : 1.75} aria-hidden="true" />
                        <span>{item.label}</span>
                      </button>
                    )
                  })
                : NB_KIT_CATEGORIES.map((item) => {
                    const Icon = NB_KIT_RAIL_ICONS[item.id] ?? LayoutGrid
                    const active = !query.trim() && kitCat === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`v2-nbCatItem ${active ? 'isActive' : ''}`}
                        aria-pressed={active}
                        data-v2-action={`supply-kit-cat-${item.id}`}
                        onClick={() => {
                          setQuery('')
                          setKitCat(item.id)
                        }}
                      >
                        <Icon size={16} strokeWidth={active ? 2.15 : 1.75} aria-hidden="true" />
                        <span>{item.label}</span>
                      </button>
                    )
                  })}
          </nav>

          {/* Right visual card grid on subtle #f5f7fa surface */}
          <div className="v2-nbGridPane" ref={gridRef}>
            {tab === 'apparatus' ? (
              <>
                <div className="v2-nbHintRow">
                  <p className="v2-nbHint" role="status">
                    {query.trim()
                      ? `匹配 ${apparatus.length} 件仪器`
                      : `共 ${apparatus.length} 件 · 点击或拖入实验台`}
                  </p>
                  <button
                    type="button"
                    className={`v2-nbThumbToggle ${prefer3d ? 'isActive' : ''}`}
                    data-v2-action="toggle-thumb-3d"
                    aria-pressed={prefer3d}
                    title={prefer3d ? '切换回高对比矢量图示' : '切换为 3D 实时缩略图'}
                    onClick={() => setPrefer3d((v) => !v)}
                  >
                    {prefer3d ? '3D' : '图示'}
                  </button>
                </div>
                {apparatus.length === 0 ? (
                  <p className="v2-empty">未找到匹配仪器，试试“烧杯”“滴定管”“启普发生器”。</p>
                ) : (
                  <div className="v2-apparatusGrid v2-nbCardGrid" aria-label="仪器列表">
                    {apparatus.map(({ key, spec }) => (
                      <ApparatusCard
                        key={key}
                        apparatusKey={key}
                        spec={spec}
                        prefer3d={prefer3d}
                        onAdd={handleAddVessel}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : tab === 'reagents' ? (
              <>
                <p className="v2-nbHint" role="status">
                  {query.trim()
                    ? `匹配 ${species.length} 种药品`
                    : reagCat === '有机物'
                      ? `有机物 ${species.length} / ${organicCount} 种`
                      : selectedVessel
                        ? `点药品加入「${selectedVessel.name}」，或点“放瓶”`
                        : '点击放置试剂瓶，或拖入实验台'}
                </p>
                {species.length === 0 && !showIndicators ? (
                  <p className="v2-empty">未找到匹配药品，支持中文、拼音、化学式或俗名。</p>
                ) : (
                  <div className="v2-reagentGrid v2-nbCardGrid" aria-label="药品列表">
                    {showIndicators &&
                      INDICATOR_CHOICES.map((indicator) => (
                        <IndicatorBottleCard
                          key={`ind-${indicator.id}`}
                          indicator={indicator}
                          onAddIndicator={handleAddIndicator}
                        />
                      ))}
                    {species.map((spec) => (
                      <ReagentBottleCard
                        key={spec.id}
                        spec={spec}
                        onCardClick={handleReagentClick}
                        onSpawnBottle={handleSpawnBottle}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="v2-nbHint" role="status">
                  {query.trim()
                    ? `匹配 ${kits.length} 套装置`
                    : `共 ${kits.length} 套常用组合 · 点击一键装配`}
                </p>
                {kits.length === 0 ? (
                  <p className="v2-empty">未找到匹配套组，试试“滴定”“加热”“过滤”。</p>
                ) : (
                  <div className="v2-nbKitList" aria-label="快速装配套组列表">
                    {kits.map((kit) => (
                      <QuickKitCard key={kit.id} kit={kit} onPlace={handlePlaceKit} />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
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
