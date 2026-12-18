import { describe, expect, it } from 'vitest'
import { colorBetween, lerp, transferDuration, transferFrame } from '../src/model/transferView'

const modes = ['倾倒', '过滤', '蒸馏', '滴加', '移取'] as const
describe('转移动效时间轴', () => {
  it.each(modes)('%s的用量进度单调，开始和结束没有残留液流', (mode) => {
    expect(transferFrame(mode, -1)).toMatchObject({ inlet: 0, outlet: 0, flow: 0, approach: 0 })
    expect(transferFrame(mode, 2)).toMatchObject({ inlet: 1, outlet: 1, flow: 0, approach: 0 })
    for (let i = 1; i <= 100; i++) {
      const prev = transferFrame(mode, (i - 1) / 100),
        next = transferFrame(mode, i / 100)
      expect(next.inlet).toBeGreaterThanOrEqual(prev.inlet)
      expect(next.outlet).toBeGreaterThanOrEqual(prev.outlet)
      expect(next.inlet).toBeGreaterThanOrEqual(next.outlet)
    }
  })
  it('过滤先出现进液，再在接收容器增加液位', () => {
    const f = transferFrame('过滤', 0.46)
    expect(f.flow).toBeGreaterThan(0)
    expect(f.outlet).toBeLessThan(f.inlet)
    expect(lerp(5, 15, f.outlet)).toBeGreaterThan(5)
  })
  it('大体积倾倒较慢而单滴较短，色变使用画面插值', () => {
    expect(transferDuration('倾倒', 120, false)).toBeGreaterThan(transferDuration('倾倒', 10, false))
    expect(transferDuration('滴加', 0.05, false)).toBeLessThan(transferDuration('滴加', 0.5, false))
    expect(colorBetween('#000', '#fff', 0.5)).toBe('#808080')
  })
})
