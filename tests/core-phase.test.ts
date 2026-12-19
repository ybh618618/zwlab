import { describe, expect, it } from 'vitest'
import * as sim from '../src/core-sim'
const apply = (s: sim.WorldState, cmd: sim.Command) => sim.applyCommand(s, cmd)
describe('phase classification and H2O2', () => {
  it('classifies catalog phases consistently', () => {
    expect(sim.classifySpecies('H2O')).toBe('water')
    expect(sim.classifySpecies('H2O2')).toBe('aq')
    expect(sim.classifySpecies('C2H5OH')).toBe('aq')
    expect(sim.classifySpecies('CH3COOH')).toBe('aq')
    expect(sim.classifySpecies('Br2:CCl4')).toBe('org')
    expect(sim.classifySpecies('I2:CCl4')).toBe('org')
    expect(sim.classifySpecies('C6H12O6')).toBe('s')
    expect(sim.classifySpecies('C6H5OH')).toBe('s')
    expect(sim.classifySpecies('NaCl:s')).toBe('s')
    expect(sim.classifySpecies('O2')).toBe('g')
  })
  it('H2O2 solution enters aqueous phase and decomposes to O2 with MnO2', () => {
    let s = sim.createWorld('h2o2')
    s = apply(s, { type: 'add-vessel', vessel: sim.createVessel('beaker', 1, 0, 0) }).state
    s = apply(s, { type: 'add-species', vesselId: 1, speciesId: 'MnO2', mmol: 0.2 }).state
    s = apply(s, { type: 'add-species', vesselId: 1, speciesId: 'H2O2', volumeMl: 20, concentrationM: 0.5 }).state
    let v = s.vessels[0]
    expect(v.chem.aqueous?.species.H2O2 ?? 0).toBeGreaterThan(5)
    for (let i = 0; i < 30; i++) s = sim.stepWorldWithEvents(s, 50).state
    v = s.vessels[0]
    expect((v.chem.gasMmol.O2 ?? 0) + (v.chem.aqueous?.species.O2 ?? 0)).toBeGreaterThan(0)
  })
})
