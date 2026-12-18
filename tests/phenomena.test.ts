import { expect, it } from 'vitest'
import { make, insert, pH } from '../src/model/engine'
import {
  plume,
  stockConcentration,
  addition,
  reactionEffect,
  combinedReactionEffect,
  suspension,
  outletFlame,
  liquidTransition,
  previewObservation,
} from '../src/model/phenomena'
import { rules } from '../src/model/chemistry'
it('浓盐酸遇湿空气出现白雾；密闭或稀释后雾消失，浓硫酸不会冒盐酸白雾', () => {
  const v = make('beaker', 1, 0, 0)
  insert(v, 'HCl:conc', 10, stockConcentration('HCl:conc'))
  expect(plume(v)?.kind).toBe('mist')
  expect(plume(v)?.note).toContain('氯化氢')
  v.sealed = true
  expect(plume(v)).toBeNull()
  v.sealed = false
  insert(v, 'H2O', 240)
  expect(plume(v)).toBeNull()
  expect(v.mix.HCl).toBe(120)
  expect(v.mix['HCl:conc']).toBeUndefined()
  expect(pH(v)).toBeLessThan(3)
  const acid = make('beaker', 2, 0, 0)
  insert(acid, 'H2SO4:conc', 10, stockConcentration('H2SO4:conc'))
  expect(plume(acid)).toBeNull()
})
it('酸碱试剂采用课堂原液浓度，快速加入物质拥有对应动画', () => {
  expect(stockConcentration('HCl:conc')).toBe(12)
  expect(stockConcentration('NaOH')).toBe(0.1)
  expect(addition('CuSO4').kind).toBe('drop')
  expect(addition('NaCl:s').kind).toBe('grains')
})
it('反应生成沉淀、气体与燃烧的现象具有不同效果', () => {
  const v = make('beaker', 1, 0, 0)
  const precip = rules.find((r) => r.rhs['Cu(OH)2'])!,
    gas = rules.find((r) => r.rhs.Cl2)!,
    flame = rules.find((r) => r.trigger === '点燃')!
  expect(reactionEffect(v, precip).kind).toBe('precipitate')
  expect(reactionEffect(v, gas).kind).toBe('gas')
  expect(reactionEffect(v, flame).kind).toBe('flame')
})

it('爆炸特效不会被同一轮的其他效果覆盖；普通燃烧仍显示火焰', () => {
  const v = make('beaker', 1, 0, 0)
  const ignition = rules.find((r) => reactionEffect(v, r).kind === 'burst')!
  const ordinaryFire = rules.find((r) => reactionEffect(v, r).kind === 'flame')!
  expect(reactionEffect(v, ordinaryFire).kind).toBe('flame')
  expect(combinedReactionEffect(v, [ignition, ordinaryFire])?.kind).toBe('burst')
})
it('浑浊取决于液体中是否仍有对应悬浮产物，并可与冒泡同时出现', () => {
  const v = make('beaker', 1, 0, 0)
  insert(v, 'H2O', 100)
  expect(suspension(v)).toBeNull()
  const cloudy = rules.find((r) => r.rhs.CaCO3 && r.note.includes('浑浊'))!
  const gas = rules.find((r) => r.rhs.Cl2)!
  insert(v, 'CaCO3', 0.8)
  expect(suspension(v)?.opacity).toBeGreaterThan(0.6)
  expect(combinedReactionEffect(v, [gas, cloudy])).toMatchObject({ kind: 'precipitate', bubbles: true })
})

it('各可燃气体采用独立喷焰配色，不为助燃或混合气体推断火焰', () => {
  const v = make('gasBag', 1, 0, 0)
  v.gasValves = { inlet: false, outlet: true }
  const colors = ['H2', 'CO', 'H2S'].map((gas) => {
    v.mix = { [gas]: 1 }
    return outletFlame(v)?.outer
  })
  expect(colors).not.toContain(undefined)
  expect(new Set(colors).size).toBe(3)
  for (const mix of [{ O2: 1 }, { H2: 1, O2: 1 }]) {
    v.mix = mix as Record<string, number>
    expect(outletFlame(v)).toBeUndefined()
  }
})

it('视觉标记只配置现象；液面效果、烟雾、火星、气泡与析出可复用和叠加', () => {
  const v = make('beaker', 1, 0, 0)
  insert(v, 'H2O', 80)
  const surface = rules.find((r) => r.observation === 'surface-splash')!
  const ignition = rules.find((r) => r.observation === 'gas-flash')!
  const precip = rules.find((r) => r.rhs['Cu(OH)2'])!
  const smoke = rules.find((r) => r.note.includes('棕褐色烟'))!
  const sparks = rules.find((r) => r.note.includes('火星四射'))!
  expect(reactionEffect(v, surface)).toMatchObject({
    burstStyle: 'surface',
    bubbles: true,
    surfaceParticle: expect.any(String),
  })
  expect(reactionEffect(v, ignition)).toMatchObject({ burstStyle: 'opening', wallDrops: true })
  expect(reactionEffect(v, { ...precip, observation: 'surface-motion' })).toMatchObject({
    kind: 'precipitate',
    surfaceParticle: expect.any(String),
  })
  for (const order of [
    [ignition, surface, precip, smoke, sparks],
    [sparks, smoke, precip, ignition, surface],
  ])
    expect(combinedReactionEffect(v, order)).toMatchObject({
      kind: 'burst',
      surfaceParticle: expect.any(String),
      settlingColor: expect.any(String),
      sparksColor: expect.any(String),
      cloudColor: expect.any(String),
      flameColor: expect.any(String),
      bubbles: true,
      wallDrops: true,
    })
  expect(liquidTransition(v, v)).toBeUndefined()
  const indicator = { ...v, indicator: 'litmus' }
  expect(liquidTransition(v, indicator)).toBe('#addbff')
  expect(liquidTransition(indicator, v)).toBe('#9652cc')
})

it('放气规则用较密的气泡，不会被误判成爆炸；预览不改变化学状态', () => {
  const v = make('beaker', 1, 0, 0)
  insert(v, 'H2O', 80)
  const rapidRules = rules.filter((r) => r.observation === 'rapid-gas')
  expect(rapidRules.length).toBeGreaterThan(1)
  for (const rule of rapidRules) {
    const effect = reactionEffect(v, rule)
    expect(effect).toMatchObject({ kind: 'gas', vigorousBubbles: true, bubbles: true })
    expect(effect.burstStyle).toBeUndefined()
  }
  const before = structuredClone(v)
  expect(previewObservation(v, 'pressure-release')).toMatchObject({ kind: 'burst', burstStyle: 'pressure' })
  expect(previewObservation(v, 'thermal-surge')).toMatchObject({ kind: 'gas', vigorousBubbles: true })
  expect(previewObservation(v, 'gas-flash')).toMatchObject({ kind: 'burst', burstStyle: 'opening' })
  expect(v).toEqual(before)
})
