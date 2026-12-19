import {
  APPARATUS_SPECS,
  computeConductivity,
  computeCurrent,
  computePH,
  computeVoltage,
  getApparatus,
  getSpecies,
  grossMassG,
  indicatorColorAt,
  indicatorColorName,
  ionBudget,
  INDICATORS,
  isHeatSourceKey,
  isToxicGas,
  liquidVolume,
  normalizeSpeciesId,
  organicDensityOf,
  portTemplates,
  resolveIndicatorId,
  speciesMassG,
  type ApparatusPort,
  type ApparatusSpec,
  type WorldState,
  type WorldVessel,
} from '../../core-sim'
import {
  beerLambertMix,
  computeLiquidOptical,
  indicatorColor,
  SOLUTE_OPTICAL,
  type OpticalComponent,
} from '../../renderer-3d/optical'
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
  const normalized = normalizeSpeciesId(id)
  const optical = SOLUTE_OPTICAL[normalized]
  if (optical?.color && HEX_RE.test(optical.color)) return optical.color
  const spec = getSpecies(normalized)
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

// ---------------- Indicator & Beer-Lambert optics ----------------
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
  const opticalTint = ph !== null ? indicatorColor(id, ph) : undefined
  const color = ph !== null ? (opticalTint && opticalTint !== '#dff3ff' ? opticalTint : indicatorColorAt(raw, ph)) : '#ffffff'
  return {
    id,
    raw,
    name: spec?.name ?? raw,
    ph,
    color,
    colorName: ph !== null ? indicatorColorName(raw, ph) : '—',
  }
}

const WATER_COLOR = '#d9f1fb'
const ORGANIC_COLOR = '#f3efe4'
const FINE_SOLIDS = new Set(['powder', 'floc'])

function opticalComponentsFor(v: WorldVessel, phase: 'aq' | 'org'): OpticalComponent[] {
  const state = phase === 'org' ? v.chem.organic : v.chem.aqueous
  if (!state || state.volumeMl <= 0.01) return []
  const components: OpticalComponent[] = []
  for (const [id, mmol] of Object.entries(state.species)) {
    if (id === 'H2O' || !(mmol > 1e-7)) continue
    const normalized = normalizeSpeciesId(id)
    const preset = SOLUTE_OPTICAL[normalized]
    const spec = getSpecies(normalized)
    const color = preset?.color ?? speciesColor(normalized)
    if (!color) continue
    // mmol / mL === mol / L
    const concentrationM = state.volumeMl > 0 ? mmol / state.volumeMl : 0
    const molarAbsorptivity = preset?.molarAbsorptivity ?? spec?.molarAbsorptivity ?? 1
    components.push({
      color,
      concentrationM,
      molarAbsorptivity,
      pathLengthCm: 1,
    })
  }
  return components
}

function suspendedTurbidityFor(v: WorldVessel): number {
  const fineMmol = v.chem.solids
    .filter((s) => s.mmol > 1e-6 && FINE_SOLIDS.has(s.morphology ?? 'powder'))
    .reduce((sum, s) => sum + s.mmol, 0)
  return Math.min(0.6, fineMmol > 1e-6 ? Math.min(0.25, fineMmol * 0.02) : 0)
}

function phaseOptical(v: WorldVessel, phase: 'aq' | 'org'): { color: string; opacity: number } | undefined {
  const state = phase === 'org' ? v.chem.organic : v.chem.aqueous
  if (!state || state.volumeMl <= 0.01) return undefined
  const baseColor = phase === 'aq' ? WATER_COLOR : ORGANIC_COLOR
  const components = opticalComponentsFor(v, phase)
  const ind = phase === 'aq' ? vesselIndicator(v) : null
  const indicator =
    ind && ind.ph !== null
      ? { kind: ind.id, ph: ind.ph, strength: 0.72 }
      : undefined
  const turbidity = phase === 'aq' ? suspendedTurbidityFor(v) : 0
  // Use Beer-Lambert subtractive mixing for physical solute absorbance + indicator tint + scattering turbidity.
  const mixed = components.length > 0 ? beerLambertMix(components, { background: baseColor, pathLengthCm: 1 }).color : baseColor
  const optical = computeLiquidOptical({
    components,
    baseColor,
    pathLengthCm: 1,
    baseOpacity: 0.16,
    maxOpacity: 0.88,
    turbidity,
    ...(indicator ? { indicator } : {}),
  })
  const color = components.length === 0 && !indicator && turbidity <= 0 ? mixed : optical.color
  return { color, opacity: optical.opacity }
}

function phaseColor(v: WorldVessel, phase: 'aq' | 'org'): string | undefined {
  return phaseOptical(v, phase)?.color
}

/** Liquid colour used by panels, logs and the 3D pose fallback. */
export function vesselColor(v: WorldVessel): string | undefined {
  return phaseColor(v, 'aq') ?? phaseColor(v, 'org')
}

export interface PhaseOrder {
  bottom: 'aqueous' | 'organic'
  top: 'aqueous' | 'organic'
}

/** Resolve bottom vs top ordering for two-phase liquid systems strictly by density. */
export function phaseOrderOf(v: WorldVessel): PhaseOrder | null {
  const aq = v.chem.aqueous && v.chem.aqueous.volumeMl > 0.01 ? v.chem.aqueous : undefined
  const org = v.chem.organic && v.chem.organic.volumeMl > 0.01 ? v.chem.organic : undefined
  if (!aq || !org) return null
  let orgDensity = org.density
  if (!Number.isFinite(orgDensity) || orgDensity <= 0) {
    const primaryOrg = Object.entries(org.species).sort((a, b) => b[1] - a[1])[0]?.[0]
    orgDensity = primaryOrg ? organicDensityOf(primaryOrg) : 0.9
  }
  const aqDensity = Number.isFinite(aq.density) && aq.density > 0 ? aq.density : 1.0
  return orgDensity > aqDensity
    ? { bottom: 'organic', top: 'aqueous' }
    : { bottom: 'aqueous', top: 'organic' }
}

export interface VesselLayerInfo { phase: 'aq' | 'org'; volumeMl: number; color: string; opacity: number }

/** Liquid layers ordered bottom-to-top strictly by phase density for the renderer. */
export function vesselLayers(v: WorldVessel): VesselLayerInfo[] {
  const aq = v.chem.aqueous && v.chem.aqueous.volumeMl > 0.01 ? v.chem.aqueous : undefined
  const org = v.chem.organic && v.chem.organic.volumeMl > 0.01 ? v.chem.organic : undefined
  const layers: VesselLayerInfo[] = []
  const make = (phase: 'aq' | 'org'): VesselLayerInfo => {
    const state = phase === 'org' ? org! : aq!
    const opt = phaseOptical(v, phase)
    const color = opt?.color ?? (phase === 'aq' ? WATER_COLOR : ORGANIC_COLOR)
    const opacity = opt?.opacity ?? 0.16
    return { phase, volumeMl: state.volumeMl, color, opacity }
  }
  const order = phaseOrderOf(v)
  if (order) {
    layers.push(make(order.bottom === 'organic' ? 'org' : 'aq'))
    layers.push(make(order.top === 'organic' ? 'org' : 'aq'))
  } else if (aq) {
    layers.push(make('aq'))
  } else if (org) {
    layers.push(make('org'))
  }
  return layers
}

// ---------------- Labels, live device readings & Observation Mode ----------------
const REAGENT_CONTAINER_KEYS = new Set(['bottle', 'amber', 'wide', 'dripBottle', 'wash'])

/** Build a concise label string for 3D reagent bottles and explicitly labeled vessels. */
export function formatVesselLabel(v: WorldVessel): string | undefined {
  if (v.labels?.top) return v.labels.top
  if (v.stock) {
    const normalized = normalizeSpeciesId(v.stock)
    const name = speciesName(normalized)
    const formula = speciesFormula(normalized)
    const aq = v.chem.aqueous
    const mmol = aq?.species[normalized] ?? aq?.species[v.stock] ?? 0
    const conc = aq && aq.volumeMl > 0.01 && mmol > 1e-6 && normalized !== 'H2O' ? mmol / aq.volumeMl : undefined
    const concText = conc !== undefined && conc >= 0.005 ? ` ${conc >= 10 ? conc.toFixed(0) : conc.toFixed(1)}M` : ''
    return formula && formula !== name ? `${name}\n${formula}${concText}` : `${name}${concText}`
  }
  if (REAGENT_CONTAINER_KEYS.has(v.key)) {
    const entries = vesselSpeciesEntries(v).filter((e) => e.phase !== 'water')
    const primary = entries[0]
    if (primary) {
      const concText =
        primary.concentrationM !== undefined && primary.concentrationM >= 0.005
          ? ` ${primary.concentrationM >= 10 ? primary.concentrationM.toFixed(0) : primary.concentrationM.toFixed(1)}M`
          : ''
      return primary.formula && primary.formula !== primary.name
        ? `${primary.name}\n${primary.formula}${concText}`
        : `${primary.name}${concText}`
    }
    return v.name
  }
  return undefined
}

function linkedVessels(world: Pick<WorldState, 'vessels' | 'graph'>, device: WorldVessel): WorldVessel[] {
  const byId = new Map(world.vessels.map((v) => [v.id, v]))
  const out: WorldVessel[] = []
  const seen = new Set<number>()
  const push = (v: WorldVessel | undefined) => {
    if (!v || v.id === device.id || seen.has(v.id)) return
    seen.add(v.id)
    out.push(v)
  }
  for (const edge of world.graph.edges) {
    if (edge.from.vesselId === device.id) push(byId.get(edge.to.vesselId))
    else if (edge.to.vesselId === device.id) push(byId.get(edge.from.vesselId))
  }
  for (const v of world.vessels) {
    if (v.holder === device.id) push(v)
  }
  return out
}

function vesselOnBalance(world: Pick<WorldState, 'vessels' | 'graph'>, balance: WorldVessel): WorldVessel | undefined {
  const linked = linkedVessels(world, balance).find((v) => v.key !== 'balance' && v.key !== 'beam')
  if (linked) return linked
  let best: WorldVessel | undefined
  let bestDist = Infinity
  for (const v of world.vessels) {
    if (v.id === balance.id || v.key === 'balance' || v.key === 'beam') continue
    const dx = Math.abs(v.x - balance.x)
    const dy = balance.y - v.y
    if (dx <= 58 && dy >= -16 && dy <= 130) {
      const dist = dx + Math.abs(dy)
      if (dist < bestDist) {
        bestDist = dist
        best = v
      }
    }
  }
  return best
}

function targetForMeter(world: Pick<WorldState, 'vessels' | 'graph'>, meter: WorldVessel): WorldVessel | undefined {
  const linked = linkedVessels(world, meter).find((v) => !!getApparatus(v.key)?.vessel)
  if (linked) return linked
  let best: WorldVessel | undefined
  let bestDist = 200
  for (const v of world.vessels) {
    if (v.id === meter.id || !getApparatus(v.key)?.vessel) continue
    const dist = Math.hypot(v.x - meter.x, v.y - meter.y)
    if (dist < bestDist) {
      bestDist = dist
      best = v
    }
  }
  return best
}

/** Live numeric readout rendered on electronic balances, ammeters, voltmeters, and pH meters. */
export function formatDeviceReading(v: WorldVessel, world: WorldState): string | undefined {
  if (v.key === 'balance' || v.key === 'beam') {
    const item = vesselOnBalance(world, v)
    if (!item) return '0.00 g'
    const tare = typeof v.legacy?.tareG === 'number' ? v.legacy.tareG : typeof item.legacy?.tareG === 'number' ? item.legacy.tareG : 0
    const mass = Math.max(0, grossMassG(item) - tare)
    return `${mass.toFixed(2)} g`
  }
  if (v.key === 'voltmeter') {
    const target = targetForMeter(world, v)
    const val = target ? computeVoltage(target, world) : 0
    return `${val.toFixed(2)} V`
  }
  if (v.key === 'ammeter') {
    const target = targetForMeter(world, v)
    const val = target ? computeCurrent(target, world) : 0
    return `${val.toFixed(1)} mA`
  }
  if (v.key === 'meter') {
    const target = targetForMeter(world, v)
    const ph = target && target.chem.aqueous && target.chem.aqueous.volumeMl > 0 ? computePH(target) : null
    return ph !== null && Number.isFinite(ph) ? `pH ${ph.toFixed(2)}` : 'pH --'
  }
  if (typeof v.legacy?.reading === 'string' && v.legacy.reading) {
    return v.legacy.reading
  }
  return undefined
}

export type MeasurementKind = 'temperature' | 'ph' | 'pressure' | 'conductivity' | 'voltage' | 'mass'

function hasConnectedDevice(world: Pick<WorldState, 'vessels' | 'graph'>, vessel: WorldVessel, keys: readonly string[]): boolean {
  const keySet = new Set(keys)
  const linked = linkedVessels(world, vessel)
  if (linked.some((v) => keySet.has(v.key))) return true
  for (const other of world.vessels) {
    if (other.id === vessel.id || !keySet.has(other.key)) continue
    if (Math.hypot(other.x - vessel.x, other.y - vessel.y) <= 130) return true
  }
  return false
}

/** True when a vessel property has been physically measured by a probe, meter, balance, or indicator. */
export function isMeasured(v: WorldVessel, kind: MeasurementKind, world: WorldState): boolean {
  if (kind === 'temperature') {
    if (v.probe?.kind === 'temperature' && v.probe.active) return true
    if (v.legacy?.tempMeasured === true) return true
    return hasConnectedDevice(world, v, ['thermo'])
  }
  if (kind === 'ph') {
    if (v.probe?.kind === 'ph' && v.probe.active) return true
    if (v.legacy?.phMeasured === true) return true
    if (Object.values(v.chem.indicators).some((n) => n > 0)) return true
    return hasConnectedDevice(world, v, ['meter', 'ph', 'litmus'])
  }
  if (kind === 'pressure') {
    return v.probe?.kind === 'pressure' && v.probe.active
  }
  if (kind === 'conductivity') {
    if (v.probe?.kind === 'conductivity' && v.probe.active) return true
    return hasConnectedDevice(world, v, ['ammeter', 'electro'])
  }
  if (kind === 'voltage') {
    if (v.probe?.kind === 'voltage' && v.probe.active) return true
    return hasConnectedDevice(world, v, ['voltmeter', 'electro'])
  }
  if (kind === 'mass') {
    if (typeof v.legacy?.weighedAt === 'number' || typeof v.legacy?.massG === 'number') return true
    for (const dev of world.vessels) {
      if (dev.key !== 'balance' && dev.key !== 'beam') continue
      if (vesselOnBalance(world, dev)?.id === v.id) return true
    }
    return false
  }
  return false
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
  // Spatial fallback: detect heat source placed directly underneath this vessel.
  let best: WorldVessel | undefined
  let bestDist = Infinity
  for (const other of world.vessels) {
    if (other.id === vessel.id || !isHeatSourceKey(other.key)) continue
    const dx = Math.abs(other.x - vessel.x)
    const dy = other.y - vessel.y
    if (dx <= 72 && dy > 0 && dy <= 165) {
      const dist = dx + dy * 0.5
      if (dist < bestDist) {
        bestDist = dist
        best = other
      }
    }
  }
  return best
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
  if (vessel.key === 'sep' && vessel.chem.aqueous && vessel.chem.organic) {
    const order = phaseOrderOf(vessel)
    const bottomLabel = order?.bottom === 'organic' ? '有机相' : '水相'
    const topLabel = order?.top === 'organic' ? '有机相' : '水相'
    hints.push(`两相已分层：下层${bottomLabel}，上层${topLabel}`)
  }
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
