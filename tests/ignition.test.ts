import { beforeEach, expect, it, vi } from 'vitest'
import { rules } from '../src/model/chemistry'
import { make, solidMass } from '../src/model/engine'
import { containerIgnition } from '../src/model/gasContact'
import { applyVolume, planDrop } from '../src/model/gestures'
import {
  blank,
  byId,
  get,
  igniteContents,
  igniteHeld,
  place,
  placeReagent,
  replace,
  schema,
  set,
  setBottleCap,
  toggleMatch,
} from '../src/model/store'

vi.stubGlobal('window', globalThis)
beforeEach(() => {
  vi.useFakeTimers()
  set({ incident: null, past: [], future: [] })
  replace(blank())
})

it.each(['Na', 'Mg'])('块状或条状试剂 %s 可分次倾倒；未用库存留在原瓶', (solid) => {
  placeReagent(solid)
  place('beaker')
  place('flask')
  const action = (dest: number) => {
    const lab = get().lab
    return planDrop(lab, byId(lab, 1)!, byId(lab, dest)!)
  }
  expect(action(2)?.kind).toBe('unavailable')
  setBottleCap(1, false)
  const initial = solidMass(byId(get().lab, 1)!)
  expect(byId(get().lab, 1)?.mix[solid]).toBeGreaterThan(2)
  for (const dest of [2, 3]) {
    const drop = action(dest)
    if (drop?.kind !== 'volume' || drop.unit !== 'g') throw Error('缺少质量倾倒操作')
    applyVolume(drop, initial / 4)
    expect(solidMass(byId(get().lab, dest)!)).toBeCloseTo(initial / 4)
  }
  expect(solidMass(byId(get().lab, 1)!)).toBeCloseTo(initial / 2)
  schema.parse(get().lab)
})

it.each([
  ['lamp', 'tweezers'],
  ['matchstick', 'tongs'],
])('已点燃的 %s 可使 %s 中的虚拟样品燃烧', (source, tool) => {
  const flame = make(source, 1, 0, 0),
    jaw = make(tool, 2, 0, 0)
  const rule = rules.find((r) => r.trigger === '点燃' && r.lhs.Mg && r.lhs.O2)!
  jaw.mix.Mg = 1
  replace({ ...blank(), items: [flame, jaw], serial: 2 })
  expect(igniteHeld(1, 2)).toBe(false)
  replace({ ...blank(), items: [{ ...flame, on: true }, jaw], serial: 2 })
  expect(igniteHeld(1, 2)).toBe(true)
  expect(get().effects[2]?.result?.kind).toBe('flame')
  expect(byId(get().lab, 2)?.mix.Mg).toBeUndefined()
  expect(Object.keys(byId(get().lab, 2)!.mix)).toEqual(Object.keys(rule.rhs))
  expect(igniteHeld(1, 2)).toBe(false)
})

it('火柴在开口瓶里使用现有规则，铁样品只匹配对应的单一气体', () => {
  const match = make('matchstick', 1, 0, 0),
    jar = make('jar', 2, 0, 0)
  const rule = rules.find((r) => r.trigger === '点燃' && r.lhs.Fe && r.lhs.O2)!
  jar.mix = { ...rule.lhs }
  expect(containerIgnition({ ...jar, sealed: true })).toBeUndefined()
  expect(containerIgnition({ ...jar, mix: { ...jar.mix, N2: 1 } })).toBeUndefined()
  expect(containerIgnition({ ...jar, mix: { Fe: 1, N2: 1 } })).toBeUndefined()
  replace({ ...blank(), items: [match, jar], serial: 2 })
  expect(igniteContents(1, 2)).toBe(false)
  toggleMatch(1)
  expect(igniteContents(1, 2)).toBe(true)
  expect(get().effects[2]?.result?.sparksColor).toBeDefined()
  expect(byId(get().lab, 2)?.mix.Fe).toBeUndefined()
})
