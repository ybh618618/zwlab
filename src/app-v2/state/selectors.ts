import {
  APPARATUS_SPECS,
  computeConductivity,
  computeCurrent,
  computePH,
  computeVoltage,
  getApparatus,
  getSpecies,
  indicatorColorAt,
  indicatorColorName,
  ionBudget,
  INDICATORS,
  isHeatSourceKey,
  isToxicGas,
  liquidVolume,
  mixHex,
  normalizeSpeciesId,
  portTemplates,
  resolveIndicatorId,
  speciesMassG,
  type ApparatusPort,
  type ApparatusSpec,
  type WorldState,
  type WorldVessel,
} from '../../core-sim'
import type { V2Store } from '../contracts'
import { useV2 } from './store'

export { selectedVessel, vesselById } from './store'
export { vesselBox, DEFAULT_VIEW } from './geometry'
export type { BenchView, VesselBox } from './geometry'

export type SpeciesPhase = 'aq' | 'org' | 's' | 'g' | 'water'

export interface SpeciesEntry {
  id: string
  speciesId: string
  name: string
  formula: string
  mmol: number
  phase: SpeciesPhase
  concentrationM?: number
  color?: string
  massG?: number
}

export function findVessel(world: Pick<WorldState, 'vessels'>, id: number): WorldVessel | undefined {
  return world.vessels.find((v) => v.id === id)
}

export function selectedVessels(state: Pick<V2Store, 'world' | 'selection'> = useV2.getState()): WorldVessel[] {
  const ids = state.selection.length ? state.selection : state.world.selectedId ? [state.world.selectedId] : []
  return ids.map((id) => state.world.vessels.find((v) => v.id === id)).filter((v): v is WorldVessel => !!v)
}

// ---------------- Species helpers ----------------
const NEUTRAL_HEX = new Set(['#ffffff', '#fff', '#fefefe', '#f8f8f8', '#fafafa', '#f5f5f5'])
const HEX_RE = /^#[0-9a-fA-F]{6}$/

export function speciesSpec(id: string) {
  return getSpecies(normalizeSpeciesId(id))
}

export function speciesName(id: string): string {
  const normalized = normalizeSpeciesId(id)
  if (normalized === 'H2O') return '水'
  const spec = getSpecies(normalized)
  if (spec) return spec.name
  const [base] = normalized.split(':')
  return getSpecies(base)?.name ?? normalized
}

/** Alias kept for UI code that labels species. */
export const speciesLabel = speciesName

export function speciesFormula(id: string): string {
  const normalized = normalizeSpeciesId(id)
  if (normalized === 'H2O') return 'H₂O'
  const spec = getSpecies(normalized)
  return spec?.formula ?? normalized
}

export function speciesColor(id: string): string | undefined {
  const spec = getSpecies(normalizeSpeciesId(id))
  const hex = spec?.colorHex
  if (!hex || !HEX_RE.test(hex) || NEUTRAL_HEX.has(hex.toLowerCase())) return undefined
  return hex
}

// ---------------- Vessel content ----------------
export function vesselVolume(v: Pick<WorldVessel, 'chem'>): number {
  return liquidVolume(v as WorldVessel)
}

export function gasMmolTotal(v: Pick<WorldVessel, 'chem'>): number {
  let total = 0
  for (const amount of Object.values(v.chem.gasMmol)) total += Math.max(0, amount)
  return total
}

const PHASE_ORDER: Record<SpeciesPhase, number> = { aq: 0, water: 1, org: 2, s: 3, g: 4 }

export function vesselSpeciesEntries(v: WorldVessel): SpeciesEntry[] {
  const entries: SpeciesEntry[] = []
  const aq = v.chem.aqueous
  if (aq) {
    for (const [id, mmol] of Object.entries(aq.species)) {
      if (id === 'H2O' || !(mmol > 1e-6)) continue
      const normalized = normalizeSpeciesId(id)
      entries.push({
        id: normalized,
        speciesId: normalized,
        name: speciesName(normalized),
        formula: speciesFormula(normalized),
        mmol,
        phase: 'aq',
        ...(aq.volumeMl > 0 ? { concentrationM: mmol / aq.volumeMl } : {}),
        color: speciesColor(normalized),
        massG: speciesMassG(normalized, mmol),
      })
    }
    const water = aq.volumeMl > 0 ? aq.volumeMl / 0.018 + (aq.species.H2O ?? 0) : aq.species.H2O ?? 0
    if (water > 1e-6) {
      entries.push({
        id: 'H2O',
        speciesId: 'H2O',
        name: '水',
        formula: 'H₂O',
        mmol: water,
        phase: 'water',
        ...(aq.volumeMl > 0 ? { concentrationM: water / aq.volumeMl } : {}),
        massG: speciesMassG('H2O', water),
      })
    }
  }
  const org = v.chem.organic
  if (org) {
    for (const [id, mmol] of Object.entries(org.species)) {
      if (!(mmol > 1e-6)) continue
      const normalized = normalizeSpeciesId(id)
      entries.push({
        id: normalized,
        speciesId: normalized,
        name: speciesName(normalized),
        formula: speciesFormula(normalized),
        mmol,
        phase: 'org',
        ...(org.volumeMl > 0 ? { concentrationM: mmol / org.volumeMl } : {}),
        color: speciesColor(normalized),
        massG: speciesMassG(normalized, mmol),
      })
    }
  }
  for (const solid of v.chem.solids) {
    if (!(solid.mmol > 1e-6)) continue
    const normalized = normalizeSpeciesId(solid.speciesId)
    entries.push({
      id: normalized,
      speciesId: normalized,
      name: speciesName(normalized),
      formula: speciesFormula(normalized),
      mmol: solid.mmol,
      phase: 's',
      color: speciesColor(normalized),
      massG: speciesMassG(normalized, solid.mmol),
    })
  }
  for (const [id, mmol] of Object.entries(v.chem.gasMmol)) {
    if (!(mmol > 1e-6)) continue
    const normalized = normalizeSpeciesId(id)
    entries.push({
      id: normalized,
      speciesId: normalized,
      name: speciesName(normalized),
      formula: speciesFormula(normalized),
      mmol,
      phase: 'g',
      color: speciesColor(normalized),
      massG: speciesMassG(normalized, mmol),
    })
  }
  entries.sort((a, b) => PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase] || b.mmol - a.mmol)
  return entries
}

/** Species only in the liquid phases (for compact list views). */
export function vesselLiquidEntries(v: WorldVessel): SpeciesEntry[] {
  return vesselSpeciesEntries(v).filter((e) => e.phase === 'aq' || e.phase === 'org' || e.phase === 'water')
}

// ---------------- Indicator & colour ----------------
export interface VesselIndicatorInfo {
  id: string
  raw: string
  name: string
  ph: number | null
  color: string
  colorName: string
}

export function vesselIndicator(v: WorldVessel): VesselIndicatorInfo | null {
  const entry = Object.entries(v.chem.indicators).find(([, mmol]) => mmol > 0)
  if (!entry) return null
  const [raw] = entry
  const id = resolveIndicatorId(raw)
  const spec = INDICATORS[id]
  const ph = computePH(v)
  return {
    id,
    raw,
    name: spec?.name ?? raw,
    ph,
    color: ph !== null ? indicatorColorAt(raw, ph) : '#ffffff',
    colorName: ph !== null ? indicatorColorName(raw, ph) : '—',
  }
}

interface Rgb { r: number; g: number; b: number }

function hexToRgb(hex: string): Rgb | null {
  if (!HEX_RE.test(hex)) return null
  const n = parseInt(hex.slice(1), 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

const WATER_COLOR = '#d9f1fb'
const ORGANIC_COLOR = '#f3efe4'

function phaseColor(v: WorldVessel, phase: 'aq' | 'org'): string | undefined {
  const state = phase === 'org' ? v.chem.organic : v.chem.aqueous
  if (!state || state.volumeMl <= 0.01) return undefined
  const base = phase === 'aq' ? WATER_COLOR : ORGANIC_COLOR
  let r = hexToRgb(base)!.r
  let g = hexToRgb(base)!.g
  let b = hexToRgb(base)!.b
  let totalWeight = 0.35
  for (const [id, mmol] of Object.entries(state.species)) {
    if (!(mmol > 1e-7)) continue
    const hex = speciesColor(id)
    const rgb = hex ? hexToRgb(hex) : null
    if (!rgb) continue
    const spec = getSpecies(normalizeSpeciesId(id))
    const weight = Math.min(160, mmol * Math.max(1, spec?.molarAbsorptivity ?? 1) * 0.02)
    r += rgb.r * weight
    g += rgb.g * weight
    b += rgb.b * weight
    totalWeight += weight
  }
  let out = '#' + [r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c / totalWeight))).toString(16).padStart(2, '0')).join('')
  if (phase === 'aq') {
    const indicator = vesselIndicator(v)
    if (indicator && indicator.ph !== null && indicator.color.toLowerCase() !== '#ffffff') {
      out = mixHex(out, indicator.color, 0.7)
    }
  }
  return out
}

/** Liquid colour used by panels, logs and the 3D pose fallback. */
export function vesselColor(v: WorldVessel): string | undefined {
  return phaseColor(v, 'aq') ?? phaseColor(v, 'org')
}

export interface VesselLayerInfo { phase: 'aq' | 'org'; volumeMl: number; color: string; opacity: number }

/** Liquid layers ordered bottom-to-top for the renderer. */
export function vesselLayers(v: WorldVessel): VesselLayerInfo[] {
  const aq = v.chem.aqueous && v.chem.aqueous.volumeMl > 0.01 ? v.chem.aqueous : undefined
  const org = v.chem.organic && v.chem.organic.volumeMl > 0.01 ? v.chem.organic : undefined
  const layers: VesselLayerInfo[] = []
  const make = (phase: 'aq' | 'org'): VesselLayerInfo => {
    const state = phase === 'org' ? org! : aq!
    const color = phaseColor(v, phase) ?? (phase === 'aq' ? WATER_COLOR : ORGANIC_COLOR)
    const neutral = color === WATER_COLOR || color === ORGANIC_COLOR
    return { phase, volumeMl: state.volumeMl, color, opacity: neutral ? 0.16 : 0.42 }
  }
  if (aq && org) {
    // Dense organic solvents (CCl4, CHCl3) sit below the aqueous layer.
    const organicBottom = (org.density ?? 1) > (aq.density ?? 1)
    if (organicBottom) layers.push(make('org'), make('aq'))
    else layers.push(make('aq'), make('org'))
  } else if (aq) layers.push(make('aq'))
  else if (org) layers.push(make('org'))
  return layers
}

// ---------------- Vessel state ----------------
export interface VesselStateInfo {
  sealed: boolean
  heating: boolean
  temperatureC: number
  pressureKPa: number
  volumeMl: number
  headspaceMl: number
  ph: number | null
  conductivity: number
  voltage: number
  current: number
  cracked: boolean
  stale: boolean
  isEmpty: boolean
  gasMmol: number
  color?: string
  indicator: VesselIndicatorInfo | null
}

export function vesselState(v: WorldVessel): VesselStateInfo {
  const volumeMl = liquidVolume(v)
  const hasAq = !!v.chem.aqueous && v.chem.aqueous.volumeMl > 0
  const ph = hasAq ? computePH(v) : null
  const gasMmol = gasMmolTotal(v)
  return {
    sealed: v.sealed,
    heating: !!v.heat?.active,
    temperatureC: v.chem.temperatureC,
    pressureKPa: v.chem.pressureKPa,
    volumeMl,
    headspaceMl: v.chem.headspaceMl ?? Math.max(0, v.capMl - volumeMl),
    ph,
    conductivity: hasAq ? computeConductivity(v) : 0,
    voltage: computeVoltage(v),
    current: computeCurrent(v),
    cracked: v.legacy?.cracked === true,
    stale: v.stale === true,
    isEmpty: volumeMl <= 1e-6 && v.chem.solids.every((s) => s.mmol <= 1e-6) && gasMmol <= 1e-6 && Object.values(v.chem.indicators).every((n) => n <= 1e-6),
    gasMmol,
    color: vesselColor(v),
    indicator: vesselIndicator(v),
  }
}

// ---------------- Heat source & hints ----------------
export function heatSourceFor(world: WorldState, vessel: WorldVessel): WorldVessel | undefined {
  if (vessel.heat?.sourceId !== undefined) {
    const source = world.vessels.find((v) => v.id === vessel.heat!.sourceId)
    if (source) return source
  }
  for (const edge of world.graph.edges) {
    if (edge.kind !== 'mount') continue
    if (edge.from.vesselId !== vessel.id && edge.to.vesselId !== vessel.id) continue
    const otherId = edge.from.vesselId === vessel.id ? edge.to.vesselId : edge.from.vesselId
    const other = world.vessels.find((v) => v.id === otherId)
    if (other && isHeatSourceKey(other.key)) return other
  }
  return undefined
}

const HEATABLE_KEYS = new Set(['beaker', 'tube', 'flask', 'round', 'flat', 'distill', 'evap', 'crucible', 'bath', 'combust', 'jar', 'twoNeck', 'sideTube'])

export function vesselHints(world: WorldState, vessel: WorldVessel): string[] {
  const hints: string[] = []
  const volume = liquidVolume(vessel)
  const cracked = vessel.legacy?.cracked === true
  if (cracked) hints.push('仪器已破损，请清空后移除')
  if (vessel.sealed) hints.push('已盖紧：气体无法逸出，加热时注意超压风险')
  const toxic = Object.keys(vessel.chem.gasMmol).filter((id) => isToxicGas(id) && (vessel.chem.gasMmol[id] ?? 0) > 1e-6)
  if (toxic.length && !vessel.sealed && !world.fumeHood) hints.push(`含有毒气体 ${toxic.map(speciesName).join('、')}，请开启通风橱或盖紧容器`)
  if (vessel.heat?.active) hints.push(`加热中：目标 ${Math.round(vessel.heat.targetC ?? 100)} °C，当前 ${vessel.chem.temperatureC.toFixed(1)} °C`)
  else if (vessel.chem.temperatureC >= 70) hints.push(`温度较高（${vessel.chem.temperatureC.toFixed(1)} °C），注意烫伤与暴沸`)
  if (vessel.stopcock && vessel.stopcock !== 'closed') hints.push('旋塞开启中：滴加/导流进行时请留意终点')
  if (vessel.chem.temperatureC >= 85 && (vessel.key === 'round' || vessel.key === 'distill') && vessel.legacy?.boilingChips !== true && !vessel.chem.solids.some((s) => s.speciesId === 'boilingChips')) {
    hints.push('圆底/蒸馏烧瓶加热前应加入沸石或碎瓷片，防止暴沸')
  }
  if (volume > vessel.capMl + 1e-6) hints.push('液体体积超过容器容量')
  if (vessel.heat?.active && volume <= 0.01 && vessel.chem.solids.length === 0) hints.push('空容器加热危险，请先加入样品')
  if (vessel.probe?.active) hints.push(`已接入 ${vessel.probe.kind} 传感器，模拟中会自动采样`)
  if (vessel.key === 'sep' && vessel.chem.aqueous && vessel.chem.organic) hints.push('两相已分层：可振荡萃取，再放出某一相')
  return hints
}

// ---------------- Available actions ----------------
export interface VesselActionMap {
  canHeat: boolean
  canSeal: boolean
  canClear: boolean
  canWeigh: boolean
  canTare: boolean
  canShake: boolean
  canDrain: boolean
  canFlameTest: boolean
  canSplintTest: boolean
  canIgnite: boolean
  canFillToMark: boolean
  canGrind: boolean
  canPrepareFilter: boolean
  canAddIndicator: boolean
  canSetSensor: boolean
  canFilter: boolean
  canDistill: boolean
  canPour: boolean
  canConnect: boolean
}

const FUEL_IDS = ['H2', 'CO', 'CH4', 'C2H5OH', 'S', 'C', 'Mg', 'P', 'Na', 'K', 'Fe']
const FLAME_IONS = ['Na', 'K', 'Ca', 'Cu', 'Sr', 'Ba', 'Li', 'Rb', 'Cs']

function containsAny(v: WorldVessel, ids: readonly string[]): boolean {
  const wanted = new Set(ids)
  for (const [id, mmol] of Object.entries(v.chem.aqueous?.species ?? {})) {
    if (mmol > 1e-6 && (wanted.has(id) || wanted.has(normalizeSpeciesId(id)))) return true
  }
  for (const [id, mmol] of Object.entries(v.chem.organic?.species ?? {})) {
    if (mmol > 1e-6 && (wanted.has(id) || wanted.has(normalizeSpeciesId(id)))) return true
  }
  for (const [id, mmol] of Object.entries(v.chem.gasMmol)) {
    if (mmol > 1e-6 && wanted.has(id)) return true
  }
  for (const solid of v.chem.solids) if (solid.mmol > 1e-6 && wanted.has(solid.speciesId)) return true
  return false
}

export function vesselActions(world: WorldState, vessel: WorldVessel): VesselActionMap {
  const spec = getApparatus(vessel.key)
  const cracked = vessel.legacy?.cracked === true
  const volume = liquidVolume(vessel)
  const hasSolids = vessel.chem.solids.some((s) => s.mmol > 1e-6)
  const hasAq = !!vessel.chem.aqueous && vessel.chem.aqueous.volumeMl > 0
  const hasOrg = !!vessel.chem.organic && vessel.chem.organic.volumeMl > 0
  const hasPaper = world.vessels.some((v) => v.key === 'paper')
  const hasRod = world.vessels.some((v) => v.key === 'rod')
  const hasFunnel = world.vessels.some((v) => v.key === 'funnel')
  const budget = hasAq ? ionBudget(vessel) : { ions: {} as Record<string, number> }
  return {
    canHeat: !cracked && (HEATABLE_KEYS.has(vessel.key) || isHeatSourceKey(vessel.key) || !!vessel.heat?.active),
    canSeal: !cracked && spec?.sealable !== false,
    canClear: !cracked || volume > 1e-6 || hasSolids || gasMmolTotal(vessel) > 1e-6 || Object.keys(vessel.chem.indicators).length > 0,
    canWeigh: !!spec?.vessel && spec.cap > 0,
    canTare: !!spec?.vessel && spec.cap > 0,
    canShake: vessel.key === 'sep' && hasAq && hasOrg,
    canDrain: vessel.key === 'sep' && (hasAq || hasOrg),
    canFlameTest: FLAME_IONS.some((ion) => (budget.ions[ion] ?? 0) > 1e-6),
    canSplintTest: gasMmolTotal(vessel) > 1e-6,
    canIgnite: containsAny(vessel, FUEL_IDS),
    canFillToMark: vessel.key === 'vol' && !cracked,
    canGrind: vessel.key === 'mortar' && hasSolids,
    canPrepareFilter: vessel.key === 'funnel' && hasPaper && hasRod,
    canAddIndicator: hasAq && !cracked,
    canSetSensor: !!spec?.vessel && !cracked,
    canFilter: !cracked && hasFunnel && hasPaper && hasRod && (volume > 0.01 || hasSolids),
    canDistill: !cracked && (vessel.key === 'distill' || vessel.key === 'round' || vessel.key === 'flask' || vessel.key === 'flat') && volume > 0.01,
    canPour: !cracked && volume > 0.01,
    canConnect: (world.graph.ports[vessel.id]?.length ?? portTemplates(vessel.key).length) > 0,
  }
}

// ---------------- Apparatus & ports ----------------
export function apparatusSpec(key: string): ApparatusSpec | undefined {
  return getApparatus(key)
}

export function apparatusList(): ApparatusSpec[] {
  return Object.values(APPARATUS_SPECS)
}

export function apparatusByCategory(): Record<string, ApparatusSpec[]> {
  const out: Record<string, ApparatusSpec[]> = {}
  for (const spec of apparatusList()) (out[spec.category] ??= []).push(spec)
  return out
}

export function portList(world: Pick<WorldState, 'vessels' | 'graph'>, vesselId: number): ApparatusPort[] {
  const fromGraph = world.graph.ports[vesselId]
  if (fromGraph?.length) return fromGraph
  const vessel = world.vessels.find((v) => v.id === vesselId)
  return vessel ? portTemplates(vessel.key) : []
}

// ---------------- Formatting ----------------
function trimNumber(value: number, digits: number): string {
  const text = value.toFixed(digits)
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text
}

/** Compact amount (mmol-like value) without unit, e.g. 2.5 -> '2.5', 0.0123 -> '0.012'. */
export function formatAmount(n: number): string {
  if (!Number.isFinite(n)) return '0'
  const abs = Math.abs(n)
  if (abs === 0) return '0'
  if (abs >= 1000) return trimNumber(n, 0)
  if (abs >= 100) return trimNumber(n, 1)
  if (abs >= 1) return trimNumber(n, 2)
  if (abs >= 0.001) return trimNumber(n, 3)
  return n.toExponential(1)
}

export function formatMmol(n: number): string {
  return `${formatAmount(n)} mmol`
}

export function formatVolume(ml: number): string {
  if (!Number.isFinite(ml)) return '0 mL'
  if (ml >= 1000) return `${trimNumber(ml / 1000, 2)} L`
  return `${formatAmount(ml)} mL`
}

export function formatTemperature(c: number): string {
  return `${Number.isFinite(c) ? c.toFixed(1) : '—'} °C`
}

export function formatPH(ph: number | null): string {
  return ph === null || !Number.isFinite(ph) ? '—' : ph.toFixed(2)
}
