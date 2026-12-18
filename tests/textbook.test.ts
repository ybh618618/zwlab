import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyVolume, executeDrop, planDrop } from '../src/model/gestures'
import {
  applyTool,
  igniteGas,
  canIgniteGas,
  igniteContents,
  contactGasJet,
  setOutletPosition,
  squeezeDropper,
  mountApparatus,
  move,
  blank,
  byId,
  get,
  link,
  place,
  placeReagent,
  pour,
  replace,
  returnToBench,
  schema,
  setBottleCap,
  setScoopMass,
  setHoseEnd,
  dose,
  setGasValve,
  tickGasBags,
  tickHeating,
  toggleLamp,
  startTextbook,
  undo,
  update,
} from '../src/model/store'
import { insert, solidMass } from '../src/model/engine'
import { grades, textbooks } from '../src/model/textbook'

vi.stubGlobal('window', globalThis)
beforeEach(() => vi.useFakeTimers())

describe('课本预制实验手势', () => {
  it('四个年级都提供实验，且编号唯一', () => {
    expect(new Set(textbooks.map((p) => p.id)).size).toBe(textbooks.length)
    for (const grade of grades) expect(textbooks.filter((p) => p.grade === grade).length).toBeGreaterThan(0)
  })
  it.each(textbooks)('$grade · $title 可依次完成所有步骤', (preset) => {
    startTextbook(preset.id)
    const initial = get().lab
    expect(schema.parse(initial)).toEqual(initial)
    expect(initial.items.length).toBeGreaterThan(1)
    expect(preset.steps[0].check(initial)).toBe(false)
    for (const [i, step] of preset.steps.entries()) {
      expect(get().lab.textbook?.step).toBe(i)
      const { action } = step
      let from = 'from' in action ? action.from : action.via,
        to = action.to
      if (action.kind === 'cool' || (action.kind === 'transfer' && action.mode === '移取'))
        [from, to] = [to, from]
      if (byId(get().lab, from)?.sealed) setBottleCap(from, false)
      const lab = get().lab
      const a = byId(lab, from),
        b = byId(lab, to)
      expect(a, '拖拽器材').toBeDefined()
      expect(b, '目标器材').toBeDefined()
      const command = planDrop(lab, a!, b!)
      expect(command?.kind, step.title).not.toBe('unavailable')
      if (action.kind === 'fill' || (action.kind === 'transfer' && action.mode === '倾倒'))
        expect(command, step.title).toMatchObject({ kind: 'volume', mode: '倾倒' })
      if (!command || command.kind === 'prepare') throw Error(step.title)
      if (command.kind === 'volume') {
        if (command.mode === '滴定') {
          applyVolume(command, 10)
          expect(get().lab.textbook?.step).toBe(i)
          applyVolume(command, 10)
        } else {
          const max = command.unit === 'g' ? solidMass(a!) : Math.min(a!.vol, b!.cap - b!.vol)
          applyVolume(command, command.target ?? max)
        }
      } else if (command.kind === 'heat') {
        executeDrop(command, lab)
        if (!byId(get().lab, command.from)?.on) toggleLamp(command.from)
        for (let n = 0; n < 12 && get().lab.textbook?.step === i; n++) tickHeating()
      } else executeDrop(command, lab)
      expect(get().lab.textbook?.step, step.title).toBe(i + 1)
    }
    const finished = get().lab
    expect(schema.parse(JSON.parse(JSON.stringify(finished)))).toEqual(schema.parse(finished))
    undo()
    expect(get().lab.textbook?.step).toBe(preset.steps.length - 1)
    undo(false)
    expect(get().lab).toBe(finished)
    replace(schema.parse(JSON.parse(JSON.stringify(finished))))
    expect(get().lab.textbook?.step).toBe(preset.steps.length)
  })
  it.each([
    ['oxygen', 4, 2, 'O2'],
    ['carbon-dioxide', 3, 4, 'CO2'],
  ] as const)('%s 通过导气管把生成的气体收集到集气瓶', (id, reagent, jar, gas) => {
    startTextbook(id)
    expect(get().lab.items.some((v) => v.key === 'gasBag')).toBe(false)
    expect(byId(get().lab, jar)).toMatchObject({ key: 'jar', sealed: false })
    link(1, jar)
    setBottleCap(reagent, false)
    const l = get().lab
    const command = planDrop(l, byId(l, reagent)!, byId(l, 1)!)
    if (command?.kind !== 'volume') throw Error('开盖后应通过滑块加液')
    expect(byId(get().lab, jar)?.mix[gas]).toBeUndefined()
    applyVolume(command, 10)
    expect(byId(get().lab, reagent)?.vol).toBe(10)
    expect(byId(get().lab, 1)?.mix[gas]).toBeUndefined()
    expect(byId(get().lab, jar)?.mix[gas]).toBeGreaterThan(0)
    if (gas === 'CO2') {
      expect(byId(get().lab, 2)?.mix.CaCO3).toBeUndefined()
      link(jar, 2)
      expect(byId(get().lab, jar)?.mix.CO2).toBeUndefined()
      expect(byId(get().lab, 2)?.mix.CaCO3).toBeGreaterThan(0)
    }
  })
  it('把新热源摆到容器附近只摆放，不会直接加热', () => {
    startTextbook('carbonate-heat')
    const before = get().lab
    const target = before.items[0]
    place('lamp', target.x, target.y)
    expect(get().lab.items).toHaveLength(before.items.length + 1)
    expect(byId(get().lab, target.id)?.temp).toBe(25)
    const lamp = byId(get().lab)!
    expect(lamp.key).toBe('lamp')
    expect(lamp.on).toBe(false)
    const command = planDrop(get().lab, lamp, target)
    expect(command?.kind).toBe('heat')
    if (command?.kind === 'heat') executeDrop(command, get().lab)
    tickHeating()
    expect(byId(get().lab, target.id)?.temp).toBe(25)
    toggleLamp(lamp.id)
    tickHeating()
    expect(byId(get().lab, target.id)?.temp).toBe(50)
    for (let i = 0; i < 3; i++) tickHeating()
    expect(get().lab.textbook?.step).toBe(1)
  })
})

describe('试剂库存容器', () => {
  it('液体必须从带盖瓶中开盖后再倒出，固体放在广口瓶', () => {
    replace(blank())
    place('beaker')
    placeReagent('CuSO4', 0, 0)
    const staged = get().lab
    expect(byId(staged, 1)?.vol).toBe(0)
    expect(byId(staged, 2)).toMatchObject({ key: 'bottle', sealed: true, vol: 120 })
    expect(planDrop(staged, byId(staged, 2)!, byId(staged, 1)!)?.kind).toBe('unavailable')
    pour(2, 1, '倾倒', 10)
    expect(get().lab).toBe(staged)
    setBottleCap(2, false)
    dose(1, 'H2O', 200)
    const lab = get().lab
    const action = planDrop(lab, byId(lab, 2)!, byId(lab, 1)!)
    if (action?.kind !== 'volume' || action.unit) throw Error('开盖后应显示液体用量滑块')
    expect(get().lab).toBe(lab)
    applyVolume(action, 35)
    expect(byId(get().lab, 1)).toMatchObject({ vol: 235, mix: { CuSO4: 3.5 } })
    expect(byId(get().lab, 2)?.vol).toBe(85)
    placeReagent('SiO2')
    expect(byId(get().lab, 3)).toMatchObject({ key: 'wide', sealed: true, vol: 0, mix: { SiO2: 25 } })
  })
  it('气囊接管且出气阀开启时才连续供气，不消耗存量', () => {
    replace(blank())
    place('jar')
    placeReagent('O2')
    const staged = get().lab
    expect(byId(staged, 2)).toMatchObject({ key: 'gasBag', vol: 0, mix: { O2: 1 } })
    expect(planDrop(staged, byId(staged, 2)!, byId(staged, 1)!)?.kind).toBe('unavailable')
    tickGasBags()
    pour(2, 1, '导气', 0)
    expect(get().lab).toBe(staged)
    link(2, 1)
    expect(byId(get().lab, 1)?.mix.O2).toBeUndefined()
    setGasValve(2, 'outlet', true)
    tickGasBags()
    tickGasBags()
    expect(byId(get().lab, 1)?.mix.O2).toBe(3)
    expect(byId(get().lab, 2)?.mix.O2).toBe(1)
    setGasValve(2, 'outlet', false)
    tickGasBags()
    expect(byId(get().lab, 1)?.mix.O2).toBe(3)
  })
})

it('进气阀关闭时样品留在气源，打开后会收集', () => {
  replace(blank())
  place('flask')
  place('gasBag')
  link(1, 2)
  dose(1, 'O2', 1)
  expect(byId(get().lab, 1)?.mix.O2).toBeGreaterThan(0)
  expect(byId(get().lab, 2)?.mix.O2).toBeUndefined()
  setGasValve(2, 'inlet', true)
  expect(byId(get().lab, 2)?.mix.O2).toBeGreaterThan(0)
  expect(byId(get().lab, 1)?.mix.O2).toBeUndefined()
})
it('气囊可连酒精灯与木条，触发不同的火焰现象', () => {
  replace(blank())
  place('lamp')
  placeReagent('CO2')
  toggleLamp(1)
  link(2, 1)
  expect(byId(get().lab, 1)?.on).toBe(true)
  setGasValve(2, 'outlet', true)
  expect(byId(get().lab, 1)?.on).toBe(false)
  expect(get().effects[1]?.entry?.visual).toBe('lamp-out')
  place('splint')
  placeReagent('O2')
  link(4, 3)
  setGasValve(4, 'outlet', true)
  expect(get().effects[3]?.entry?.visual).toBe('splint-relight')
  expect(byId(get().lab, 3)?.on).toBe(true)
  expect(byId(get().lab, 3)?.reading).toBe('木条复燃')
})

it('装夹的器材随架台一起移动', () => {
  replace(blank())
  place('stand', 20, 160)
  place('clip')
  place('tube')
  mountApparatus(2, 1)
  mountApparatus(3, 2)
  const bench = get().lab
  const stand = byId(bench, 1)!,
    tube = byId(bench, 3)!
  move(1, stand.x + 35, stand.y - 17)
  expect(byId(get().lab, 3)).toMatchObject({ x: tube.x + 35, y: tube.y - 17, holder: 2 })
})
it('固体既能用药匙取放，也能从开口按质量倾倒', () => {
  replace(blank())
  place('spoon')
  placeReagent('Zn')
  place('beaker')
  setBottleCap(2, false)
  applyTool(1, 2)
  expect(byId(get().lab, 1)?.mix.Zn).toBe(1)
  expect(byId(get().lab, 2)?.mix.Zn).toBe(24)
  applyTool(1, 3)
  expect(byId(get().lab, 3)?.mix.Zn).toBe(1)
  expect(byId(get().lab, 1)?.mix.Zn).toBeUndefined()
  placeReagent('Zn')
  setBottleCap(4, false)
  const lab = get().lab
  const drop = planDrop(lab, byId(lab, 4)!, byId(lab, 3)!)
  if (drop?.kind !== 'volume' || drop.unit !== 'g') throw Error('颗粒应按质量倾倒')
  applyVolume(drop, solidMass(byId(lab, 4)!) / 2)
  expect(byId(get().lab, 3)?.mix.Zn).toBeCloseTo(13.5)
  expect(byId(get().lab, 4)?.mix.Zn).toBeCloseTo(12.5)
})
it('药匙调量会将未使用的固体退回原瓶，保持用量守恒', () => {
  replace(blank())
  place('spoon')
  placeReagent('Zn')
  place('beaker')
  setBottleCap(2, false)
  applyTool(1, 2)
  setScoopMass(1, 0.02)
  const lab = get().lab
  expect(solidMass(byId(lab, 1)!)).toBeCloseTo(0.02)
  expect(byId(lab, 1)!.mix.Zn + byId(lab, 2)!.mix.Zn).toBeCloseTo(25)
  applyTool(1, 3)
  expect(byId(get().lab, 1)?.scoopSource).toBeUndefined()
  expect(solidMass(byId(get().lab, 3)!)).toBeCloseTo(0.02)
})
it('橡胶管两端吸附后输送气体，拔出任意一端后停止', () => {
  replace(blank())
  place('beaker')
  place('beaker')
  place('hose')
  setHoseEnd(3, 0, 0, 0, 1)
  dose(1, 'O2', 1)
  expect(byId(get().lab, 2)?.mix.O2).toBeUndefined()
  setHoseEnd(3, 1, 30, 0, 2)
  expect(byId(get().lab, 1)).toMatchObject({ to: 2, linkedBy: 3 })
  expect(byId(get().lab, 2)?.mix.O2).toBe(1)
  expect(schema.safeParse(get().lab).success).toBe(true)
  setHoseEnd(3, 0, -30, 0)
  expect(byId(get().lab, 1)?.to).toBeUndefined()
  dose(1, 'O2', 1)
  expect(byId(get().lab, 2)?.mix.O2).toBe(1)
  expect(byId(get().lab, 1)?.mix.O2).toBe(1)
  expect(schema.safeParse(get().lab).success).toBe(true)
})
it('虚拟灯焰可以传给未点燃的酒精灯，并记录不规范操作', () => {
  replace(blank())
  place('lamp')
  place('lamp')
  toggleLamp(1)
  const lab = get().lab
  const action = planDrop(lab, lab.items[0], lab.items[1])
  if (action?.kind !== 'ignite') throw Error('未识别灯焰传递')
  executeDrop(action, lab)
  expect(byId(get().lab, 2)?.on).toBe(true)
  expect(get().effects[2]?.result).toMatchObject({ kind: 'lamp-ignition', source: 1 })
  expect(get().lab.logs[0].text).toContain('不规范')
})

it('气囊可先开阀；虚拟管口火焰随关阀、接管和移动端点熄灭', () => {
  replace(blank())
  placeReagent('H2')
  place('beaker')
  const bag = () => byId(get().lab, 1)!
  expect(canIgniteGas(bag())).toBe(false)
  setGasValve(1, 'outlet', true, 0.4)
  expect(bag().gasRate).toBe(0.4)
  igniteGas(1)
  expect(bag().on).toBe(true)
  expect(bag().mix.H2).toBe(1)
  setOutletPosition(1, 100, 40)
  expect(bag().on).toBe(false)
  igniteGas(1)
  setGasValve(1, 'outlet', false)
  expect(bag().on).toBe(false)
  setGasValve(1, 'outlet', true, 0.4)
  igniteGas(1)
  link(1, 2)
  expect(bag().on).toBe(false)
  tickGasBags()
  expect(byId(get().lab, 2)?.mix.H2).toBeCloseTo(0.8)
  setOutletPosition(1, 200, 40)
  tickGasBags()
  expect(byId(get().lab, 2)?.mix.H2).toBeCloseTo(0.8)
})
it('空滴管先吸取，拖到另一器材后每次滴加 0.05 mL', () => {
  replace(blank())
  placeReagent('H2O')
  place('dropper')
  place('beaker')
  setBottleCap(1, false)
  const dock = (from: number, to: number) => {
    const l = get().lab
    const action = planDrop(l, byId(l, from)!, byId(l, to)!)
    if (action?.kind !== 'dockDropper') throw Error('应先放置滴管')
    executeDrop(action, l)
  }
  dock(2, 1)
  expect(byId(get().lab, 2)?.vol).toBe(0)
  squeezeDropper(2)
  expect(byId(get().lab, 2)?.vol).toBe(3)
  dock(2, 3)
  squeezeDropper(2)
  expect(byId(get().lab, 3)?.vol).toBeCloseTo(0.05)
  expect(byId(get().lab, 2)?.vol).toBeCloseTo(2.95)
})

it.each([
  ['oxygen', 6, 2],
  ['carbon-dioxide', 6, 3],
] as const)('旧版 %s 实验的已完成存档仍可读取', (id, oldStep, step) => {
  startTextbook(id)
  const saved = { ...get().lab, textbook: { id, step: oldStep } }
  expect(schema.parse(saved).textbook).toEqual({ id, step })
})
it('酒精灯可直接点燃支持的气囊，氧气不会被点燃', () => {
  replace(blank())
  place('lamp')
  placeReagent('CO')
  placeReagent('O2')
  const action = (id: number) => {
    const lab = get().lab
    return planDrop(lab, byId(lab, 1)!, byId(lab, id)!)
  }
  setGasValve(2, 'outlet', true)
  setGasValve(3, 'outlet', true)
  expect(action(2)).toBeUndefined()
  toggleLamp(1)
  const ignition = action(2)
  if (ignition?.kind !== 'igniteGas') throw Error('未识别气体点火')
  executeDrop(ignition, get().lab)
  expect(byId(get().lab, 2)?.on).toBe(true)
  expect(action(3)).toBeUndefined()
  expect(canIgniteGas(byId(get().lab, 3)!)).toBe(false)
})

it('开口瓶接触喷焰时沿用点燃反应，盖着的瓶不触发', () => {
  replace(blank())
  placeReagent('H2')
  placeReagent('O2', undefined, undefined, true)
  setGasValve(1, 'outlet', true)
  expect(igniteGas(1)).toBe(true)
  expect(contactGasJet(1, 2)).toBe(false)
  setBottleCap(2, false)
  expect(contactGasJet(1, 2)).toBe(true)
  expect(get().effects[2]?.result?.kind).toBe('burst')
  expect(byId(get().lab, 1)?.mix.H2).toBe(1)
  expect(byId(get().lab, 2)).toBeUndefined()
  vi.runAllTimers()
  returnToBench()
})
it('断开气囊后瓶中混合气仍可被灯焰点燃', () => {
  replace(blank())
  placeReagent('H2')
  place('lamp')
  placeReagent('O2', undefined, undefined, true)
  setBottleCap(3, false)
  link(1, 3)
  setGasValve(1, 'outlet', true)
  setOutletPosition(1, 0, 0)
  expect(byId(get().lab, 3)?.mix.H2).toBeGreaterThan(0)
  expect(igniteContents(2, 3)).toBe(false)
  toggleLamp(2)
  expect(igniteContents(2, 3)).toBe(true)
  expect(get().effects[3]?.result?.kind).toBe('burst')
  expect(igniteContents(2, 3)).toBe(false)
  expect(byId(get().lab, 3)).toBeUndefined()
  vi.runAllTimers()
  returnToBench()
})

it('其他已有气体点燃规则按各自反应呈现，不一律爆炸', () => {
  replace(blank())
  placeReagent('CO')
  placeReagent('O2', undefined, undefined, true)
  setGasValve(1, 'outlet', true)
  setBottleCap(2, false)
  expect(igniteGas(1)).toBe(true)
  expect(contactGasJet(1, 2)).toBe(true)
  expect(get().effects[2]?.result?.kind).toBe('flame')
  expect(byId(get().lab, 2)?.mix.CO2).toBeGreaterThan(0)
})

it('自由台面用水槽冷却，不依赖课件或某种溶质', () => {
  for (const [solute, crystal, concentration] of [
    ['KNO3', 'KNO3:s', 6],
    ['CuSO4', 'CuSO4·5H2O', 2.1],
  ] as const) {
    replace(blank())
    place('beaker')
    place('water')
    update(1, (v) => {
      insert(v, solute, 50, concentration)
      v.temp = 60
    })
    update(2, (v) => {
      insert(v, 'H2O', 300)
      v.temp = 22
    })
    const { lab } = get()
    const action = planDrop(lab, lab.items[0], lab.items[1])
    if (action?.kind !== 'cool') throw Error('自由台面应识别冷却手势')
    executeDrop(action, lab)
    const sample = byId(get().lab, 1)!
    expect(sample.temp).toBe(22)
    expect(sample.mix[crystal]).toBeGreaterThan(0)
    expect(get().effects[1]?.result?.settlingColor).toBeTruthy()
    expect(byId(get().lab, 2)?.vol).toBe(300)
  }
})

it('两类滴定管都能在自由台面分次滴加、记录曲线并显示反应', () => {
  for (const key of ['buret', 'rubberBuret']) {
    replace(blank())
    place(key)
    place('flask')
    update(1, (v) => insert(v, 'NaOH', 10))
    update(2, (v) => insert(v, 'HCl', 10))
    const { lab } = get()
    const action = planDrop(lab, lab.items[0], lab.items[1])
    if (action?.kind !== 'volume' || action.mode !== '滴定') throw Error('未识别自由滴定')
    applyVolume(action, 1)
    applyVolume(action, 2)
    const current = get().lab
    expect(current.curve?.points.at(-1)?.[0]).toBe(3)
    expect(byId(current, 1)?.vol).toBeCloseTo(7)
    expect(get().effects[2]?.result?.kind).toBe('diffuse')
  }
})
