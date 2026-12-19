// Pure-TS ion-equilibrium, density, flame and indicator reference data (no DOM / React / Three).
import type { Phase } from '../types'

export interface KspEntry {
  species: string
  ksp25: number
  ions: Record<string, number>
  /** Enthalpy of dissolution (kJ/mol), positive = endothermic. */
  deltaHKJ?: number
}

const k = (species: string, ksp25: number, ions: Record<string, number>, deltaHKJ = 30): KspEntry => ({
  species,
  ksp25,
  ions,
  deltaHKJ,
})

/** Solubility products at 25 C (~84 entries). */
export const KSP_TABLE: Record<string, KspEntry> = {
  AgCl: k('AgCl', 1.8e-10, { 'Ag+': 1, 'Cl-': 1 }, 65.5),
  AgBr: k('AgBr', 5.4e-13, { 'Ag+': 1, 'Br-': 1 }, 84),
  AgI: k('AgI', 8.3e-17, { 'Ag+': 1, 'I-': 1 }, 112),
  Ag2S: k('Ag2S', 6.3e-50, { 'Ag+': 2, 'S2-': 1 }, 60),
  Ag2CO3: k('Ag2CO3', 8.1e-12, { 'Ag+': 2, 'CO3^2-': 1 }, 30),
  Ag2CrO4: k('Ag2CrO4', 1.1e-12, { 'Ag+': 2, 'CrO4^2-': 1 }, 30),
  Ag2SO4: k('Ag2SO4', 1.2e-5, { 'Ag+': 2, 'SO4^2-': 1 }, 17),
  Ag3PO4: k('Ag3PO4', 8.9e-17, { 'Ag+': 3, 'PO4^3-': 1 }, 30),
  AgCN: k('AgCN', 5.97e-17, { 'Ag+': 1, 'CN-': 1 }, 50),
  AgSCN: k('AgSCN', 1.0e-12, { 'Ag+': 1, 'SCN-': 1 }, 40),
  Ag2O: k('Ag2O', 2.0e-8, { 'Ag+': 2, 'OH-': 2 }, 30),
  BaSO4: k('BaSO4', 1.1e-10, { 'Ba2+': 1, 'SO4^2-': 1 }, 26),
  BaCO3: k('BaCO3', 2.6e-9, { 'Ba2+': 1, 'CO3^2-': 1 }, 20),
  BaSO3: k('BaSO3', 5.0e-10, { 'Ba2+': 1, 'SO3^2-': 1 }, 20),
  BaCrO4: k('BaCrO4', 1.2e-10, { 'Ba2+': 1, 'CrO4^2-': 1 }, 20),
  BaF2: k('BaF2', 1.7e-6, { 'Ba2+': 1, 'F-': 2 }, 12),
  'Ba3(PO4)2': k('Ba3(PO4)2', 3.4e-23, { 'Ba2+': 3, 'PO4^3-': 2 }, 20),
  BaC2O4: k('BaC2O4', 1.6e-6, { 'Ba2+': 1, 'C2O4^2-': 1 }, 20),
  CaCO3: k('CaCO3', 3.4e-9, { 'Ca2+': 1, 'CO3^2-': 1 }, 12),
  CaSO4: k('CaSO4', 4.9e-5, { 'Ca2+': 1, 'SO4^2-': 1 }, 17),
  CaSO3: k('CaSO3', 3.1e-7, { 'Ca2+': 1, 'SO3^2-': 1 }, 20),
  CaF2: k('CaF2', 3.9e-11, { 'Ca2+': 1, 'F-': 2 }, 20),
  'Ca3(PO4)2': k('Ca3(PO4)2', 2.1e-33, { 'Ca2+': 3, 'PO4^3-': 2 }, 20),
  'Ca(OH)2:s': k('Ca(OH)2:s', 5.5e-6, { 'Ca2+': 1, 'OH-': 2 }, -16),
  CaC2O4: k('CaC2O4', 2.3e-9, { 'Ca2+': 1, 'C2O4^2-': 1 }, 20),
  CaCrO4: k('CaCrO4', 7.1e-4, { 'Ca2+': 1, 'CrO4^2-': 1 }, 20),
  CaHPO4: k('CaHPO4', 1.0e-7, { 'Ca2+': 1, 'HPO4^2-': 1 }, 20),
  'Mg(OH)2': k('Mg(OH)2', 5.6e-12, { 'Mg2+': 1, 'OH-': 2 }, -10),
  MgCO3: k('MgCO3', 6.8e-6, { 'Mg2+': 1, 'CO3^2-': 1 }, 20),
  MgF2: k('MgF2', 6.4e-9, { 'Mg2+': 1, 'F-': 2 }, 20),
  'Mg3(PO4)2': k('Mg3(PO4)2', 1.0e-24, { 'Mg2+': 3, 'PO4^3-': 2 }, 20),
  MgC2O4: k('MgC2O4', 8.6e-5, { 'Mg2+': 1, 'C2O4^2-': 1 }, 20),
  MgNH4PO4: k('MgNH4PO4', 2.5e-13, { 'Mg2+': 1, 'NH4+': 1, 'PO4^3-': 1 }, 20),
  AlPO4: k('AlPO4', 9.8e-21, { 'Al3+': 1, 'PO4^3-': 1 }, 20),
  'Al(OH)3': k('Al(OH)3', 3.0e-34, { 'Al3+': 1, 'OH-': 3 }, 20),
  'Zn(OH)2': k('Zn(OH)2', 3.0e-17, { 'Zn2+': 1, 'OH-': 2 }, 20),
  ZnS: k('ZnS', 2.0e-25, { 'Zn2+': 1, 'S2-': 1 }, 40),
  ZnCO3: k('ZnCO3', 1.4e-11, { 'Zn2+': 1, 'CO3^2-': 1 }, 20),
  'Zn3(PO4)2': k('Zn3(PO4)2', 9.0e-33, { 'Zn2+': 3, 'PO4^3-': 2 }, 20),
  'Fe(OH)3': k('Fe(OH)3', 2.8e-39, { 'Fe3+': 1, 'OH-': 3 }, 20),
  'Fe(OH)2': k('Fe(OH)2', 4.9e-17, { 'Fe2+': 1, 'OH-': 2 }, 20),
  FeS: k('FeS', 6.3e-18, { 'Fe2+': 1, 'S2-': 1 }, 40),
  FeCO3: k('FeCO3', 3.1e-11, { 'Fe2+': 1, 'CO3^2-': 1 }, 20),
  FePO4: k('FePO4', 1.3e-22, { 'Fe3+': 1, 'PO4^3-': 1 }, 20),
  'Cu(OH)2': k('Cu(OH)2', 2.2e-20, { 'Cu2+': 1, 'OH-': 2 }, 20),
  CuS: k('CuS', 6.3e-36, { 'Cu2+': 1, 'S2-': 1 }, 40),
  Cu2S: k('Cu2S', 2.5e-48, { 'Cu+': 2, 'S2-': 1 }, 40),
  CuCO3: k('CuCO3', 1.4e-10, { 'Cu2+': 1, 'CO3^2-': 1 }, 20),
  CuI: k('CuI', 1.1e-12, { 'Cu+': 1, 'I-': 1 }, 20),
  CuCl: k('CuCl', 1.7e-7, { 'Cu+': 1, 'Cl-': 1 }, 20),
  CuBr: k('CuBr', 6.3e-9, { 'Cu+': 1, 'Br-': 1 }, 20),
  'Pb(OH)2': k('Pb(OH)2', 1.4e-20, { 'Pb2+': 1, 'OH-': 2 }, 20),
  PbS: k('PbS', 3.4e-28, { 'Pb2+': 1, 'S2-': 1 }, 40),
  PbSO4: k('PbSO4', 1.8e-8, { 'Pb2+': 1, 'SO4^2-': 1 }, 20),
  PbI2: k('PbI2', 7.1e-9, { 'Pb2+': 1, 'I-': 2 }, 20),
  PbCl2: k('PbCl2', 1.7e-5, { 'Pb2+': 1, 'Cl-': 2 }, 20),
  PbBr2: k('PbBr2', 6.6e-6, { 'Pb2+': 1, 'Br-': 2 }, 20),
  PbCO3: k('PbCO3', 7.4e-14, { 'Pb2+': 1, 'CO3^2-': 1 }, 20),
  PbCrO4: k('PbCrO4', 2.8e-13, { 'Pb2+': 1, 'CrO4^2-': 1 }, 20),
  PbF2: k('PbF2', 3.6e-8, { 'Pb2+': 1, 'F-': 2 }, 20),
  'Pb3(PO4)2': k('Pb3(PO4)2', 8.0e-43, { 'Pb2+': 3, 'PO4^3-': 2 }, 20),
  'Mn(OH)2': k('Mn(OH)2', 1.9e-13, { 'Mn2+': 1, 'OH-': 2 }, 20),
  MnS: k('MnS', 2.5e-10, { 'Mn2+': 1, 'S2-': 1 }, 40),
  MnCO3: k('MnCO3', 2.2e-11, { 'Mn2+': 1, 'CO3^2-': 1 }, 20),
  'Ni(OH)2': k('Ni(OH)2', 5.5e-16, { 'Ni2+': 1, 'OH-': 2 }, 20),
  NiS: k('NiS', 3.0e-19, { 'Ni2+': 1, 'S2-': 1 }, 40),
  NiCO3: k('NiCO3', 1.4e-7, { 'Ni2+': 1, 'CO3^2-': 1 }, 20),
  'Co(OH)2': k('Co(OH)2', 5.9e-15, { 'Co2+': 1, 'OH-': 2 }, 20),
  CoS: k('CoS', 4.0e-21, { 'Co2+': 1, 'S2-': 1 }, 40),
  CoCO3: k('CoCO3', 1.4e-13, { 'Co2+': 1, 'CO3^2-': 1 }, 20),
  CdS: k('CdS', 8.0e-27, { 'Cd2+': 1, 'S2-': 1 }, 40),
  'Cd(OH)2': k('Cd(OH)2', 7.2e-15, { 'Cd2+': 1, 'OH-': 2 }, 20),
  CdCO3: k('CdCO3', 1.0e-12, { 'Cd2+': 1, 'CO3^2-': 1 }, 20),
  HgS: k('HgS', 2.0e-53, { 'Hg2+': 1, 'S2-': 1 }, 40),
  Hg2Cl2: k('Hg2Cl2', 1.3e-18, { 'Hg2^2+': 1, 'Cl-': 2 }, 20),
  HgI2: k('HgI2', 2.9e-29, { 'Hg2+': 1, 'I-': 2 }, 20),
  'Cr(OH)3': k('Cr(OH)3', 6.3e-31, { 'Cr3+': 1, 'OH-': 3 }, 20),
  SrSO4: k('SrSO4', 3.2e-7, { 'Sr2+': 1, 'SO4^2-': 1 }, 20),
  SrCO3: k('SrCO3', 5.6e-10, { 'Sr2+': 1, 'CO3^2-': 1 }, 20),
  SrF2: k('SrF2', 2.5e-9, { 'Sr2+': 1, 'F-': 2 }, 20),
  Li2CO3: k('Li2CO3', 8.2e-4, { 'Li+': 2, 'CO3^2-': 1 }, 20),
  Li3PO4: k('Li3PO4', 2.4e-11, { 'Li+': 3, 'PO4^3-': 1 }, 20),
  LiF: k('LiF', 1.8e-3, { 'Li+': 1, 'F-': 1 }, 20),
  'Cu2(OH)2CO3': k('Cu2(OH)2CO3', 1.0e-33, { 'Cu2+': 2, 'OH-': 2, 'CO3^2-': 1 }, 20),
}

export const KSP_COUNT = Object.keys(KSP_TABLE).length

/** Aqueous density tables: [molarity (mol/L), density (g/mL)] at ~20-25 C. */
export const DENSITY_TABLES: Record<string, [number, number][]> = {
  H2SO4: [[0.1, 1.005], [1, 1.061], [2, 1.116], [4, 1.225], [6, 1.34], [8, 1.455], [10, 1.57], [12, 1.684], [14, 1.746], [16, 1.8], [18, 1.835]],
  'H2SO4:conc': [[0.1, 1.005], [1, 1.061], [2, 1.116], [4, 1.225], [6, 1.34], [8, 1.455], [10, 1.57], [12, 1.684], [14, 1.746], [16, 1.8], [18, 1.835]],
  HCl: [[0.1, 1.003], [1, 1.016], [2, 1.032], [4, 1.064], [6, 1.096], [8, 1.128], [10, 1.158], [12, 1.19]],
  'HCl:conc': [[0.1, 1.003], [1, 1.016], [2, 1.032], [4, 1.064], [6, 1.096], [8, 1.128], [10, 1.158], [12, 1.19]],
  HNO3: [[0.1, 1.003], [1, 1.005], [3, 1.115], [5, 1.18], [7, 1.25], [10, 1.31], [12.5, 1.36], [14, 1.39], [15, 1.41]],
  'HNO3:conc': [[0.1, 1.003], [1, 1.005], [3, 1.115], [5, 1.18], [7, 1.25], [10, 1.31], [12.5, 1.36], [14, 1.39], [15, 1.41]],
  NaOH: [[0.1, 1.004], [1, 1.043], [2, 1.087], [4, 1.153], [6, 1.219], [8, 1.281]],
  H3PO4: [[0.1, 1.003], [1, 1.005], [5, 1.028], [10, 1.058], [14.6, 1.685]],
  'NH3·H2O': [[0.1, 0.998], [1, 0.993], [5, 0.965], [10, 0.93], [14, 0.9]],
  NH3: [[0.1, 0.998], [1, 0.993], [5, 0.965], [10, 0.93], [14, 0.9]],
  CH3COOH: [[0.1, 1.001], [1, 1.002], [5, 1.01], [10, 1.02], [17.4, 1.049]],
  H2O2: [[0.1, 1.0], [1, 1.006], [3, 1.02], [9.8, 1.11]],
}

export interface AmphotericSpec {
  species: string
  ksp25: number
  acidCation: string
  baseAnion: string
  baseAnionCharge: number
  alias?: string
}

/** Amphoteric hydroxides that dissolve in both strong acid and strong base. */
export const AMPHOTERIC: Record<string, AmphotericSpec> = {
  'Al(OH)3': { species: 'Al(OH)3', ksp25: 3.0e-34, acidCation: 'Al3+', baseAnion: 'AlO2-', baseAnionCharge: 1, alias: '偏铝酸根' },
  'Zn(OH)2': { species: 'Zn(OH)2', ksp25: 3.0e-17, acidCation: 'Zn2+', baseAnion: 'ZnO2^2-', baseAnionCharge: 2, alias: '锌酸根' },
  'Cr(OH)3': { species: 'Cr(OH)3', ksp25: 6.3e-31, acidCation: 'Cr3+', baseAnion: 'CrO2-', baseAnionCharge: 1 },
  'Pb(OH)2': { species: 'Pb(OH)2', ksp25: 1.4e-20, acidCation: 'Pb2+', baseAnion: 'PbO2^2-', baseAnionCharge: 2 },
}

export interface ComplexDissolutionSpec {
  solid: string
  ligand: string
  ligandCoeff: number
  product: string
  productCoeff: number
  waterCoeff: number
}

/** Ligand-assisted dissolution of precipitates (ammonia complexes). */
export const COMPLEX_DISSOLUTIONS: ComplexDissolutionSpec[] = [
  { solid: 'Cu(OH)2', ligand: 'NH3·H2O', ligandCoeff: 4, product: 'Cu(NH3)4(OH)2', productCoeff: 1, waterCoeff: 4 },
  { solid: 'AgCl', ligand: 'NH3·H2O', ligandCoeff: 2, product: 'Ag(NH3)2Cl', productCoeff: 1, waterCoeff: 2 },
  { solid: 'Zn(OH)2', ligand: 'NH3·H2O', ligandCoeff: 4, product: 'Zn(NH3)4(OH)2', productCoeff: 1, waterCoeff: 4 },
  { solid: 'Ag2O', ligand: 'NH3·H2O', ligandCoeff: 4, product: 'Ag(NH3)2OH', productCoeff: 2, waterCoeff: 3 },
]

/** Flame colours for metal/ion species; labels are Chinese colour names. */
export const FLAME_COLORS: Record<string, string> = {
  Li: '紫红色',
  Na: '黄色',
  K: '紫色（透过蓝色钴玻璃）',
  Rb: '紫红色',
  Cs: '蓝紫色',
  Ca: '砖红色',
  Sr: '洋红色',
  Ba: '黄绿色',
  Cu: '绿色',
  B: '绿色',
  Zn: '蓝绿色',
  Pb: '淡蓝色',
  Tl: '绿色',
}

export const FLAME_COLOR_HEX: Record<string, string> = {
  Li: '#e23b6e',
  Na: '#ffcc33',
  K: '#b68cff',
  Rb: '#e8489c',
  Cs: '#7f6bff',
  Ca: '#e05a2b',
  Sr: '#ff3b6b',
  Ba: '#a8e04a',
  Cu: '#3bd17a',
  B: '#3bd17a',
  Zn: '#4ac8c8',
  Pb: '#7ec8ff',
  Tl: '#3bd17a',
}

export function flameColorOf(ionOrSymbol: string): string | undefined {
  const key = ionOrSymbol.replace(/\d*[+-]$/, '')
  return FLAME_COLORS[key]
}

export interface IndicatorSpec {
  id: string
  name: string
  pKa: number
  transition: [number, number]
  acidColor: string
  baseColor: string
  acidHex: string
  baseHex: string
  midHex?: string
  /** Optional continuous pH colour stops for universal indicator. */
  colorStops?: [number, string][]
}

export const INDICATORS: Record<string, IndicatorSpec> = {
  phenol: {
    id: 'phenol',
    name: '酚酞试液',
    pKa: 9.1,
    transition: [8.2, 10.0],
    acidColor: '无色',
    baseColor: '红色',
    acidHex: '#ffffff',
    baseHex: '#ff378d',
    midHex: '#f6b3cf',
  },
  methyl: {
    id: 'methyl',
    name: '甲基橙',
    pKa: 3.4,
    transition: [3.1, 4.4],
    acidColor: '红色',
    baseColor: '黄色',
    acidHex: '#e2433b',
    baseHex: '#f2c94c',
    midHex: '#f08a3c',
  },
  litmus: {
    id: 'litmus',
    name: '紫色石蕊试液',
    pKa: 6.5,
    transition: [5.0, 8.0],
    acidColor: '红色',
    baseColor: '蓝色',
    acidHex: '#d64545',
    baseHex: '#3f6fe0',
    midHex: '#8a6bbf',
  },
  universal: {
    id: 'universal',
    name: '通用指示剂',
    pKa: 7,
    transition: [1, 14],
    acidColor: '红色',
    baseColor: '紫色',
    acidHex: '#d32f2f',
    baseHex: '#6a1b9a',
    colorStops: [
      [1, '#d32f2f'],
      [3, '#e65c00'],
      [5, '#f2c94c'],
      [7, '#43a047'],
      [9, '#1e88e5'],
      [11, '#3949ab'],
      [13, '#6a1b9a'],
      [14, '#4a148c'],
    ],
  },
}

export const INDICATOR_ALIASES: Record<string, string> = {
  phenolphthalein: 'phenol',
  methylOrange: 'methyl',
  methyl_orange: 'methyl',
  litmusPaper: 'litmus',
  universalIndicator: 'universal',
  '酚酞': 'phenol',
  '甲基橙': 'methyl',
  '石蕊': 'litmus',
  '通用指示剂': 'universal',
}

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h, 16)
  if (!Number.isFinite(n)) return [255, 255, 255]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgbToHex(rgb: [number, number, number]): string {
  return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
}

export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  const u = Math.max(0, Math.min(1, t))
  return rgbToHex([ca[0] + (cb[0] - ca[0]) * u, ca[1] + (cb[1] - ca[1]) * u, ca[2] + (cb[2] - ca[2]) * u])
}

export function resolveIndicatorId(id: string): string {
  return INDICATOR_ALIASES[id] ?? id
}

/** Continuous indicator colour (hex) at a given pH. */
export function indicatorColorAt(id: string, pH: number): string {
  const spec = INDICATORS[resolveIndicatorId(id)]
  if (!spec) return '#ffffff'
  if (spec.colorStops && spec.colorStops.length) {
    const stops = spec.colorStops
    if (pH <= stops[0][0]) return stops[0][1]
    if (pH >= stops[stops.length - 1][0]) return stops[stops.length - 1][1]
    for (let i = 0; i < stops.length - 1; i++) {
      const [p0, c0] = stops[i]
      const [p1, c1] = stops[i + 1]
      if (pH >= p0 && pH <= p1) return mixHex(c0, c1, (pH - p0) / (p1 - p0))
    }
  }
  const [lo, hi] = spec.transition
  const t = Math.max(0, Math.min(1, (pH - lo) / (hi - lo)))
  if (spec.midHex) {
    return t < 0.5 ? mixHex(spec.acidHex, spec.midHex, t / 0.5) : mixHex(spec.midHex, spec.baseHex, (t - 0.5) / 0.5)
  }
  return mixHex(spec.acidHex, spec.baseHex, t)
}

export function indicatorColorName(id: string, pH: number): string {
  const spec = INDICATORS[resolveIndicatorId(id)]
  if (!spec) return '无色'
  const [lo, hi] = spec.transition
  if (pH <= lo) return spec.acidColor
  if (pH >= hi) return spec.baseColor
  if (spec.id === 'universal') {
    if (pH < 3) return '红色'
    if (pH < 5) return '橙色'
    if (pH < 6.5) return '黄色'
    if (pH < 8) return '绿色'
    if (pH < 10) return '蓝色'
    return '紫色'
  }
  return spec.id === 'phenol' ? '浅红色' : spec.id === 'methyl' ? '橙色' : '紫色'
}

export interface AcidFamily {
  pKas: number[]
  /** Charge of the fully protonated form (0 for neutral acids, +1 for NH4+ etc.). */
  z0: number
}

/** Weak-acid/weak-base families keyed by their anion ion key. */
export const ION_ACID_BASE: Record<string, AcidFamily> = {
  'CO3^2-': { pKas: [6.35, 10.33], z0: 0 },
  'HCO3-': { pKas: [6.35, 10.33], z0: 0 },
  'SO4^2-': { pKas: [-3, 1.99], z0: 0 },
  'HSO4-': { pKas: [-3, 1.99], z0: 0 },
  'SO3^2-': { pKas: [1.85, 7.2], z0: 0 },
  'HSO3-': { pKas: [1.85, 7.2], z0: 0 },
  'S2-': { pKas: [7.0, 12.9], z0: 0 },
  'HS-': { pKas: [7.0, 12.9], z0: 0 },
  'NO2-': { pKas: [3.15], z0: 0 },
  'ClO-': { pKas: [7.53], z0: 0 },
  'CH3COO-': { pKas: [4.76], z0: 0 },
  'C6H5COO-': { pKas: [4.2], z0: 0 },
  'C6H5O-': { pKas: [9.95], z0: 0 },
  'HCOO-': { pKas: [3.75], z0: 0 },
  'F-': { pKas: [3.17], z0: 0 },
  'CN-': { pKas: [9.21], z0: 0 },
  'PO4^3-': { pKas: [2.15, 7.2, 12.35], z0: 0 },
  'HPO4^2-': { pKas: [2.15, 7.2, 12.35], z0: 0 },
  'H2PO4-': { pKas: [2.15, 7.2, 12.35], z0: 0 },
  'SiO3^2-': { pKas: [9.8, 12], z0: 0 },
  'AlO2-': { pKas: [11.2], z0: 0 },
  'C2O4^2-': { pKas: [1.25, 4.27], z0: 0 },
  'CrO4^2-': { pKas: [-1, 6.5], z0: 0 },
  'S2O3^2-': { pKas: [0.6, 1.7], z0: 0 },
  'C6H11O7-': { pKas: [3.86], z0: 0 },
  'C17H35COO-': { pKas: [4.9], z0: 0 },
}

export interface WeakCationSpec {
  pKa: number
  charge: number
}

/** Metal/ammonium cations that hydrolyse (treated as monoprotic weak acids M^z+ -> MOH^(z-1)+ + H+). */
export const WEAK_CATIONS: Record<string, WeakCationSpec> = {
  'NH4+': { pKa: 9.25, charge: 1 },
  'Fe3+': { pKa: 2.2, charge: 3 },
  'Al3+': { pKa: 5.0, charge: 3 },
  'Cr3+': { pKa: 4.0, charge: 3 },
  'Cu2+': { pKa: 8.0, charge: 2 },
  'Zn2+': { pKa: 9.0, charge: 2 },
  'Fe2+': { pKa: 9.5, charge: 2 },
  'Pb2+': { pKa: 7.7, charge: 2 },
  'Mg2+': { pKa: 11.4, charge: 2 },
  'Co2+': { pKa: 9.65, charge: 2 },
  'Ni2+': { pKa: 9.9, charge: 2 },
  'Mn2+': { pKa: 10.6, charge: 2 },
  'Cd2+': { pKa: 10.1, charge: 2 },
  'Ag+': { pKa: 11.7, charge: 1 },
}

export const WATER_KW = {
  at25: 1e-14,
  pKw25: 14,
  /** Kw at temperature in degrees Celsius (van't Hoff, dH = 55.8 kJ/mol). */
  waterKw(tempC: number): number {
    const T = tempC + 273.15
    return 1e-14 * Math.exp(-(55800 / 8.314) * (1 / T - 1 / 298.15))
  },
  pKw(tempC: number): number {
    return -Math.log10(WATER_KW.waterKw(tempC))
  },
}

export function waterKw(tempC = 25): number {
  return WATER_KW.waterKw(tempC)
}

export function pKwAt(tempC = 25): number {
  return WATER_KW.pKw(tempC)
}

/** Common ion charges used by the charge-conservation plugin check. */
export const ION_CHARGE: Record<string, number> = {
  'H+': 1,
  'Na+': 1,
  'K+': 1,
  'Li+': 1,
  'NH4+': 1,
  'Ag+': 1,
  'Ca2+': 2,
  'Mg2+': 2,
  'Ba2+': 2,
  'Sr2+': 2,
  'Cu2+': 2,
  'Zn2+': 2,
  'Fe2+': 2,
  'Pb2+': 2,
  'Mn2+': 2,
  'Fe3+': 3,
  'Al3+': 3,
  'Cr3+': 3,
  'OH-': -1,
  'Cl-': -1,
  'Br-': -1,
  'I-': -1,
  'NO3-': -1,
  'HCO3-': -1,
  'HSO4-': -1,
  'H2PO4-': -1,
  'CH3COO-': -1,
  'F-': -1,
  'CN-': -1,
  'SCN-': -1,
  'ClO-': -1,
  'MnO4-': -1,
  'CO3^2-': -2,
  'SO4^2-': -2,
  'SO3^2-': -2,
  'S2-': -2,
  'S2O3^2-': -2,
  'C2O4^2-': -2,
  'CrO4^2-': -2,
  'Cr2O7^2-': -2,
  'HPO4^2-': -2,
  'SiO3^2-': -2,
  'PO4^3-': -3,
}

export type IndicatorSpecType = IndicatorSpec
export type PhaseLike = Phase
