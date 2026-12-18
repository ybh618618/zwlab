import {
  chemicals as db,
  fmt,
  indicators,
  round,
  rules,
  type Amounts,
  type Trigger,
  type Rule,
} from './chemistry'
import { crystalFor, solubility, solubilityRules } from './solubility'
export { solubility } from './solubility'
import { molar } from './elements'
import { devices } from './apparatus'
import { z } from 'zod'
export const vesselSchema = z.object({
  id: z.number().int().positive(),
  key: z.string().refine((s) => Object.hasOwn(devices, s) || s === 'label'),
  name: z.string().max(80),
  x: z.number(),
  y: z.number(),
  angle: z.number(),
  temp: z.number(),
  cap: z.number().min(0).max(5000),
  vol: z.number().min(0).max(5000),
  mix: z.record(
    z.string().refine((s) => Object.hasOwn(db, s)),
    z.number().nonnegative(),
  ),
  indicator: z.string().refine((s) => !s || Object.hasOwn(indicators, s)),
  sealed: z.boolean(),
  on: z.boolean(),
  to: z.number().optional(),
  stock: z
    .string()
    .refine((s) => Object.hasOwn(db, s) || Object.hasOwn(indicators, s))
    .optional(),
  capPosition: z.object({ x: z.number(), y: z.number() }).optional(),
  dropperTarget: z.number().int().positive().optional(),
  outletPosition: z.object({ x: z.number(), y: z.number() }).optional(),
  outletStopper: z.boolean().optional(),
  gasRate: z.number().min(0.1).max(2).optional(),
  folded: z.boolean().optional(),
  hoseEnds: z
    .tuple([
      z.object({
        x: z.number(),
        y: z.number(),
        target: z.number().int().positive().optional(),
        stopper: z.boolean().optional(),
      }),
      z.object({
        x: z.number(),
        y: z.number(),
        target: z.number().int().positive().optional(),
        stopper: z.boolean().optional(),
      }),
    ])
    .optional(),
  linkedBy: z.number().int().positive().optional(),
  scoopSource: z.number().int().positive().optional(),
  topLabel: z.string().max(80).optional(),
  bottomLabel: z.string().max(80).optional(),
  showEquation: z.boolean().optional(),
  showParameters: z.boolean().optional(),
  gasValves: z.object({ inlet: z.boolean(), outlet: z.boolean() }).optional(),
  holder: z.number().optional(),
  heatSource: z.number().optional(),
  heatReached: z.boolean().optional(),
  slot: z.number().optional(),
  elapsed: z.number().optional(),
  reading: z.string().optional(),
})
export type Vessel = z.infer<typeof vesselSchema>
export type GasValve = 'inlet' | 'outlet'
export const valveOpen = (v: Vessel, valve: GasValve) => v.gasValves?.[valve] === true
export const gasTestTarget = (v: Vessel) => ['lamp', 'burner', 'match', 'splint'].includes(v.key)
export const canReceiveGas = (v: Vessel) => !!v.cap || gasTestTarget(v)
export const acceptsGas = (v: Vessel) => v.key !== 'gasBag' || valveOpen(v, 'inlet')
export const isGasTube = (v: Pick<Vessel, 'key'>) => ['hose', 'wire', 'capTube'].includes(v.key)
export const canFitGasTube = (v: Vessel, end: 0 | 1, builtIn = false) =>
  !v.sealed && (v.key === 'gasBag' ? end === 1 : !!v.cap || (builtIn && gasTestTarget(v)))
export const hasBottleCap = (v: Pick<Vessel, 'key'>) =>
  ['bottle', 'wide', 'amber', 'jar', 'dripBottle'].includes(v.key)
export const role = (v: Vessel) => devices[v.key]?.role || 'label'
export function make(key: string, id: number, x: number, y: number): Vessel {
  const d = devices[key]
  return {
    key,
    id,
    name: d?.name || '标注',
    x,
    y,
    cap: d?.cap || 0,
    vol: key === 'wash' ? 500 : 0,
    mix: {},
    indicator: '',
    angle: 0,
    temp: 25,
    sealed: false,
    on: false,
  }
}
export function ids(v: Vessel) {
  return Object.keys(v.mix).filter((s) => v.mix[s] > 1e-7)
}
export const solids = (v: Vessel) => ids(v).filter((s) => db[s].phase === 's')
// The teaching catalog distinguishes powder/granules from samples that are picked up as pieces.
const pieces = new Set([
  'Al',
  'Cu',
  'Mg',
  'C',
  'Na',
  'K',
  'Ca',
  'Ag',
  'Au',
  'Pb',
  'Sn',
  'Ba',
  'Si',
  'Li',
  'Ni',
  'Rb',
  'Cs',
  'Sr',
  'Ra',
  'La',
  'Ce',
  'Eu',
  'Yb',
  'Fe:piece',
])
export const solidPiece = (id: string) => pieces.has(id)
export const solidMass = (v: Vessel) =>
  solids(v).reduce((mass, id) => mass + (v.mix[id] * molar(id)) / 1000, 0)
export function transferSolidMass(a: Vessel, b: Vessel, mass: number) {
  const available = solidMass(a)
  if (
    a.id === b.id ||
    a.vol ||
    !b.cap ||
    a.sealed ||
    b.sealed ||
    !Number.isFinite(mass) ||
    mass <= 0 ||
    mass > available + 1e-9
  )
    throw Error('固体取用量超出可用范围')
  const fraction = Math.min(1, mass / available)
  for (const s of solids(a)) {
    const amount = a.mix[s] * fraction
    change(a, s, -amount)
    change(b, s, amount)
  }
}
export const gases = (v: Vessel) => ids(v).filter((s) => db[s].phase === 'g')
export const liquids = (v: Vessel) => ids(v).filter((s) => ['aq', 'l'].includes(db[s].phase))
export const empty = (v: Vessel) => !v.vol && !ids(v).length
export function change(v: Vessel, s: string, n: number) {
  if (s === 'H2O') {
    const old = v.vol
    v.vol = Math.max(0, v.vol + n * 0.018)
    if (v.vol > old && v.mix['H2SO4:conc'])
      v.temp = Math.min(100, v.temp + Math.min(55, 12 * (v.mix['H2SO4:conc'] / (v.vol * 3))))
    diluteConcentratedAcid(v)
    return
  }
  const amount = (v.mix[s] || 0) + n
  if (amount < 1e-7) delete v.mix[s]
  else v.mix[s] = amount
}
export function clear(v: Vessel) {
  v.mix = {}
  v.vol = 0
  v.indicator = ''
  v.temp = 25
}
export function pH(v: Vessel) {
  if (!v.vol) return null
  const ions: Amounts = {
    HCl: 1,
    'HCl:conc': 1,
    HNO3: 1,
    'HNO3:conc': 1,
    H2SO4: 2,
    'H2SO4:conc': 2,
    NaOH: -1,
    KOH: -1,
    'Ca(OH)2': -2,
    'Ba(OH)2': -2,
  }
  let n = 0,
    ph = 7
  for (const s of liquids(v)) {
    if (ions[s]) n += ions[s] * v.mix[s]
    else if (Math.abs(db[s].ph - 7) > Math.abs(ph - 7)) ph = db[s].ph
  }
  if (Math.abs(n) > 1e-9) ph = n > 0 ? -Math.log10(n / v.vol) : 14 + Math.log10(-n / v.vol)
  return round(Math.max(0, Math.min(14, ph)), 1)
}
export function phColor(ph: number) {
  return [
    '#de3446',
    '#ff4c39',
    '#ff713c',
    '#ffae42',
    '#ffc441',
    '#f6df46',
    '#add83c',
    '#59ca68',
    '#16bba0',
    '#17bcdc',
    '#298aea',
    '#415cee',
    '#674ade',
    '#8725ae',
    '#6b1985',
  ][Math.round(ph)]
}
export function fluid(v: Vessel) {
  const ph = pH(v) ?? 7
  if (v.indicator === 'phenol' && ph >= 8.2) return '#ff378d'
  if (v.indicator === 'methyl') return ph < 3.1 ? '#f43232' : ph < 4.4 ? '#ff9800' : '#f7d325'
  if (v.indicator === 'litmus') return ph < 5 ? '#ef4453' : ph > 8 ? '#354cf3' : '#9652cc'
  if (v.indicator === 'universal') return phColor(ph)
  const color = liquids(v)
    .sort((a, b) => v.mix[b] - v.mix[a])
    .find((s) => db[s].color)
  return color ? db[color].color : ''
}
function diluteConcentratedAcid(v: Vessel) {
  for (const [strong, dilute] of [
    ['HCl:conc', 'HCl'],
    ['HNO3:conc', 'HNO3'],
    ['H2SO4:conc', 'H2SO4'],
  ]) {
    const amount = v.mix[strong] || 0
    if (amount > 0 && v.vol > 0 && amount / v.vol < 6) {
      change(v, strong, -amount)
      change(v, dilute, amount)
    }
  }
}
export function insert(v: Vessel, s: string, n: number, concentration = 0.1) {
  if (role(v) === 'gasBag' && db[s]?.phase !== 'g') throw Error('集气囊只接收气体')
  if (indicators[s]) {
    v.indicator = s
    return
  }
  if (!(n > 0) || !Number.isFinite(n) || !(concentration > 0) || !Number.isFinite(concentration))
    throw Error('请填写有效的用量和浓度')
  if (['aq', 'l'].includes(db[s].phase)) {
    if (v.vol + n > v.cap + 0.0001) throw Error('液体超出量程，请减少用量')
    v.temp = (v.vol * v.temp + n * 25) / (v.vol + n)
    v.vol = Math.min(v.cap, v.vol + n)
    if (s !== 'H2O') change(v, s, n * concentration)
    else {
      if (v.mix['H2SO4:conc'])
        v.temp = Math.min(100, v.temp + Math.min(45, (12 * v.mix['H2SO4:conc']) / Math.max(1, v.vol * 3)))
      diluteConcentratedAcid(v)
    }
  } else change(v, s, n)
}
export function dissolve(v: Vessel) {
  if (v.vol < 0.5) return
  for (const s of solids(v))
    if (solubilityRules[s]) {
      const rule = solubilityRules[s],
        to = rule.liquid,
        n = Math.min(v.mix[s], Math.max(0, v.vol * solubility(to, v.temp) - (v.mix[to] || 0)))
      if (n > 0) {
        change(v, s, -n)
        change(v, to, n)
        v.temp = Math.max(-10, Math.min(100, v.temp + (n * (rule.dissolutionHeat || 0)) / v.vol))
      }
    }
}
export function canCoolIn(sample: Vessel, bath: Vessel) {
  return (
    sample.id !== bath.id &&
    sample.key !== 'water' &&
    sample.vol > 0 &&
    bath.key === 'water' &&
    bath.vol > 0 &&
    !bath.sealed &&
    sample.temp > bath.temp
  )
}
export function crystallize(v: Vessel) {
  const crystals: string[] = []
  for (const s of liquids(v)) {
    const crystal = crystalFor(s)
    const excess = v.mix[s] - v.vol * solubility(s, v.temp)
    if (crystal && excess > 1e-6) {
      crystals.push(crystal)
      change(v, crystal, excess)
      change(v, s, -excess)
    }
  }
  return crystals
}
export function evaporate(v: Vessel, n: number) {
  v.vol = Math.max(0, v.vol - n)
  if (!v.vol) v.indicator = ''
  v.temp = 100
  crystallize(v)
}
export type Transfer = '倾倒' | '过滤' | '蒸馏' | '导气' | '滴加' | '移取'
export function transfer(a: Vessel, b: Vessel, mode: Transfer, n: number) {
  if (a === b || !b.cap || !a.cap || empty(a)) throw Error('请选择不同的有效容器')
  if (mode !== '导气' && [a, b].some((v) => role(v) === 'gasBag')) throw Error('集气囊只接收或输送气体')
  if (mode === '导气') {
    if (!gases(a).length) throw Error('没有可转移的气体')
    for (const s of gases(a)) {
      change(b, s, a.mix[s])
      delete a.mix[s]
    }
    return
  }
  if (!Number.isFinite(n) || n > a.vol + 0.00001 || n + b.vol > b.cap + 0.00001 || n < 0)
    throw Error('转移量超出可用范围')
  if (mode === '蒸馏') {
    if (!n) throw Error('没有可蒸馏的液体')
    evaporate(a, n)
    a.temp = 100
    b.vol += n
    return
  }
  if (mode !== '倾倒' && !n) throw Error('没有可转移的液体')
  const ratio = a.vol ? n / a.vol : 1
  if (n) b.temp = (a.temp * n + b.temp * b.vol) / (n + b.vol)
  for (const s of ids(a))
    if (db[s].phase !== 'g' && (db[s].phase !== 's' || mode === '倾倒')) {
      const amount = a.mix[s] * ratio
      change(a, s, -amount)
      change(b, s, amount)
    }
  if (a.indicator && n) b.indicator = a.indicator
  if (a.vol === n) a.indicator = ''
  a.vol = Math.max(0, a.vol - n)
  b.vol = Math.min(b.cap, b.vol + n)
}
export function available(v: Vessel, s: string) {
  return s === 'H2O' ? v.vol / 0.018 : v.mix[s] || 0
}
export function matchesRule(v: Vessel, r: Rule, trigger?: Trigger) {
  return (
    (trigger === undefined || r.trigger === trigger) &&
    (!r.cat || v.mix[r.cat] > 0) &&
    !r.constraints?.surfaceLimit?.blockedBy.some((s) => available(v, s) > 0) &&
    Object.keys(r.lhs).every((s) => available(v, s) > 1e-6)
  )
}
/** Select the first matching candidate in the caller's declared order. */
export function findMatchingRule(
  v: Vessel,
  trigger: Trigger,
  candidates: readonly Rule[],
  accepts: (rule: Rule) => boolean = () => true,
) {
  return candidates.find((rule) => accepts(rule) && matchesRule(v, rule, trigger))
}
const priority = (r: Rule) =>
  Object.keys(r.lhs).length * 5 +
  (r.cat ? 10 : 0) -
  (r.lhs.H2O ? 3 : 0) -
  (r.lhs.H2O && Object.keys(r.lhs).length === 2 ? 4 : 0)
const sorted = [...rules].sort((a, b) => priority(b) - priority(a))
export type Event = { v: Vessel; r: Rule; n: number }
// Run a bounded chain: prefer multi-reagent equations over simple hydration.
export function react(v: Vessel, trigger: Trigger = '常温', preferred?: number): Event[] {
  const events: Event[] = []
  const ran = new Set<number>()
  const lesson = preferred == null ? null : rules[preferred]
  // A guided experiment stages its reagents separately until the chosen step.
  if (lesson && ids(v).every((s) => s in lesson.lhs || s === lesson.cat)) {
    if (!matchesRule(v, lesson, trigger)) return []
  } else if (trigger === '常温') dissolve(v)
  const evolved = new Set<string>()
  for (let i = 0; i < 12; i++) {
    const valid = (r: Rule) => !ran.has(r.id) && !Object.keys(r.lhs).some((s) => evolved.has(s))
    const r: Rule | undefined =
      lesson && valid(lesson) && matchesRule(v, lesson, trigger)
        ? lesson
        : findMatchingRule(v, trigger, sorted, valid)
    if (!r) break
    ran.add(r.id)
    // A small surface fraction reacts before the coating blocks further contact in this model.
    const n = Math.min(
      ...Object.entries(r.lhs).map(
        ([s, a]) =>
          (available(v, s) / a) * (db[s].phase === 's' ? (r.constraints?.surfaceLimit?.fraction ?? 1) : 1),
      ),
    )
    if (n < 1e-8) break
    for (const [s, a] of Object.entries(r.lhs)) change(v, s, -n * a)
    for (const [s, a] of Object.entries(r.rhs))
      if (s !== 'H2O' || !v.vol || (!r.lhs.H2O && !Object.keys(r.lhs).some((s) => db[s].phase === 'aq')))
        change(v, s, a * n)
    if (r.effects.heat) v.temp = Math.min(100, v.temp + Math.min(50, (14 * n) / Math.max(1, v.vol)))
    // Do not hydrate or re-consume newly evolved gas before the delivery step.
    if (!v.sealed) for (const s of Object.keys(r.rhs)) if (db[s].phase === 'g') evolved.add(s)
    events.push({ v, r, n })
    if (trigger !== '常温') break
  }
  v.vol = Math.min(v.cap, v.vol)
  return events
}
export function listContent(v: Vessel) {
  return (
    ids(v)
      .map((k) => fmt(k))
      .concat(v.vol && !liquids(v).length ? ['H₂O'] : [], v.indicator ? [indicators[v.indicator]] : [])
      .join('、') || '空'
  )
}
