import type { SensorSample, SimEvent, WorldState, WorldVessel } from '../types'
import { gasPressure } from '../solvers/gasNetwork'

export const ION_CONDUCTIVITY: Record<string, number> = {
  H: 349.8, OH: 198.0, Na: 50.1, K: 73.5, Li: 38.7, NH4: 73.5, Ba: 127.2, Ca: 119.0,
  Mg: 106.0, Cu: 107.0, Zn: 105.0, Fe3: 204.0, Fe2: 108.0, Al: 189.0, Ag: 61.9, Pb: 71.0,
  Cl: 76.3, Br: 78.1, I: 76.8, NO3: 71.4, SO4: 160.0, CO3: 138.0, HCO3: 44.5, HSO4: 50.0,
  SO3: 160.0, CH3COO: 40.9, ClO: 50.0, Cr2O7: 85.0, MnO4: 61.3, H2PO4: 33.0, HPO4: 57.0, PO4: 69.0,
  S: 160.0, HS: 60.0, ClO3: 64.6, NO2: 71.8,
}

/** Ion inventory of one species in mmol (number of each ion per formula unit). */
const ION_DECOMPOSITION: Record<string, Record<string, number>> = {
  HCl: { H: 1, Cl: 1 }, 'HCl:conc': { H: 1, Cl: 1 }, HBr: { H: 1, Br: 1 }, HI: { H: 1, I: 1 },
  H2SO4: { H: 2, SO4: 1 }, 'H2SO4:conc': { H: 2, SO4: 1 }, H2SO3: { H: 2, SO3: 1 }, H2CO3: { H: 2, CO3: 1 },
  HNO3: { H: 1, NO3: 1 }, 'HNO3:conc': { H: 1, NO3: 1 }, HClO4: { H: 1, ClO4: 1 }, HClO: { H: 1, ClO: 1 },
  H3PO4: { H: 3, PO4: 1 }, HF: { H: 1, F: 1 }, H2S: { H: 2, S: 1 }, 'H2S:aq': { H: 2, S: 1 },
  NaOH: { Na: 1, OH: 1 }, KOH: { K: 1, OH: 1 }, LiOH: { Li: 1, OH: 1 }, RbOH: { Rb: 1, OH: 1 }, CsOH: { Cs: 1, OH: 1 },
  'Ba(OH)2': { Ba: 1, OH: 2 }, 'Ca(OH)2': { Ca: 1, OH: 2 }, 'Mg(OH)2': { Mg: 1, OH: 2 },
  'NH3·H2O': { NH4: 1, OH: 1 },
  NaCl: { Na: 1, Cl: 1 }, KCl: { K: 1, Cl: 1 }, LiCl: { Li: 1, Cl: 1 }, KBr: { K: 1, Br: 1 }, NaBr: { Na: 1, Br: 1 },
  KI: { K: 1, I: 1 }, NaI: { Na: 1, I: 1 }, NH4Cl: { NH4: 1, Cl: 1 }, NH4NO3: { NH4: 1, NO3: 1 },
  Na2CO3: { Na: 2, CO3: 1 }, K2CO3: { K: 2, CO3: 1 }, NaHCO3: { Na: 1, HCO3: 1 }, KHCO3: { K: 1, HCO3: 1 },
  Na2SO4: { Na: 2, SO4: 1 }, K2SO4: { K: 2, SO4: 1 }, NaHSO4: { Na: 1, HSO4: 1 }, NaHSO3: { Na: 1, HSO3: 1 },
  Na2SO3: { Na: 2, SO3: 1 }, Na2S: { Na: 2, S: 1 }, NaHS: { Na: 1, HS: 1 },
  CuSO4: { Cu: 1, SO4: 1 }, ZnSO4: { Zn: 1, SO4: 1 }, MgSO4: { Mg: 1, SO4: 1 }, FeSO4: { Fe2: 1, SO4: 1 },
  'Fe2(SO4)3': { Fe3: 2, SO4: 3 }, 'Al2(SO4)3': { Al: 2, SO4: 3 }, 'KAl(SO4)2': { K: 1, Al: 1, SO4: 2 },
  CuCl2: { Cu: 1, Cl: 2 }, MgCl2: { Mg: 1, Cl: 2 }, CaCl2: { Ca: 1, Cl: 2 }, BaCl2: { Ba: 1, Cl: 2 }, ZnCl2: { Zn: 1, Cl: 2 },
  FeCl2: { Fe2: 1, Cl: 2 }, FeCl3: { Fe3: 1, Cl: 3 }, AlCl3: { Al: 1, Cl: 3 },
  AgNO3: { Ag: 1, NO3: 1 }, KNO3: { K: 1, NO3: 1 }, NaNO3: { Na: 1, NO3: 1 }, 'Cu(NO3)2': { Cu: 1, NO3: 2 },
  'Mg(NO3)2': { Mg: 1, NO3: 2 }, 'Ba(NO3)2': { Ba: 1, NO3: 2 }, 'Fe(NO3)3': { Fe3: 1, NO3: 3 },
  '(NH4)2S': { NH4: 2, S: 1 }, '(NH4)2CO3': { NH4: 2, CO3: 1 }, NH4HCO3: { NH4: 1, HCO3: 1 },
  KMnO4: { K: 1, MnO4: 1 }, K2Cr2O7: { K: 2, Cr2O7: 1 }, Na2Cr2O7: { Na: 2, Cr2O7: 1 }, NaClO: { Na: 1, ClO: 1 },
  'Ca(ClO)2': { Ca: 1, ClO: 2 }, KClO3: { K: 1, ClO3: 1 }, NaNO2: { Na: 1, NO2: 1 }, KNO2: { K: 1, NO2: 1 },
  Na3PO4: { Na: 3, PO4: 1 }, Na2HPO4: { Na: 2, HPO4: 1 }, NaH2PO4: { Na: 1, H2PO4: 1 }, NaAlO2: { Na: 1, AlO2: 1 },
  Na2SiO3: { Na: 2, SiO3: 1 }, CH3COONa: { Na: 1, CH3COO: 1 }, CH3COOH: { H: 1, CH3COO: 1 },
  'Cu(OH)2': {}, AgCl: {}, BaSO4: {}, CaCO3: {}, CuCO3: {}, ZnCO3: {}, MgCO3: {}, Ag2CO3: {},
}

const WEAK_ACIDS: Record<string, { pKa: number; ions: [string, string] }> = {
  CH3COOH: { pKa: 4.76, ions: ['H', 'CH3COO'] },
  HF: { pKa: 3.17, ions: ['H', 'F'] },
  HClO: { pKa: 7.53, ions: ['H', 'ClO'] },
  H2CO3: { pKa: 6.35, ions: ['H', 'HCO3'] },
  H2S: { pKa: 7.0, ions: ['H', 'HS'] },
  'H2S:aq': { pKa: 7.0, ions: ['H', 'HS'] },
  H2SO3: { pKa: 1.85, ions: ['H', 'HSO3'] },
  'NH3·H2O': { pKa: 9.25, ions: ['NH4', 'OH'] },
}

const PRECIP_PAIRS: Array<[string, string, number]> = [
  ['Ba', 'SO4', 1], ['Ba', 'CO3', 1], ['Ca', 'CO3', 1], ['Ag', 'Cl', 1], ['Pb', 'SO4', 1],
  ['Ag', 'Br', 1], ['Ag', 'I', 1], ['Ba', 'SO3', 1], ['Ca', 'SO3', 1],
]

function speciesIons(speciesId: string): Record<string, number> | undefined {
  if (ION_DECOMPOSITION[speciesId]) return ION_DECOMPOSITION[speciesId]
  const formula = speciesId.split(':')[0]
  if (ION_DECOMPOSITION[formula]) return ION_DECOMPOSITION[formula]
  return undefined
}

interface IonBudget {
  ions: Record<string, number>
  volumeMl: number
  weakH: number
  weakBase: number
}

/** Build an ion-level budget from aqueous species, neutralising and precipitating ion pairs. */
export function ionBudget(vessel: WorldVessel): IonBudget {
  const aq = vessel.chem.aqueous
  const ions: Record<string, number> = {}
  if (!aq || aq.volumeMl <= 0) return { ions, volumeMl: 0, weakH: 0, weakBase: 0 }
  let weakH = 0
  let weakBase = 0
  for (const [speciesId, mmol] of Object.entries(aq.species)) {
    if (mmol <= 0) continue
    const weak = WEAK_ACIDS[speciesId]
    if (weak) {
      // Weak electrolyte: only a small fraction is ionised; keep approximate H+/OH- balance.
      const cM = mmol / aq.volumeMl
      const ka = Math.pow(10, -weak.pKa)
      const alpha = Math.sqrt(ka / Math.max(cM, 1e-9))
      const ionised = Math.min(mmol, mmol * Math.min(1, alpha))
      if (weak.ions[1] === 'OH') weakBase += ionised
      else weakH += ionised
      ions[weak.ions[0]] = (ions[weak.ions[0]] ?? 0) + ionised
      ions[weak.ions[1]] = (ions[weak.ions[1]] ?? 0) + ionised
      continue
    }
    const decomposition = speciesIons(speciesId)
    if (!decomposition) continue
    for (const [ion, count] of Object.entries(decomposition)) {
      ions[ion] = (ions[ion] ?? 0) + mmol * count
    }
  }
  // Strong acid/base neutralisation.
  const neutralised = Math.min(ions.H ?? 0, ions.OH ?? 0)
  if (neutralised > 0) {
    ions.H = (ions.H ?? 0) - neutralised
    ions.OH = (ions.OH ?? 0) - neutralised
  }
  // Precipitation of low-solubility ion pairs.
  for (const [cation, anion, ratio] of PRECIP_PAIRS) {
    const a = ions[cation] ?? 0
    const b = (ions[anion] ?? 0) / ratio
    const n = Math.min(a, b)
    if (n > 0) {
      ions[cation] = a - n
      ions[anion] = (ions[anion] ?? 0) - n * ratio
    }
  }
  // Metal hydroxide precipitation when sufficient OH- is present.
  for (const [cation, per] of [['Cu', 2], ['Mg', 2], ['Zn', 2], ['Fe2', 2], ['Fe3', 3], ['Al', 3]] as const) {
    const available = ions[cation] ?? 0
    const oh = (ions.OH ?? 0) / per
    const n = Math.min(available, oh)
    if (n > 0) {
      ions[cation] = available - n
      ions.OH = (ions.OH ?? 0) - n * per
    }
  }
  for (const key of Object.keys(ions)) if (ions[key] < 1e-9) delete ions[key]
  return { ions, volumeMl: aq.volumeMl, weakH, weakBase }
}

export function ionMolarity(ion: string, budget: IonBudget): number {
  if (budget.volumeMl <= 0) return 0
  return (budget.ions[ion] ?? 0) / budget.volumeMl
}

/** Conductivity in mS/cm from ionic strength; Ba(OH)2 + H2SO4 titration gives a V shape. */
export function computeConductivity(vessel: WorldVessel): number {
  const budget = ionBudget(vessel)
  if (budget.volumeMl <= 0) return 0
  let kappa = 0
  for (const [ion, mmol] of Object.entries(budget.ions)) {
    const lambda = ION_CONDUCTIVITY[ion]
    if (!lambda) continue
    kappa += (mmol / budget.volumeMl) * lambda
  }
  // Weak electrolytes contribute a small amount.
  kappa += ((budget.weakH + budget.weakBase) / budget.volumeMl) * 30
  // Water autoionisation baseline.
  return Math.max(0, kappa) + 0.001
}

/** Approximate pH from strong/weak ion budgets. */
export function computePH(vessel: WorldVessel): number | null {
  const aq = vessel.chem.aqueous
  if (!aq || aq.volumeMl <= 0) return null
  const budget = ionBudget(vessel)
  const H = budget.ions.H ?? 0
  const OH = budget.ions.OH ?? 0
  const volumeMl = budget.volumeMl
  if (H > OH && H - OH > 1e-9) return clampPH(-Math.log10((H - OH) / volumeMl))
  if (OH > H && OH - H > 1e-9) return clampPH(14 + Math.log10((OH - H) / volumeMl))
  // Weak acid/base or pure water.
  if (budget.weakH > 0 || budget.weakBase > 0) {
    const netWeak = budget.weakH - budget.weakBase
    if (netWeak > 1e-9) {
      // Recalculate weak acid pH from total concentration using Ka approximations.
      let Hplus = 0
      for (const [speciesId, mmol] of Object.entries(aq.species)) {
        const weak = WEAK_ACIDS[speciesId]
        if (!weak) continue
        const cM = mmol / volumeMl
        const ka = Math.pow(10, -weak.pKa)
        if (weak.ions[1] === 'OH') continue
        Hplus += Math.sqrt(Math.max(0, ka * cM))
      }
      if (Hplus > 0) return clampPH(-Math.log10(Math.max(Hplus, 1e-7)))
      return 7
    }
    if (netWeak < -1e-9) {
      let OHminus = 0
      for (const [speciesId, mmol] of Object.entries(aq.species)) {
        const weak = WEAK_ACIDS[speciesId]
        if (!weak || weak.ions[1] !== 'OH') continue
        const cM = mmol / volumeMl
        const kb = Math.pow(10, -(14 - weak.pKa))
        OHminus += Math.sqrt(Math.max(0, kb * cM))
      }
      if (OHminus > 0) return clampPH(14 + Math.log10(Math.max(OHminus, 1e-7)))
      return 7
    }
  }
  return 7
}

function clampPH(value: number): number {
  if (!Number.isFinite(value)) return 7
  return Math.max(0, Math.min(14, value))
}

/** Cell voltage (V) from an active voltage probe and Nernst-like metal-ion activity. */
export function computeVoltage(vessel: WorldVessel): number {
  if (!(vessel.probe?.kind === 'voltage' && vessel.probe.active)) return 0
  const aq = vessel.chem.aqueous
  if (!aq || aq.volumeMl <= 0) return 0
  const budget = ionBudget(vessel)
  const concentration = (ion: string) => (budget.ions[ion] ?? 0) / budget.volumeMl
  const solids = new Set(vessel.chem.solids.map((s) => s.speciesId))
  const solid = (id: string) => solids.has(id) || solids.has(`${id}:piece`) || solids.has(`${id}:powder`)
  let e0: number | undefined
  let activity = 0
  let nElectrons = 2
  if ((solid('Zn') && concentration('Cu') > 0) || (solid('Cu') && concentration('Zn') > 0)) {
    e0 = 1.1; activity = Math.max(concentration('Cu'), concentration('Zn')); nElectrons = 2
  } else if ((solid('Cu') && concentration('Ag') > 0) || (solid('Ag') && concentration('Cu') > 0)) {
    e0 = 0.46; activity = Math.max(concentration('Ag'), concentration('Cu')); nElectrons = 1
  } else if ((solid('Fe') && concentration('Cu') > 0) || (solid('Cu') && concentration('Fe2') > 0)) {
    e0 = 0.78; activity = Math.max(concentration('Cu'), concentration('Fe2')); nElectrons = 2
  } else if ((solid('Fe') && concentration('H') > 0) || concentration('H') > 0) {
    e0 = 0.44; activity = concentration('H'); nElectrons = 2
  } else {
    // Generic electrode response driven by dominant metal-ion concentration.
    const metals = ['Cu', 'Ag', 'Zn', 'Fe2', 'Fe3', 'Pb', 'H'] as const
    for (const metal of metals) {
      const c = concentration(metal)
      if (c > activity) { activity = c; e0 = metal === 'H' ? 0.44 : 0.5; nElectrons = metal === 'Fe3' ? 1 : 2 }
    }
  }
  if (e0 === undefined || activity <= 0) return 0
  const voltage = e0 + (0.05916 / nElectrons) * Math.log10(Math.max(activity, 1e-6))
  return Math.max(0, Math.min(3, voltage))
}

/** Current (mA) through the virtual cell: grows with voltage and conductivity. */
export function computeCurrent(vessel: WorldVessel): number {
  const voltage = computeVoltage(vessel)
  if (voltage <= 0) return 0
  return voltage * Math.max(0.001, computeConductivity(vessel)) * 2
}

export interface SensorSampleOptions { ph?: boolean; conductivity?: boolean; voltage?: boolean }

export function sampleVessel(vessel: WorldVessel, t: number, opts: SensorSampleOptions = {}): SensorSample {
  const sample: SensorSample = { t, temperatureC: vessel.chem.temperatureC, pressureKPa: vessel.chem.pressureKPa > 0 ? vessel.chem.pressureKPa : gasPressure(vessel) }
  if (opts.ph !== false && vessel.chem.aqueous && vessel.chem.aqueous.volumeMl > 0) {
    const ph = computePH(vessel)
    if (ph !== null) sample.ph = ph
  }
  if (opts.conductivity !== false && vessel.chem.aqueous && vessel.chem.aqueous.volumeMl > 0) sample.conductivity = computeConductivity(vessel)
  if (opts.voltage !== false) {
    const voltage = computeVoltage(vessel)
    if (voltage !== 0) {
      sample.voltage = voltage
      sample.current = computeCurrent(vessel)
    }
  }
  return sample
}

export function sensorChannel(kind: string, vesselId: number): string {
  return `${kind}:${vesselId}`
}

/** Record active probe samples into the ring buffers (capacity-limited). */
export function recordSensorSamples(stateInput: WorldState, dtSeconds: number, events: SimEvent[] = []): WorldState {
  const state = structuredClone(stateInput)
  if (dtSeconds < 0) return state
  const active = state.vessels.filter((v) => v.probe?.active)
  if (!state.sensors.running && active.length === 0) return state
  const channels = new Set(state.sensors.channels)
  const toSample: Array<{ vessel: WorldVessel; kind: string }> = []
  for (const vessel of state.vessels) {
    if (vessel.probe?.active) {
      const kind = vessel.probe.kind
      toSample.push({ vessel, kind })
      channels.add(sensorChannel(kind, vessel.id))
    }
  }
  if (state.sensors.running) {
    for (const channel of state.sensors.channels) {
      const [kind, rawId] = channel.split(':')
      if (!kind || rawId === undefined) continue
      const vessel = state.vessels.find((v) => v.id === Number(rawId))
      if (vessel) toSample.push({ vessel, kind })
    }
  }
  state.sensors.channels = [...channels]
  const capacity = Math.max(1, state.sensors.capacity)
  let recorded = 0
  for (const { vessel, kind } of toSample) {
    if (!state.sensors.channels.includes(sensorChannel(kind, vessel.id))) state.sensors.channels.push(sensorChannel(kind, vessel.id))
    const sample = sampleVessel(vessel, state.timeMs, {
      ph: kind === 'ph',
      conductivity: kind === 'conductivity',
      voltage: kind === 'voltage',
    })
    // Keep temperature and pressure available on every sample but only store the channel's primary reading.
    const primary: SensorSample = { t: sample.t }
    if (kind === 'temperature') primary.temperatureC = sample.temperatureC
    else if (kind === 'ph') primary.ph = sample.ph ?? 7
    else if (kind === 'pressure') primary.pressureKPa = sample.pressureKPa
    else if (kind === 'conductivity') primary.conductivity = sample.conductivity ?? 0
    else if (kind === 'voltage') {
      primary.voltage = sample.voltage ?? 0
      primary.current = sample.current ?? 0
    } else {
      Object.assign(primary, sample)
      primary.t = sample.t
    }
    const channel = sensorChannel(kind, vessel.id)
    const list = state.sensors.samples[channel] ?? []
    list.push(primary)
    if (list.length > capacity) list.splice(0, list.length - capacity)
    state.sensors.samples[channel] = list
    recorded++
  }
  if (recorded > 0) {
    events.push({ type: 'sensor-sample', atMs: state.timeMs, message: `记录 ${recorded} 个传感器采样点`, data: { recorded } })
  }
  return state
}

/** Capacity-limited ring buffer for sensor samples. */
export class SeriesBuffer<T = SensorSample> {
  readonly capacity: number
  private items: T[] = []
  constructor(capacity = 2000) {
    this.capacity = Math.max(1, Math.floor(capacity))
  }
  push(item: T): this {
    this.items.push(item)
    if (this.items.length > this.capacity) this.items.splice(0, this.items.length - this.capacity)
    return this
  }
  pushMany(items: readonly T[]): this {
    for (const item of items) this.push(item)
    return this
  }
  get length(): number {
    return this.items.length
  }
  values(): T[] {
    return [...this.items]
  }
  latest(): T | undefined {
    return this.items[this.items.length - 1]
  }
  clear(): void {
    this.items = []
  }
  toArray(): T[] {
    return [...this.items]
  }
}

export function sensorChannels(state: Pick<WorldState, 'sensors'>): string[] {
  return Object.keys(state.sensors.samples).filter((channel) => (state.sensors.samples[channel] ?? []).length > 0)
}

export function exportSensorCSV(state: Pick<WorldState, 'sensors'>, channelsInput?: string | string[]): string {
  const available = sensorChannels(state)
  const channels = (Array.isArray(channelsInput) ? channelsInput : channelsInput ? [channelsInput] : available).filter((channel) => available.includes(channel))
  const header = ['t_ms', ...channels]
  const times = new Set<number>()
  for (const channel of channels) for (const sample of state.sensors.samples[channel] ?? []) times.add(sample.t)
  const sortedTimes = [...times].sort((a, b) => a - b)
  const rows = sortedTimes.map((t) => {
    const cells = [String(t)]
    for (const channel of channels) {
      const sample = (state.sensors.samples[channel] ?? []).find((item) => item.t === t)
      const [kind] = channel.split(':')
      let value = ''
      if (sample) {
        if (kind === 'temperature') value = sample.temperatureC?.toString() ?? ''
        else if (kind === 'ph') value = sample.ph?.toString() ?? ''
        else if (kind === 'pressure') value = sample.pressureKPa?.toString() ?? ''
        else if (kind === 'conductivity') value = sample.conductivity?.toString() ?? ''
        else if (kind === 'voltage') value = sample.voltage?.toString() ?? ''
        else value = JSON.stringify(sample)
      }
      cells.push(value)
    }
    return cells.join(',')
  })
  return [header.join(','), ...rows].join('\n') + '\n'
}

const SERIES_COLORS = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2']

export interface SensorSVGOptions { channels?: string[]; width?: number; height?: number; title?: string }

/** Export all sensor channels as a simple multi-series SVG chart. */
export function exportSensorSVG(state: Pick<WorldState, 'sensors'>, opts: SensorSVGOptions = {}): string {
  const available = sensorChannels(state)
  const channels = (opts.channels ?? available).filter((channel) => available.includes(channel))
  const width = opts.width ?? 720
  const height = opts.height ?? 280
  const pad = { left: 54, right: 16, top: 28, bottom: 34 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const series = channels.map((channel, index) => {
    const [kind] = channel.split(':')
    const pointsData = (state.sensors.samples[channel] ?? []).map((sample) => ({
      t: sample.t,
      v: kind === 'temperature' ? sample.temperatureC : kind === 'ph' ? sample.ph : kind === 'pressure' ? sample.pressureKPa : kind === 'conductivity' ? sample.conductivity : sample.voltage,
    })).filter((p): p is { t: number; v: number } => typeof p.v === 'number' && Number.isFinite(p.v))
    return { channel, color: SERIES_COLORS[index % SERIES_COLORS.length], pointsData }
  })
  const allT = series.flatMap((s) => s.pointsData.map((p) => p.t))
  const allV = series.flatMap((s) => s.pointsData.map((p) => p.v))
  const minT = allT.length ? Math.min(...allT) : 0
  const maxT = allT.length ? Math.max(...allT) : 1
  let minV = allV.length ? Math.min(...allV) : 0
  let maxV = allV.length ? Math.max(...allV) : 1
  if (maxV - minV < 1e-9) { maxV += 1; minV -= 1 }
  const x = (t: number) => pad.left + ((t - minT) / Math.max(1e-9, maxT - minT)) * innerW
  const y = (v: number) => pad.top + (1 - (v - minV) / (maxV - minV)) * innerH
  const lines: string[] = []
  lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif" font-size="12">`)
  lines.push(`<rect width="${width}" height="${height}" fill="#ffffff"/>`)
  lines.push(`<text x="${pad.left}" y="18" font-size="14" font-weight="600" fill="#0f172a">${escapeXml(opts.title ?? '传感器曲线')}</text>`)
  // Axes
  lines.push(`<line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + innerH}" stroke="#94a3b8"/>`)
  lines.push(`<line x1="${pad.left}" y1="${pad.top + innerH}" x2="${pad.left + innerW}" y2="${pad.top + innerH}" stroke="#94a3b8"/>`)
  for (let i = 0; i <= 4; i++) {
    const value = minV + ((maxV - minV) * i) / 4
    const yy = y(value)
    lines.push(`<line x1="${pad.left - 4}" y1="${yy}" x2="${pad.left + innerW}" y2="${yy}" stroke="#e2e8f0" stroke-dasharray="3 3"/>`)
    lines.push(`<text x="${pad.left - 8}" y="${yy + 4}" text-anchor="end" fill="#475569">${value.toFixed(2)}</text>`)
  }
  lines.push(`<text x="${pad.left + innerW / 2}" y="${height - 8}" text-anchor="middle" fill="#475569">t / ms (${minT.toFixed(0)}–${maxT.toFixed(0)})</text>`)
  series.forEach(({ channel, color, pointsData }, index) => {
    if (pointsData.length === 0) return
    const points = pointsData.map((p) => `${x(p.t).toFixed(2)},${y(p.v).toFixed(2)}`).join(' ')
    lines.push(`<polyline fill="none" stroke="${color}" stroke-width="2" points="${points}"/>`)
    lines.push(`<text x="${pad.left + 8 + index * 150}" y="${pad.top + 12}" fill="${color}">${escapeXml(channel)}</text>`)
  })
  lines.push('</svg>')
  return lines.join('\n')
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char] ?? char)
}

export function clearSensorSamples(stateInput: WorldState): WorldState {
  const state = structuredClone(stateInput)
  state.sensors.samples = {}
  return state
}
