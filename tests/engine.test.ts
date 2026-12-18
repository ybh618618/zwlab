import { it, expect } from 'vitest'
import { chemicals as db, rules } from '../src/model/chemistry'
import {
  make,
  insert,
  react,
  pH,
  transfer,
  fluid,
  ids,
  crystallize,
  dissolve,
  evaporate,
} from '../src/model/engine'
import { elements, molar } from '../src/model/elements'
import { devices } from '../src/model/apparatus'
it('检查每个方程式的引导流程', () => {
  const fail = []
  for (const r of rules) {
    const v = make('beaker', 1, 0, 0)
    const list = [...Object.keys(r.lhs), ...(r.cat ? [r.cat] : [])]
    const logs = []
    for (let i = 0; i < list.length + 2; i++) {
      const missing = list.find((s) => (s === 'H2O' ? !v.vol : !v.mix[s]))
      if (missing) {
        const a = db[missing],
          n = r.lhs[missing] || 1
        insert(v, missing, missing === 'H2O' ? 30 : a.phase === 'aq' || a.phase === 'l' ? n * 5 : n, 0.2)
      }
      const events = react(v, missing ? '常温' : r.trigger, r.id)
      logs.push(...events.map((e) => e.r.id))
      if (logs.includes(r.id)) break
    }
    if (!logs.includes(r.id))
      fail.push(
        r.id + ' ' + r.eq + ' / ' + new Set(logs).size + ': ' + [...new Set(logs)].map((id) => rules[id].eq),
      )
  }
  console.log(fail.join('\n'))
  expect(fail.length).toBe(0)
})
it('检查元素数据与试剂摩尔质量', () => {
  console.log('器材数量', Object.keys(devices).length)
  expect(elements.length).toBe(118)
  for (const e of elements) {
    expect(e.name, e.s).toBeTruthy()
    expect(e.m).toBeGreaterThan(0)
  }
  for (const s of Object.keys(db)) expect(molar(s), s).toBeGreaterThan(0)
  expect(molar('CuSO4·5H2O')).toBeCloseTo(249.68, 1)
})
it('检验限量、沉淀和过滤', () => {
  const v = make('beaker', 1, 0, 0),
    b = make('beaker', 2, 0, 0)
  insert(v, 'CuSO4', 100)
  insert(v, 'NaOH', 10)
  const ev = react(v)
  expect(ev[0].r.eq).toContain('Cu(OH)₂')
  expect(v.mix['Cu(OH)2']).toBe(0.5)
  expect(v.mix.CuSO4).toBe(9.5)
  transfer(v, b, '过滤', v.vol)
  expect(v.vol).toBe(0)
  expect(ids(v)).toEqual(['Cu(OH)2'])
  expect(b.mix.CuSO4).toBe(9.5)
  expect(b.vol).toBe(110)
})
it('检验中和过程、指示剂、体积限制', () => {
  const v = make('beaker', 1, 0, 0)
  insert(v, 'HCl', 10)
  expect(pH(v)).toBeCloseTo(1)
  insert(v, 'phenol', 1)
  insert(v, 'NaOH', 10)
  react(v)
  expect(pH(v)).toBe(7)
  expect(fluid(v)).toBe('')
  insert(v, 'NaOH', 1)
  react(v)
  expect(fluid(v)).toBe('#ff378d')
  expect(() => insert(v, 'H2O', 250)).toThrow()
  expect(v.vol).toBeCloseTo(21)
})
it('检验二氧化碳的制取、导气与石灰水变浑浊', () => {
  const a = make('flask', 1, 0, 0),
    b = make('beaker', 2, 0, 0)
  insert(a, 'CaCO3', 1)
  insert(a, 'HCl', 20)
  react(a)
  expect(a.mix.CO2).toBe(1)
  insert(b, 'Ca(OH)2', 20)
  transfer(a, b, '导气', 0)
  react(b)
  expect(b.mix.CaCO3).toBe(1)
})
it('检验吸热、放热和蒸发结晶', () => {
  const v = make('beaker', 1, 0, 0)
  insert(v, 'H2O', 20)
  insert(v, 'NH4NO3:s', 4)
  dissolve(v)
  expect(v.temp).toBeLessThan(25)
  const b = make('beaker', 2, 0, 0)
  insert(b, 'H2O', 20)
  insert(b, 'NaOH:s', 4)
  dissolve(b)
  expect(b.temp).toBeGreaterThan(25)
  const c = make('beaker', 3, 0, 0)
  insert(c, 'NaCl', 20, 5)
  evaporate(c, 15)
  expect(c.mix['NaCl:s']).toBeGreaterThan(0)
  expect(c.mix.NaCl + c.mix['NaCl:s']).toBeCloseTo(100)
})
it('硝酸钾冷却析晶守恒', () => {
  const v = make('beaker', 1, 0, 0)
  insert(v, 'H2O', 10)
  insert(v, 'KNO3:s', 60)
  v.temp = 90
  dissolve(v)
  expect(v.mix.KNO3).toBeCloseTo(60)
  v.temp = 25
  crystallize(v)
  expect(v.mix['KNO3:s']).toBeGreaterThan(10)
  expect(v.mix.KNO3 + v.mix['KNO3:s']).toBeCloseTo(60)
})
