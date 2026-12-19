import { describe, expect, it } from 'vitest'
import * as sim from '../src/core-sim'

const pack = {
  packVersion: 1 as const,
  packId: 'live-demo',
  name: '演示扩展',
  species: [
    { id: 'PNa', formula: 'NaCl', name: '演示钠盐', pinyin: '', molarMass: 58.44, phase: 'aq' as const, charge: 0 },
    { id: 'PNaIon', formula: 'Na', name: '演示钠离子', pinyin: '', molarMass: 22.99, phase: 'aq' as const, charge: 1 },
    { id: 'PClIon', formula: 'Cl', name: '演示氯离子', pinyin: '', molarMass: 35.45, phase: 'aq' as const, charge: -1 },
  ],
  rules: [
    {
      id: 'p-r1',
      category: 'neutralization' as const,
      lhs: { PNa: 1 },
      rhs: { PNaIon: 1, PClIon: 1 },
      baseRate: 1,
      activationFactor: 1,
      deltaH_kJPerMol: 0,
    },
  ],
}

describe('插件包与 core-sim 运行时真正联通', () => {
  it('安装插件后新物种/新规则进入 SPECIES/RULES_V2 并参与反应，卸载后移除', () => {
    sim.clearInstalledPacks()
    expect(sim.getSpecies('PNa')).toBeUndefined()
    expect(sim.getRule('p-r1')).toBeUndefined()
    const result = sim.installPack(pack)
    expect(result.ok).toBe(true)
    expect(result.installed).toMatchObject({ species: 3, rules: 1 })
    expect(sim.getSpecies('PNa')?.name).toBe('演示钠盐')
    expect(sim.allSpecies().some((s) => s.id === 'PNa')).toBe(true)
    expect(sim.searchSpecies('演示钠盐').some((s) => s.id === 'PNa')).toBe(true)
    expect(sim.getRule('p-r1')).toBeDefined()
    expect(sim.allRules().some((r) => r.id === 'p-r1')).toBe(true)

    let state = sim.createWorld('插件反应')
    state = sim.applyCommand(state, { type: 'add-vessel', vessel: sim.createVessel('beaker', 1, 0, 0) }).state
    state = sim.applyCommand(state, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 10 }).state
    const applied = sim.applyCommand(state, { type: 'add-species', vesselId: 1, speciesId: 'PNa', mmol: 1 })
    expect(applied.state.vessels[0].chem.aqueous?.species.PNaIon ?? 0).toBeGreaterThan(0.005)
    expect(applied.state.vessels[0].chem.aqueous?.species.PClIon ?? 0).toBeGreaterThan(0.005)
    expect(applied.state.vessels[0].chem.aqueous?.species.PNa ?? 0).toBeLessThan(0.999)
    expect(applied.events.some((e) => e.ruleId === 'p-r1')).toBe(true)

    sim.clearInstalledPacks()
    expect(sim.getSpecies('PNa')).toBeUndefined()
    expect(sim.getRule('p-r1')).toBeUndefined()
    expect(sim.allRules().some((r) => r.id === 'p-r1')).toBe(false)
  })
})