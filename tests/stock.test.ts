import { expect, it } from 'vitest'
import { chemicals, indicators } from '../src/model/chemistry'
import { gases, solids } from '../src/model/engine'
import { shelfSample } from '../src/model/stock'

it('所有试剂图标使用实际的装载状态，包括两种气体容器、固体和指示剂', () => {
  for (const [key, c] of Object.entries(chemicals)) {
    const v = shelfSample('', key)
    expect(v.stock).toBe(key)
    if (c.phase === 'g') {
      expect(v.key).toBe('gasBag')
      expect(gases(v)).toEqual([key])
      const jar = shelfSample('', key, true)
      expect(jar).toMatchObject({ key: 'jar', sealed: true })
      expect(gases(jar)).toEqual([key])
    } else if (c.phase === 's') {
      expect(v).toMatchObject({ key: 'wide', sealed: true })
      expect(solids(v)).toEqual([key])
    } else {
      // Light-sensitive liquids are automatically stocked in amber bottles.
      expect(['bottle', 'amber']).toContain(v.key)
      expect(v).toMatchObject({ sealed: true })
      if (v.key === 'amber') expect(['AgNO3', 'H2O2', 'HNO3:conc', 'Cl2:aq', 'Br2:aq', 'Br2', 'I2:aq', 'KMnO4', 'HClO', 'O3:aq']).toContain(key)
      expect(v.vol).toBeGreaterThan(0)
    }
  }
  for (const key of Object.keys(indicators))
    expect(shelfSample('', key)).toMatchObject({ key: 'dripBottle', sealed: true, indicator: key })
})
