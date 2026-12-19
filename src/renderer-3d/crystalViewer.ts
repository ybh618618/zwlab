import * as T from 'three'
import { ResourceTracker } from './resources'

export type CrystalId =
  | 'NaCl'
  | 'CsCl'
  | 'diamond'
  | 'graphite'
  | 'dryIce'
  | 'SiO2'
  | 'Cu'
  | 'Fe'
  | 'Mg'
  | 'CaF2'
  | 'ice'

export const CRYSTAL_IDS: CrystalId[] = [
  'NaCl',
  'CsCl',
  'diamond',
  'graphite',
  'dryIce',
  'SiO2',
  'Cu',
  'Fe',
  'Mg',
  'CaF2',
  'ice',
]

export type CrystalVec3 = [number, number, number]
type Vec3 = CrystalVec3
export type SiteRole = 'corner' | 'edge' | 'face' | 'interior' | 'basis'

export const SHARE_BY_ROLE: Record<SiteRole, number> = {
  corner: 1 / 8,
  edge: 1 / 4,
  face: 1 / 2,
  interior: 1,
  basis: 1,
}

export const SITE_ROLE_LABELS: Record<SiteRole, string> = {
  corner: '顶角',
  edge: '棱心',
  face: '面心',
  interior: '体内',
  basis: '晶胞内',
}

export const ELEMENT_COLORS: Record<string, string> = {
  H: '#f4f7fb',
  C: '#3c414a',
  O: '#e04a4a',
  Na: '#8e6be0',
  Cl: '#4caf50',
  Cs: '#b9862f',
  Cu: '#c47a3d',
  Fe: '#8b939c',
  Mg: '#7ec86a',
  Ca: '#4b8bd6',
  Si: '#d0a26a',
  F: '#69d2c2',
}

export const ATOM_RADII: Record<string, number> = {
  H: 0.32,
  C: 0.5,
  O: 0.48,
  Na: 0.82,
  Cl: 0.9,
  Cs: 1.15,
  Cu: 0.86,
  Fe: 0.86,
  Mg: 0.95,
  Ca: 1.02,
  Si: 0.78,
  F: 0.62,
}

export interface CrystalAtom {
  element: string
  frac: Vec3
  role: SiteRole
  share: number
  group?: 'cation' | 'anion' | 'lattice' | 'molecule' | 'hydrogen'
  label?: string
}

export interface CrystalStructureSpec {
  id: CrystalId
  name: string
  formula: string
  lattice: 'cubic' | 'hex'
  vectors: [Vec3, Vec3, Vec3]
  cell: { a: number; b: number; c: number; alpha: number; beta: number; gamma: number }
  atoms: CrystalAtom[]
  bondRules: Record<string, number>
  bondCutoff: number
  coordination: Record<string, number>
  coordinationPartner?: Record<string, string>
  sharingMode: 'boundary' | 'basis'
  notes: string
}

export function roleForFraction(frac: Vec3): { role: SiteRole; share: number } {
  let boundary = 0
  for (const v of frac) {
    const wrapped = v - Math.floor(v + 1e-9)
    if (wrapped < 1e-4 || wrapped > 1 - 1e-4) boundary++
  }
  const role: SiteRole = boundary >= 3 ? 'corner' : boundary === 2 ? 'edge' : boundary === 1 ? 'face' : 'interior'
  return { role, share: SHARE_BY_ROLE[role] }
}

export function fracToCart(vectors: readonly [Vec3, Vec3, Vec3], frac: Vec3): Vec3 {
  const [a, b, c] = vectors
  return [
    frac[0] * a[0] + frac[1] * b[0] + frac[2] * c[0],
    frac[0] * a[1] + frac[1] * b[1] + frac[2] * c[1],
    frac[0] * a[2] + frac[1] * b[2] + frac[2] * c[2],
  ]
}

export function cartToFrac(vectors: readonly [Vec3, Vec3, Vec3], p: Vec3): Vec3 {
  const [a, b, c] = vectors
  // Columns are the lattice vectors; solve M x = p via Cramer's rule.
  const m = [
    [a[0], b[0], c[0]],
    [a[1], b[1], c[1]],
    [a[2], b[2], c[2]],
  ]
  const det =
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  if (Math.abs(det) < 1e-12) return [0, 0, 0]
  const inv = [
    [(m[1][1] * m[2][2] - m[1][2] * m[2][1]) / det, (m[0][2] * m[2][1] - m[0][1] * m[2][2]) / det, (m[0][1] * m[1][2] - m[0][2] * m[1][1]) / det],
    [(m[1][2] * m[2][0] - m[1][0] * m[2][2]) / det, (m[0][0] * m[2][2] - m[0][2] * m[2][0]) / det, (m[0][2] * m[1][0] - m[0][0] * m[1][2]) / det],
    [(m[1][0] * m[2][1] - m[1][1] * m[2][0]) / det, (m[0][1] * m[2][0] - m[0][0] * m[2][1]) / det, (m[0][0] * m[1][1] - m[0][1] * m[1][0]) / det],
  ]
  return [
    inv[0][0] * p[0] + inv[0][1] * p[1] + inv[0][2] * p[2],
    inv[1][0] * p[0] + inv[1][1] * p[1] + inv[1][2] * p[2],
    inv[2][0] * p[0] + inv[2][1] * p[1] + inv[2][2] * p[2],
  ]
}

const IMAGE_SHIFTS: Vec3[] = []
for (let x = -1; x <= 1; x++)
  for (let y = -1; y <= 1; y++)
    for (let z = -1; z <= 1; z++) IMAGE_SHIFTS.push([x, y, z])

export function pairKey(a: string, b: string): string {
  return a <= b ? a + '-' + b : b + '-' + a
}

export function bondLimit(spec: CrystalStructureSpec, a: string, b: string): number {
  return spec.bondRules[pairKey(a, b)] ?? 0
}

export interface CrystalNeighbor {
  index: number
  element: string
  image: Vec3
  distance: number
  position: Vec3
}

export function neighborsOf(
  spec: CrystalStructureSpec,
  atomIndex: number,
  cutoff: number,
  partner?: string,
): CrystalNeighbor[] {
  const center = spec.atoms[atomIndex]
  if (!center) return []
  const neighbors: CrystalNeighbor[] = []
  for (let j = 0; j < spec.atoms.length; j++) {
    const other = spec.atoms[j]
    if (partner && other.element !== partner) continue
    const limit = cutoff > 0 ? Math.min(cutoff, bondLimit(spec, center.element, other.element) || cutoff) : bondLimit(spec, center.element, other.element)
    if (!(limit > 0)) continue
    for (const image of IMAGE_SHIFTS) {
      if (j === atomIndex && image[0] === 0 && image[1] === 0 && image[2] === 0) continue
      const dfrac: Vec3 = [other.frac[0] + image[0] - center.frac[0], other.frac[1] + image[1] - center.frac[1], other.frac[2] + image[2] - center.frac[2]]
      const cart = fracToCart(spec.vectors, dfrac)
      const dist = Math.hypot(cart[0], cart[1], cart[2])
      if (dist > 1e-4 && dist <= limit + 1e-4) {
        const position = fracToCart(spec.vectors, [other.frac[0] + image[0], other.frac[1] + image[1], other.frac[2] + image[2]])
        neighbors.push({ index: j, element: other.element, image: [...image] as Vec3, distance: dist, position })
      }
    }
  }
  // Atoms on cell boundaries are listed explicitly and also appear as periodic
  // images of the opposite face; collapse coincident physical neighbours.
  const unique = new Map<string, CrystalNeighbor>()
  for (const neighbor of neighbors) {
    const key = neighbor.position.map((v) => v.toFixed(4)).join(',')
    const previous = unique.get(key)
    if (!previous || neighbor.distance < previous.distance - 1e-5) unique.set(key, neighbor)
  }
  const deduped = [...unique.values()]
  deduped.sort((a, b) => a.distance - b.distance || a.index - b.index)
  return deduped
}

export interface CoordinationShell {
  centerIndex: number
  element: string
  neighbors: CrystalNeighbor[]
  count: number
  byElement: Record<string, number>
}

export function coordinationShell(spec: CrystalStructureSpec, atomIndex: number): CoordinationShell {
  const atom = spec.atoms[atomIndex]
  if (!atom) return { centerIndex: atomIndex, element: '', neighbors: [], count: 0, byElement: {} }
  const partner = spec.coordinationPartner?.[atom.element]
  const neighbors = neighborsOf(spec, atomIndex, spec.bondCutoff, partner)
  const byElement: Record<string, number> = {}
  for (const n of neighbors) byElement[n.element] = (byElement[n.element] ?? 0) + 1
  return { centerIndex: atomIndex, element: atom.element, neighbors, count: neighbors.length, byElement }
}

export interface SharingStep {
  role: SiteRole
  label: string
  share: number
  counts: Record<string, number>
  contributions: Record<string, number>
  cumulative: Record<string, number>
  totalContribution: number
}

export function sharingSteps(spec: CrystalStructureSpec): SharingStep[] {
  const roles: SiteRole[] = ['corner', 'edge', 'face', 'interior', 'basis']
  const steps: SharingStep[] = []
  const cumulative: Record<string, number> = {}
  for (const role of roles) {
    const atoms = spec.atoms.filter((atom) => atom.role === role)
    if (!atoms.length) continue
    const counts: Record<string, number> = {}
    const contributions: Record<string, number> = {}
    let totalContribution = 0
    for (const atom of atoms) {
      counts[atom.element] = (counts[atom.element] ?? 0) + 1
      const share = SHARE_BY_ROLE[role]
      contributions[atom.element] = (contributions[atom.element] ?? 0) + share
      cumulative[atom.element] = (cumulative[atom.element] ?? 0) + share
      totalContribution += share
    }
    steps.push({
      role,
      label: SITE_ROLE_LABELS[role],
      share: SHARE_BY_ROLE[role],
      counts,
      contributions,
      cumulative: { ...cumulative },
      totalContribution,
    })
  }
  return steps
}

export function sharingNetCount(spec: CrystalStructureSpec): Record<string, number> {
  const net: Record<string, number> = {}
  for (const atom of spec.atoms) net[atom.element] = (net[atom.element] ?? 0) + SHARE_BY_ROLE[atom.role]
  for (const key of Object.keys(net)) net[key] = Math.round(net[key] * 1e6) / 1e6
  return net
}

export interface SharingAnimationState {
  stepIndex: number
  progress: number
  done: boolean
  net: Record<string, number>
  current?: SharingStep
}

export function sharingStateAt(
  spec: CrystalStructureSpec,
  elapsedMs: number,
  stepDurationMs = 900,
): SharingAnimationState {
  const steps = sharingSteps(spec)
  if (!steps.length) return { stepIndex: 0, progress: 0, done: true, net: {} }
  const total = steps.length * stepDurationMs
  const elapsed = Math.max(0, elapsedMs)
  const done = elapsed >= total
  const index = done ? steps.length - 1 : Math.min(steps.length - 1, Math.floor(elapsed / stepDurationMs))
  const progress = done ? 1 : Math.min(1, (elapsed - index * stepDurationMs) / stepDurationMs)
  const current = steps[index]
  return {
    stepIndex: index,
    progress,
    done,
    net: { ...current.cumulative },
    current,
  }
}

export function createSharingAnimation(spec: CrystalStructureSpec, stepDurationMs = 900) {
  const steps = sharingSteps(spec)
  let elapsed = 0
  return {
    steps,
    advance(dtMs: number): SharingAnimationState {
      elapsed += Math.max(0, dtMs)
      return sharingStateAt(spec, elapsed, stepDurationMs)
    },
    reset() {
      elapsed = 0
    },
    get totalDurationMs() {
      return steps.length * stepDurationMs
    },
  }
}

// ---------------------------------------------------------------------------
// Structure builders
// ---------------------------------------------------------------------------

const corners: Vec3[] = []
for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) corners.push([x, y, z])
const faceCenters: Vec3[] = [
  [0.5, 0.5, 0],
  [0.5, 0.5, 1],
  [0.5, 0, 0.5],
  [0.5, 1, 0.5],
  [0, 0.5, 0.5],
  [1, 0.5, 0.5],
]
const edgeCenters: Vec3[] = []
for (let free = 0; free < 3; free++) {
  const axes = [0, 1, 2].filter((a) => a !== free)
  for (const a of [0, 1])
    for (const b of [0, 1]) {
      const p: Vec3 = [0, 0, 0]
      p[free] = 0.5
      p[axes[0]] = a
      p[axes[1]] = b
      edgeCenters.push(p)
    }
}
const fccSites: Vec3[] = [...corners, ...faceCenters]
const diamondInterior: Vec3[] = [
  [0.25, 0.25, 0.25],
  [0.75, 0.75, 0.25],
  [0.75, 0.25, 0.75],
  [0.25, 0.75, 0.75],
]
const diamondSites: Vec3[] = [...fccSites, ...diamondInterior]

function cubicVectors(a: number): [Vec3, Vec3, Vec3] {
  return [
    [a, 0, 0],
    [0, a, 0],
    [0, 0, a],
  ]
}
function hexVectors(a: number, c: number): [Vec3, Vec3, Vec3] {
  return [
    [a, 0, 0],
    [-a / 2, (Math.sqrt(3) * a) / 2, 0],
    [0, 0, c],
  ]
}

function atom(
  element: string,
  frac: Vec3,
  mode: 'boundary' | 'basis',
  opts: { role?: SiteRole; share?: number; group?: CrystalAtom['group']; label?: string } = {},
): CrystalAtom {
  let role: SiteRole
  let share: number
  if (opts.role && opts.share !== undefined) {
    role = opts.role
    share = opts.share
  } else if (mode === 'basis') {
    role = 'basis'
    share = 1
  } else {
    const derived = roleForFraction(frac)
    role = derived.role
    share = derived.share
  }
  return { element, frac: [frac[0], frac[1], frac[2]], role, share, group: opts.group, label: opts.label }
}

function buildStructure(
  id: CrystalId,
  name: string,
  formula: string,
  lattice: 'cubic' | 'hex',
  a: number,
  c: number,
  atoms: CrystalAtom[],
  bondRules: Record<string, number>,
  coordination: Record<string, number>,
  notes: string,
  opts: { coordinationPartner?: Record<string, string>; sharingMode?: 'boundary' | 'basis' } = {},
): CrystalStructureSpec {
  const vectors = lattice === 'cubic' ? cubicVectors(a) : hexVectors(a, c)
  return {
    id,
    name,
    formula,
    lattice,
    vectors,
    cell: {
      a,
      b: a,
      c: lattice === 'cubic' ? a : c,
      alpha: 90,
      beta: 90,
      gamma: lattice === 'cubic' ? 90 : 120,
    },
    atoms,
    bondRules,
    bondCutoff: Math.max(0, ...Object.values(bondRules)),
    coordination,
    coordinationPartner: opts.coordinationPartner,
    sharingMode: opts.sharingMode ?? (lattice === 'cubic' ? 'boundary' : 'basis'),
    notes,
  }
}

function buildNaCl(): CrystalStructureSpec {
  const atoms: CrystalAtom[] = []
  for (const f of fccSites) atoms.push(atom('Cl', f, 'boundary', { group: 'anion' }))
  for (const f of edgeCenters) atoms.push(atom('Na', f, 'boundary', { group: 'cation' }))
  atoms.push(atom('Na', [0.5, 0.5, 0.5], 'boundary', { group: 'cation' }))
  return buildStructure(
    'NaCl',
    '氯化钠',
    'NaCl',
    'cubic',
    5.64,
    0,
    atoms,
    { 'Cl-Na': 3.0 },
    { Na: 6, Cl: 6 },
    '面心立方，Na+ 与 Cl- 配位数均为 6；均摊后每个晶胞含 4 个 NaCl。',
    { coordinationPartner: { Na: 'Cl', Cl: 'Na' } },
  )
}

function buildCsCl(): CrystalStructureSpec {
  const atoms: CrystalAtom[] = []
  for (const f of corners) atoms.push(atom('Cl', f, 'boundary', { group: 'anion' }))
  atoms.push(atom('Cs', [0.5, 0.5, 0.5], 'boundary', { group: 'cation' }))
  return buildStructure(
    'CsCl',
    '氯化铯',
    'CsCl',
    'cubic',
    4.12,
    0,
    atoms,
    { 'Cl-Cs': 3.8 },
    { Cs: 8, Cl: 8 },
    '简单立方顶点 Cl- 与体心 Cs+，配位数 8:8；均摊后每个晶胞含 1 个 CsCl。',
    { coordinationPartner: { Cs: 'Cl', Cl: 'Cs' } },
  )
}

function buildDiamond(): CrystalStructureSpec {
  const atoms = diamondSites.map((f) => atom('C', f, 'boundary', { group: 'lattice' }))
  return buildStructure(
    'diamond',
    '金刚石',
    'C',
    'cubic',
    3.567,
    0,
    atoms,
    { 'C-C': 1.7 },
    { C: 4 },
    '面心立方 + 4 个四面体空隙中的 C，每个 C 与 4 个 C 成键；均摊后每晶胞 8 个 C。',
  )
}

function buildGraphite(): CrystalStructureSpec {
  const atoms = [
    atom('C', [0, 0, 0], 'basis', { group: 'lattice', label: 'A' }),
    atom('C', [1 / 3, 2 / 3, 0], 'basis', { group: 'lattice', label: 'A' }),
    atom('C', [0, 0, 0.5], 'basis', { group: 'lattice', label: 'B' }),
    atom('C', [2 / 3, 1 / 3, 0.5], 'basis', { group: 'lattice', label: 'B' }),
  ]
  return buildStructure(
    'graphite',
    '石墨',
    'C',
    'hex',
    2.46,
    6.7,
    atoms,
    { 'C-C': 1.55 },
    { C: 3 },
    '层状六元环结构，层内 C 配位数 3，层间靠范德华力；每个碳原子 sp² 杂化。',
    { sharingMode: 'basis' },
  )
}

function buildDryIce(): CrystalStructureSpec {
  const atoms: CrystalAtom[] = []
  const a = 5.62
  const offset = 1.16 / (a * Math.sqrt(3))
  for (const f of fccSites) {
    const role = roleForFraction(f)
    atoms.push(atom('C', f, 'boundary', { role: role.role, share: role.share, group: 'molecule' }))
    atoms.push(
      atom('O', [f[0] + offset, f[1] + offset, f[2] + offset], 'boundary', {
        role: role.role,
        share: role.share,
        group: 'molecule',
      }),
    )
    atoms.push(
      atom('O', [f[0] - offset, f[1] - offset, f[2] - offset], 'boundary', {
        role: role.role,
        share: role.share,
        group: 'molecule',
      }),
    )
  }
  return buildStructure(
    'dryIce',
    '干冰',
    'CO₂',
    'cubic',
    a,
    0,
    atoms,
    { 'C-O': 1.35 },
    { C: 2, O: 1 },
    'CO₂ 分子按面心立方排列，分子内 C=O 共价键，分子间为范德华力；均摊后每晶胞 4 个 CO₂。',
    { coordinationPartner: { C: 'O', O: 'C' } },
  )
}

function buildSiO2(): CrystalStructureSpec {
  const a = 7.16
  const vectors = cubicVectors(a)
  const siFracs = diamondSites
  const seenO = new Set<string>()
  const oFracs: Vec3[] = []
  for (let i = 0; i < siFracs.length; i++) {
    for (let j = 0; j < siFracs.length; j++) {
      for (const image of IMAGE_SHIFTS) {
        const dfrac: Vec3 = [
          siFracs[j][0] + image[0] - siFracs[i][0],
          siFracs[j][1] + image[1] - siFracs[i][1],
          siFracs[j][2] + image[2] - siFracs[i][2],
        ]
        const cart = fracToCart(vectors, dfrac)
        const dist = Math.hypot(cart[0], cart[1], cart[2])
        if (dist > 0.1 && dist < 3.2) {
          const mid: Vec3 = [
            (siFracs[i][0] + siFracs[j][0] + image[0]) / 2,
            (siFracs[i][1] + siFracs[j][1] + image[1]) / 2,
            (siFracs[i][2] + siFracs[j][2] + image[2]) / 2,
          ]
          const wrapped: Vec3 = [
            ((mid[0] % 1) + 1) % 1,
            ((mid[1] % 1) + 1) % 1,
            ((mid[2] % 1) + 1) % 1,
          ]
          const key = wrapped.map((v) => (Math.round(v * 10000) / 10000).toFixed(4)).join(',')
          if (!seenO.has(key)) {
            seenO.add(key)
            oFracs.push(wrapped)
          }
        }
      }
    }
  }
  const atoms = [
    ...siFracs.map((f) => atom('Si', f, 'boundary', { group: 'lattice' })),
    ...oFracs.map((f) => atom('O', f, 'boundary', { group: 'anion' })),
  ]
  return buildStructure(
    'SiO2',
    '二氧化硅',
    'SiO₂',
    'cubic',
    a,
    0,
    atoms,
    { 'O-Si': 1.8 },
    { Si: 4, O: 2 },
    '硅氧四面体空间网状结构（β-方石英示意），每个 Si 与 4 个 O 成键，每个 O 连接 2 个 Si。',
    { coordinationPartner: { Si: 'O', O: 'Si' } },
  )
}

function buildFccMetal(id: CrystalId, name: string, symbol: string, a: number, color?: string): CrystalStructureSpec {
  void color
  const atoms = fccSites.map((f) => atom(symbol, f, 'boundary', { group: 'lattice' }))
  return buildStructure(
    id,
    name,
    symbol,
    'cubic',
    a,
    0,
    atoms,
    { [pairKey(symbol, symbol)]: a * 0.75 },
    { [symbol]: 12 },
    '面心立方最密堆积（A1），配位数 12；均摊后每晶胞 4 个原子。',
  )
}

function buildFe(): CrystalStructureSpec {
  const a = 2.866
  const atoms = corners.map((f) => atom('Fe', f, 'boundary', { group: 'lattice' }))
  atoms.push(atom('Fe', [0.5, 0.5, 0.5], 'boundary', { group: 'lattice' }))
  return buildStructure(
    'Fe',
    '铁',
    'Fe',
    'cubic',
    a,
    0,
    atoms,
    { 'Fe-Fe': a * 0.92 },
    { Fe: 8 },
    '体心立方（A2）堆积，配位数 8；均摊后每晶胞 2 个 Fe 原子。',
  )
}

function buildMg(): CrystalStructureSpec {
  const a = 3.21
  const c = 5.21
  const atoms = [
    atom('Mg', [0, 0, 0], 'basis', { group: 'lattice' }),
    atom('Mg', [2 / 3, 1 / 3, 0.5], 'basis', { group: 'lattice' }),
  ]
  return buildStructure(
    'Mg',
    '镁',
    'Mg',
    'hex',
    a,
    c,
    atoms,
    { 'Mg-Mg': a * 1.03 },
    { Mg: 12 },
    '六方最密堆积（A3），配位数 12；层内 6 个、上下层各 3 个近邻。',
    { sharingMode: 'basis' },
  )
}

function buildCaF2(): CrystalStructureSpec {
  const atoms: CrystalAtom[] = []
  for (const f of fccSites) atoms.push(atom('Ca', f, 'boundary', { group: 'cation' }))
  for (let x = 0; x < 2; x++)
    for (let y = 0; y < 2; y++)
      for (let z = 0; z < 2; z++)
        atoms.push(atom('F', [0.25 + x * 0.5, 0.25 + y * 0.5, 0.25 + z * 0.5], 'boundary', { group: 'anion' }))
  return buildStructure(
    'CaF2',
    '氟化钙',
    'CaF₂',
    'cubic',
    5.46,
    0,
    atoms,
    { 'Ca-F': 2.6 },
    { Ca: 8, F: 4 },
    '萤石型结构：Ca²⁺ 面心立方，F⁻ 占据全部 8 个四面体空隙；Ca 配位数 8，F 配位数 4。',
    { coordinationPartner: { Ca: 'F', F: 'Ca' } },
  )
}

function buildIce(): CrystalStructureSpec {
  const a = 6.35
  const vectors = cubicVectors(a)
  const oFracs = diamondSites
  const tetraDir: Vec3[] = [
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ].map((d) => {
    const len = Math.hypot(d[0], d[1], d[2])
    return [d[0] / len, d[1] / len, d[2] / len] as Vec3
  })
  const atoms: CrystalAtom[] = []
  for (let i = 0; i < oFracs.length; i++) {
    const f = oFracs[i]
    const role = roleForFraction(f)
    atoms.push(atom('O', f, 'boundary', { role: role.role, share: role.share, group: 'molecule' }))
    const p = fracToCart(vectors, f)
    const chosen = i % 2 === 0 ? [tetraDir[0], tetraDir[1]] : [tetraDir[2], tetraDir[3]]
    for (const dir of chosen) {
      const hp: Vec3 = [p[0] + dir[0] * 0.99, p[1] + dir[1] * 0.99, p[2] + dir[2] * 0.99]
      const hf = cartToFrac(vectors, hp)
      atoms.push(atom('H', hf, 'boundary', { role: role.role, share: role.share, group: 'hydrogen' }))
    }
  }
  return buildStructure(
    'ice',
    '冰',
    'H₂O',
    'cubic',
    a,
    0,
    atoms,
    { 'H-O': 1.25, 'O-O': 3.0 },
    { O: 4, H: 1 },
    '冰（立方冰 Ic 示意）：每个 O 通过氢键与 4 个 O 相连，呈正四面体网络；均摊后每晶胞 8 个 H₂O。',
    { coordinationPartner: { O: 'O', H: 'O' } },
  )
}

export const CRYSTAL_STRUCTURES: Record<CrystalId, CrystalStructureSpec> = {
  NaCl: buildNaCl(),
  CsCl: buildCsCl(),
  diamond: buildDiamond(),
  graphite: buildGraphite(),
  dryIce: buildDryIce(),
  SiO2: buildSiO2(),
  Cu: buildFccMetal('Cu', '铜', 'Cu', 3.615),
  Fe: buildFe(),
  Mg: buildMg(),
  CaF2: buildCaF2(),
  ice: buildIce(),
}

export function getCrystalStructure(id: CrystalId): CrystalStructureSpec {
  return CRYSTAL_STRUCTURES[id]
}

// ---------------------------------------------------------------------------
// Viewer (Three.js) + mount helper
// ---------------------------------------------------------------------------

export type CrystalVisualStyle = 'ball-stick' | 'space-filling'

export interface CrystalViewerOptions {
  structure?: CrystalId
  style?: CrystalVisualStyle
  translucent?: boolean
  stepDurationMs?: number
  onSharing?: (state: SharingAnimationState) => void
}

export interface CrystalViewerStats {
  structure: CrystalId
  atoms: number
  bonds: number
  style: CrystalVisualStyle
  translucent: boolean
  highlighted: number
  sharing: SharingAnimationState
  tracked: { geometries: number; materials: number }
  disposed: { geometries: number; materials: number }
}

export interface CrystalViewerHandle {
  canvas: HTMLCanvasElement
  setStructure(id: CrystalId): void
  setStyle(style: CrystalVisualStyle): void
  toggleStyle(): CrystalVisualStyle
  setTranslucent(on: boolean): void
  setHighlight(atomIndex: number | null): CoordinationShell | null
  getCoordination(atomIndex: number): CoordinationShell
  startSharing(): void
  stopSharing(): void
  setSharingTime(ms: number): SharingAnimationState
  setView(theta: number, phi: number, zoom?: number): void
  setZoom(zoom: number): void
  rotateBy(dxPixels: number, dyPixels: number): void
  resetView(): void
  resize(width?: number, height?: number): void
  render(): void
  stats(): CrystalViewerStats
  dispose(): void
}

export function createCrystalViewer(canvas: HTMLCanvasElement, options: CrystalViewerOptions = {}): CrystalViewerHandle {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) throw new Error('WebGL 2 unavailable')
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = T.NeutralToneMapping
  renderer.outputColorSpace = T.SRGBColorSpace
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(34, 1, 0.05, 400)
  const tracker = new ResourceTracker()
  const root = new T.Group()
  scene.add(root)
  const lights = new T.Group()
  const key = new T.DirectionalLight(0xfff6eb, 2.1)
  key.position.set(5, 8, 8)
  const fill = new T.DirectionalLight(0xdfeeff, 1.1)
  fill.position.set(-6, -3, -5)
  lights.add(key, fill, new T.HemisphereLight(0xffffff, 0x6c7a89, 1.1))
  scene.add(lights)

  const atomGeometry = tracker.trackGeometry(new T.SphereGeometry(1, 18, 12))
  const bondGeometry = tracker.trackGeometry(new T.CylinderGeometry(1, 1, 1, 10, 1, true))
  const haloGeometry = tracker.trackGeometry(new T.SphereGeometry(1, 16, 10))
  const haloMaterial = tracker.trackMaterial(
    new T.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.34, depthWrite: false }),
  )
  const group = new T.Group()
  root.add(group)

  let structureId: CrystalId = options.structure ?? 'NaCl'
  let spec = CRYSTAL_STRUCTURES[structureId]
  let style: CrystalVisualStyle = options.style ?? 'ball-stick'
  let translucent = options.translucent ?? false
  let highlighted: number | null = null
  let highlightGroup: T.Group | null = null
  let atomMeshes: {
    mesh: T.Mesh
    material: T.MeshStandardMaterial
    baseRadius: number
    role: SiteRole
    atomIndex: number
  }[] = []
  let bondMeshes: T.Mesh[] = []
  let bondMaterial: T.MeshStandardMaterial | null = null
  let cellLines: T.LineSegments | null = null
  let structureResources: { kind: 'material' | 'geometry'; resource: { dispose(): void } }[] = []
  let theta = 0.62
  let phi = 1.08
  let zoom = 1
  let center = new T.Vector3()
  let radius = 5
  let sharingPlaying = false
  let sharingStart = 0
  let sharingMs = 0
  let sharingState: SharingAnimationState = { stepIndex: 0, progress: 0, done: true, net: {} }
  let frame = 0

  const clearStructureResources = () => {
    for (const atom of atomMeshes) group.remove(atom.mesh)
    for (const bond of bondMeshes) group.remove(bond)
    if (cellLines) group.remove(cellLines)
    for (const item of structureResources) {
      if (item.kind === 'material') tracker.releaseMaterial(item.resource)
      else tracker.releaseGeometry(item.resource)
    }
    structureResources = []
    atomMeshes = []
    bondMeshes = []
    bondMaterial = null
    cellLines = null
    if (highlightGroup) {
      highlightGroup.removeFromParent()
      highlightGroup = null
    }
  }

  const buildStructureScene = () => {
    clearStructureResources()
    spec = CRYSTAL_STRUCTURES[structureId]
    const positions = spec.atoms.map((a) => fracToCart(spec.vectors, a.frac))
    const bounds = new T.Box3()
    for (const p of positions) bounds.expandByPoint(new T.Vector3(...p))
    for (const f of corners) bounds.expandByPoint(new T.Vector3(...fracToCart(spec.vectors, f)))
    bounds.getCenter(center)
    const size = new T.Vector3()
    bounds.getSize(size)
    radius = Math.max(1.5, size.length() * 0.5)
    const materialCache = new Map<string, T.MeshStandardMaterial>()
    for (let i = 0; i < spec.atoms.length; i++) {
      const a = spec.atoms[i]
      let base = materialCache.get(a.element)
      if (!base) {
        base = tracker.trackMaterial(
          new T.MeshStandardMaterial({
            color: ELEMENT_COLORS[a.element] ?? '#9aa7b4',
            roughness: 0.34,
            metalness: a.group === 'lattice' ? 0.35 : 0.12,
            transparent: true,
            opacity: 1,
          }),
        )
        materialCache.set(a.element, base)
        structureResources.push({ kind: 'material', resource: base })
      }
      const material = base.clone()
      material.transparent = true
      tracker.trackMaterial(material)
      structureResources.push({ kind: 'material', resource: material })
      const mesh = new T.Mesh(atomGeometry, material)
      mesh.position.set(...positions[i])
      mesh.userData.atomIndex = i
      group.add(mesh)
      atomMeshes.push({
        mesh,
        material,
        baseRadius: ATOM_RADII[a.element] ?? 0.75,
        role: a.role,
        atomIndex: i,
      })
    }
    bondMaterial = tracker.trackMaterial(
      new T.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.45, metalness: 0.2, transparent: true, opacity: 0.82 }),
    )
    structureResources.push({ kind: 'material', resource: bondMaterial })
    const up = new T.Vector3(0, 1, 0)
    const seenBonds = new Set<string>()
    const bondPairs: { a: Vec3; b: Vec3; key: string }[] = []
    const pointKey = (p: Vec3) => p.map((v) => v.toFixed(3)).join(',')
    // Clip periodic bonds to the unit-cell parallelepiped so the cell view stays readable.
    const clipToCell = (a: Vec3, b: Vec3): [Vec3, Vec3] | null => {
      let t0 = 0
      let t1 = 1
      for (let axis = 0; axis < 3; axis++) {
        const d = b[axis] - a[axis]
        if (Math.abs(d) < 1e-9) {
          if (a[axis] < -1e-4 || a[axis] > 1 + 1e-4) return null
          continue
        }
        let ta = (0 - a[axis]) / d
        let tb = (1 - a[axis]) / d
        if (ta > tb) [ta, tb] = [tb, ta]
        t0 = Math.max(t0, ta)
        t1 = Math.min(t1, tb)
        if (t0 > t1) return null
      }
      const at = (t: number): Vec3 => [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ]
      return [at(t0), at(t1)]
    }
    for (let i = 0; i < spec.atoms.length; i++) {
      const centerNeighbors = neighborsOf(spec, i, spec.bondCutoff)
      for (const n of centerNeighbors) {
        const otherFrac = spec.atoms[n.index].frac
        const bFrac: Vec3 = [otherFrac[0] + n.image[0], otherFrac[1] + n.image[1], otherFrac[2] + n.image[2]]
        const clipped = clipToCell(spec.atoms[i].frac, bFrac)
        if (!clipped) continue
        const a = fracToCart(spec.vectors, clipped[0])
        const b = fracToCart(spec.vectors, clipped[1])
        if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) < 0.16) continue
        const canonical = [pointKey(a), pointKey(b)].sort().join('|')
        if (seenBonds.has(canonical)) continue
        seenBonds.add(canonical)
        bondPairs.push({ a, b, key: canonical })
        if (bondPairs.length > 420) break
      }
      if (bondPairs.length > 420) break
    }
    for (const bond of bondPairs) {
      const va = new T.Vector3(...bond.a)
      const vb = new T.Vector3(...bond.b)
      const dir = vb.clone().sub(va)
      const length = dir.length()
      if (length < 1e-4) continue
      const mesh = new T.Mesh(bondGeometry, bondMaterial)
      mesh.position.copy(va).add(vb).multiplyScalar(0.5)
      mesh.quaternion.setFromUnitVectors(up, dir.clone().normalize())
      mesh.scale.set(0.085, length, 0.085)
      mesh.renderOrder = 1
      group.add(mesh)
      bondMeshes.push(mesh)
    }
    // Unit cell boundary line segments.
    const cellPositions: number[] = []
    const cellCorners = corners.map((f) => fracToCart(spec.vectors, f))
    for (let i = 0; i < 8; i++) {
      for (let j = i + 1; j < 8; j++) {
        const ci = corners[i],
          cj = corners[j]
        const diff = Math.abs(ci[0] - cj[0]) + Math.abs(ci[1] - cj[1]) + Math.abs(ci[2] - cj[2])
        if (Math.abs(diff - 1) < 1e-6) {
          cellPositions.push(...cellCorners[i], ...cellCorners[j])
        }
      }
    }
    const cellGeometry = tracker.trackGeometry(new T.BufferGeometry())
    cellGeometry.setAttribute('position', new T.Float32BufferAttribute(cellPositions, 3))
    structureResources.push({ kind: 'geometry', resource: cellGeometry })
    const cellMaterial = tracker.trackMaterial(
      new T.LineBasicMaterial({ color: 0x7fb4d6, transparent: true, opacity: 0.75 }),
    )
    structureResources.push({ kind: 'material', resource: cellMaterial })
    cellLines = new T.LineSegments(cellGeometry, cellMaterial)
    cellLines.renderOrder = 2
    group.add(cellLines)
    applyVisualState()
    updateHighlight()
    applyCamera()
  }

  const applyVisualState = () => {
    const steps = sharingSteps(spec)
    const currentRole = !sharingState.done && steps.length ? sharingState.current?.role : undefined
    const currentIndex = sharingState.done ? steps.length : sharingState.stepIndex
    const highlightSet = new Set<number>()
    if (highlighted !== null) {
      highlightSet.add(highlighted)
      for (const n of coordinationShell(spec, highlighted).neighbors) highlightSet.add(n.index)
    }
    for (const atom of atomMeshes) {
      const roleIndex = steps.findIndex((s) => s.role === atom.role)
      let scale = style === 'space-filling' ? 1.05 : 0.44
      let opacity = translucent ? 0.26 : 1
      if (highlighted !== null && highlightSet.has(atom.atomIndex)) {
        scale *= 1.06
        opacity = 1
      }
      if (!sharingState.done) {
        if (atom.role === currentRole) {
          const pulse = 1 + 0.22 * Math.sin(sharingState.progress * Math.PI)
          scale *= pulse
          opacity = 1
        } else if (roleIndex >= 0 && roleIndex < currentIndex) {
          opacity = Math.min(opacity, 0.34)
        }
      } else if (sharingState.net && Object.keys(sharingState.net).length && currentIndex === steps.length) {
        // Final state after animation: keep all atoms visible.
        opacity = Math.min(opacity, 0.92)
      }
      atom.material.opacity = opacity
      atom.mesh.scale.setScalar(atom.baseRadius * scale)
      atom.mesh.visible = true
    }
    for (const bond of bondMeshes) bond.visible = style === 'ball-stick'
    if (bondMaterial) bondMaterial.opacity = translucent ? 0.18 : 0.82
  }

  const updateHighlight = () => {
    if (highlightGroup) {
      highlightGroup.removeFromParent()
      highlightGroup = null
    }
    if (highlighted === null) {
      applyVisualState()
      return
    }
    highlightGroup = new T.Group()
    const shell = coordinationShell(spec, highlighted)
    const centerPos = fracToCart(spec.vectors, spec.atoms[highlighted].frac)
    const centerMesh = new T.Mesh(haloGeometry, haloMaterial)
    centerMesh.position.set(...centerPos)
    centerMesh.scale.setScalar((ATOM_RADII[spec.atoms[highlighted].element] ?? 0.75) * (style === 'space-filling' ? 1.2 : 0.72))
    highlightGroup.add(centerMesh)
    for (const n of shell.neighbors) {
      const halo = new T.Mesh(haloGeometry, haloMaterial)
      halo.position.set(...n.position)
      halo.scale.setScalar((ATOM_RADII[n.element] ?? 0.75) * (style === 'space-filling' ? 1.2 : 0.68))
      highlightGroup.add(halo)
    }
    root.add(highlightGroup)
    applyVisualState()
  }

  const applyCamera = () => {
    const width = Math.max(1, canvas.clientWidth || canvas.width || 360)
    const height = Math.max(1, canvas.clientHeight || canvas.height || 360)
    camera.aspect = width / height
    const halfFov = T.MathUtils.degToRad(camera.fov / 2)
    const distance = (radius / Math.tan(halfFov)) * 1.45 / zoom
    const cp = Math.cos(phi)
    camera.position.set(
      center.x + distance * Math.sin(theta) * cp,
      center.y + distance * Math.sin(phi),
      center.z + distance * Math.cos(theta) * cp,
    )
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    if (canvas.width !== Math.round(width * renderer.getPixelRatio()) || canvas.height !== Math.round(height * renderer.getPixelRatio())) {
      const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2)
      renderer.setPixelRatio(dpr)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
  }

  const emitSharing = () => {
    options.onSharing?.(sharingState)
  }
  const tick = () => {
    frame = 0
    if (sharingPlaying) {
      sharingMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - sharingStart
      sharingState = sharingStateAt(spec, sharingMs, options.stepDurationMs ?? 900)
      applyVisualState()
      emitSharing()
      if (sharingState.done) sharingPlaying = false
      else requestFrame()
    }
    render()
  }
  const requestFrame = () => {
    if (frame || typeof requestAnimationFrame === 'undefined') return
    frame = requestAnimationFrame(tick)
  }
  const render = () => {
    applyCamera()
    renderer.render(scene, camera)
  }

  buildStructureScene()

  return {
    canvas,
    setStructure(id) {
      if (!CRYSTAL_STRUCTURES[id]) return
      structureId = id
      highlighted = null
      sharingState = { stepIndex: 0, progress: 0, done: true, net: {} }
      sharingPlaying = false
      buildStructureScene()
      render()
    },
    setStyle(next) {
      style = next
      applyVisualState()
      updateHighlight()
      render()
    },
    toggleStyle() {
      style = style === 'ball-stick' ? 'space-filling' : 'ball-stick'
      applyVisualState()
      updateHighlight()
      render()
      return style
    },
    setTranslucent(on) {
      translucent = on
      applyVisualState()
      render()
    },
    setHighlight(atomIndex) {
      if (atomIndex === null || atomIndex < 0 || atomIndex >= spec.atoms.length) {
        highlighted = null
        updateHighlight()
        render()
        return null
      }
      highlighted = atomIndex
      updateHighlight()
      render()
      return coordinationShell(spec, atomIndex)
    },
    getCoordination(atomIndex) {
      return coordinationShell(spec, atomIndex)
    },
    startSharing() {
      sharingPlaying = true
      sharingStart = typeof performance !== 'undefined' ? performance.now() : Date.now()
      sharingMs = 0
      sharingState = sharingStateAt(spec, 0, options.stepDurationMs ?? 900)
      applyVisualState()
      emitSharing()
      requestFrame()
    },
    stopSharing() {
      sharingPlaying = false
      sharingState = { stepIndex: 0, progress: 0, done: true, net: {} }
      applyVisualState()
      emitSharing()
      render()
    },
    setSharingTime(ms) {
      sharingMs = Math.max(0, ms)
      sharingState = sharingStateAt(spec, sharingMs, options.stepDurationMs ?? 900)
      applyVisualState()
      emitSharing()
      render()
      return sharingState
    },
    setView(nextTheta, nextPhi, nextZoom = zoom) {
      theta = nextTheta
      phi = Math.min(Math.PI - 0.12, Math.max(0.12, nextPhi))
      zoom = Math.min(3, Math.max(0.4, nextZoom))
      applyCamera()
      render()
    },
    setZoom(next) {
      zoom = Math.min(3, Math.max(0.4, next))
      applyCamera()
      render()
    },
    rotateBy(dxPixels, dyPixels) {
      theta -= dxPixels * 0.012
      phi = Math.min(Math.PI - 0.12, Math.max(0.12, phi - dyPixels * 0.012))
      applyCamera()
      render()
    },
    resetView() {
      theta = 0.62
      phi = 1.08
      zoom = 1
      applyCamera()
      render()
    },
    resize(width, height) {
      if (width && height) {
        canvas.style.width = width + 'px'
        canvas.style.height = height + 'px'
      }
      applyCamera()
      render()
    },
    render,
    stats(): CrystalViewerStats {
      return {
        structure: structureId,
        atoms: atomMeshes.length,
        bonds: bondMeshes.length,
        style,
        translucent,
        highlighted: highlighted ?? -1,
        sharing: sharingState,
        tracked: { geometries: tracker.counts().geometries, materials: tracker.counts().materials },
        disposed: { geometries: tracker.disposed().geometries, materials: tracker.disposed().materials },
      }
    },
    dispose() {
      if (frame && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(frame)
      clearStructureResources()
      tracker.releaseGeometry(atomGeometry)
      tracker.releaseGeometry(bondGeometry)
      tracker.releaseGeometry(haloGeometry)
      tracker.releaseMaterial(haloMaterial)
      renderer.dispose()
      root.removeFromParent()
      scene.remove(lights)
    },
  }
}

export interface MountedCrystalViewer extends CrystalViewerHandle {
  container: HTMLElement
  destroy(): void
}

/** Convenience mount (canvas + pointer drag + wheel zoom) for non-React UIs. */
export function mountCrystalViewer(container: HTMLElement, options: CrystalViewerOptions = {}): MountedCrystalViewer {
  const canvas = document.createElement('canvas')
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.style.touchAction = 'none'
  container.appendChild(canvas)
  const viewer = createCrystalViewer(canvas, options)
  let dragging = false
  let lastX = 0,
    lastY = 0
  const down = (e: PointerEvent) => {
    dragging = true
    lastX = e.clientX
    lastY = e.clientY
    canvas.setPointerCapture?.(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    if (!dragging) return
    viewer.rotateBy(e.clientX - lastX, e.clientY - lastY)
    lastX = e.clientX
    lastY = e.clientY
  }
  const up = (e: PointerEvent) => {
    dragging = false
    canvas.releasePointerCapture?.(e.pointerId)
  }
  let mountZoom = 1
  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    mountZoom = Math.min(3, Math.max(0.4, mountZoom * (e.deltaY > 0 ? 0.92 : 1.08)))
    viewer.setZoom(mountZoom)
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('wheel', wheel, { passive: false })
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => viewer.resize()) : null
  observer?.observe(container)
  const baseDispose = viewer.dispose
  return Object.assign(viewer, {
    container,
    destroy() {
      observer?.disconnect()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
      baseDispose()
      canvas.remove()
    },
  })
}
