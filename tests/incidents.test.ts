import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { rules } from '../src/model/chemistry'
import { make, type Vessel } from '../src/model/engine'
import {
  blastDuration,
  explosion,
  poisoningDelay,
  surfaceBlastDelay,
  totemDuration,
} from '../src/model/incidents'
import { previewObservation } from '../src/model/phenomena'
import {
  blank,
  byId,
  commit,
  equipTotem,
  get,
  replace,
  returnToBench,
  run,
  schema,
  set,
  undo,
} from '../src/model/store'

vi.stubGlobal('window', globalThis)
beforeEach(() => {
  vi.useFakeTimers()
  set({ incident: null, past: [], future: [], motion: 'auto', explosionDuration: blastDuration })
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})
function setup(...items: Vessel[]) {
  replace({ ...blank('事故验收'), items, selected: 1, serial: items.length })
}
const execute = (condition: Parameters<typeof run>[2] = '常温') =>
  commit((lab) => run(lab, byId(lab, 1)!, condition))
const stored = (id: number) => byId(get().lab, id)

it('压力波、快速冒泡和普通燃烧不是可致死的爆炸', () => {
  const v = make('beaker', 1, 0, 0)
  expect(explosion(v, previewObservation(v, 'pressure-release'), 0)).toBeUndefined()
  expect(explosion(v, previewObservation(v, 'rapid-gas'), 0)).toBeUndefined()
  expect(explosion(v, { color: '#fff', kind: 'flame' }, 0)).toBeUndefined()
})

it('实际爆炸会破坏玻璃并清除器材引用；碎片阶段结束后才死亡，可撤销事故', () => {
  const vessel = make('flask', 1, 0, 0),
    dropper = make('dropper', 2, 0, 0),
    hose = make('hose', 3, 0, 0)
  const ignition = rules.find((r) => r.observation === 'gas-flash')!
  vessel.mix = { ...ignition.lhs }
  dropper.dropperTarget = 1
  hose.hoseEnds = [
    { x: 0, y: 0, target: 1 },
    { x: 0, y: 0 },
  ]
  setup(vessel, dropper, hose)
  execute(ignition.trigger)
  expect(get().incident).toMatchObject({
    phase: 'playing',
    explosions: [{ shatters: true, vessel: { id: 1 } }],
  })
  expect(stored(1)).toBeUndefined()
  expect(stored(2)?.dropperTarget).toBeUndefined()
  expect(stored(3)?.hoseEnds?.[0].target).toBeUndefined()
  schema.parse(get().lab)
  expect(commit(() => blank())).toBe(false)
  vi.advanceTimersByTime(blastDuration)
  expect(get().incident?.phase).toBe('dead')
  returnToBench()
  undo()
  expect(stored(1)?.mix).toEqual(vessel.mix)
})

it('图腾自动抵御一次事故，撤销不会补充；表面飞溅先播放后结算', () => {
  const v = make('beaker', 1, 0, 0),
    surface = rules.find((r) => r.observation === 'surface-splash')!
  v.vol = 1
  v.mix = Object.fromEntries(Object.entries(surface.lhs).filter(([s]) => s !== 'H2O'))
  setup(v)
  equipTotem()
  expect(get().totem).toBe('equipped')
  execute()
  expect(get().incident?.phase).toBe('playing')
  vi.advanceTimersByTime(surfaceBlastDelay + blastDuration)
  expect(get().incident?.phase).toBe('protected')
  expect(get().totem).toBe('spent')
  vi.advanceTimersByTime(totemDuration)
  expect(get().incident).toBeNull()
  undo()
  equipTotem()
  execute()
  vi.advanceTimersByTime(surfaceBlastDelay + blastDuration)
  expect(get().incident?.phase).toBe('dead')
  expect(get().totem).toBe('spent')
})

it('只追踪新生成的有毒尾气，沿管道到末端；洗气瓶确实吸收才算处理', () => {
  const generation = rules.find((r) => r.rhs.SO2 && r.trigger === '常温' && !r.lhs.H2O)!
  const treatment = rules.find((r) => r.lhs.SO2 && r.lhs.H2O2 && !r.rhs.SO2)!
  for (const route of ['none', 'empty', 'treated'] as const) {
    const v = make('flask', 1, 0, 0),
      wash = make('gasWash', 2, 0, 0)
    if (route !== 'none') v.to = wash.id
    v.mix = Object.fromEntries(Object.entries(generation.lhs).map(([s, n]) => [s, n * 0.02]))
    if (route === 'treated') {
      wash.vol = 1
      wash.mix = Object.fromEntries(Object.entries(treatment.lhs).filter(([s]) => s !== 'SO2'))
    }
    setup(v, wash)
    execute(generation.trigger)
    if (route === 'treated') {
      expect(stored(2)?.mix.SO2).toBeUndefined()
      expect(get().incident).toBeNull()
      expect(get().exposure).toBeNull()
    } else {
      expect(get().incident).toBeNull()
      expect(get().exposure?.gases).toEqual(['SO2'])
      vi.advanceTimersByTime(poisoningDelay - 1)
      expect(get().incident).toBeNull()
      vi.advanceTimersByTime(1)
      expect(get().incident).toMatchObject({ phase: 'dead', gases: ['SO2'], explosions: [] })
      expect(stored(route === 'empty' ? 2 : 1)?.mix.SO2).toBeGreaterThan(0)
      returnToBench()
      execute()
      expect(get().incident).toBeNull()
    }
  }
})

it('减少动效不改变事故判定，只缩短等待', () => {
  set({ motion: 'reduced' })
  const v = make('flask', 1, 0, 0),
    ignition = rules.find((r) => r.observation === 'gas-flash')!
  v.mix = { ...ignition.lhs }
  setup(v)
  execute(ignition.trigger)
  expect(get().incident).toMatchObject({ reduced: true, phase: 'playing' })
  vi.advanceTimersByTime(550)
  expect(get().incident?.phase).toBe('dead')
})

it('使用本次爆炸的设定时长结算，不受后续设置修改影响', () => {
  const vessel = make('flask', 1, 0, 0)
  const ignition = rules.find((r) => r.observation === 'gas-flash')!
  vessel.mix = { ...ignition.lhs }
  setup(vessel)
  set({ explosionDuration: 2000 })
  execute(ignition.trigger)
  expect(get().incident).toMatchObject({ phase: 'playing', duration: 2000 })
  set({ explosionDuration: 300 })
  vi.advanceTimersByTime(1999)
  expect(get().incident?.phase).toBe('playing')
  vi.advanceTimersByTime(1)
  expect(get().incident?.phase).toBe('dead')
})

it('集气囊点燃处理一氧化碳尾气，不启动毒气泄漏事故', () => {
  const bag = make('gasBag', 1, 0, 0)
  bag.mix = { CO: 1 }
  bag.gasValves = { inlet: false, outlet: true }
  bag.on = true
  setup(bag)
  execute()
  expect(get().exposure).toBeNull()
  vi.advanceTimersByTime(poisoningDelay)
  expect(get().incident).toBeNull()
})

it('毒气泄漏后不显示倒计时组件，但后台仍按两分钟结算', async () => {
  const generation = rules.find((r) => r.rhs.SO2 && r.trigger === '常温' && !r.lhs.H2O)!
  const vessel = make('flask', 1, 0, 0)
  vessel.mix = Object.fromEntries(Object.entries(generation.lhs).map(([s, n]) => [s, n * 0.02]))
  setup(vessel)
  execute(generation.trigger)
  expect(get().exposure?.deadline).toBe(Date.now() + poisoningDelay)
  vi.advanceTimersByTime(poisoningDelay)
  expect(get().incident?.gases).toEqual(['SO2'])
})
