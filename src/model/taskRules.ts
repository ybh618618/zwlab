import { pH, solids, type Vessel } from './engine'
import { chemicals as db, rules } from './chemistry'
import type { Lab } from './store'

export type Check<State> = (state: State) => boolean
export type Acceptance<State> = { check: Check<State>; semantic?: SemanticRule<State> }
export type StepDefinition<Action, State> = Acceptance<State> & {
  title: string
  hint: string
  action: Action
}

export function checkPassed<State>(rule: Acceptance<State>, state: State): boolean {
  if (rule.semantic) return evaluateSemantic(rule.semantic, state)
  return rule.check(state)
}

/** Notify after each accepted step, before testing the next one. */
export function advanceSteps<State>(
  steps: readonly Acceptance<State>[],
  cursor: number,
  state: State,
  completed: (index: number) => void,
) {
  while (steps[cursor] && checkPassed(steps[cursor], state)) completed(cursor++)
}

const vessel =
  (id: number, predicate: (v: Vessel) => boolean): Check<Lab> =>
  (lab) => {
    const item = lab.items.find((v) => v.id === id)
    return item !== undefined && predicate(item)
  }
const near = (value: number | undefined, target: number, tolerance: number) =>
  value !== undefined && (tolerance === 0 ? value === target : Math.abs(value - target) < tolerance)
export const checks = {
  all:
    (...rules: Check<Lab>[]): Check<Lab> =>
    (lab) =>
      rules.every((rule) => rule(lab)),
  vessel,
  has: (id: number, chemical: string) => vessel(id, (v) => !!v.mix[chemical]),
  lacks: (id: number, chemical: string) => vessel(id, (v) => !v.mix[chemical]),
  noSolids: (id: number) => vessel(id, (v) => solids(v).length === 0),
  reads: (id: number, text: string) => vessel(id, (v) => v.reading?.includes(text) ?? false),
  field: <Key extends keyof Vessel>(id: number, key: Key, value: Vessel[Key]) =>
    vessel(id, (v) => v[key] === value),
  volume: (id: number, expected: number, tolerance = 0) =>
    vessel(id, (v) => near(v.vol, expected, tolerance)),
  amount: (id: number, chemical: string, expected: number, tolerance = 0) =>
    vessel(id, (v) => near(v.mix[chemical], expected, tolerance)),
  ph: (id: number, compare: (value: number) => boolean) =>
    vessel(id, (v) => {
      const value = pH(v)
      return value !== null && compare(value)
    }),
  log:
    (match: (text: string) => boolean): Check<Lab> =>
    (lab) =>
      lab.logs.some((entry) => match(entry.text)),
  titration:
    (target: number, tolerance: number, route?: { from: number; to: number }): Check<Lab> =>
    ({ curve }) =>
      !!curve &&
      (!route || (curve.from === route.from && curve.to === route.to)) &&
      curve.points.some(([added, ph]) => added > 0 && near(ph, target, tolerance)),
}

/* ------------------------------------------------------------------------------------------------
 * Semantic acceptance DSL — vessel-id independent predicates.
 * Every predicate that accepts a selector matches ANY vessel of that kind/role/capability, so the
 * same task definition works when ids are allocated differently (newer save format, duplicated
 * benches or re-imported experiments).
 * ---------------------------------------------------------------------------------------------- */

export type VesselSelector =
  | string
  | ((v: Vessel) => boolean)
  | {
      key?: string | string[]
      role?: string
      cap?: boolean
      named?: string
      has?: string
    }

export type SemanticRule<State = Lab> = {
  label?: string
  test: (state: State) => boolean
}

const makeRule = <State = Lab>(test: (state: State) => boolean, label?: string): SemanticRule<State> => ({
  test,
  label,
})

export function selectVessels(lab: Pick<Lab, 'items'>, selector?: VesselSelector): Vessel[] {
  if (selector === undefined) return lab.items.filter((v) => v.cap > 0 || v.key === 'gasBag')
  if (typeof selector === 'string') return lab.items.filter((v) => v.key === selector)
  if (typeof selector === 'function') return lab.items.filter(selector)
  return lab.items.filter((v) => {
    if (selector.key)
      return Array.isArray(selector.key) ? selector.key.includes(v.key) : v.key === selector.key
    if (selector.role) {
      const role = v.key && (v as any).role
      void role
      return v.key === selector.role
    }
    if (selector.cap !== undefined) return selector.cap ? v.cap > 0 : v.cap === 0
    if (selector.named) return v.name.includes(selector.named)
    if (selector.has) return v.vol > 0 || Object.keys(v.mix).length > 0
    return true
  })
}

const matcher = (sel?: VesselSelector) => (lab: Lab) => selectVessels(lab, sel)
const any = (lab: Lab, sel: VesselSelector | undefined, predicate: (v: Vessel) => boolean) =>
  matcher(sel)(lab).some(predicate)
const every = (lab: Lab, sel: VesselSelector | undefined, predicate: (v: Vessel) => boolean) => {
  const list = matcher(sel)(lab)
  return list.length > 0 && list.every(predicate)
}

type SpeciesOptions = { key?: VesselSelector; phase?: string; anywhere?: boolean }

export const semantic = {
  rule: makeRule,
  hasSpecies: (species: string, opts: SpeciesOptions = {}) =>
    makeRule((lab) => {
      const target = species === 'H2O' ? (v: Vessel) => v.vol > 0 : (v: Vessel) => (v.mix[species] || 0) > 1e-7
      if (opts.anywhere) return lab.items.some(target)
      if (opts.phase) return lab.items.some((v) => db[species]?.phase === opts.phase && target(v))
      return any(lab, opts.key, target)
    }, `存在 ${species}`),
  lacksSpecies: (species: string, opts: SpeciesOptions = {}) =>
    makeRule((lab) => {
      const target = (v: Vessel) => (v.mix[species] || 0) > 1e-7
      const list = opts.key !== undefined ? selectVessels(lab, opts.key) : lab.items
      return !list.some(target)
    }, `不含 ${species}`),
  noSolids: (key?: VesselSelector) =>
    makeRule((lab) => any(lab, key, (v) => v.cap > 0 && solids(v).length === 0), '无固体'),
  anyVessel: (selector: VesselSelector | undefined, predicate: (v: Vessel) => boolean) =>
    makeRule((lab) => any(lab, selector, predicate)),
  allVessels: (selector: VesselSelector | undefined, predicate: (v: Vessel) => boolean) =>
    makeRule((lab) => every(lab, selector, predicate)),
  volumeAtLeast: (volume: number, opts: { key?: VesselSelector; tolerance?: number } = {}) =>
    makeRule((lab) => any(lab, opts.key, (v) => v.vol >= volume - (opts.tolerance ?? 1e-6)), `体积 ≥ ${volume}`),
  volumeNear: (volume: number, opts: { key?: VesselSelector; tolerance?: number } = {}) =>
    makeRule(
      (lab) => any(lab, opts.key, (v) => near(v.vol, volume, opts.tolerance ?? 0.01)),
      `体积 ≈ ${volume}`,
    ),
  amountAtLeast: (species: string, amount: number, key?: VesselSelector) =>
    makeRule((lab) => any(lab, key, (v) => (v.mix[species] || 0) >= amount - 1e-6), `${species} ≥ ${amount}`),
  amountNear: (species: string, amount: number, tolerance = 0, key?: VesselSelector) =>
    makeRule((lab) => any(lab, key, (v) => near(v.mix[species], amount, tolerance)), `${species} ≈ ${amount}`),
  phBetween: (min: number, max: number, key?: VesselSelector) =>
    makeRule(
      (lab) =>
        any(lab, key, (v) => {
          const value = pH(v)
          return value !== null && value >= min && value <= max
        }),
      `pH ∈ [${min}, ${max}]`,
    ),
  indicator: (indicator: string, key?: VesselSelector) =>
    makeRule(
      (lab) =>
        any(
          lab,
          key,
          (v) =>
            v.indicator === indicator || ((v as any).indicators || []).includes(indicator),
        ),
      `指示剂 ${indicator}`,
    ),
  field: <Key extends keyof Vessel>(keyName: Key, value: Vessel[Key], selector?: VesselSelector) =>
    makeRule((lab) => any(lab, selector, (v) => v[keyName] === value), `${String(keyName)} = ${String(value)}`),
  log: (match: string | RegExp | ((text: string) => boolean)) =>
    makeRule((lab) => {
      const fn =
        typeof match === 'function'
          ? match
          : match instanceof RegExp
            ? (text: string) => match.test(text)
            : (text: string) => text.includes(match)
      return lab.logs.some((entry) => fn(entry.text))
    }, '有对应日志'),
  connected: (from: VesselSelector, to?: VesselSelector) =>
    makeRule((lab) => {
      const sources = selectVessels(lab, from)
      const targets = to === undefined ? lab.items : selectVessels(lab, to)
      const targetIds = new Set(targets.map((v) => v.id))
      return sources.some((v) => {
        if (v.to && targetIds.has(v.to)) return true
        return (v.hoseEnds || []).some((end) => end.target && targetIds.has(end.target))
      })
    }, '装置已连接'),
  titration: (target: number, tolerance: number) =>
    makeRule(
      (lab) =>
        !!lab.curve &&
        lab.curve.points.some(([added, ph]) => added > 0 && near(ph, target, tolerance)),
      `滴定终点 pH ≈ ${target}`,
    ),
  reactionLogged: (ruleId?: number) =>
    makeRule(
      (lab) => lab.logs.some((entry) => entry.type === 'rx' && (ruleId == null || entry.rule === ruleId)),
      '有反应记录',
    ),
  all: (...rules: SemanticRule<Lab>[]): SemanticRule<Lab> =>
    makeRule((lab) => rules.every((r) => r.test(lab))),
  any: (...rules: SemanticRule<Lab>[]): SemanticRule<Lab> =>
    makeRule((lab) => rules.some((r) => r.test(lab))),
  not: (rule: SemanticRule<Lab>): SemanticRule<Lab> => makeRule((lab) => !rule.test(lab)),
}

export function evaluateSemantic<State>(rule: SemanticRule<State>, state: State): boolean {
  try {
    return rule.test(state)
  } catch {
    return false
  }
}

export function semanticCheck<State>(rule: SemanticRule<State>): Check<State> {
  return (state) => evaluateSemantic(rule, state)
}

/** Build an Acceptance object from a semantic rule (keeps legacy .check callers working). */
export function accept<State = Lab>(rule: SemanticRule<State>): Acceptance<State> {
  return { check: semanticCheck(rule), semantic: rule }
}

/** Alias kept for the newer core-sim naming. */
export function checkSemantic<State>(rule: SemanticRule<State>, state: State): boolean {
  return evaluateSemantic(rule, state)
}

export { rules as reactionRules }
