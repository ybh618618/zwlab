import type { Command, Phase, SimEvent, WorldState, WorldVessel } from '../types'
import { computePH } from '../sensors/index'
import { getApparatus } from '../catalog/apparatus'
import { validateConnection } from '../graph/index'

export type Selector = string | string[] | { key?: string | string[]; minMmol?: number }

export type Rule =
  | { type: 'hasSpecies'; species: string | string[]; phase?: Phase | 'any'; minMmol?: number; vesselKey?: string; percent?: number }
  | { type: 'phaseObserved'; phase: Phase; species?: string | string[] }
  | { type: 'gasDelivery'; species?: string | string[]; to?: Selector; from?: Selector; minMmol?: number }
  | { type: 'temperatureAtLeast'; celsius: number; vesselKey?: string; species?: string | string[] }
  | { type: 'bound'; vesselKey?: string; species?: string | string[]; requireStand?: boolean; supportKey?: string }
  | { type: 'phInRange'; min: number; max: number; vesselKey?: string }
  | { type: 'indicatorPresent'; indicator: string; vesselKey?: string }
  | { type: 'logContains'; text: string }
  | { type: 'all'; rules: Rule[] }
  | { type: 'any'; rules: Rule[] }
  | { type: 'not'; rule: Rule }

export interface TaskDefinition {
  id?: string
  name?: string
  title?: string
  goal?: string
  semantic?: Rule | Rule[]
  rules?: Rule | Rule[]
  check?: (state: WorldState, history?: TaskHistory) => boolean
}

export type TaskHistory =
  | readonly SimEvent[]
  | {
      events?: readonly SimEvent[]
      logs?: ReadonlyArray<{ text: string }>
      states?: readonly WorldState[]
      commands?: ReadonlyArray<Command | { type: string; [key: string]: unknown }>
    }

interface NormalizedHistory {
  events: readonly SimEvent[]
  logs: ReadonlyArray<{ text: string }>
  states: readonly WorldState[]
}

function normalizeHistory(history?: TaskHistory): NormalizedHistory {
  if (!history) return { events: [], logs: [], states: [] }
  if (Array.isArray(history)) {
    const list = history as readonly (SimEvent | WorldState | { text?: string })[]
    const events: SimEvent[] = []
    const states: WorldState[] = []
    const logs: Array<{ text: string }> = []
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      if ((item as SimEvent).type && typeof (item as SimEvent).type === 'string' && 'atMs' in item) events.push(item as SimEvent)
      else if ((item as WorldState).schemaVersion === 2) states.push(item as WorldState)
      else if (typeof (item as { text?: unknown }).text === 'string') logs.push({ text: (item as { text: string }).text })
    }
    return { events, logs, states }
  }
  const h = history as { events?: readonly SimEvent[]; logs?: ReadonlyArray<{ text: string }>; states?: readonly WorldState[] }
  return { events: h.events ?? [], logs: h.logs ?? [], states: h.states ?? [] }
}

export const semantic = {
  hasSpecies(species: string | string[], opts: { phase?: Phase | 'any'; minMmol?: number; vesselKey?: string } = {}): Rule {
    return { type: 'hasSpecies', species, ...opts }
  },
  phaseObserved(phase: Phase, species?: string | string[]): Rule {
    return { type: 'phaseObserved', phase, ...(species !== undefined ? { species } : {}) }
  },
  gasDelivery(species?: string | string[], opts: { to?: Selector; from?: Selector; minMmol?: number } = {}): Rule {
    return { type: 'gasDelivery', ...(species !== undefined ? { species } : {}), ...opts }
  },
  temperatureAtLeast(celsius: number, opts: { vesselKey?: string; species?: string | string[] } = {}): Rule {
    return { type: 'temperatureAtLeast', celsius, ...opts }
  },
  bound(opts: { vesselKey?: string; species?: string | string[]; requireStand?: boolean; supportKey?: string } = {}): Rule {
    return { type: 'bound', ...opts }
  },
  phInRange(min: number, max: number, opts: { vesselKey?: string } = {}): Rule {
    return { type: 'phInRange', min, max, ...opts }
  },
  indicatorPresent(indicator: string, opts: { vesselKey?: string } = {}): Rule {
    return { type: 'indicatorPresent', indicator, ...opts }
  },
  logContains(text: string): Rule {
    return { type: 'logContains', text }
  },
  all(...rules: Rule[]): Rule {
    return { type: 'all', rules }
  },
  any(...rules: Rule[]): Rule {
    return { type: 'any', rules }
  },
  not(rule: Rule): Rule {
    return { type: 'not', rule }
  },
}

const speciesList = (species: string | string[]): string[] => (Array.isArray(species) ? species : [species])

function vesselMatchesKey(vessel: WorldVessel, key?: string | string[]): boolean {
  if (!key) return true
  return Array.isArray(key) ? key.includes(vessel.key) : vessel.key === key
}

/** Amount of a species in a vessel in the requested phase (mmol). */
export function speciesAmountInPhase(vessel: WorldVessel, speciesId: string, phase?: Phase | 'any'): number {
  let total = 0
  if (!phase || phase === 'any' || phase === 'aq') total += vessel.chem.aqueous?.species[speciesId] ?? 0
  if (!phase || phase === 'any' || phase === 'org') total += vessel.chem.organic?.species[speciesId] ?? 0
  if (!phase || phase === 'any' || phase === 'g') total += vessel.chem.gasMmol[speciesId] ?? 0
  if (!phase || phase === 'any' || phase === 's') total += vessel.chem.solids.filter((s) => s.speciesId === speciesId).reduce((sum, s) => sum + s.mmol, 0)
  if (!phase || phase === 'any' || phase === 'l') {
    if (speciesId === 'H2O' && (phase === 'l' || phase === 'any')) total += (vessel.chem.aqueous?.volumeMl ?? 0) / 0.018
  }
  return total
}

export function vesselContainsSpecies(vessel: WorldVessel, speciesId: string): boolean {
  return speciesAmountInPhase(vessel, speciesId, 'any') > 1e-7
}

function vesselHasAnyRuleSpecies(vessel: WorldVessel, species?: string | string[]): boolean {
  if (!species) return true
  return speciesList(species).some((id) => vesselContainsSpecies(vessel, id))
}

function speciesRuleMatches(vessel: WorldVessel, species: string | string[], phase: Phase | 'any' = 'any', minMmol = 1e-6): boolean {
  return speciesList(species).some((id) => speciesAmountInPhase(vessel, id, phase) >= minMmol)
}

function vesselMountedTo(state: WorldState, vessel: WorldVessel, supportKey?: string, requireStand?: boolean): boolean {
  const visited = new Set<number>()
  let current: WorldVessel | undefined = vessel
  for (let depth = 0; depth < 12 && current; depth++) {
    if (visited.has(current.id)) break
    visited.add(current.id)
    const edges = state.graph.edges.filter((edge) => edge.kind === 'mount' && (edge.from.vesselId === current!.id || edge.to.vesselId === current!.id))
    let next: WorldVessel | undefined
    for (const edge of edges) {
      const otherId = edge.from.vesselId === current.id ? edge.to.vesselId : edge.from.vesselId
      const other = state.vessels.find((v) => v.id === otherId)
      if (!other) continue
      const spec = getApparatus(other.key)
      if (!spec || !(spec.supports || spec.role === 'clamp')) continue
      if (supportKey && other.key === supportKey) return true
      if (requireStand && other.key === 'stand') return true
      if (!supportKey && !requireStand) return true
      if (supportKey === 'stand' && other.key === 'stand') return true
      if (!next) next = other
    }
    if (!next && current.holder !== undefined) next = state.vessels.find((v) => v.id === current!.holder)
    current = next
  }
  return false
}

function selectorMatchesVessel(vessel: WorldVessel, selector?: Selector): boolean {
  if (!selector) return true
  if (typeof selector === 'string') return vessel.key === selector
  if (Array.isArray(selector)) return selector.includes(vessel.key)
  return !selector.key || (Array.isArray(selector.key) ? selector.key.includes(vessel.key) : vessel.key === selector.key)
}

function logTexts(state: WorldState, history: NormalizedHistory): string[] {
  const texts: string[] = []
  const legacyLogs = state.metadata?.legacyLogs
  if (Array.isArray(legacyLogs)) for (const entry of legacyLogs) if (entry && typeof entry === 'object' && typeof (entry as { text?: unknown }).text === 'string') texts.push((entry as { text: string }).text)
  for (const log of history.logs) texts.push(log.text)
  for (const event of history.events) if (event.message) texts.push(event.message)
  for (const past of history.states) {
    const prev = past.metadata?.legacyLogs
    if (Array.isArray(prev)) for (const entry of prev) if (entry && typeof entry === 'object' && typeof (entry as { text?: unknown }).text === 'string') texts.push((entry as { text: string }).text)
  }
  return texts
}

export function evaluateRule(rule: Rule, state: WorldState, historyInput?: TaskHistory): boolean {
  const history = normalizeHistory(historyInput)
  switch (rule.type) {
    case 'all': return rule.rules.every((child) => evaluateRule(child, state, historyInput))
    case 'any': return rule.rules.some((child) => evaluateRule(child, state, historyInput))
    case 'not': return !evaluateRule(rule.rule, state, historyInput)
    case 'hasSpecies': {
      const min = rule.minMmol ?? 1e-6
      return state.vessels.some((vessel) => {
        if (!vesselMatchesKey(vessel, rule.vesselKey)) return false
        const phase = rule.phase ?? 'any'
        if (speciesRuleMatches(vessel, rule.species, phase, min)) return true
        // H2O in liquid phase handled as volume in speciesRuleMatches.
        return false
      })
    }
    case 'phaseObserved': {
      const current = state.vessels.some((vessel) => {
        if (!rule.species) {
          if (rule.phase === 'g') return Object.values(vessel.chem.gasMmol).some((n) => n > 1e-6)
          if (rule.phase === 's') return vessel.chem.solids.some((s) => s.mmol > 1e-6)
          if (rule.phase === 'aq') return (vessel.chem.aqueous?.volumeMl ?? 0) > 1e-6 || Object.keys(vessel.chem.aqueous?.species ?? {}).length > 0
          if (rule.phase === 'org') return (vessel.chem.organic?.volumeMl ?? 0) > 1e-6 || Object.keys(vessel.chem.organic?.species ?? {}).length > 0
          return (vessel.chem.aqueous?.volumeMl ?? 0) > 1e-6
        }
        return speciesRuleMatches(vessel, rule.species, rule.phase, 1e-6)
      })
      if (current) return true
      const eventTypes: SimEvent['type'][] = rule.phase === 's' ? ['precipitation'] : rule.phase === 'g' ? ['gas-evolve', 'gas-flow'] : rule.phase === 'org' ? ['phase-split', 'extraction'] : ['reaction-progress', 'phase-boil', 'flow', 'dissolution']
      return history.events.some((event) => eventTypes.includes(event.type))
    }
    case 'gasDelivery': {
      const min = rule.minMmol ?? 1e-6
      const targetVessels = state.vessels.filter((v) => selectorMatchesVessel(v, rule.to))
      const delivered = targetVessels.some((vessel) => {
        if (!rule.species) return Object.values(vessel.chem.gasMmol).some((n) => n > min)
        return speciesList(rule.species).some((id) => vesselContainsSpecies(vessel, id) && speciesAmountInPhase(vessel, id, 'any') >= min)
      })
      if (delivered) return true
      return history.events.some((event) => {
        if (event.type !== 'gas-flow' && event.type !== 'flow') return false
        if (rule.to) {
          const target = state.vessels.find((v) => v.id === event.targetVesselId) ?? state.vessels.find((v) => v.id === event.vesselId)
          if (!target || !selectorMatchesVessel(target, rule.to)) return false
        }
        if (rule.from) {
          const source = state.vessels.find((v) => v.id === event.vesselId)
          if (!source || !selectorMatchesVessel(source, rule.from)) return false
        }
        if (!rule.species) return (event.amountMmol ?? 0) > 0 || event.type === 'gas-flow'
        const data = event.data ?? {}
        const eventSpecies = (data.species ?? data.gasId ?? data.speciesId) as string | undefined
        if (eventSpecies && speciesList(rule.species).includes(eventSpecies)) return (event.amountMmol ?? 1) >= min
        // If the event doesn't tag a species, match against the current/past content of the target vessel.
        const targetId = event.targetVesselId
        const pastTarget = targetId !== undefined ? history.states.map((s) => s.vessels.find((v) => v.id === targetId)).find(Boolean) : undefined
        return (targetVessels.some((v) => speciesList(rule.species!).some((id) => vesselContainsSpecies(v, id))) || (pastTarget ? speciesList(rule.species).some((id) => vesselContainsSpecies(pastTarget, id)) : false))
      })
    }
    case 'temperatureAtLeast': {
      const matches = (vessel: WorldVessel) =>
        vesselMatchesKey(vessel, rule.vesselKey) &&
        vessel.chem.temperatureC >= rule.celsius &&
        (!rule.species || vesselHasAnyRuleSpecies(vessel, rule.species))
      if (state.vessels.some(matches)) return true
      if (history.states.some((past) => past.vessels.some(matches))) return true
      return history.events.some((event) => event.type === 'temperature-change' && typeof (event.data?.temperatureC as number | undefined) === 'number' && (event.data!.temperatureC as number) >= rule.celsius)
    }
    case 'bound': {
      return state.vessels.some((vessel) => {
        if (!vesselMatchesKey(vessel, rule.vesselKey)) return false
        if (rule.species && !vesselHasAnyRuleSpecies(vessel, rule.species)) return false
        return vesselMountedTo(state, vessel, rule.supportKey, rule.requireStand)
      })
    }
    case 'phInRange': {
      const matches = (vessel: WorldVessel) => {
        if (!vesselMatchesKey(vessel, rule.vesselKey)) return false
        const ph = computePH(vessel)
        return ph !== null && ph >= rule.min && ph <= rule.max
      }
      if (state.vessels.some(matches)) return true
      return history.states.some((past) => past.vessels.some(matches)) || history.events.some((event) => typeof event.data?.ph === 'number' && (event.data!.ph as number) >= rule.min && (event.data!.ph as number) <= rule.max)
    }
    case 'indicatorPresent': {
      return state.vessels.some((vessel) => vesselMatchesKey(vessel, rule.vesselKey) && (vessel.chem.indicators[rule.indicator] ?? 0) > 0)
    }
    case 'logContains': {
      return logTexts(state, history).some((text) => text.includes(rule.text))
    }
    default:
      return false
  }
}

export function checkSemantic(rule: Rule | Rule[], state: WorldState, history?: TaskHistory): boolean {
  const rules = Array.isArray(rule) ? rule : [rule]
  return rules.every((item) => evaluateRule(item, state, history))
}

export interface TaskEvaluation { passed: boolean; results: Array<{ rule?: Rule; passed: boolean }> }

export function evaluateTaskDetailed(task: TaskDefinition | Rule | Rule[] | ((state: WorldState, history?: TaskHistory) => boolean), state: WorldState, history?: TaskHistory): TaskEvaluation {
  if (typeof task === 'function') return { passed: task(state, history), results: [] }
  if (Array.isArray(task)) {
    const results = task.map((rule) => ({ rule, passed: evaluateRule(rule, state, history) }))
    return { passed: results.every((r) => r.passed), results }
  }
  const definition = task as TaskDefinition & Rule
  if (typeof definition.type === 'string' && 'rules' in definition || (definition.type !== undefined && !('semantic' in definition || 'rules' in definition || 'check' in definition))) {
    const rule = definition as Rule
    return { passed: evaluateRule(rule, state, history), results: [{ rule, passed: evaluateRule(rule, state, history) }] }
  }
  if (typeof definition.check === 'function' && definition.check(state, history)) return { passed: true, results: [] }
  const raw = definition.semantic ?? definition.rules
  if (!raw) return { passed: false, results: [] }
  const rules = Array.isArray(raw) ? raw : [raw]
  const results = rules.map((rule) => ({ rule, passed: evaluateRule(rule, state, history) }))
  return { passed: results.every((r) => r.passed), results }
}

export function evaluateTask(task: TaskDefinition | Rule | Rule[] | ((state: WorldState, history?: TaskHistory) => boolean), state: WorldState, history?: TaskHistory): boolean {
  return evaluateTaskDetailed(task, state, history).passed
}

// Compatibility guards exported for type-safe action handling.
export function isSemanticRule(value: unknown): value is Rule {
  return !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string'
}

export function validateConnectionAsTask(state: WorldState, edge: Parameters<typeof validateConnection>[1]): boolean {
  return validateConnection(state, edge).ok
}

/** Practical experiments as vessel-id-free semantic rules (drop-in replacement for legacy practicals). */
export const practicalSemanticTasks: Array<TaskDefinition & { legacyIndex: number }> = [
  { legacyIndex: 0, id: 'practical-titration', name: '酸碱滴定与 pH 曲线', semantic: { type: 'any', rules: [{ type: 'phInRange', min: 6.8, max: 7.2, vesselKey: 'flask' }, { type: 'phInRange', min: 6.8, max: 7.2 }] } },
  { legacyIndex: 1, id: 'practical-salt-purification', name: '粗盐提纯 · 过滤与蒸发', semantic: semantic.all(semantic.hasSpecies('SiO2', { phase: 's' }), semantic.hasSpecies('NaCl', { phase: 's', vesselKey: 'evap' })) },
  { legacyIndex: 2, id: 'practical-carbon-dioxide', name: '二氧化碳的制取和检验', semantic: semantic.any(semantic.gasDelivery('CO2'), semantic.hasSpecies('CaCO3', { phase: 's' })) },
  { legacyIndex: 3, id: 'practical-oxygen', name: '氧气的收集', semantic: semantic.hasSpecies('O2', { phase: 'g', vesselKey: 'jar', minMmol: 0.01 }) },
  { legacyIndex: 4, id: 'practical-dilution', name: '溶液的稀释与定容', semantic: semantic.hasSpecies('CuSO4', { phase: 'aq', vesselKey: 'vol', minMmol: 10 }) },
  { legacyIndex: 5, id: 'practical-distillation', name: '蒸馏法制取纯水', semantic: semantic.all(semantic.hasSpecies('H2O', { phase: 'l', vesselKey: 'flask', minMmol: 1 }), semantic.not(semantic.hasSpecies('NaCl', { vesselKey: 'flask' }))) },
  { legacyIndex: 6, id: 'practical-precipitate-heating', name: '沉淀的生成与转化', semantic: semantic.hasSpecies('CuO', { phase: 's' }) },
  { legacyIndex: 7, id: 'practical-flame-test', name: '用焰色反应鉴别盐溶液', semantic: semantic.all(semantic.logContains('焰色'), semantic.logContains('黄色'), semantic.logContains('紫色'), semantic.logContains('绿色')) },
  { legacyIndex: 8, id: 'practical-displacement-filter', name: '过滤分离置换出的金属', semantic: semantic.all(semantic.hasSpecies('Cu', { phase: 's' }), semantic.hasSpecies('ZnSO4', { phase: 'aq' })) },
  { legacyIndex: 9, id: 'practical-indicators', name: '比较两种溶液的酸碱性', semantic: semantic.all(semantic.indicatorPresent('litmus'), semantic.phInRange(0, 6.99), semantic.phInRange(7.01, 14)) },
  { legacyIndex: 10, id: 'practical-pour', name: '蒸馏水定量倾倒', semantic: semantic.any(semantic.hasSpecies('H2O', { phase: 'aq', vesselKey: 'beaker', minMmol: 1 }), semantic.hasSpecies('H2O', { phase: 'l', vesselKey: 'beaker', minMmol: 1 })) },
  { legacyIndex: 11, id: 'practical-dropper', name: '胶头滴管吸液与滴加', semantic: semantic.hasSpecies('CuSO4', { phase: 'aq', vesselKey: 'beaker' }) },
  { legacyIndex: 12, id: 'practical-filtration', name: '滤纸折叠与漏斗过滤', semantic: semantic.all(semantic.hasSpecies('NaCl', { phase: 'aq' }), semantic.hasSpecies('SiO2', { phase: 's', vesselKey: 'paper' })) },
]

export function evaluatePracticalSemantic(index: number, state: WorldState, history?: TaskHistory): boolean {
  const task = practicalSemanticTasks.find((item) => item.legacyIndex === index)
  return task ? evaluateTask(task, state, history) : false
}
