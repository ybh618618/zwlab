import { expect, it } from 'vitest'
import { rules } from '../src/model/chemistry'
import { findMatchingRule, make, matchesRule, react } from '../src/model/engine'
import { reactionEffect, suspension } from '../src/model/phenomena'
import { crystalFor, solubility } from '../src/model/solubility'
import { canVentGas, remainingToxic } from '../src/model/incidents'
import { advanceSteps, checks } from '../src/model/taskRules'
import { blank } from '../src/model/store'

it('显示备注不参与放热、悬浮、器壁水滴或烟雾判定', () => {
  const vessel = make('beaker', 1, 0, 0)
  vessel.vol = 30
  const cloud = rules.find((r) => r.effects.suspension)!
  const droplets = rules.find((r) => r.effects.wallDrops)!
  const fakeNote = '放热、白烟、出现火星。'
  expect(reactionEffect(vessel, { ...droplets, note: '' })).toEqual(reactionEffect(vessel, droplets))
  expect(reactionEffect(vessel, { ...cloud, note: fakeNote })).toEqual(reactionEffect(vessel, cloud))
  vessel.mix.CaCO3 = 1
  expect(suspension(vessel)).toBeTruthy()
  vessel.mix = { HCl: 1, NaOH: 1 }
  expect(react(vessel)[0].r.effects.heat).toBe(true)
  expect(vessel.temp).toBeGreaterThan(25)
})

it('匹配入口按候选顺序验证触发和催化剂', () => {
  const rule = rules.find((r) => r.cat)!
  const vessel = make('beaker', 1, 0, 0)
  vessel.mix = { ...rule.lhs }
  expect(matchesRule(vessel, rule)).toBe(false)
  vessel.mix[rule.cat!] = 1
  expect(findMatchingRule(vessel, '光照', [rule])).toBeUndefined()
  expect(findMatchingRule(vessel, rule.trigger, [rule])).toBe(rule)
})

it('固液物性配置可反查晶体并插值', () => {
  expect(crystalFor('NaCl')).toBe('NaCl:s')
  expect(solubility('NaCl', 10)).toBeCloseTo((6.1 + 6.15) / 2)
  expect(solubility('NaCl', 110)).toBe(6.81)
  expect(crystalFor('H2O')).toBeUndefined()
})

it('暴露能力和气体标签共同控制模拟事故', () => {
  const vessel = make('gasBag', 1, 0, 0)
  vessel.mix = { CO: 1, SO2: 1, O2: 1 }
  vessel.gasValves = { inlet: false, outlet: false }
  expect(canVentGas(vessel)).toBe(false)
  expect(remainingToxic(vessel)).toEqual([])
  vessel.gasValves.outlet = true
  expect(remainingToxic(vessel)).toEqual(['CO', 'SO2'])
  vessel.on = true
  expect(remainingToxic(vessel)).toEqual(['SO2'])
})

it('教学验收可组合、按顺序推进、缺少器材时不抛错', () => {
  const lab = blank()
  const vessel = make('beaker', 1, 0, 0)
  vessel.mix.NaCl = 1
  lab.items.push(vessel)
  const steps = [
    { check: checks.all(checks.has(1, 'NaCl'), checks.volume(1, 10, 0.01)) },
    { check: checks.lacks(2, 'NaCl') },
    { check: checks.has(1, 'NaCl') },
  ]
  const passed: number[] = []
  const complete = (index: number) => passed.push(index)
  advanceSteps(steps, 0, lab, complete)
  expect(passed).toEqual([])
  vessel.vol = 10.001
  advanceSteps(steps, 0, lab, complete)
  expect(passed).toEqual([0])
  lab.items.push(make('tube', 2, 0, 0))
  advanceSteps(steps, 1, lab, complete)
  expect(passed).toEqual([0, 1, 2])
})
