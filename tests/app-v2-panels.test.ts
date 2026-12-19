import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  ALL_SPECIES,
  ORGANIC_SPECIES,
  applyCommand,
  createVessel,
  createWorld,
  defaultConcentrationOf,
  getSpecies,
  molarMassOf,
  speciesByIon,
  type Command,
  type WorldState,
  type WorldVessel,
} from '../src/core-sim'
import type { AddSpeciesOptions, V2LogEntry } from '../src/app-v2/contracts'
import {
  APPARATUS_CATEGORIES,
  APPARATUS_CATEGORY_ORDER,
  APPARATUS_TOTAL,
  CRACK_PRESSURE_KPA,
  GAS_ML_PER_MMOL,
  INDICATOR_CHOICES,
  ION_FILTERS,
  NB_APPARATUS_CATEGORIES,
  NB_KIT_CATEGORIES,
  NB_PHASE_PILLS,
  NB_QUICK_KITS,
  NB_REAGENT_CATEGORIES,
  ORGANIC_TOTAL,
  SENSOR_CHOICES,
  SPECIES_GROUPS,
  SPECIES_PHASE_FILTERS,
  SPECIES_TOTAL,
  WATER_ML_PER_MMOL,
  addInputModeOf,
  amountFieldLabel,
  apparatusCategoryLabel,
  apparatusEntries,
  bottleKindOf,
  candidateTargets,
  defaultAddForm,
  defaultTransferVolume,
  emptyInspectorHint,
  filterApparatus,
  filterNbApparatus,
  filterNbKits,
  filterNbSpecies,
  filterSpecies,
  filterSummary,
  formatConcentration,
  formatMmol,
  formatVolume,
  nudgeTargets,
  placeQuickKit,
  planAddSpecies,
  planPour,
  sensorLabel,
  sensorReadings,
  speciesPhaseLabel,
  summarizeSelection,
  summarizeVessel,
  trimNumber,
  vesselStatus,
} from '../src/app-v2/panels/logic'
import { SupplyPanel } from '../src/app-v2/panels/SupplyPanel'
import { ApparatusArtworkSvg, KitPreviewSvg } from '../src/app-v2/panels/ApparatusSvg'
import { EmptyVesselView, InspectorPanel, MultiVesselView, VesselDetailView } from '../src/app-v2/panels/InspectorPanel'
import { AddSpeciesDialog, TransferDialog } from '../src/app-v2/panels/dialogs'

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function vessel(key: string, id = 1, x = 0, y = 0): WorldVessel {
  return createVessel(key, id, x, y)
}

function addAqueous(target: WorldVessel, volumeMl: number, species: Record<string, number> = {}): WorldVessel {
  target.chem.aqueous = { solvent: 'water', volumeMl, density: 1, species: { ...species } }
  return target
}

function addOrganic(target: WorldVessel, volumeMl: number, species: Record<string, number> = {}): WorldVessel {
  target.chem.organic = { solvent: 'organic', volumeMl, density: 1.6, species: { ...species } }
  return target
}

function addSolid(target: WorldVessel, speciesId: string, mmol: number): WorldVessel {
  target.chem.solids.push({ speciesId, mmol, morphology: 'powder', surfaceAreaFactor: 1, settlingProgress: 0 })
  return target
}

/**
 * Mirror of the runtime store's actions.addSpecies() option -> core-sim command mapping
 * (src/app-v2/state/store.ts). Used to prove the dialog's AddSpeciesOptions really execute
 * against core-sim WorldState.
 */
function storeAddCommand(vesselId: number, speciesId: string, options: AddSpeciesOptions): Command {
  const spec = getSpecies(speciesId)!
  const command: Record<string, unknown> = { type: 'add-species', vesselId, speciesId, recordExposure: true }
  if (spec.phase === 's') {
    command.mmol = options.mmol ?? (options.grams !== undefined ? (options.grams / Math.max(1e-9, molarMassOf(speciesId))) * 1000 : 1)
  } else if (spec.phase === 'g') {
    if (options.volumeMl !== undefined && options.mmol === undefined && options.concentrationM === undefined) {
      command.mmol = (options.volumeMl / 24000) * 1000
    } else {
      command.mmol = options.mmol ?? 1
    }
  } else {
    if (options.volumeMl !== undefined) command.volumeMl = options.volumeMl
    if (options.mmol !== undefined) command.mmol = options.mmol
    else if (options.concentrationM !== undefined) command.concentrationM = options.concentrationM
    else if (spec.phase === 'aq' && options.volumeMl !== undefined && speciesId !== 'H2O') {
      command.concentrationM = defaultConcentrationOf(speciesId) ?? 1
      command.mmol = (defaultConcentrationOf(speciesId) ?? 1) * options.volumeMl
    }
    if (speciesId === 'H2O' && options.volumeMl === undefined) command.volumeMl = (options.mmol ?? 1) * 0.018
  }
  return command as unknown as Command
}

function addVesselToWorld(world: WorldState, key: string, id: number): WorldState {
  return applyCommand(world, { type: 'add-vessel', vessel: createVessel(key, id, 0, 0) }).state
}

// ---------------------------------------------------------------------------
// apparatus shelf
// ---------------------------------------------------------------------------

describe('apparatus shelf (core-sim APPARATUS_SPECS)', () => {
  it('exposes the full 77-device catalogue with unique keys and category labels', () => {
    const entries = apparatusEntries()
    expect(APPARATUS_TOTAL).toBe(77)
    expect(entries).toHaveLength(77)
    expect(new Set(entries.map((entry) => entry.key)).size).toBe(77)
    for (const entry of entries) {
      expect(entry.spec.name.length).toBeGreaterThan(0)
      expect(apparatusCategoryLabel(entry.spec.category)).not.toBe('器材')
    }
    // category chips cover every category with a non-zero count, totals add up
    expect(APPARATUS_CATEGORIES.map((item) => item.id)).toEqual(['all', ...APPARATUS_CATEGORY_ORDER])
    expect(APPARATUS_CATEGORIES[0].count).toBe(77)
    expect(APPARATUS_CATEGORIES.slice(1).reduce((sum, item) => sum + item.count, 0)).toBe(77)
    expect(APPARATUS_CATEGORIES.find((item) => item.id === 'container')?.count).toBe(13)
    expect(APPARATUS_CATEGORIES.every((item) => item.count > 0)).toBe(true)
  })

  it('filters by Chinese name, key, help text and category label', () => {
    expect(filterApparatus('烧杯').map((entry) => entry.key)).toContain('beaker')
    expect(filterApparatus('beaker').map((entry) => entry.key)).toContain('beaker')
    expect(filterApparatus('分液漏斗').map((entry) => entry.key)).toContain('sep')
    expect(filterApparatus('蒸馏烧瓶').map((entry) => entry.key)).toContain('distill')
    // category label is searchable (e.g. "加热" matches lamp/burner/hotplate/bath)
    const heating = filterApparatus('加热')
    expect(heating.map((entry) => entry.key)).toEqual(expect.arrayContaining(['lamp', 'burner', 'hotplate', 'bath']))
    expect(heating.every((entry) => entry.spec.category === 'heating' || entry.spec.help?.includes('加热') || entry.spec.name.includes('加热'))).toBe(true)
  })

  it('filters by category and combines with text query', () => {
    const containers = filterApparatus('', 'container')
    expect(containers).toHaveLength(13)
    expect(containers.every((entry) => entry.spec.category === 'container')).toBe(true)
    expect(containers.map((entry) => entry.key)).toEqual(expect.arrayContaining(['beaker', 'tube', 'flask', 'round']))
    expect(filterApparatus('漏斗', 'separation').map((entry) => entry.key)).toContain('funnel')
    expect(filterApparatus('烧杯', 'heating')).toHaveLength(0)
    expect(filterApparatus('不存在的器材xyz')).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// reagent shelf
// ---------------------------------------------------------------------------

describe('reagent shelf (core-sim ALL_SPECIES + searchSpecies)', () => {
  it('lists all 420 species including the 44 organic / supporting reagents', () => {
    expect(SPECIES_TOTAL).toBe(420)
    expect(ALL_SPECIES).toHaveLength(420)
    expect(ORGANIC_TOTAL).toBe(44)
    expect(ORGANIC_SPECIES).toHaveLength(44)
    expect(filterSpecies('')).toHaveLength(420)

    const organic = filterSpecies('', { phase: 'organic' })
    expect(organic).toHaveLength(44)
    expect(new Set(organic.map((spec) => spec.id))).toEqual(new Set(ORGANIC_SPECIES.map((spec) => spec.id)))
    // not just the legacy 313 inorganic list
    for (const id of ['C2H5OH', 'CH3COOH', 'CH3COOC2H5', 'C6H12O6', 'C6H5OH', 'Br2:CCl4', 'I2:CCl4', 'Ag(NH3)2OH', 'Cu(OH)2', 'KMnO4']) {
      expect(organic.map((spec) => spec.id)).toContain(id)
    }
    expect(ORGANIC_SPECIES.every((spec) => !!spec.name && !!spec.formula && !!spec.pinyin)).toBe(true)
  })

  it('searches by Chinese name, pinyin, initials, formula and alias via searchSpecies', () => {
    expect(filterSpecies('乙醇')[0]?.id).toBe('C2H5OH')
    expect(filterSpecies('yichun').map((spec) => spec.id)).toContain('C2H5OH')
    // pinyin initials (e.g. "y c" -> yc) should still surface 乙醇
    expect(filterSpecies('yc').map((spec) => spec.id)).toContain('C2H5OH')
    expect(filterSpecies('C2H5OH')[0]?.id).toBe('C2H5OH')
    expect(filterSpecies('c2h5oh')[0]?.id).toBe('C2H5OH')
    expect(filterSpecies('ch3cooh').map((spec) => spec.id)).toContain('CH3COOH')
    expect(filterSpecies('硫酸铜').map((spec) => spec.id)).toContain('CuSO4')
    expect(filterSpecies('硫酸铜').map((spec) => spec.id)).toContain('CuSO4·5H2O')
    expect(filterSpecies('醋酸').map((spec) => spec.id)).toContain('CH3COOH')
    expect(filterSpecies('氯化钠').map((spec) => spec.id)).toContain('NaCl')
    expect(filterSpecies('绝对不存在的试剂名zzz')).toHaveLength(0)
  })

  it('combines text search with phase / organic / group / ion filters', () => {
    expect(filterSpecies('硫酸铜', { phase: 'organic' })).toHaveLength(0)
    expect(filterSpecies('乙醇', { phase: 'organic' })[0]?.id).toBe('C2H5OH')
    expect(filterSpecies('乙醇', { phase: 'aq' }).map((spec) => spec.id)).not.toContain('C2H5OH')

    const solids = filterSpecies('', { phase: 's' })
    expect(solids.length).toBe(ALL_SPECIES.filter((spec) => spec.phase === 's').length)
    expect(solids.every((spec) => spec.phase === 's')).toBe(true)
    expect(solids.map((spec) => spec.id)).toEqual(expect.arrayContaining(['I2', 'Zn', 'CuSO4:s', 'C6H12O6']))

    const organicSolids = filterSpecies('', { phase: 'organic', group: '有机物' })
    expect(organicSolids.length).toBeGreaterThan(10)
    expect(organicSolids.every((spec) => spec.group === '有机物' || (spec.functionalGroups ?? []).includes('有机物'))).toBe(true)
    expect(organicSolids.every((spec) => ORGANIC_SPECIES.some((item) => item.id === spec.id))).toBe(true)

    const gases = filterSpecies('', { group: '气体' })
    expect(gases.length).toBeGreaterThan(10)
    expect(gases.every((spec) => spec.group === '气体')).toBe(true)
    expect(gases.map((spec) => spec.id)).toEqual(expect.arrayContaining(['O2', 'CO2', 'NH3', 'H2']))

    const sodium = filterSpecies('', { ion: 'Na+' })
    expect(sodium.length).toBe(speciesByIon('Na+').length)
    expect(sodium.map((spec) => spec.id)).toContain('NaCl')
    expect(filterSpecies('氯化钠', { ion: 'Cl-' }).map((spec) => spec.id)).toContain('NaCl')
    expect(filterSpecies('氯化钠', { ion: 'Cu2+' })).toHaveLength(0)

    // organic + group + query all intersect
    const ethanolOnly = filterSpecies('乙醇', { phase: 'organic', group: '有机物' })
    expect(ethanolOnly.map((spec) => spec.id)).toContain('C2H5OH')
    expect(ethanolOnly.every((spec) => ORGANIC_SPECIES.some((item) => item.id === spec.id))).toBe(true)
  })

  it('exposes filter metadata for the UI chips', () => {
    const phaseIds = SPECIES_PHASE_FILTERS.map((item) => item.id)
    expect(phaseIds).toEqual(['all', 'organic', 'aq', 'l', 's', 'g', 'org'])
    expect(SPECIES_PHASE_FILTERS.find((item) => item.id === 'all')?.count).toBe(420)
    expect(SPECIES_PHASE_FILTERS.find((item) => item.id === 'organic')?.count).toBe(44)
    for (const item of SPECIES_PHASE_FILTERS) expect(item.count).toBeGreaterThan(0)
    expect(SPECIES_GROUPS).toEqual(expect.arrayContaining(['常用', '有机物', '单质', '氧化物', '酸', '碱', '盐', '固体', '气体', '溶液']))
    expect(ION_FILTERS[0].value).toBe('all')
    for (const item of ION_FILTERS.slice(1)) {
      expect(item.count).toBe(speciesByIon(item.value).length)
      expect(item.count).toBeGreaterThan(0)
    }
    expect(ION_FILTERS.map((item) => item.value)).toEqual(expect.arrayContaining(['Na+', 'Cl-', 'SO4^2-', 'Cu2+', 'Fe3+']))
    expect(filterSummary(44, '', { phase: 'organic' })).toContain('共 44 种')
    expect(filterSummary(44, '', { phase: 'organic' })).toContain('有机/配套')
    expect(filterSummary(3, '乙醇', { phase: 'all' })).toContain('“乙醇”')
    expect(speciesPhaseLabel('aq')).toBe('水溶液')
    expect(speciesPhaseLabel('org')).toBe('有机相')
    expect(speciesPhaseLabel('s')).toBe('固体')
  })
})

// ---------------------------------------------------------------------------
// add-species form planning
// ---------------------------------------------------------------------------

describe('add-species input modes and defaults', () => {
  it('picks solid / liquid / gas from the core-sim species phase', () => {
    expect(addInputModeOf('I2')).toBe('solid')
    expect(addInputModeOf('CuSO4:s')).toBe('solid')
    expect(addInputModeOf('C6H12O6')).toBe('solid')
    expect(addInputModeOf('HCl')).toBe('liquid')
    expect(addInputModeOf('C2H5OH')).toBe('liquid')
    expect(addInputModeOf('Br2:CCl4')).toBe('liquid')
    expect(addInputModeOf('H2O')).toBe('liquid')
    expect(addInputModeOf('O2')).toBe('gas')
    expect(addInputModeOf('CO2')).toBe('gas')
    expect(addInputModeOf('不存在的物质')).toBe('liquid')
  })

  it('defaults: solid 1 g, liquid 10 mL at stock molarity, gas 10 mmol, water without concentration', () => {
    expect(defaultAddForm('I2')).toEqual({ speciesId: 'I2', amount: 1 })
    expect(defaultAddForm('HCl')).toEqual({ speciesId: 'HCl', amount: 10, concentrationM: defaultConcentrationOf('HCl') })
    expect(defaultAddForm('C2H5OH')).toEqual({ speciesId: 'C2H5OH', amount: 10, concentrationM: 17.1 })
    expect(defaultAddForm('O2')).toEqual({ speciesId: 'O2', amount: 10, gasUnit: 'mmol' })
    expect(defaultAddForm('H2O')).toEqual({ speciesId: 'H2O', amount: 10 })
    expect(amountFieldLabel('solid')).toBe('质量（g）')
    expect(amountFieldLabel('liquid')).toBe('体积（mL）')
    expect(amountFieldLabel('gas', 'mmol')).toBe('物质的量（mmol）')
    expect(amountFieldLabel('gas', 'mL')).toBe('气体体积（mL）')
    expect(WATER_ML_PER_MMOL).toBe(0.018)
    expect(GAS_ML_PER_MMOL).toBe(24.45)
    expect(CRACK_PRESSURE_KPA).toBe(260)
  })

  it('solid: grams -> mmol, options carry only grams (runtime converts)', () => {
    const target = vessel('beaker')
    const plan = planAddSpecies({ speciesId: 'I2', amount: 5 }, target)
    expect(plan.ok).toBe(true)
    expect(plan.mode).toBe('solid')
    expect(plan.grams).toBe(5)
    expect(plan.mmol).toBeCloseTo((5 / 253.8) * 1000, 6)
    expect(plan.options).toEqual({ grams: 5 })
    expect(plan.options.mmol).toBeUndefined()
    expect(plan.limits.molarMass).toBeCloseTo(253.8, 3)
    expect(plan.preview).toContain('碘')
    expect(plan.preview).toContain('5 g')

    const hydrate = planAddSpecies({ speciesId: 'CuSO4·5H2O', amount: 2.5 }, target)
    expect(hydrate.ok).toBe(true)
    expect(hydrate.mmol).toBeCloseTo((2.5 / 249.677) * 1000, 4)

    const zero = planAddSpecies({ speciesId: 'I2', amount: 0 }, target)
    expect(zero.ok).toBe(false)
    expect(zero.errors.join()).toContain('质量必须大于 0 g')
    const nan = planAddSpecies({ speciesId: 'I2', amount: Number.NaN }, target)
    expect(nan.ok).toBe(false)
  })

  it('liquid: mL + concentration -> mmol = c * V, options carry volumeMl + concentrationM', () => {
    const target = vessel('beaker')
    const plan = planAddSpecies({ speciesId: 'HCl', amount: 20, concentrationM: 2 }, target)
    expect(plan.ok).toBe(true)
    expect(plan.mode).toBe('liquid')
    expect(plan.volumeMl).toBe(20)
    expect(plan.concentrationM).toBe(2)
    expect(plan.mmol).toBeCloseTo(40, 9)
    expect(plan.options).toEqual({ volumeMl: 20, concentrationM: 2 })
    expect(plan.options.grams).toBeUndefined()

    // omitted concentration -> species default stock molarity
    const stock = planAddSpecies({ speciesId: 'C2H5OH', amount: 10 }, target)
    expect(stock.ok).toBe(true)
    expect(stock.concentrationM).toBe(17.1)
    expect(stock.mmol).toBeCloseTo(171, 9)
    expect(stock.options).toEqual({ volumeMl: 10, concentrationM: 17.1 })

    const organicPhase = planAddSpecies({ speciesId: 'Br2:CCl4', amount: 5 }, target)
    expect(organicPhase.ok).toBe(true)
    expect(organicPhase.concentrationM).toBeCloseTo(0.1, 9)
    expect(organicPhase.mmol).toBeCloseTo(0.5, 9)

    const badVolume = planAddSpecies({ speciesId: 'HCl', amount: -1, concentrationM: 1 }, target)
    expect(badVolume.ok).toBe(false)
    expect(badVolume.errors.join()).toContain('体积必须大于 0 mL')
    const badConc = planAddSpecies({ speciesId: 'HCl', amount: 10, concentrationM: 0 }, target)
    expect(badConc.ok).toBe(false)
    expect(badConc.errors.join()).toContain('浓度必须大于 0 mol/L')
  })

  it('water: volume only, 18 mL = 1000 mmol, options carry volumeMl only', () => {
    const target = vessel('beaker')
    const plan = planAddSpecies({ speciesId: 'H2O', amount: 18 }, target)
    expect(plan.ok).toBe(true)
    expect(plan.mmol).toBeCloseTo(1000, 6)
    expect(plan.options).toEqual({ volumeMl: 18 })
    expect(plan.concentrationM).toBeCloseTo(55.5, 6)
    // water ignores a custom concentration entirely
    const ignored = planAddSpecies({ speciesId: 'H2O', amount: 18, concentrationM: 0.001 }, target)
    expect(ignored.options).toEqual({ volumeMl: 18 })
    expect(ignored.mmol).toBeCloseTo(1000, 6)
    expect(ignored.ok).toBe(true)
  })

  it('gas: mmol or mL converted at 24.45 mL/mmol, options carry mmol', () => {
    const target = vessel('beaker')
    const byMmol = planAddSpecies({ speciesId: 'O2', amount: 10, gasUnit: 'mmol' }, target)
    expect(byMmol.ok).toBe(true)
    expect(byMmol.mode).toBe('gas')
    expect(byMmol.mmol).toBe(10)
    expect(byMmol.options).toEqual({ mmol: 10 })

    const byMl = planAddSpecies({ speciesId: 'CO2', amount: 24.45, gasUnit: 'mL' }, target)
    expect(byMl.ok).toBe(true)
    expect(byMl.mmol).toBeCloseTo(1, 9)
    expect(byMl.options).toEqual({ mmol: 1 })

    const defaultUnit = planAddSpecies({ speciesId: 'CO2', amount: 5 }, target)
    expect(defaultUnit.mmol).toBe(5)

    const bad = planAddSpecies({ speciesId: 'O2', amount: 0, gasUnit: 'mmol' }, target)
    expect(bad.ok).toBe(false)
    expect(bad.errors.join()).toContain('物质的量必须大于 0 mmol')
    const badMl = planAddSpecies({ speciesId: 'O2', amount: -3, gasUnit: 'mL' }, target)
    expect(badMl.ok).toBe(false)
    expect(badMl.errors.join()).toContain('气体体积必须大于 0 mL')
  })

  it('feasibility hints: remaining capacity, saturation, sealed / cracked vessels, missing vessel', () => {
    const beaker = addAqueous(vessel('beaker'), 240)
    const overCapacity = planAddSpecies({ speciesId: 'HCl', amount: 20, concentrationM: 0.1 }, beaker)
    expect(overCapacity.ok).toBe(false)
    expect(overCapacity.errors.join()).toContain('超出容器剩余容量')
    expect(overCapacity.limits.freeVolumeMl).toBe(10)
    expect(overCapacity.limits.maxVolumeMl).toBe(10)
    expect(overCapacity.options).toEqual({})

    const fits = planAddSpecies({ speciesId: 'HCl', amount: 8, concentrationM: 0.1 }, beaker)
    expect(fits.ok).toBe(true)
    expect(fits.limits.freeVolumeMl).toBe(10)

    // saturation: NaCl solubility 6.1 M
    const salt = planAddSpecies({ speciesId: 'NaCl', amount: 10, concentrationM: 7 }, vessel('beaker'))
    expect(salt.ok).toBe(false)
    expect(salt.errors.join()).toContain('超过饱和浓度')
    expect(salt.limits.saturationM).toBeCloseTo(6.1, 6)
    expect(planAddSpecies({ speciesId: 'NaCl', amount: 10, concentrationM: 6 }, vessel('beaker')).ok).toBe(true)

    // sealed / cracked
    const sealed = addAqueous(vessel('beaker'), 50)
    sealed.sealed = true
    const sealedPlan = planAddSpecies({ speciesId: 'HCl', amount: 5, concentrationM: 0.1 }, sealed)
    expect(sealedPlan.ok).toBe(false)
    expect(sealedPlan.errors.join()).toContain('已密封')
    const cracked = vessel('beaker')
    cracked.legacy = { cracked: true }
    const crackedPlan = planAddSpecies({ speciesId: 'I2', amount: 1 }, cracked)
    expect(crackedPlan.ok).toBe(false)
    expect(crackedPlan.errors.join()).toContain('已破损')

    // no vessel selected
    const noVessel = planAddSpecies({ speciesId: 'HCl', amount: 5, concentrationM: 0.1 }, undefined)
    expect(noVessel.ok).toBe(false)
    expect(noVessel.errors.join()).toContain('请先选择目标容器')

    // existing solid -> merge warning
    const withSolid = addSolid(vessel('beaker'), 'I2', 2)
    const merge = planAddSpecies({ speciesId: 'I2', amount: 1 }, withSolid)
    expect(merge.ok).toBe(true)
    expect(merge.warnings.join()).toContain('容器中已有')
  })

  it('gas pressure estimate warns about sealed-vessel overpressure', () => {
    const sealed = vessel('beaker')
    sealed.sealed = true
    const plan = planAddSpecies({ speciesId: 'CO2', amount: 20, gasUnit: 'mmol' }, sealed)
    expect(plan.limits.estimatedPressureKPa).toBeGreaterThan(101)
    expect(plan.ok).toBe(false) // adding gas to a sealed vessel must be blocked first
    expect(plan.errors.join()).toContain('已密封')

    const open = vessel('beaker')
    const lots = planAddSpecies({ speciesId: 'CO2', amount: 5000, gasUnit: 'mmol' }, open)
    expect(lots.ok).toBe(true)
    expect(lots.limits.estimatedPressureKPa).toBeGreaterThan(CRACK_PRESSURE_KPA)
    expect(lots.warnings.join()).toContain('破裂风险')
  })
})

describe('add-species plan integrates with core-sim applyCommand', () => {
  function run(speciesId: string, form: { amount: number; concentrationM?: number; gasUnit?: 'mmol' | 'mL' }) {
    let world = createWorld('panel-test')
    world = addVesselToWorld(world, 'beaker', 1)
    const target = world.vessels.find((item) => item.id === 1)!
    const plan = planAddSpecies({ speciesId, ...form }, target)
    expect(plan.ok).toBe(true)
    const command = storeAddCommand(1, speciesId, plan.options)
    const out = applyCommand(world, command)
    return { plan, state: out.state, vessel: out.state.vessels[0] }
  }

  it('solid grams: I2 5 g ends up as ~19.7 mmol solid', () => {
    const { plan, vessel: result } = run('I2', { amount: 5 })
    expect(result.chem.solids).toHaveLength(1)
    expect(result.chem.solids[0].speciesId).toBe('I2')
    expect(result.chem.solids[0].mmol).toBeCloseTo(plan.mmol, 6)
    expect(result.chem.aqueous).toBeUndefined()
  })

  it('liquid mL + concentration: 20 mL 2 M HCl -> 40 mmol in 20 mL aqueous', () => {
    const { vessel: result } = run('HCl', { amount: 20, concentrationM: 2 })
    expect(result.chem.aqueous?.volumeMl).toBeCloseTo(20, 9)
    expect(result.chem.aqueous?.species.HCl).toBeCloseTo(40, 6)
  })

  it('water volume: 18 mL adds 18 mL aqueous and no solute species', () => {
    const { vessel: result } = run('H2O', { amount: 18 })
    expect(result.chem.aqueous?.volumeMl).toBeCloseTo(18, 9)
    expect(result.chem.aqueous?.species.HCl).toBeUndefined()
  })

  it('gas mmol: 10 mmol O2 is stored in gasMmol', () => {
    const { vessel: result } = run('O2', { amount: 10, gasUnit: 'mmol' })
    expect(result.chem.gasMmol.O2).toBeCloseTo(10, 9)
  })

  it('gas mL: 244.5 mL CO2 is stored as ~10 mmol', () => {
    const { vessel: result } = run('CO2', { amount: 244.5, gasUnit: 'mL' })
    expect(result.chem.gasMmol.CO2).toBeCloseTo(10, 6)
  })
})

// ---------------------------------------------------------------------------
// transfer planning
// ---------------------------------------------------------------------------

describe('pour / transfer planning', () => {
  it('computes available liquid, free capacity and maximum transferable volume', () => {
    const from = addAqueous(vessel('beaker', 1), 100, { HCl: 10 })
    const to = addAqueous(vessel('beaker', 2), 200)
    const plan = planPour(from, to, 30)
    expect(plan.ok).toBe(true)
    expect(plan.mode).toBe('pour')
    expect(plan.phase).toBe('aqueous')
    expect(plan.phaseLabel).toBe('水相')
    expect(plan.availableMl).toBeCloseTo(100, 9)
    expect(plan.freeMl).toBeCloseTo(50, 9)
    expect(plan.maxMl).toBeCloseTo(50, 9)
    expect(plan.volumeMl).toBe(30)

    const transfer = planPour(from, to, 50, 'transfer')
    expect(transfer.ok).toBe(true)
    expect(transfer.mode).toBe('transfer')
  })

  it('flags over-limit volumes with specific errors', () => {
    const from = addAqueous(vessel('beaker', 1), 100)
    const to = addAqueous(vessel('beaker', 2), 200)
    const overSource = planPour(from, to, 150)
    expect(overSource.ok).toBe(false)
    expect(overSource.errors.join()).toContain('源容器可倾倒液体仅 100 mL')
    const overTarget = planPour(from, to, 60)
    expect(overTarget.ok).toBe(false)
    expect(overTarget.errors.join()).toContain('目标容器剩余容量仅 50 mL')
    const zero = planPour(from, to, 0)
    expect(zero.ok).toBe(false)
    expect(zero.errors.join()).toContain('体积必须大于 0 mL')
    const nan = planPour(from, to, Number.NaN)
    expect(nan.ok).toBe(false)
  })

  it('rejects missing containers, same container, empty and non-pourable sources', () => {
    const from = addAqueous(vessel('beaker', 1), 100)
    const to = vessel('beaker', 2)
    expect(planPour(undefined, to, 10).errors.join()).toContain('请选择源容器')
    expect(planPour(from, undefined, 10).errors.join()).toContain('请选择目标容器')
    expect(planPour(from, from, 10).errors.join()).toContain('不能是同一个容器')
    const empty = vessel('beaker', 3)
    expect(planPour(empty, to, 10).errors.join()).toContain('没有可倾倒的液体')
    const longNeck = addAqueous(vessel('long', 4), 800)
    expect(planPour(longNeck, to, 10).errors.join()).toContain('长颈漏斗仅用于加液')
    const cracked = addAqueous(vessel('beaker', 5), 50)
    cracked.legacy = { cracked: true }
    expect(planPour(cracked, to, 10).errors.join()).toContain('已破损')
  })

  it('organic-only sources pour the organic phase; mixed vessels pour aqueous first with a warning', () => {
    const organic = addOrganic(vessel('beaker', 1), 30, { C6H6: 2 })
    const to = vessel('beaker', 2)
    const organicPlan = planPour(organic, to, 10)
    expect(organicPlan.ok).toBe(true)
    expect(organicPlan.phase).toBe('organic')
    expect(organicPlan.availableMl).toBeCloseTo(30, 9)
    expect(organicPlan.phaseLabel).toBe('有机相')

    const mixed = addAqueous(addOrganic(vessel('beaker', 3), 30, { C6H6: 2 }), 20, { HCl: 1 })
    const mixedPlan = planPour(mixed, to, 10)
    expect(mixedPlan.ok).toBe(true)
    expect(mixedPlan.phase).toBe('aqueous')
    expect(mixedPlan.availableMl).toBeCloseTo(20, 9)
    expect(mixedPlan.warnings.join()).toContain('倾倒默认移出水相')

    const ccl4Mixed = addAqueous(addOrganic(vessel('beaker', 4), 30, { CCl4: 2 }), 20, { HCl: 1 })
    const ccl4Plan = planPour(ccl4Mixed, to, 10)
    expect(ccl4Plan.ok).toBe(true)
    expect(ccl4Plan.warnings.join()).toContain('下层')
  })

  it('long-neck funnel targets are not capacity-limited (routed to the reactor)', () => {
    const from = addAqueous(vessel('beaker', 1), 100, { HCl: 1 })
    const longNeck = vessel('long', 2)
    const plan = planPour(from, longNeck, 50)
    expect(plan.ok).toBe(true)
    expect(plan.freeMl).toBe(Number.POSITIVE_INFINITY)
    expect(plan.warnings.join()).toContain('长颈漏斗')
  })

  it('defaultTransferVolume suggests half the transferable volume capped at 50 mL', () => {
    const from = addAqueous(vessel('beaker', 1), 100)
    expect(defaultTransferVolume(from, vessel('beaker', 2))).toBe(50)
    const small = addAqueous(vessel('beaker', 3), 10)
    expect(defaultTransferVolume(small, vessel('beaker', 4))).toBe(5)
    const nearlyFull = addAqueous(vessel('beaker', 5), 200)
    expect(defaultTransferVolume(from, nearlyFull)).toBe(25) // free = 50, half = 25
    expect(defaultTransferVolume(vessel('beaker', 6), vessel('beaker', 7))).toBe(0)
    expect(defaultTransferVolume(undefined)).toBe(10)
  })

  it('applies the planned pour through core-sim pour command', () => {
    let world = createWorld('pour-test')
    world = addVesselToWorld(world, 'beaker', 1)
    world = addVesselToWorld(world, 'beaker', 2)
    world = applyCommand(world, { type: 'add-species', vesselId: 1, speciesId: 'HCl', volumeMl: 100, concentrationM: 1 }).state
    const from = world.vessels.find((item) => item.id === 1)!
    const to = world.vessels.find((item) => item.id === 2)!
    const plan = planPour(from, to, 30, 'pour')
    expect(plan.ok).toBe(true)
    const out = applyCommand(world, { type: 'pour', fromId: 1, toId: 2, volumeMl: plan.volumeMl, mode: plan.mode })
    const nextFrom = out.state.vessels.find((item) => item.id === 1)!
    const nextTo = out.state.vessels.find((item) => item.id === 2)!
    expect(nextFrom.chem.aqueous?.volumeMl).toBeCloseTo(70, 9)
    expect(nextTo.chem.aqueous?.volumeMl).toBeCloseTo(30, 9)
    expect(nextFrom.chem.aqueous?.species.HCl ?? 0).toBeCloseTo(70, 6)
    expect(nextTo.chem.aqueous?.species.HCl ?? 0).toBeCloseTo(30, 6)
  })
})

// ---------------------------------------------------------------------------
// inspector derivations
// ---------------------------------------------------------------------------

describe('vessel phase summary (inspector)', () => {
  it('groups species into aqueous / organic / solids / gas / indicators with mmol and concentration', () => {
    const beaker = vessel('beaker')
    addAqueous(beaker, 100, { I2: 5, HCl: 10 })
    addOrganic(beaker, 20, { C6H6: 4 })
    addSolid(beaker, 'Zn', 2)
    beaker.chem.gasMmol = { O2: 1.5 }
    beaker.chem.indicators = { phenol: 1 }
    const summary = summarizeVessel(beaker)

    expect(summary.aqueous.volumeMl).toBe(100)
    expect(summary.aqueous.rows.map((row) => row.id)).toEqual(['I2', 'HCl'])
    const iodine = summary.aqueous.rows.find((row) => row.id === 'I2')!
    expect(iodine.name).toBe('碘')
    expect(iodine.formula).toBe('I₂')
    expect(iodine.mmol).toBe(5)
    expect(iodine.concentrationM).toBeCloseTo(0.05, 9)
    const hcl = summary.aqueous.rows.find((row) => row.id === 'HCl')!
    expect(hcl.mmol).toBe(10)
    expect(hcl.concentrationM).toBeCloseTo(0.1, 9)
    expect(summary.aqueous.waterMmol).toBeCloseTo(100 / 0.018, 6)

    expect(summary.organic.volumeMl).toBe(20)
    expect(summary.organic.rows).toHaveLength(1)
    expect(summary.organic.rows[0]).toMatchObject({ id: 'C6H6', mmol: 4 })
    expect(summary.organic.rows[0].concentrationM).toBeCloseTo(0.2, 9)

    expect(summary.solids).toHaveLength(1)
    expect(summary.solids[0]).toMatchObject({ id: 'Zn', mmol: 2, morphology: 'powder', coated: false, residue: false })
    expect(summary.solids[0].grams).toBeCloseTo((2 * 65.38) / 1000, 6)

    expect(summary.gas).toHaveLength(1)
    expect(summary.gas[0]).toMatchObject({ id: 'O2', mmol: 1.5 })
    expect(summary.gas[0].volumeMl).toBeCloseTo(1.5 * 24.45, 6)

    expect(summary.indicators).toHaveLength(1)
    expect(summary.indicators[0].id).toBe('phenol')
    expect(summary.indicators[0].name).toBe('酚酞试液')
    expect(summary.indicators[0].color.length).toBeGreaterThan(0)
    expect(summary.indicators[0].colorHex).toMatch(/^#/)

    expect(summary.totalLiquidMl).toBe(120)
    expect(summary.totalMmol).toBeCloseTo(5 + 10 + 4 + 2 + 1.5, 9)
    expect(summary.isEmpty).toBe(false)
  })

  it('handles empty vessels, pure water, dry residue and trace species', () => {
    const empty = vessel('beaker')
    const emptySummary = summarizeVessel(empty)
    expect(emptySummary.isEmpty).toBe(true)
    expect(emptySummary.aqueous.rows).toHaveLength(0)
    expect(emptySummary.totalLiquidMl).toBe(0)
    expect(emptySummary.totalMmol).toBe(0)

    const waterOnly = addAqueous(vessel('beaker'), 50)
    const waterSummary = summarizeVessel(waterOnly)
    expect(waterSummary.aqueous.rows).toHaveLength(0)
    expect(waterSummary.aqueous.volumeMl).toBe(50)
    expect(waterSummary.aqueous.waterMmol).toBeCloseTo(50 / 0.018, 6)
    expect(waterSummary.isEmpty).toBe(false)
    expect(waterSummary.solids).toHaveLength(0)

    const residue = addAqueous(vessel('beaker'), 10, { I2: 1 })
    residue.chem.aqueous!.species.H2O = 0
    residue.chem.dryResidue = [{ speciesId: 'NaCl', mmol: 3, morphology: 'crystal', surfaceAreaFactor: 1, settlingProgress: 0 }]
    const residueSummary = summarizeVessel(residue)
    expect(residueSummary.solids).toHaveLength(1)
    expect(residueSummary.solids[0]).toMatchObject({ id: 'NaCl', residue: true, morphology: 'crystal' })

    // species below the visibility threshold are hidden
    const trace = addAqueous(vessel('beaker'), 10, { I2: 1e-9 })
    expect(summarizeVessel(trace).aqueous.rows).toHaveLength(0)
  })

  it('ignores H2O stored as a solute when building aqueous rows', () => {
    const water = addAqueous(vessel('beaker'), 18, { H2O: 1000, HCl: 2 })
    const summary = summarizeVessel(water)
    expect(summary.aqueous.rows.map((row) => row.id)).toEqual(['HCl'])
    expect(summary.aqueous.waterMmol).toBeCloseTo(18 / 0.018 + 1000, 6)
  })
})

describe('inspector status and core-sim sensor readings', () => {
  it('reads temperature, volume, pressure, mass and status flags', () => {
    const beaker = vessel('beaker')
    const initial = vesselStatus(beaker)
    expect(initial.sealed).toBe(false)
    expect(initial.heating).toBe(false)
    expect(initial.cracked).toBe(false)
    expect(initial.temperatureC).toBe(25)
    expect(initial.liquidMl).toBe(0)
    expect(initial.capMl).toBe(250)
    expect(initial.freeMl).toBe(250)
    expect(initial.hasLiquid).toBe(false)
    expect(initial.tareG).toBeGreaterThan(0)
    expect(initial.grossMassG).toBeCloseTo(initial.tareG, 6)
    expect(initial.netMassG).toBeCloseTo(0, 6)

    addAqueous(beaker, 100)
    beaker.sealed = true
    beaker.heat = { active: true, powerW: 300, targetC: 80 }
    beaker.legacy = { cracked: true, boilingChips: true, ignited: true, reading: '焰色反应：黄色' }
    const status = vesselStatus(beaker)
    expect(status.sealed).toBe(true)
    expect(status.heating).toBe(true)
    expect(status.heatTargetC).toBe(80)
    expect(status.powerW).toBe(300)
    expect(status.cracked).toBe(true)
    expect(status.boilingChips).toBe(true)
    expect(status.ignited).toBe(true)
    expect(status.reading).toBe('焰色反应：黄色')
    expect(status.liquidMl).toBe(100)
    expect(status.freeMl).toBe(150)
    expect(status.hasLiquid).toBe(true)
    expect(status.hasAqueous).toBe(true)
    expect(status.netMassG).toBeCloseTo(100, 1)
    expect(status.grossMassG).toBeCloseTo(status.tareG + 100, 1)
    expect(status.pressureKPa).toBeGreaterThan(100)
  })

  it('computes pH / conductivity / voltage / current with core-sim sensors', () => {
    const empty = vessel('beaker')
    const emptyReadings = sensorReadings(empty)
    expect(emptyReadings.ph).toBeNull()
    expect(emptyReadings.hasAqueous).toBe(false)
    expect(emptyReadings.voltage).toBe(0)
    expect(emptyReadings.current).toBe(0)
    expect(emptyReadings.temperatureC).toBe(25)
    expect(emptyReadings.pressureKPa).toBeGreaterThan(100)

    const acid = addAqueous(vessel('beaker'), 100, { HCl: 10 })
    const acidReadings = sensorReadings(acid)
    expect(acidReadings.hasAqueous).toBe(true)
    expect(acidReadings.ph).toBeCloseTo(1, 3)
    expect(acidReadings.conductivity).toBeGreaterThan(0)
    expect(acidReadings.voltage).toBe(0) // voltage needs an active voltage probe

    const cell = addAqueous(vessel('beaker'), 100, { CuSO4: 10 })
    addSolid(cell, 'Zn', 5)
    cell.probe = { kind: 'voltage', active: true }
    const cellReadings = sensorReadings(cell)
    expect(cellReadings.probeActive).toBe(true)
    expect(cellReadings.probeKind).toBe('voltage')
    expect(cellReadings.voltage).toBeGreaterThan(0)
    expect(cellReadings.current).toBeGreaterThan(0)

    // an inactive probe must not yield a voltage
    cell.probe = { kind: 'voltage', active: false }
    expect(sensorReadings(cell).voltage).toBe(0)
  })

  it('exposes indicator and sensor choices for the action buttons', () => {
    expect(INDICATOR_CHOICES.map((item) => item.id)).toEqual(['phenol', 'methyl', 'litmus', 'universal'])
    expect(INDICATOR_CHOICES.map((item) => item.name)).toEqual(['酚酞试液', '甲基橙', '紫色石蕊试液', '通用指示剂'])
    expect(INDICATOR_CHOICES.every((item) => item.acidHex.startsWith('#') && item.baseHex.startsWith('#'))).toBe(true)
    expect(SENSOR_CHOICES.map((item) => item.kind)).toEqual(['temperature', 'ph', 'pressure', 'conductivity', 'voltage'])
    expect(sensorLabel('ph')).toBe('pH')
    expect(sensorLabel('voltage')).toBe('电压')
    expect(sensorLabel('unknown-kind')).toBe('unknown-kind')
  })
})

describe('multi-selection summary and batch move', () => {
  it('summarizes several vessels (unique species, liquid total, names)', () => {
    const a = addAqueous(vessel('beaker', 1), 100, { HCl: 10 })
    addSolid(a, 'Zn', 2)
    const b = addAqueous(vessel('flask', 2), 50, { HCl: 5, NaCl: 3 })
    b.chem.gasMmol = { O2: 1 }
    const summary = summarizeSelection([a, b])
    expect(summary.count).toBe(2)
    expect(summary.names).toEqual(['烧杯', '锥形瓶'])
    expect(summary.liquidMl).toBe(150)
    expect(summary.speciesCount).toBe(4) // HCl, Zn, NaCl, O2 (HCl counted once)
    expect(summary.totalMmol).toBeCloseTo(10 + 2 + 5 + 3 + 1, 9)
    expect(summarizeSelection([])).toEqual({ count: 0, names: [], liquidMl: 0, speciesCount: 0, totalMmol: 0 })
  })

  it('nudges selected vessels and clamps to the bench area', () => {
    const targets = nudgeTargets(
      [
        { id: 1, x: 0, y: 120 },
        { id: 2, x: 300, y: 160 },
        { id: 3, x: -300, y: 10 },
      ],
      20,
      20,
    )
    expect(targets).toEqual([
      { id: 1, x: 20, y: 140 },
      { id: 2, x: 300, y: 160 },
      { id: 3, x: -280, y: 30 },
    ])
    expect(nudgeTargets([{ id: 1, x: 10.4, y: 20.6 }], -20, 0)[0]).toEqual({ id: 1, x: -10, y: 21 })
  })

  it('lists candidate receivers and empty-state hints', () => {
    const vessels = [vessel('beaker', 1), vessel('flask', 2), vessel('tube', 3)]
    expect(candidateTargets(vessels, 1).map((item) => item.id)).toEqual([2, 3])
    expect(candidateTargets(vessels).map((item) => item.id)).toEqual([1, 2, 3])
    expect(emptyInspectorHint(0)).toContain('还没有器材')
    expect(emptyInspectorHint(2)).toContain('点选')
  })
})

describe('number formatting helpers', () => {
  it('formats mmol / concentration / volume deterministically', () => {
    expect(trimNumber(0)).toBe('0')
    expect(trimNumber(12.345, 2)).toBe('12.35')
    expect(trimNumber(100)).toBe('100')
    expect(trimNumber(80, 0)).toBe('80')
    expect(trimNumber(10)).toBe('10')
    expect(trimNumber(1234)).toBe('1234')
    expect(trimNumber(20000)).toBe('20000')
    expect(trimNumber(0.05)).toBe('0.05')
    expect(trimNumber(0.0005)).toBe('5.00e-4')
    expect(trimNumber(Number.NaN)).toBe('—')
    expect(formatMmol(31.25)).toBe('31.25 mmol')
    expect(formatConcentration(0.1)).toBe('0.1 mol/L')
    expect(formatConcentration(0.0013)).toBe('0.0013 mol/L')
    expect(formatVolume(100)).toBe('100 mL')
    expect(formatVolume(12.5)).toBe('12.5 mL')
  })
})

// ---------------------------------------------------------------------------
// component smoke tests (react-dom/server, no jsdom)
// ---------------------------------------------------------------------------

const noop = () => {}

function fullVessel(): WorldVessel {
  const beaker = vessel('beaker', 1)
  addAqueous(beaker, 100, { HCl: 10 })
  addOrganic(beaker, 20, { C6H6: 2 })
  addSolid(beaker, 'Zn', 2)
  beaker.chem.gasMmol = { O2: 1.5 }
  beaker.chem.indicators = { phenol: 1 }
  beaker.legacy = { reading: '焰色反应：黄色' }
  return beaker
}

function renderDetail(target: WorldVessel, vessels: WorldVessel[], targetId = 0): string {
  return renderToStaticMarkup(
    createElement(VesselDetailView, {
      vessel: target,
      vessels,
      targetId,
      setTargetId: noop,
      heatTarget: '120',
      setHeatTarget: noop,
      distillVolume: '50',
      setDistillVolume: noop,
      builtInHeat: true,
    }),
  )
}

describe('panels render without a DOM (react-dom/server smoke tests)', () => {
  it('SupplyPanel renders the NB shelf with 3 underline tabs, integrated rail collapse button, SVG glassware cards and search box', () => {
    const html = renderToStaticMarkup(createElement(SupplyPanel))
    expect(html).toContain('v2-nbShelf')
    expect(html).toContain('v2-supply')
    expect(html).toContain('v2-nbUnderlineTabs')
    expect(html).toContain('v2-nbCatRail')
    expect(html).toContain('v2-supply-search')
    expect(html).toContain('data-v2-action="supply-tab-apparatus"')
    expect(html).toContain('data-v2-action="supply-tab-reagents"')
    expect(html).toContain('data-v2-action="supply-tab-kits"')
    expect(html).toContain('>420<')
    expect(html).toContain('>77<')
    expect(html).toContain('>5<')
    expect(html).toContain('点击或拖入实验台')
    expect(html).toContain('aria-label="添加仪器：烧杯"')
    expect(html).toContain('data-v2-action="add-apparatus"')
    expect(html).toContain('v2-nbAppSvg')
    expect(html).toContain('data-v2-action="supply-category-common"')
    expect(html).toContain('data-v2-action="supply-category-container"')
    // Integrated collapse button lives right at the top of the left vertical category rail.
    expect(html).toContain('data-v2-action="toggle-shelf"')
    expect(html).toContain('aria-label="收起器材栏"')
    // the reagent & kit tab bodies are not rendered while the apparatus tab is active
    expect(html).not.toContain('class="v2-reagent-card"')
    expect(html).not.toContain('data-v2-action="place-quick-kit"')
  })

  it('InspectorPanel renders the empty state with hint and log section', () => {
    const html = renderToStaticMarkup(createElement(InspectorPanel))
    expect(html).toContain('class="v2-inspector"')
    expect(html).toContain('未选中容器')
    expect(html).toContain('实验日志')
    expect(html).toContain('还没有操作记录')
  })

  it('VesselDetailView renders status, sensor readings, phase groups and every action button', () => {
    const beaker = fullVessel()
    const other = vessel('beaker', 2)
    const html = renderDetail(beaker, [beaker, other], 2)
    // header + status
    expect(html).toContain('烧杯')
    expect(html).toContain('敞口')
    expect(html).toContain('未加热')
    expect(html).toContain('未接入探头')
    expect(html).toContain('观察：焰色反应：黄色')
    // sensor-derived stats
    expect(html).toMatch(/data-metric="ph"><span>pH<\/span><strong>1<\/strong>/)
    expect(html).toMatch(/data-metric="temperature"><span>温度<\/span><strong>25 °C<\/strong>/)
    expect(html).toMatch(/data-metric="volume"><span>液体体积<\/span><strong>120 \/ 250 mL<\/strong>/)
    expect(html).toContain('mS/cm')
    expect(html).toContain('kPa')
    // phase grouping from WorldState
    expect(html).toContain('data-phase="aqueous"')
    expect(html).toContain('data-phase="organic"')
    expect(html).toContain('data-phase="solids"')
    expect(html).toContain('data-phase="gas"')
    expect(html).toContain('data-phase="indicators"')
    expect(html).toContain('data-species-id="HCl"')
    expect(html).toContain('稀盐酸')
    expect(html).toContain('data-species-id="C6H6"')
    expect(html).toContain('data-species-id="Zn"')
    expect(html).toContain('data-species-id="O2"')
    expect(html).toContain('酚酞试液')
    expect(html).toContain('mol/L')
    expect(html).toContain('mmol')
    expect(html).toContain('无色')
    // actions
    for (const action of [
      'inspector-seal',
      'inspector-heat',
      'inspector-weigh',
      'inspector-tare',
      'inspector-clear',
      'inspector-remove',
      'inspector-shake',
      'inspector-drain-aqueous',
      'inspector-drain-organic',
      'inspector-filter',
      'inspector-distill',
      'inspector-flame',
      'inspector-splint',
      'inspector-ignite',
      'inspector-indicator-phenol',
      'inspector-indicator-universal',
      'inspector-sensor-temperature',
      'inspector-sensor-ph',
      'inspector-sensor-pressure',
      'inspector-sensor-conductivity',
      'inspector-sensor-voltage',
    ]) {
      expect(html).toContain(`data-v2-action="${action}"`)
    }
    expect(html).toContain('aria-label="密封"')
    expect(html).toContain('aria-label="加热"')
    expect(html).toContain('aria-label="摇匀"')
    expect(html).toContain('倒出水相（上层·上口）')
    expect(html).toContain('放出有机相（下层·下口）')
    expect(html).toContain('aria-label="焰色反应"')
    expect(html).toContain('aria-label="带火星木条检验"')
    expect(html).toContain('aria-label="点燃"')
    expect(html).toContain('aria-label="加入酚酞试液"')
    expect(html).toContain('aria-label="接入pH传感器"')
    // enabled because both phases exist and a receiver was selected
    expect(html).not.toMatch(/data-v2-action="inspector-shake"[^>]*disabled/)
    expect(html).not.toMatch(/data-v2-action="inspector-filter"[^>]*disabled/)
    expect(html).not.toMatch(/data-v2-action="inspector-distill"[^>]*disabled/)
  })

  it('VesselDetailView handles an empty vessel (all optional actions disabled)', () => {
    const empty = vessel('beaker', 1)
    const html = renderDetail(empty, [empty], 0)
    expect(html).toContain('空容器')
    expect(html).toContain('容器为空')
    expect(html).toContain('未加热')
    expect(html).toContain('敞口')
    expect(html).toContain('—')
    expect(html).toContain('aria-label="密封"')
    expect(html).toMatch(/data-v2-action="inspector-shake"[^>]*disabled/)
    expect(html).toMatch(/data-v2-action="inspector-drain-aqueous"[^>]*disabled/)
    expect(html).toMatch(/data-v2-action="inspector-drain-organic"[^>]*disabled/)
    expect(html).toMatch(/data-v2-action="inspector-filter"[^>]*disabled/)
    expect(html).toMatch(/data-v2-action="inspector-distill"[^>]*disabled/)
    expect(html).not.toMatch(/data-v2-action="inspector-seal"[^>]*disabled/)
    expect(html).not.toMatch(/data-v2-action="inspector-heat"[^>]*disabled/)
    expect(html).toContain('过滤 / 蒸馏需要接收容器')
  })

  it('VesselDetailView marks sealed / heating / cracked states', () => {
    const beaker = addAqueous(vessel('beaker', 1), 100)
    beaker.sealed = true
    beaker.heat = { active: true, powerW: 300, targetC: 80 }
    beaker.legacy = { cracked: true, boilingChips: true }
    const html = renderDetail(beaker, [beaker])
    expect(html).toContain('已密封')
    expect(html).toContain('开盖')
    expect(html).toContain('加热中 → 80 °C')
    expect(html).toContain('停止加热')
    expect(html).toContain('已破损')
    expect(html).toContain('含沸石')
  })

  it('MultiVesselView renders the batch summary, delete / move buttons and vessel chips', () => {
    const a = addAqueous(vessel('beaker', 1), 100, { HCl: 10 })
    const b = addAqueous(vessel('flask', 2), 50, { NaCl: 3 })
    const html = renderToStaticMarkup(createElement(MultiVesselView, { vessels: [a, b] }))
    expect(html).toContain('已选中 2 个容器')
    expect(html).toContain('烧杯、锥形瓶')
    expect(html).toContain('data-v2-action="inspector-batch-remove"')
    expect(html).toContain('批量删除')
    expect(html).toContain('data-v2-action="inspector-batch-left"')
    expect(html).toContain('data-v2-action="inspector-batch-right"')
    expect(html).toContain('data-v2-action="inspector-batch-up"')
    expect(html).toContain('data-v2-action="inspector-batch-down"')
    expect(html).toContain('aria-label="批量左移"')
    expect(html).toContain('data-v2-action="inspector-pick-1"')
    expect(html).toContain('data-v2-action="inspector-pick-2"')
    expect(html).toContain('150 mL')
    expect(html).toContain('13 mmol')
  })

  it('EmptyVesselView renders hints and experiment logs with severity classes', () => {
    const logs: V2LogEntry[] = [
      { id: 'log-1', atMs: 5000, text: '向烧杯加入 10 mmol HCl', severity: 'info', vesselId: 1 },
      { id: 'log-2', atMs: 7000, text: '温度过高，注意安全', severity: 'danger' },
    ]
    const html = renderToStaticMarkup(createElement(EmptyVesselView, { vesselCount: 2, logs }))
    expect(html).toContain('未选中容器')
    expect(html).toContain('实验日志')
    expect(html).toContain('2 条')
    expect(html).toContain('00:05')
    expect(html).toContain('向烧杯加入 10 mmol HCl')
    expect(html).toContain('v2-logItem is-danger')
    expect(html).toContain('点选')
  })

  it('AddSpeciesDialog renders the species picker with 420 matching reagents', () => {
    const html = renderToStaticMarkup(createElement(AddSpeciesDialog, { open: true, onClose: noop }))
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-label="添加药品"')
    expect(html).toContain('aria-label="搜索药品"')
    expect(html).toContain('共 420 种')
    expect(html).toContain('仅显示前 80 种')
    expect(html.match(/class="v2-pickerItem"/g) ?? []).toHaveLength(80)
    expect(html).toContain('aria-label="取消添加"')
    expect(html).toContain('aria-label="确认添加"')
    expect(html).toContain('实验台上还没有容器')
    expect(html).toContain('data-v2-action="add-species-quick-vessel"')
    expect(html).toContain('data-v2-action="add-species-phase-all"')
    // no species selected yet -> confirm is disabled
    expect(html).toMatch(/data-v2-action="add-species-confirm"[^>]*disabled/)
  })

  it('AddSpeciesDialog renders liquid (mL + mol/L), solid (g) and gas (mmol) forms', () => {
    const liquid = renderToStaticMarkup(
      createElement(AddSpeciesDialog, { open: true, initialSpeciesId: 'C2H5OH', initialVesselId: 1, onClose: noop }),
    )
    expect(liquid).toContain('v2-dialogSpeciesCard')
    expect(liquid).toContain('乙醇')
    expect(liquid).toContain('液体（按体积 mL 与浓度 mol/L）')
    expect(liquid).toContain('aria-label="液体体积（毫升）"')
    expect(liquid).toContain('aria-label="浓度（mol/L）"')
    expect(liquid).toContain('17.1 mol/L')
    expect(liquid).toContain('aria-label="确认添加"')
    expect(liquid).toContain('请先选择目标容器')
    expect(liquid).toMatch(/data-v2-action="add-species-confirm"[^>]*disabled/)

    const solid = renderToStaticMarkup(
      createElement(AddSpeciesDialog, { open: true, initialSpeciesId: 'I2', onClose: noop }),
    )
    expect(solid).toContain('碘')
    expect(solid).toContain('固体（按质量 g）')
    expect(solid).toContain('aria-label="固体质量（克）"')
    expect(solid).toContain('g/mol')
    expect(solid).not.toContain('aria-label="浓度（mol/L）"')

    const gas = renderToStaticMarkup(
      createElement(AddSpeciesDialog, { open: true, initialSpeciesId: 'O2', onClose: noop }),
    )
    expect(gas).toContain('氧气')
    expect(gas).toContain('气体（按物质的量 mmol 或体积 mL）')
    expect(gas).toContain('aria-label="气体物质的量（毫摩尔）"')
    expect(gas).toContain('aria-label="气体计量单位"')
    expect(gas).toContain('24.45 mL')
    expect(gas).toContain('data-v2-action="add-species-gas-unit-mL"')

    const water = renderToStaticMarkup(
      createElement(AddSpeciesDialog, { open: true, initialSpeciesId: 'H2O', onClose: noop }),
    )
    expect(water).toContain('蒸馏水')
    expect(water).toContain('按体积加入纯水')
    expect(water).toContain('aria-label="液体体积（毫升）"')
    expect(water).not.toContain('aria-label="浓度（mol/L）"')

    expect(renderToStaticMarkup(createElement(AddSpeciesDialog, { open: false, onClose: noop }))).toBe('')
  })

  it('TransferDialog renders source / target pickers, mode switch, volume input and confirm button', () => {
    const html = renderToStaticMarkup(createElement(TransferDialog, { open: true, onClose: noop }))
    expect(html).toContain('role="dialog"')
    expect(html).toContain('倾倒 / 转移')
    expect(html).toContain('aria-label="源容器"')
    expect(html).toContain('aria-label="目标容器"')
    expect(html).toContain('aria-label="操作方式"')
    expect(html).toContain('aria-label="交换源容器和目标容器"')
    expect(html).toContain('data-v2-action="transfer-mode-pour"')
    expect(html).toContain('data-v2-action="transfer-mode-transfer"')
    expect(html).toContain('aria-label="倾倒体积（毫升）"')
    expect(html).toContain('data-v2-action="transfer-quick-all"')
    expect(html).toContain('aria-label="确认转移"')
    expect(html).toContain('aria-label="取消倾倒"')
    expect(html).toContain('实验台上还没有容器')
    // nothing to pour yet -> confirm is disabled
    expect(html).toMatch(/data-v2-action="transfer-confirm"[^>]*disabled/)
    expect(renderToStaticMarkup(createElement(TransferDialog, { open: false, onClose: noop }))).toBe('')
  })

  it('NB shelf categories, phase pills and bottle kinds cover all apparatus & reagents', () => {
    expect(NB_APPARATUS_CATEGORIES.map((c) => c.id)).toEqual([
      'common',
      'container',
      'heating-support',
      'measuring',
      'separation',
      'gas-connection',
      'transfer-testing',
      'electro',
    ])
    for (const cat of NB_APPARATUS_CATEGORIES) expect(cat.count).toBeGreaterThan(0)
    expect(filterNbApparatus('', 'electro').map((e) => e.key)).toEqual(
      expect.arrayContaining(['electro', 'ammeter', 'voltmeter', 'saltBridge']),
    )
    expect(filterNbApparatus('启普', 'common').map((e) => e.key)).toContain('kipp')

    expect(NB_PHASE_PILLS.map((p) => p.id)).toEqual(['all', 'liq', 's', 'g'])
    expect(NB_REAGENT_CATEGORIES.map((c) => c.id)).toContain('indicators')
    const solids = filterNbSpecies('', '单质', 's')
    expect(solids.length).toBeGreaterThan(0)
    expect(solids.every((s) => s.phase === 's')).toBe(true)

    expect(bottleKindOf(getSpecies('O2')!)).toBe('gas')
    expect(bottleKindOf(getSpecies('NaCl:s')!)).toBe('wide')
    expect(bottleKindOf(getSpecies('AgNO3')!)).toBe('amber')
    expect(bottleKindOf(getSpecies('HCl')!)).toBe('narrow')
  })

  it('VesselDetailView hides unmeasured readouts when observationMode is enabled', () => {
    const beaker = fullVessel()
    const html = renderToStaticMarkup(
      createElement(VesselDetailView, {
        vessel: beaker,
        vessels: [beaker],
        targetId: 0,
        setTargetId: noop,
        heatTarget: '120',
        setHeatTarget: noop,
        distillVolume: '50',
        setDistillVolume: noop,
        builtInHeat: false,
        observationMode: true,
      }),
    )
    expect(html).toContain('未测')
    expect(html).toContain('data-metric="temperature"')
    expect(html).not.toMatch(/data-metric="temperature"><span>温度<\/span><strong>25 °C<\/strong>/)
    // Indicator-free acid vessel hides pH in observation mode until probe/indicator is added.
    const plainAcid = addAqueous(vessel('beaker', 9), 50, { HCl: 5 })
    const plainHtml = renderToStaticMarkup(
      createElement(VesselDetailView, {
        vessel: plainAcid,
        vessels: [plainAcid],
        targetId: 0,
        setTargetId: noop,
        heatTarget: '120',
        setHeatTarget: noop,
        distillVolume: '50',
        setDistillVolume: noop,
        builtInHeat: false,
        observationMode: true,
      }),
    )
    expect(plainHtml).not.toMatch(/data-metric="ph"><span>pH<\/span><strong>1<\/strong>/)
  })

  it('ApparatusArtworkSvg and KitPreviewSvg render crisp vector illustrations for iconic glassware & kits', () => {
    for (const key of ['beaker', 'tube', 'flask', 'round', 'buret', 'lamp', 'burner', 'stand', 'tripod', 'mesh', 'sep', 'funnel', 'kipp', 'balance', 'ammeter', 'voltmeter', 'saltBridge', 'cobaltGlass']) {
      const svg = renderToStaticMarkup(createElement(ApparatusArtworkSvg, { apparatusKey: key, category: 'container' }))
      expect(svg).toContain('class="v2-nbAppSvg"')
      expect(svg).toContain('<svg')
    }
    for (const kit of NB_QUICK_KITS) {
      const svg = renderToStaticMarkup(createElement(KitPreviewSvg, { kitId: kit.id }))
      expect(svg).toContain('class="v2-nbKitSvg"')
    }
  })

  it('NB quick-assembly kits filter cleanly and place every apparatus, edge, reagent & sensor against core-sim', () => {
    expect(NB_QUICK_KITS.map((k) => k.id)).toEqual(['titration', 'heating', 'gas-gen', 'extraction', 'filtration'])
    expect(NB_KIT_CATEGORIES.map((c) => c.id)).toEqual(['all', 'titration', 'heating', 'gas', 'separation'])
    expect(filterNbKits('', 'all')).toHaveLength(5)
    expect(filterNbKits('', 'separation').map((k) => k.id)).toEqual(['extraction', 'filtration'])
    expect(filterNbKits('滴定', 'all').map((k) => k.id)).toEqual(['titration'])

    const expectedEdges: Record<string, number> = {
      titration: 3,
      heating: 3,
      'gas-gen': 1,
      extraction: 3,
      filtration: 4,
    }

    for (const kit of NB_QUICK_KITS) {
      let world = createWorld(`kit-${kit.id}`)
      const result = placeQuickKit(kit.id, {
        addVessel(key, x = 0, y = 196) {
          const id = world.sequence + 1
          const next = applyCommand(world, { type: 'add-vessel', vessel: createVessel(key, id, x, y) })
          world = next.state
          return id
        },
        connect(edge) {
          const id = edge.id ?? `edge-${world.graph.edges.length + 1}`
          const next = applyCommand(world, { type: 'connect-port', edge: { ...edge, id } })
          world = next.state
          return true
        },
        addSpecies(vesselId, speciesId, opts = {}) {
          const next = applyCommand(world, storeAddCommand(vesselId, speciesId, opts))
          world = next.state
          return true
        },
        addIndicator(vesselId, indicator, mmol = 1) {
          const next = applyCommand(world, { type: 'add-indicator', vesselId, indicator, mmol })
          world = next.state
          return true
        },
        dispatch(command) {
          const next = applyCommand(world, command as Command)
          world = next.state
          return true
        },
      })

      expect(result, kit.id).not.toBeNull()
      expect(result!.ok, kit.id).toBe(true)
      expect(world.vessels, kit.id).toHaveLength(kit.vesselCount)
      expect(result!.connected, kit.id).toBe(expectedEdges[kit.id])
      expect(world.graph.edges, kit.id).toHaveLength(expectedEdges[kit.id])

      if (kit.id === 'titration') {
        const buret = world.vessels.find((v) => v.key === 'buret')!
        const flask = world.vessels.find((v) => v.key === 'flask')!
        expect(buret.chem.aqueous?.volumeMl).toBeCloseTo(50, 6)
        expect(flask.chem.aqueous?.volumeMl).toBeCloseTo(25, 6)
        expect(flask.chem.indicators.phenol).toBeGreaterThan(0)
        expect(flask.probe).toMatchObject({ kind: 'ph', active: true })
      }
      if (kit.id === 'heating') {
        const beaker = world.vessels.find((v) => v.key === 'beaker')!
        expect(beaker.chem.aqueous?.volumeMl).toBeCloseTo(80, 6)
      }
      if (kit.id === 'extraction') {
        const sep = world.vessels.find((v) => v.key === 'sep')!
        expect((sep.chem.aqueous?.volumeMl ?? 0) + (sep.chem.organic?.volumeMl ?? 0)).toBeCloseTo(45, 6)
      }
    }
  })
})

