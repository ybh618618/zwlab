import { expect, it } from 'vitest'
import { devices } from '../src/model/apparatus'
import { buildModel } from '../src/model/three/models'
import { innerRadius, vesselProfile, wallGeometry } from '../src/model/three/vessels'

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

it('中空容器在杯口连起内外壁，杯底和液体都位于器材内部', () => {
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
    geometry.dispose()
  }
})
