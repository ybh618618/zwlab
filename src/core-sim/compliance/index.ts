import type { Command, ComplianceRecord, SimEvent, WorldState, WorldVessel } from '../types'
import { getApparatus } from '../catalog/apparatus'
import { isToxicGas, gasName, TOXIC_GASES } from '../solvers/gasNetwork'

export interface ComplianceInput {
  severity: ComplianceRecord['severity']
  code: string
  title: string
  detail: string
  vesselId?: number
  penalty?: number
  atMs?: number
  id?: string
}

export const DEFAULT_PENALTY: Record<ComplianceRecord['severity'], number> = { info: 1, warning: 8, danger: 20 }

export function createComplianceRecord(state: Pick<WorldState, 'compliance' | 'timeMs'>, input: ComplianceInput): ComplianceRecord {
  const severity = input.severity
  return {
    id: input.id ?? `${input.code}-${input.atMs ?? state.timeMs}-${state.compliance.length + 1}`,
    atMs: input.atMs ?? state.timeMs,
    severity,
    code: input.code,
    title: input.title,
    detail: input.detail,
    ...(input.vesselId !== undefined ? { vesselId: input.vesselId } : {}),
    penalty: input.penalty ?? DEFAULT_PENALTY[severity],
  }
}

function vesselOf(state: Pick<WorldState, 'vessels'>, id: unknown): WorldVessel | undefined {
  return typeof id === 'number' ? state.vessels.find((v) => v.id === id) : undefined
}

function actionField(action: object, key: string): unknown {
  return (action as Record<string, unknown>)[key]
}

function speciesAmount(vessel: WorldVessel, speciesId: string): number {
  return (
    (vessel.chem.aqueous?.species[speciesId] ?? 0) +
    (vessel.chem.organic?.species[speciesId] ?? 0) +
    (vessel.chem.gasMmol[speciesId] ?? 0) +
    vessel.chem.solids.filter((s) => s.speciesId === speciesId).reduce((sum, s) => sum + s.mmol, 0)
  )
}

export function aqueousContains(vessel: WorldVessel, speciesId: string): boolean {
  return speciesAmount(vessel, speciesId) > 1e-6
}

const STRONG_BASES = ['NaOH', 'KOH', 'Ba(OH)2', 'Ca(OH)2', 'LiOH', 'RbOH', 'CsOH', 'NH3·H2O']
const ACIDIC_BURET_FORBIDDEN = new Set([...STRONG_BASES, 'HF', 'Na2CO3', 'Na2SiO3', 'Na3PO4'])
const OXIDIZERS = ['KMnO4', 'K2Cr2O7', 'Na2Cr2O7', 'HNO3:conc', 'HNO3', 'H2O2', 'NaClO', 'Ca(ClO)2', 'Cl2:aq', 'Br2', 'O3:aq', 'Na2O2', 'KClO3']
const ACIDS = ['HCl', 'HCl:conc', 'H2SO4', 'H2SO4:conc', 'HNO3', 'HNO3:conc', 'HBr', 'H3PO4', 'H2CO3', 'H2SO3', 'H2S:aq', 'HClO', 'NaHSO4', 'CH3COOH', 'HCOOCH3']
const BASE_BURET_FORBIDDEN = new Set([...OXIDIZERS, ...ACIDS])

export function buretReagentError(vesselKey: string, speciesId: string): string | undefined {
  if (vesselKey === 'buret' && ACIDIC_BURET_FORBIDDEN.has(speciesId)) {
    return `酸式滴定管不能盛装${speciesId}（强碱或氢氟酸会腐蚀玻璃活塞）`
  }
  if (vesselKey === 'rubberBuret' && BASE_BURET_FORBIDDEN.has(speciesId)) {
    return `碱式滴定管不能盛装${speciesId}（强氧化剂或酸性溶液会腐蚀橡胶管）`
  }
  return undefined
}

function hasConcSulfuric(vessel: WorldVessel): boolean {
  return speciesAmount(vessel, 'H2SO4:conc') > 1e-6
}

function isWaterSource(vessel: WorldVessel): boolean {
  const aq = vessel.chem.aqueous
  if (!aq || aq.volumeMl <= 0) return false
  if (hasConcSulfuric(vessel)) return false
  const soluteAcid = Object.keys(aq.species).some((id) => (ACIDS.includes(id) || STRONG_BASES.includes(id)) && (aq.species[id] ?? 0) > 1e-6)
  if (soluteAcid) return false
  return (aq.species.H2O ?? 0) > 0 || Object.keys(aq.species).every((id) => (aq.species[id] ?? 0) <= 1e-6)
}

function edgeSubmergedInLiquid(state: WorldState, vesselId: number): boolean {
  return state.graph.edges.some((edge) => {
    if (edge.kind !== 'gas-tube') return false
    if (edge.from.vesselId !== vesselId && edge.to.vesselId !== vesselId) return false
    if (edge.submerged !== true) return false
    const otherId = edge.from.vesselId === vesselId ? edge.to.vesselId : edge.from.vesselId
    const other = state.vessels.find((v) => v.id === otherId)
    return !!other && ((other.chem.aqueous?.volumeMl ?? 0) > 0 || (other.chem.organic?.volumeMl ?? 0) > 0)
  })
}

function hasMeshOn(state: WorldState, vesselId: number): boolean {
  if (state.vessels.find((v) => v.id === vesselId)?.heat?.hasMesh) return true
  return state.graph.edges.some((edge) => {
    if (edge.kind !== 'mount') return false
    const otherId = edge.from.vesselId === vesselId ? edge.to.vesselId : edge.to.vesselId === vesselId ? edge.from.vesselId : undefined
    return otherId !== undefined && state.vessels.find((v) => v.id === otherId)?.key === 'mesh'
  })
}

export type ComplianceAction = Command | { type: string; [key: string]: unknown }

/** Diagnose one action against the current world and return graded compliance records. */
export function diagnoseAction(state: WorldState, action: ComplianceAction): ComplianceRecord[] {
  const records: ComplianceRecord[] = []
  let seq = state.compliance.length
  const push = (input: Omit<ComplianceInput, 'atMs' | 'id'>) => {
    records.push(createComplianceRecord(state, { ...input, atMs: state.timeMs, id: `${input.code}-${state.timeMs}-${++seq}` }))
  }
  const type = actionField(action, 'type')
  const vesselId = actionField(action, 'vesselId')
  const fromId = actionField(action, 'fromId')
  const toId = actionField(action, 'toId')

  if (type === 'pour') {
    const from = vesselOf(state, fromId)
    const to = vesselOf(state, toId)
    if (from && to) {
      const mode = actionField(action, 'mode')
      if (from.key === 'long' && mode !== 'transfer' && mode !== 'pour') {
        push({ severity: 'warning', code: 'long-funnel-suction', title: '长颈漏斗不能吸液', detail: '长颈漏斗只用于向反应容器中加液并形成液封，不能用于吸出液体。', vesselId: from.id })
      }
      if (isWaterSource(from) && hasConcSulfuric(to)) {
        push({
          severity: 'danger',
          code: 'water-into-conc-acid',
          title: '水倒入浓硫酸',
          detail: '稀释浓硫酸时不能把水倒入浓硫酸，应将浓硫酸沿器壁缓缓注入水中并不断搅拌，防止飞溅。',
          vesselId: to.id,
        })
      }
      if (from.key === 'buret' || from.key === 'rubberBuret') {
        for (const id of Object.keys(from.chem.aqueous?.species ?? {})) {
          const error = buretReagentError(from.key, id)
          if (error) push({ severity: 'danger', code: 'buret-reagent-mismatch', title: '滴定管试剂禁忌', detail: error, vesselId: from.id })
        }
      }
      for (const speciesId of Object.keys(to.chem.aqueous?.species ?? {})) {
        const error = buretReagentError(to.key, speciesId)
        if (error) push({ severity: 'danger', code: 'buret-reagent-mismatch', title: '滴定管试剂禁忌', detail: error, vesselId: to.id })
      }
    }
  }

  if (type === 'add-species') {
    const vessel = vesselOf(state, vesselId)
    const speciesId = actionField(action, 'speciesId')
    if (vessel && typeof speciesId === 'string') {
      const error = buretReagentError(vessel.key, speciesId)
      if (error) push({ severity: 'danger', code: 'buret-reagent-mismatch', title: '滴定管试剂禁忌', detail: error, vesselId: vessel.id })
      if (speciesId === 'H2O' && hasConcSulfuric(vessel)) {
        push({
          severity: 'danger',
          code: 'water-into-conc-acid',
          title: '向浓硫酸中加水',
          detail: '不能直接向浓硫酸中加水，应将浓硫酸沿器壁缓缓注入水中并搅拌。',
          vesselId: vessel.id,
        })
      }
    }
  }

  if (type === 'toggle-heat') {
    const vessel = vesselOf(state, vesselId)
    const active = actionField(action, 'active') === true
    if (vessel && active) {
      const spec = getApparatus(vessel.key)
      let sourceKey = vessel.heat?.sourceKey
      if (!sourceKey) {
        const mount = state.graph.edges.find((edge) => {
          if (edge.kind !== 'mount') return false
          if (edge.from.vesselId !== vessel.id && edge.to.vesselId !== vessel.id) return false
          const otherId = edge.from.vesselId === vessel.id ? edge.to.vesselId : edge.from.vesselId
          return !!state.vessels.find((v) => v.id === otherId && !!getApparatus(v.key)?.heatSource)
        })
        if (mount) {
          const otherId = mount.from.vesselId === vessel.id ? mount.to.vesselId : mount.from.vesselId
          sourceKey = state.vessels.find((v) => v.id === otherId)?.key
        }
      }
      const sourceSpec = sourceKey ? getApparatus(sourceKey) : undefined
      const openFlame = !!sourceSpec?.heatSource?.openFlame || !!spec?.heatSource?.openFlame
      const hasMesh = actionField(action, 'hasMesh') === true || hasMeshOn(state, vessel.id)
      if (spec?.needsMesh && openFlame && !hasMesh) {
        push({
          severity: 'warning',
          code: 'no-wire-gauze',
          title: '未垫陶土网直接加热',
          detail: `${vessel.name}为平底玻璃仪器，用酒精灯直接加热应垫陶土网（石棉网），否则受热不均会炸裂。`,
          vesselId: vessel.id,
        })
      }
    }
    if (vessel && !active && edgeSubmergedInLiquid(state, vessel.id) && (vessel.heat?.sourceKey || vessel.chem.temperatureC > 40)) {
      push({
        severity: 'warning',
        code: 'extinguish-before-remove-tube',
        title: '先灭灯后撤导管',
        detail: '停止加热时应先把导气管撤出液面，再熄灭热源，防止液体倒吸使热仪器炸裂。',
        vesselId: vessel.id,
      })
    }
  }

  if (type === 'place-stopper' || type === 'stopper-placement' || type === 'remove-stopper') {
    const upright = actionField(action, 'upright') === true || actionField(action, 'onTable') === true || actionField(action, 'placement') === 'upright' || actionField(action, 'orientation') === 'upright'
    if (upright) {
      push({ severity: 'warning', code: 'stopper-upright', title: '瓶塞正放', detail: '取下瓶塞应倒放在桌面上，防止瓶塞被污染后再塞回试剂瓶。', vesselId: typeof vesselId === 'number' ? vesselId : undefined })
    }
  }

  if (type === 'drip' || type === 'use-dropper' || type === 'squeeze-dropper' || type === 'dropper') {
    const touched = actionField(action, 'touchedWall') === true || actionField(action, 'touchWall') === true || actionField(action, 'touched') === true || actionField(action, 'inserted') === true || actionField(action, 'depth') === 'inside'
    if (touched) {
      push({ severity: 'warning', code: 'dropper-wall', title: '胶头滴管伸入容器或碰壁', detail: '滴加液体时胶头滴管应垂直悬空在容器口上方，不能伸入容器内，也不能接触器壁。', vesselId: typeof vesselId === 'number' ? vesselId : undefined })
    }
  }

  if (type === 'read-volume' || type === 'read-meniscus' || type === 'read') {
    const sight = actionField(action, 'sight') ?? actionField(action, 'view') ?? actionField(action, 'direction')
    if (sight === 'upward' || sight === 'up' || sight === '仰视') {
      push({ severity: 'warning', code: 'meniscus-upward', title: '仰视读数', detail: '量筒读数时视线应与凹液面最低处水平；仰视会使读数偏小、实际取液偏多。', vesselId: typeof vesselId === 'number' ? vesselId : undefined })
    }
    if (sight === 'downward' || sight === 'down' || sight === '俯视') {
      push({ severity: 'warning', code: 'meniscus-downward', title: '俯视读数', detail: '量筒读数时视线应与凹液面最低处水平；俯视会使读数偏大、实际取液偏少。', vesselId: typeof vesselId === 'number' ? vesselId : undefined })
    }
  }

  if (type === 'filter') {
    const hasFunnel = actionField(action, 'hasFunnel')
    const hasFilterPaper = actionField(action, 'hasFilterPaper')
    if (hasFunnel === false || hasFilterPaper === false) {
      push({ severity: 'danger', code: 'filter-without-assembly', title: '缺少漏斗或滤纸', detail: '过滤必须使用漏斗和已折叠润湿的滤纸，不能用空烧杯直接过滤。', vesselId: typeof fromId === 'number' ? fromId : undefined })
    }
  }

  if (type === 'distill') {
    const coolantIn = actionField(action, 'coolantIn')
    const coolantOut = actionField(action, 'coolantOut')
    const thermometer = actionField(action, 'thermometer')
    const hasCondenser = actionField(action, 'hasCondenser')
    if (hasCondenser === false || coolantIn === false || coolantOut === false || thermometer === false) {
      push({ severity: 'warning', code: 'distill-incomplete', title: '蒸馏装置不完整', detail: '蒸馏需要蒸馏烧瓶、热源、支管口温度计、冷凝管（冷却水下进上出）和接收瓶。', vesselId: typeof fromId === 'number' ? fromId : undefined })
    }
  }

  if (type === 'seal-vessel') {
    const sealed = actionField(action, 'sealed') === true
    const vessel = vesselOf(state, vesselId)
    if (sealed && vessel) {
      const heating = !!vessel.heat?.active || vessel.chem.temperatureC >= 80
      const hasGas = Object.values(vessel.chem.gasMmol).some((m) => m > 0.05)
      if (heating) {
        push({ severity: 'danger', code: 'seal-while-heating', title: '加热中密封容器', detail: `${vessel.name}正在受热或高温状态，严禁密闭以防内部气压骤升引发爆炸。`, vesselId: vessel.id })
      } else if (hasGas && !getApparatus(vessel.key)?.sealable) {
        push({ severity: 'warning', code: 'seal-unsealable', title: '敞口仪器不宜密封', detail: `${vessel.name}为敞口仪器，不支持密闭操作。`, vesselId: vessel.id })
      }
    }
  }

  if (type === 'toggle-heat') {
    const vessel = vesselOf(state, vesselId)
    const active = actionField(action, 'active') === true
    if (vessel && vessel.key === 'tube' && active) {
      const vol = (vessel.chem.aqueous?.volumeMl ?? 0) + (vessel.chem.organic?.volumeMl ?? 0)
      if (vessel.capMl > 0 && vol > vessel.capMl / 3) {
        push({ severity: 'warning', code: 'tube-liquid-over-third', title: '试管内液体超过容积的1/3', detail: '加热试管中液体时，液量不应超过试管容积的1/3，防止沸腾喷溅伤人。', vesselId: vessel.id })
      }
    }
  }

  return records
}

export interface ComplianceAssessment {
  score: number
  maxScore: number
  grade: 'A' | 'B' | 'C' | 'D'
  issues: ComplianceRecord[]
  counts: { info: number; warning: number; danger: number }
}

export function assessCompliance(records: readonly ComplianceRecord[]): ComplianceAssessment {
  const maxScore = 100
  const counts = { info: 0, warning: 0, danger: 0 }
  let penalty = 0
  for (const record of records) {
    counts[record.severity]++
    penalty += record.penalty
  }
  const score = Math.max(0, Math.min(maxScore, maxScore - penalty))
  const grade: ComplianceAssessment['grade'] = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : 'D'
  return { score, maxScore, grade, issues: [...records], counts }
}

export function exposureSourceMmol(state: Pick<WorldState, 'vessels' | 'exposure' | 'fumeHood'>): number {
  let total = 0
  for (const vessel of state.vessels) {
    if (vessel.sealed) continue
    if (state.exposure.shieldedVessels.includes(vessel.id)) continue
    // The fume hood extracts vapours, so it does not contribute to room exposure.
    if (state.fumeHood || state.exposure.fumeHood) continue
    for (const [id, amount] of Object.entries(vessel.chem.gasMmol)) {
      if (amount > 0 && TOXIC_GASES.has(id)) total += amount
    }
  }
  return total
}

/** Reversible toxic-gas exposure: open sources add, sealing/clearing/fume hood makes it decay. */
export function stepExposure(stateInput: WorldState, dtSeconds: number, events: SimEvent[] = []): WorldState {
  const state = structuredClone(stateInput)
  if (dtSeconds <= 0) return state
  state.exposure.fumeHood = state.fumeHood
  state.exposure.shieldedVessels = state.exposure.shieldedVessels.filter((id) => state.vessels.some((v) => v.id === id))
  const previous = state.exposure.concentrationPpm
  const sourceMmol = exposureSourceMmol(state)
  state.exposure.toxicMmol = sourceMmol
  let next = previous
  if (sourceMmol > 1e-6) {
    const targetPpm = Math.min(20000, sourceMmol * 80)
    const rise = 1 - Math.exp(-0.8 * dtSeconds)
    next = previous + (targetPpm - previous) * rise
  } else {
    // Decay: sealing, clearing or switching on the fume hood stops the source and clears exposure.
    next = previous * Math.exp(-1.4 * dtSeconds)
    if (next < 0.02) next = 0
  }
  state.exposure.concentrationPpm = Math.max(0, next)
  if (previous <= 1e-9 && state.exposure.concentrationPpm > 1e-9) {
    events.push({ type: 'exposure', atMs: state.timeMs, severity: 'warning', message: '空气中检出有毒气体，请立即盖塞、清除来源或打开通风橱', data: { concentrationPpm: state.exposure.concentrationPpm, sourceMmol } })
  } else if (state.exposure.concentrationPpm >= 500 && previous < 500) {
    events.push({ type: 'exposure', atMs: state.timeMs, severity: 'danger', message: `有毒气体浓度过高（${state.exposure.concentrationPpm.toFixed(0)} ppm）`, data: { concentrationPpm: state.exposure.concentrationPpm } })
  } else if (previous > 0.5 && state.exposure.concentrationPpm <= 0.02) {
    events.push({ type: 'notice', atMs: state.timeMs, severity: 'info', message: '通风或盖塞后毒气暴露已消除', data: { exposureCleared: true } })
  }
  return state
}

export function toxicGasNamesInVessel(vessel: WorldVessel): string[] {
  return Object.keys(vessel.chem.gasMmol).filter((id) => isToxicGas(id) && vessel.chem.gasMmol[id] > 0).map((id) => gasName(id))
}
