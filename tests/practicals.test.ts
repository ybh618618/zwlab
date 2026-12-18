import { beforeEach, describe, expect, it, vi } from 'vitest'
import { practicals, startTask } from '../src/model/practicals'
import {
  applyTool,
  byId,
  commit,
  dose,
  evaporateBy,
  get,
  link,
  pour,
  schema,
  trigger,
  tickHeating,
  toggleLamp,
  undo,
  update,
} from '../src/model/store'
import { pH } from '../src/model/engine'
vi.stubGlobal('window', globalThis)
const lab = () => get().lab
const done = (i: number) => {
  expect(practicals[i].test(lab()), practicals[i].name).toBeTruthy()
  expect(schema.parse(JSON.parse(JSON.stringify(lab())))).toEqual(lab())
}
beforeEach(() => {
  vi.useFakeTimers()
})
describe('综合实践', () => {
  it('各项初始装置均有效且未预先通过', () => {
    practicals.forEach((p, i) => {
      startTask(i)
      expect(p.test(lab())).toBeFalsy()
      schema.parse(lab())
    })
  })
  it('粗盐提纯及撤销重做', () => {
    startTask(1)
    pour(1, 2, '过滤', 80)
    evaporateBy(2, 80)
    done(1)
    undo()
    expect(byId(lab(), 2)?.vol).toBe(80)
    undo(false)
    done(1)
  })
  it('制取并检验二氧化碳', () => {
    startTask(2)
    link(1, 2)
    dose(1, 'HCl', 10)
    done(2)
  })
  it('观察氧气收集无需执行木条检验', () => {
    startTask(3)
    link(1, 2)
    dose(1, 'H2O2', 10)
    done(3)
  })
  it('移取与定容', () => {
    startTask(4)
    pour(1, 3, '移取', 10)
    pour(3, 2, '倾倒', 10)
    update(2, (t) => {
      t.vol = t.cap
    })
    done(4)
  })
  it('蒸馏水', () => {
    startTask(5)
    pour(1, 2, '蒸馏', 30)
    done(5)
  })
  it('加热沉淀', () => {
    startTask(6)
    dose(1, 'NaOH', 40)
    applyTool(2, 1)
    toggleLamp(2)
    for (let i = 0; i < 4; i++) tickHeating()
    done(6)
  })
  it('焰色检验', () => {
    startTask(7)
    for (const i of [1, 2, 3]) applyTool(4, i)
    done(7)
  })
  it('金属置换并过滤', () => {
    startTask(8)
    dose(1, 'Zn', 1)
    pour(1, 2, '过滤', 10)
    done(8)
  })
  it('指示剂比较', () => {
    startTask(9)
    dose(1, 'litmus', 1)
    dose(2, 'litmus', 1)
    done(9)
    expect(pH(lab().items[1])).toBe(13)
  })
  it('数据导入时拒绝未知器材与负用量', () => {
    startTask(1)
    expect(() => schema.parse({ ...lab(), items: [{ ...lab().items[0], key: 'nope' }] })).toThrow()
    expect(() => schema.parse({ ...lab(), items: [{ ...lab().items[0], vol: -1 }] })).toThrow()
  })
  it('电解水产生正确的物质的量比', () => {
    startTask(1)
    commit((l) => {
      const v = l.items[0]
      v.mix = {}
      trigger(v, l, '通电')
    })
    const { H2, O2 } = lab().items[0].mix
    expect(H2 / O2).toBe(2)
  })
})
