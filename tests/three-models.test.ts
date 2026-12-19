import { expect, it } from 'vitest'
import { devices } from '../src/core-sim'
import { buildModel } from '../src/renderer-3d/models'
import { innerRadius, vesselProfile, wallGeometry } from '../src/renderer-3d/vessels'

it('每一种器材都有可绘制、坐标有限的三维网格', () => {
  for (const key of Object.keys(devices)) {
    const model = buildModel(key)
    expect(model.size, key).toBeGreaterThan(0)
    for (const geometry of model.values()) {
      expect(geometry?.getAttribute('position').count, key).toBeGreaterThan(2)
      expect([...geometry.getAttribute('position').array].every(Number.isFinite), key).toBe(true)
      expect([...geometry.getAttribute('normal').array].every(Number.isFinite), key).toBe(true)
      geometry.dispose()
    }
  }
})

it('新增器材模型（滴定管夹、启普发生器、电流表、电压表、盐桥、布氏漏斗、U形管、蓝钴玻璃）及未知键安全兜底', () => {
  for (const key of ['buretClamp', 'kipp', 'ammeter', 'voltmeter', 'saltBridge', 'buchner', 'uTube', 'cobaltGlass']) {
    const model = buildModel(key)
    expect(model.size, key).toBeGreaterThan(0)
    for (const geometry of model.values()) {
      expect(geometry.getAttribute('position').count, key).toBeGreaterThan(2)
      expect([...geometry.getAttribute('position').array].every(Number.isFinite), key).toBe(true)
      expect([...geometry.getAttribute('normal').array].every(Number.isFinite), key).toBe(true)
      geometry.dispose()
    }
  }
  const fallback = buildModel('__unknown_device__')
  expect(fallback).toBeInstanceOf(Map)
  for (const g of fallback.values()) g.dispose()
})

it('中空容器在杯口连起内外壁，杯底和液体都位于器材内部且径向分段为 48', () => {
  for (const key of ['beaker', 'flask', 'tube', 'round', 'vol', 'water', 'gasWash', 'sep']) {
    const p = vesselProfile(key)
    const [out, h] = p.outer.at(-1)!
    const [inside, lip] = p.inner.at(-1)!
    expect(lip, key).toBe(h)
    expect(inside, key).toBeLessThan(out)
    expect(p.inner[0][1], key).toBeGreaterThan(p.outer[0][1])
    expect(innerRadius(p, lip - 1), key).toBeGreaterThan(1)
    const geometry = wallGeometry(p)
    expect(geometry.index?.count, key).toBeGreaterThan(0)
    // 48 radial segments => vertex count is at least 49 * profile rings
    expect(geometry.getAttribute('position').count, key).toBeGreaterThanOrEqual(49 * (p.outer.length + p.inner.length))
    geometry.dispose()
  }
})
