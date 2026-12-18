import { pH, solids, type Vessel } from './engine'
import type { Lab } from './store'

export type Check<State> = (state: State) => boolean
export type Acceptance<State> = { check: Check<State> }
export type StepDefinition<Action, State> = Acceptance<State> & {
  title: string
  hint: string
  action: Action
}

export function checkPassed<State>(rule: Acceptance<State>, state: State): boolean {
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
