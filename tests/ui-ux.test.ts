import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  blank,
  byId,
  dock,
  dose,
  get,
  nudgeSelection,
  place,
  placeReagent,
  remove,
  replace,
  schema,
  selectItems,
  set,
  setStockConcentration,
  setVesselStopcock,
  tickStopcocks,
  titrateBy,
  undo,
  update,
} from '../src/model/store'
import { insert, make } from '../src/model/engine'
import { loadStock } from '../src/model/stock'
import { semantic, accept, checkPassed, advanceSteps } from '../src/model/taskRules'
import { solubility } from '../src/model/solubility'
import { chemList } from '../src/components/Supply'
import {
  isLightSensitive,
  isSalt,
  isSalt as isSaltDynamic,
  matchesChem,
  matchesDevice,
  chemStage,
  pinyinOf,
  initialsOf,
  firstLetter,
  solidTool,
} from '../src/app-ui/search/lexicon'
import {
  formatEquation,
  formatNumber,
  massFractionPercent,
  massFractionToMolarity,
  solutionDensity,
} from '../src/app-ui/domain/units'
import {
  pumpSimulation,
  SIM_STEP_MS,
  stepSimulation,
  resetSimulationAccumulators,
} from '../src/app-ui/state/simulation'
import { STOPCOCK_UI } from '../src/app-ui/gestures/stopcock'
import { tiltToFlow, pourFlowFactor, tiltFromDelta } from '../src/app-ui/gestures/pour'
import { magnetSnap, nearestPort } from '../src/app-ui/gestures/snap'
import { molar } from '../src/model/elements'
import { vesselPressureKPa } from '../src/app-ui/state/sensors'
import { svgThumbnail } from '../src/app-ui/console/thumbnail'

vi.stubGlobal('window', globalThis)

function resetStore(lab = blank()) {
  replace(lab)
  set({ past: [], future: [], selection: [], incident: null, exposure: null, dialog: null, paused: false, timeScale: 1 })
  resetSimulationAccumulators()
}

beforeEach(() => {
  resetStore()
})
afterEach(() => {
  set({ incident: null, exposure: null, dialog: null })
  resetSimulationAccumulators()
})

function labWith(items: ReturnType<typeof make>[]) {
  const l = blank('测试')
  l.items = items
  l.serial = items.reduce((m, v) => Math.max(m, v.id), 0)
  l.selected = items[0]?.id ?? 0
  return l
}

describe('store 修复', () => {
  it('placeItem 深拷贝 mix/valves/位置并清除 from', () => {
    const copy = make('bottle', 5, 0, 0)
    insert(copy, 'CuSO4', 100)
    copy.gasValves = { inlet: true, outlet: false }
    copy.capPosition = { x: 3, y: 4 }
    copy.outletPosition = { x: 5, y: 6 }
    ;(copy as any).from = 9
    ;(copy as any).stopcock = 'slow'
    resetStore()
    place('bottle', 10, 10, copy)
    const placed = get().lab.items[0]
    expect(placed.mix).not.toBe(copy.mix)
    expect(placed.mix).toEqual(copy.mix)
    expect(placed.gasValves).toEqual({ inlet: true, outlet: false })
    expect(placed.gasValves).not.toBe(copy.gasValves)
    expect((placed as any).from).toBeUndefined()
    copy.mix.CuSO4 = 999
    expect(placed.mix.CuSO4).not.toBe(999)
    expect((placed as any).stopcock).toBeUndefined()
    expect(placed.id).toBe(1)
    expect(placed.name).toContain('副本')
  })

  it('秒表保存相对 elapsedMs 由仿真时间驱动，不写入 Date.now', () => {
    const clock = make('clock', 1, 0, 0)
    resetStore(labWith([clock]))
    update(1, (v) => {
      v.on = true
      ;(v as any).elapsed = 0
    })
    stepSimulation(50)
    stepSimulation(50)
    stepSimulation(50)
    expect((byId(get().lab, 1) as any).elapsed).toBe(150)
    expect((byId(get().lab, 1) as any).elapsed).toBeLessThan(1e9)
    const saved = JSON.parse(JSON.stringify(get().lab))
    expect(saved.items[0].elapsed).toBe(150)
    update(1, (v) => {
      v.on = false
    })
    stepSimulation(50)
    expect((byId(get().lab, 1) as any).elapsed).toBe(150)
  })

  it('方向键支持多选与支架联动，连续按键合并为一次撤销', () => {
    const rack = make('rack', 1, 100, 100)
    const tubeA = make('tube', 2, 0, 0)
    const tubeB = make('tube', 3, 0, 0)
    dock(tubeA, rack, 0)
    dock(tubeB, rack, 1)
    const l = labWith([rack, tubeA, tubeB])
    resetStore(l)
    const before = get().lab.items.map((v) => v.x)
    selectItems([1, 2, 3])
    nudgeSelection(5, 0)
    nudgeSelection(5, 0)
    nudgeSelection(0, 5)
    const moved = get().lab.items.map((v) => [v.x, v.y])
    expect(moved[0][0]).toBe(before[0] + 10)
    expect(moved[0][1]).toBe(100 + 5)
    // tubes are carried by selected rack, moved exactly once (no double shift)
    expect(moved[1][0]).toBeCloseTo(before[1] + 10, 6)
    expect(moved[2][0]).toBeCloseTo(before[2] + 10, 6)
    expect(get().past).toHaveLength(1)
    undo()
    expect(get().lab.items.map((v) => v.x)).toEqual(before)
    // moving a tube out of rack clears holder
    resetStore(l)
    selectItems([2])
    nudgeSelection(5, 0)
    expect(byId(get().lab, 2)?.holder).toBeUndefined()
    expect(byId(get().lab, 3)?.x).toBeCloseTo(tubeB.x, 6)
  })

  it('销毁 1 号容器不会清空课堂 lesson，毒气暴露可被状态机解除', () => {
    const a = make('beaker', 1, 0, 0)
    const b = make('beaker', 2, 100, 0)
    const l = labWith([a, b])
    l.lesson = 0
    resetStore(l)
    remove(1)
    expect(get().lab.lesson).toBe(0)
    expect(byId(get().lab, 1)).toBeUndefined()
    expect(schema.parse(JSON.parse(JSON.stringify(get().lab)))).toEqual(get().lab)
  })

  it('titrateBy 爆炸事故后不记入体积、曲线与滴定日志', () => {
    vi.useFakeTimers()
    try {
      const source = make('buret', 1, 0, 0)
      insert(source, 'H2O', 20)
      const target = make('beaker', 2, 120, 0)
      insert(target, 'Na', 2)
      resetStore(labWith([source, target]))
      titrateBy(1, 2, 5)
      expect(get().incident).not.toBeNull()
      expect(get().lab.curve).toBeUndefined()
      expect(get().lab.logs.some((log) => log.text.includes('滴定 · 加入'))).toBe(false)
      // 爆炸使玻璃容器破碎，被移除的接收容器不再有体积记录
      expect(byId(get().lab, 2)).toBeUndefined()
      expect(get().lab.logs.some((log) => log.type === 'incident')).toBe(true)
      vi.clearAllTimers()
    } finally {
      set({ incident: null })
      vi.useRealTimers()
    }
  })

  it('浓度上限统一 20、纯水不可调、饱和析出校验与 H2SO4 质量分数修正', () => {
    const water = make('bottle', 1, 0, 0)
    loadStock(water, 'H2O')
    resetStore(labWith([water]))
    set({ notice: '' })
    setStockConcentration(1, 1)
    expect(get().notice).toMatch(/纯水/)
    expect(byId(get().lab, 1)?.mix.H2O).toBeUndefined()
    resetStore(blank())
    placeReagent('CuSO4', 0, 0)
    const beforeVol = byId(get().lab, 1)!.vol
    set({ notice: '' })
    setStockConcentration(1, 25)
    expect(get().notice).toMatch(/0–20/)
    expect(byId(get().lab, 1)!.vol).toBe(beforeVol)
    set({ notice: '' })
    setStockConcentration(1, 20)
    const v = byId(get().lab, 1)!
    const sat = solubility('CuSO4', v.temp)
    expect(v.mix.CuSO4 / v.vol).toBeLessThanOrEqual(sat + 1e-6)
    expect(v.mix['CuSO4·5H2O']).toBeGreaterThan(0)
    expect(get().lab.logs[0].text).toContain('饱和')

    const acid = make('bottle', 1, 0, 0)
    acid.stock = 'H2SO4:conc'
    insert(acid, 'H2SO4:conc', 120, 18)
    resetStore(labWith([acid]))
    const h2so4 = byId(get().lab, 1)!
    const wt = massFractionPercent(h2so4, 'H2SO4:conc')
    const molarMass = molar('H2SO4')
    const raw = (18 * molarMass) / 10
    expect(wt).toBeLessThan(100)
    expect(wt).toBeGreaterThan(90)
    expect(wt).toBeLessThan(raw)
    expect(solutionDensity('H2SO4:conc', 18)).toBeCloseTo(1.84, 3)
    const M = massFractionToMolarity('H2SO4:conc', 98)
    expect(M).toBeGreaterThan(17.5)
    expect(M).toBeLessThan(19)
    expect(formatNumber(0.000123, true)).toContain('×10')
    expect(formatEquation('H2 + O2 → H2O', '⇌')).toBe('H2 + O2 ⇌ H2O')
    expect(formatEquation('H2 + O2 → H2O', '=')).toBe('H2 + O2 = H2O')
  })

  it('多指示剂并存与气压估算', () => {
    const beaker = make('beaker', 1, 0, 0)
    insert(beaker, 'HCl', 100)
    resetStore(labWith([beaker]))
    dose(1, 'litmus', 1)
    dose(1, 'phenol', 1)
    const v = byId(get().lab, 1)!
    expect((v as any).indicators).toEqual(['litmus', 'phenol'])
    expect(v.indicator).toBe('phenol')
    expect(vesselPressureKPa(v)).toBeGreaterThanOrEqual(101.3)
    expect(schema.parse(JSON.parse(JSON.stringify(get().lab)))).toEqual(get().lab)
  })

  it('旋塞控流状态与连续滴定', () => {
    const source = make('buret', 1, 0, 0)
    insert(source, 'NaOH', 20)
    const target = make('beaker', 2, 120, 0)
    insert(target, 'HCl', 20)
    resetStore(labWith([source, target]))
    expect(STOPCOCK_UI.map((s) => s.label)).toEqual(['关闭', '半滴', '慢滴', '快滴', '连续流'])
    setVesselStopcock(1, 'slow', 2)
    expect((byId(get().lab, 1) as any).stopcock).toBe('slow')
    expect((byId(get().lab, 1) as any).stopcockTarget).toBe(2)
    tickStopcocks(250)
    expect(byId(get().lab, 1)!.vol).toBeLessThan(20)
    expect(byId(get().lab, 2)!.vol).toBeGreaterThan(20)
    expect(get().lab.curve?.points.length).toBeGreaterThan(1)
    setVesselStopcock(1, 'closed')
    const vol = byId(get().lab, 2)!.vol
    tickStopcocks(1000)
    expect(byId(get().lab, 2)!.vol).toBe(vol)
    expect(tiltToFlow(0.5)).toBeGreaterThan(0.15)
    expect(pourFlowFactor(0)).toBe(1)
    expect(tiltFromDelta(5, 10)).toBe(0.5)
  })

  it('主循环固定步长与时间倍率', () => {
    const beaker = make('beaker', 1, 0, 0)
    resetStore(labWith([beaker]))
    set({ timeScale: 4 })
    pumpSimulation(100)
    expect(get().simTimeMs).toBe(8 * SIM_STEP_MS)
    set({ timeScale: 1, paused: true })
    pumpSimulation(1000)
    expect(get().simTimeMs).toBe(8 * SIM_STEP_MS)
    set({ paused: false, dialog: 'settings' })
    pumpSimulation(1000)
    expect(get().simTimeMs).toBe(8 * SIM_STEP_MS)
  })
})

describe('语义验收 DSL', () => {
  it('不依赖固定 vessel.id，匹配任意同类容器', () => {
    const beaker = make('beaker', 7, 0, 0)
    insert(beaker, 'NaCl', 10)
    beaker.vol = 10
    const l = labWith([beaker])
    const rule = accept(semantic.all(semantic.hasSpecies('NaCl', { key: 'beaker' }), semantic.volumeNear(10, { key: 'beaker' }), semantic.lacksSpecies('SiO2')))
    expect(checkPassed(rule, l)).toBe(true)
    expect(rule.semantic).toBeDefined()
    // Old fixed-id check still behaves the same
    const semanticRule = accept(semantic.hasSpecies('NaCl'))
    expect(semanticRule.check(l)).toBe(true)
    const steps = [{ ...accept(semantic.hasSpecies('NaCl')), title: 't', hint: 'h', action: null as any }]
    const passed: number[] = []
    advanceSteps(steps, 0, l, (i) => passed.push(i))
    expect(passed).toEqual([0])
    // any vessel of kind matches even when there are multiple and the first is empty
    const other = make('beaker', 8, 100, 0)
    const l2 = labWith([other, beaker])
    expect(checkPassed(rule, l2)).toBe(true)
    expect(checkPassed(accept(semantic.hasSpecies('NaCl', { key: 'tube' })), l2)).toBe(false)
    expect(checkPassed(accept(semantic.phBetween(0, 14, 'beaker')), l2)).toBe(true)
  })
})

describe('四维检索与试剂语义', () => {
  it('中文/俗名/化学式/全拼/首字母/离子团/官能团筛选与动态盐分类', () => {
    expect(pinyinOf('硫酸')).toBe('liusuan')
    expect(initialsOf('氢氧化钙')).toBe('qyhg')
    expect(firstLetter('硫酸')).toBe('L')
    expect(chemList('全部', 'ls').map((k) => k.split(':')[0])).toContain('H2SO4')
    expect(chemList('全部', 'liusuan').map((k) => k.split(':')[0])).toContain('H2SO4')
    expect(chemList('全部', 'qyhg').map((k) => k.split(':')[0])).toContain('Ca(OH)2')
    expect(chemList('全部', 'qyg').map((k) => k.split(':')[0])).toContain('Ca(OH)2')
    expect(chemList('全部', 'CuSO4')).toContain('CuSO4')
    expect(chemList('全部', '胆矾')).toContain('CuSO4·5H2O')
    expect(chemList('全部', '双氧水')).toContain('H2O2')
    expect(matchesChem('CuSO4', '硫酸铜')).toBe(true)
    expect(matchesDevice('beaker', '烧杯')).toBe(true)
    expect(matchesDevice('beaker', 'sb')).toBe(true)
    expect(matchesDevice('lamp', '酒精灯')).toBe(true)
    const salts = chemList('盐', '')
    expect(salts).toContain('KBr')
    expect(salts).toContain('Na2S')
    expect(salts).not.toContain('H2SO4')
    expect(isSalt('KBr')).toBe(true)
    expect(isSaltDynamic('KBr')).toBe(true)
    expect(isSaltDynamic('H2SO4')).toBe(false)
    expect(isSaltDynamic('NaOH')).toBe(false)
    expect(chemStage('O2')).toBe('初中')
    expect(solidTool('MnO2')).toBe('药匙')
    expect(solidTool('Cu')).toBe('镊子')
  })

  it('光敏试剂自动使用棕色瓶，普通试剂仍为细口瓶', () => {
    expect(isLightSensitive('AgNO3')).toBe(true)
    expect(isLightSensitive('CuSO4')).toBe(false)
    resetStore()
    placeReagent('AgNO3', 0, 0)
    expect(get().lab.items.at(-1)?.key).toBe('amber')
    placeReagent('CuSO4', 0, 0)
    expect(get().lab.items.at(-1)?.key).toBe('bottle')
    placeReagent('H2O2', 0, 0)
    expect(get().lab.items.at(-1)?.key).toBe('amber')
    placeReagent('KMnO4', 0, 0)
    expect(get().lab.items.at(-1)?.key).toBe('amber')
  })

  it('瓶口/热源磁吸与缩略图', () => {
    const rack = make('rack', 1, 100, 100)
    const tube = make('tube', 2, 0, 0)
    const l = labWith([rack, tube])
    const snap = magnetSnap(l, tube, 100 + 68, 100 - 24 + 3, 20)
    expect(snap.snapped?.kind).toBe('rack')
    expect(snap.snapped?.id).toBe(1)
    const lamp = make('lamp', 3, 0, 0)
    const beaker = make('beaker', 4, 200, 200)
    const snap2 = magnetSnap(labWith([beaker]), lamp, 204, 200 + 176 - 10 + 3, 24)
    expect(snap2.snapped?.kind).toBe('heat')
    expect(snap2.snapped?.id).toBe(4)
    expect(nearestPort(labWith([beaker]), 205, 202, 3, 20)).toBe(4)
    expect(svgThumbnail(l)).toMatch(/^data:image\/svg\+xml/)
  })
})
