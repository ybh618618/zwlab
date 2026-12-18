// Formula keys distinguish physical states with a suffix after ':' when necessary.
export type Phase = 'aq' | 's' | 'g' | 'l'
export interface Chemical {
  id: string
  name: string
  phase: Phase
  group: string
  color: string
  ph: number
  formula: string
  hazards?: { exposure?: 'toxic-gameplay'; suppressedBy?: 'lit-outlet' }
}
export const chemicals: Record<string, Chemical> = {}
export const fmt = (id: string) => id.split(':')[0].replace(/(?<!·)\d/g, (n) => '₀₁₂₃₄₅₆₇₈₉'[+n])
export const round = (n: number, p = 2) => Number(n.toFixed(p))
function batch(group: string, phase: Phase, list: string) {
  for (const entry of list.trim().split(/\s+/)) {
    const [id, name, hex, ph] = entry.split('/')
    chemicals[id] = {
      id,
      name,
      group,
      phase,
      formula: fmt(id),
      color: hex && hex !== '-' ? '#' + hex : '',
      ph: ph ? +ph : 7,
    }
  }
}
batch('常用', 'l', 'H2O/蒸馏水 H2O2/过氧化氢溶液')
batch(
  '酸',
  'aq',
  `HCl/稀盐酸/-/1 H2SO4/稀硫酸/-/1 HNO3/稀硝酸/-/1 HBr/氢溴酸/-/1 H3PO4/磷酸/-/2 H2CO3/碳酸/-/4 H2SO3/亚硫酸/-/2 H2S:aq/氢硫酸/-/4 HClO/次氯酸/-/5 H2SiO3:aq/硅酸溶胶/-/5 HCl:conc/浓盐酸/-/0 HNO3:conc/浓硝酸/-/0 H2SO4:conc/浓硫酸/-/0`,
)
batch(
  '碱',
  'aq',
  `NaOH/氢氧化钠溶液/-/13 KOH/氢氧化钾溶液/-/13 Ca(OH)2/澄清石灰水/-/12 Ba(OH)2/氢氧化钡溶液/-/13 NH3·H2O/氨水/-/11`,
)
batch(
  '常用',
  'aq',
  `CuSO4/硫酸铜溶液/1597ef/4.5 NaCl/氯化钠溶液 Na2CO3/碳酸钠溶液/-/11.5 FeCl3/氯化铁溶液/ffa822/2.5 AgNO3/硝酸银溶液/-/6 KMnO4/高锰酸钾溶液/9745e1/7 NaHCO3/碳酸氢钠溶液/-/8.3`,
)
batch(
  '盐',
  'aq',
  `NaAlO2/偏铝酸钠溶液/-/12 Na2SiO3/硅酸钠溶液/-/12 NaClO/次氯酸钠溶液/-/11 Ca(ClO)2/次氯酸钙溶液/-/11 NaBr/溴化钠溶液 NaI/碘化钠溶液 Na2S/硫化钠溶液/-/12 Na2SO3/亚硫酸钠溶液/-/10 NaHSO3/亚硫酸氢钠溶液/-/5 NaHSO4/硫酸氢钠溶液/-/1 NaHS/硫氢化钠溶液/-/10 NaNO2/亚硝酸钠溶液/-/8 Na2S2O3/硫代硫酸钠溶液 KBr/溴化钾溶液 KI/碘化钾溶液 KClO3/氯酸钾溶液 KSCN/硫氰化钾溶液 Fe(SCN)3/硫氰化铁溶液/b21113/3 K2Cr2O7/重铬酸钾溶液/f26412/4 K2CrO4/铬酸钾溶液/ffdd00/9 Ca(HCO3)2/碳酸氢钙溶液/-/8 Mg(HCO3)2/碳酸氢镁溶液/-/8 Ca(HSO3)2/亚硫酸氢钙溶液/-/5 KHCO3/碳酸氢钾溶液/-/8 NH4HCO3/碳酸氢铵溶液/-/8 (NH4)2S/硫化铵溶液/-/9 NH4NO2/亚硝酸铵溶液 MnSO4/硫酸锰溶液/fde5eb/5 MnCl2/氯化锰溶液/fde5eb/5 Cl2:aq/新制氯水/d8ea59/2 Br2:aq/溴水/f58e1f/4 I2:aq/碘水/ab5b18/6 O3:aq/臭氧水`,
)
batch(
  '单质',
  's',
  `Fe/铁粉/666c73 Zn/锌粒/a6afbb Cu/铜片/b85834 Mg/镁条/c4cbd3 Al/铝片/c6d0d9 C/木炭/28323b S/硫粉/ffdf34 P/红磷/b3392a Si/硅/646978 Na/钠/dde4ef K/钾/d9dfe7 Ca/钙/c1cad8 Ag/银/c7ced5 Au/金/ffcf23 Pb/铅/8c92a2 Sn/锡/bbc7cb Ba/钡/999999 Hg/汞/bbc0c7 I2/碘/4a4163 Mn/锰/676973 Cr/铬/aaaab8`,
)
batch('单质', 'l', 'Br2/液溴/b75517')
batch(
  '气体',
  'g',
  `O2/氧气 H2/氢气 CO2/二氧化碳 N2/氮气 CO/一氧化碳 Cl2/氯气/bacd38 SO2/二氧化硫 NH3/氨气 NO/一氧化氮 NO2/二氧化氮/af4a22 N2O4/四氧化二氮 HCl:g/氯化氢 H2S/硫化氢 SO3/三氧化硫 O3/臭氧/94dbff H2O:g/水蒸气 He/氦气 Ar/氩气`,
)
batch(
  '氧化物',
  's',
  `CuO/氧化铜/282a30 CaO/氧化钙/f4f3ea Fe2O3/氧化铁/b64921 Fe3O4/四氧化三铁/292b30 FeO/氧化亚铁/444649 MnO2/二氧化锰/372e34 MgO/氧化镁 ZnO/氧化锌 Al2O3/氧化铝 SiO2/二氧化硅 Na2O/氧化钠 Na2O2/过氧化钠/fff59a P2O5/五氧化二磷 K2O/氧化钾 BaO/氧化钡 Cu2O/氧化亚铜/c5532d HgO/氧化汞/d54c1b Ag2O/氧化银/4b3a2a`,
)
batch(
  '固体',
  's',
  `CaCO3/碳酸钙 Cu(OH)2/氢氧化铜/3bafff Fe(OH)3/氢氧化铁/ab4a28 Fe(OH)2/氢氧化亚铁/a2b69e Mg(OH)2/氢氧化镁 Zn(OH)2/氢氧化锌 Al(OH)3/氢氧化铝 Pb(OH)2/氢氧化铅 Mn(OH)2/氢氧化锰/ffd9df Cu2(OH)2CO3/碱式碳酸铜/5db794 AgBr/溴化银/ffe8a6 AgI/碘化银/ffdc18 PbI2/碘化铅/ffcd00 BaSO3/亚硫酸钡 CaSO3/亚硫酸钙 FeS/硫化亚铁/363838 Cu2S/硫化亚铜/302b32 CuS/硫化铜/232527 ZnS/硫化锌 Ag2S/硫化银/242326 PbS/硫化铅/252830 CuCl/氯化亚铜 H2SiO3/硅酸 CaSiO3/硅酸钙 Ca3(PO4)2/磷酸钙 Ag3PO4/磷酸银/ffdf44 K2MnO4/锰酸钾/1b9948 FeS2/黄铁矿/b49731 Mg3N2/氮化镁/ede465 Al2S3/硫化铝 NaCl:s/氯化钠晶体 CuSO4:s/无水硫酸铜 CuSO4·5H2O/五水硫酸铜/179be5 Na2CO3:s/碳酸钠粉末 NaHCO3:s/碳酸氢钠粉末 NaOH:s/氢氧化钠固体 Ca(OH)2:s/熟石灰 KClO3:s/氯酸钾晶体 KMnO4:s/高锰酸钾晶体/64259e NH4Cl:s/氯化铵固体 NH4HCO3:s/碳酸氢铵固体 (NH4)2CO3:s/碳酸铵固体 KNO3:s/硝酸钾晶体 NaNO3:s/硝酸钠晶体 Na2SO4:s/硫酸钠固体 KCl:s/氯化钾晶体 AgNO3:s/硝酸银晶体 Na2SiO3:s/硅酸钠固体 KNO2/亚硝酸钾`,
)
batch(
  '固体',
  's',
  `NH4NO3:s/硝酸铵晶体 Fe2O3·3H2O/水合氧化铁/b75a28 Ag2CrO4/铬酸银/a13a27 BaCrO4/铬酸钡/ffe421 Cr(OH)3/氢氧化铬/659466 Co(OH)2/氢氧化钴/569edf Ni(OH)2/氢氧化镍/7dbb6c NiS/硫化镍/333938 CdS/硫化镉/ffdc11 CuI/碘化亚铜 CaF2/氟化钙 BaCO3/碳酸钡 Na2SO3:s/亚硫酸钠晶体 CaSO4·2H2O/二水硫酸钙 Na2CO3·10H2O/十水碳酸钠 MgCl2:s/氯化镁晶体 Na2S:s/硫化钠晶体`,
)
batch(
  '盐',
  'aq',
  `KAl(SO4)2/硫酸铝钾溶液/-/4 Na3PO4/磷酸钠溶液/-/12 Na2HPO4/磷酸氢二钠溶液/-/9 NaH2PO4/磷酸二氢钠溶液/-/4.5 LiOH/氢氧化锂溶液/-/13 LiCl/氯化锂溶液 NaF/氟化钠溶液/-/8 Na2ZnO2/锌酸钠溶液/-/12 Na2CrO4/铬酸钠溶液/ffdf35/9 Na2Cr2O7/重铬酸钠溶液/ff8811/4 CrCl3/氯化铬溶液/5ab48b/4 Cr2(SO4)3/硫酸铬溶液/6baf97/4 NiSO4/硫酸镍溶液/64c58f/5 CoCl2/氯化钴溶液/f993ad/5 CdSO4/硫酸镉溶液/-/5 Ag(NH3)2Cl/二氨合银氯化物/-/10 Cu(NH3)4SO4/硫酸四氨合铜溶液/2037b9/10 Cu(NH3)4(OH)2/氢氧化四氨合铜溶液/2436bd/11 Na2S4O6/连四硫酸钠溶液 NH4SCN/硫氰化铵溶液 NiCl2/氯化镍溶液/69ca97/5 NaSCN/硫氰化钠溶液`,
)
batch('单质', 's', `Li/锂/c4c6c6 Ni/镍/a4a7ab`)
batch(
  '单质',
  's',
  `Rb/铷/d6dbe4 Cs/铯/e3cb93 Sr/锶/bec7d3 Ra/镭（虚拟样品）/c7cbd2 La/镧/bdc4ce Ce/铈/aeb8c8 Eu/铕/ccd3df Yb/镱/b9c2cc Fe:piece/铁块/666c73 Zn:powder/锌粉/a6afbb Cu:powder/铜粉/b85834 Mg:powder/镁粉/c4cbd3 Al:powder/铝粉/c6d0d9 Ti:powder/钛粉/8793a1 Zr:powder/锆粉/929ba5 La:powder/镧粉/bdc4ce Ce:powder/铈粉/aeb8c8 Eu:powder/铕粉/ccd3df Yb:powder/镱粉/b9c2cc`,
)
// Gameplay-only hazard tags; these are not dose or real-world safety thresholds.
const gameplayToxic = new Set(['CO', 'Cl2', 'SO2', 'NH3', 'NO', 'NO2', 'N2O4', 'HCl:g', 'H2S', 'SO3', 'O3'])
for (const [id, chemical] of Object.entries(chemicals))
  if (gameplayToxic.has(id)) chemical.hazards = { exposure: 'toxic-gameplay' }
chemicals.CO.hazards = { exposure: 'toxic-gameplay', suppressedBy: 'lit-outlet' }
export const indicators: Record<string, string> = {
  litmus: '紫色石蕊试液',
  phenol: '酚酞试液',
  methyl: '甲基橙',
  universal: '通用指示剂',
}
const metals: Record<string, [string, number, string, number]> = {
  Na: ['钠', 1, '', 7],
  K: ['钾', 1, '', 7],
  Ca: ['钙', 2, '', 7],
  Ba: ['钡', 2, '', 7],
  Mg: ['镁', 2, '', 6],
  Al: ['铝', 3, '', 3.5],
  Zn: ['锌', 2, '', 5.5],
  Fe: ['亚铁', 2, '#8dcc99', 5],
  Fe3: ['铁', 3, '#ffad26', 2.5],
  Cu: ['铜', 2, '#139beb', 4.5],
  Ag: ['银', 1, '', 6],
  NH4: ['铵', 1, '', 5],
  Pb: ['铅', 2, '', 5],
  Li: ['锂', 1, '', 7],
  Rb: ['铷', 1, '', 7],
  Cs: ['铯', 1, '', 7],
  Sr: ['锶', 2, '', 7],
  Ra: ['镭', 2, '', 7],
  La: ['镧', 3, '', 6],
  Ce: ['铈(Ⅲ)', 3, '', 6],
  Eu: ['铕(Ⅱ)', 2, '', 6],
  Yb: ['镱', 3, '', 6],
  Ti: ['钛(Ⅲ)', 3, '#a87cb1', 4],
  Zr: ['锆', 4, '', 4],
}
const anions: Record<string, [string, number]> = {
  Cl: ['氯化', 1],
  SO4: ['硫酸', 2],
  NO3: ['硝酸', 1],
  CO3: ['碳酸', 2],
}
function mult(a: string, n: number) {
  return n === 1 ? a : (a.match(/[A-Z]/g)!.length > 1 ? `(${a})` : a) + n
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
const lcm = (a: number, b: number) => (a * b) / gcd(a, b)
function salt(m: string, a: string) {
  const h = metals[m][1],
    k = anions[a][1],
    g = gcd(h, k)
  return mult(m === 'Fe3' ? 'Fe' : m, k / g) + mult(a, h / g)
}
for (const [m, [name, , color, ph]] of Object.entries(metals))
  for (const [a, [an]] of Object.entries(anions)) {
    const id = salt(m, a)
    if (chemicals[id] || (a === 'CO3' && ['Al', 'Fe3'].includes(m))) continue
    const solid =
      ['AgCl', 'BaSO4', 'PbSO4', 'PbCl2', 'Ag2SO4', 'CaSO4', 'SrSO4', 'RaSO4', 'EuSO4'].includes(id) ||
      (a === 'CO3' && !['K', 'NH4', 'Na'].includes(m))
    chemicals[id] = {
      id,
      name: an + name + (solid ? '' : '溶液'),
      formula: fmt(id),
      group: solid ? '固体' : '盐',
      phase: solid ? 's' : 'aq',
      ph: a === 'CO3' ? 10.5 : ph,
      color:
        ({ CuCl2: '#18bbbf', CuCO3: '#37b494', Ag2CO3: '#fce18f' } as Record<string, string>)[id] || color,
    }
  }
export type Trigger = '常温' | '加热' | '点燃' | '高温' | '通电' | '光照' | '工业条件'
export type Amounts = Record<string, number>
const observationProfiles = [
  'surface-motion',
  'surface-splash',
  'gas-flash',
  'rapid-gas',
  'pressure-release',
  'thermal-surge',
] as const
export type ObservationProfile = (typeof observationProfiles)[number]
/** Composable presentation channels for virtual reactions. */
export type ReactionPresentation = {
  vigor: 'weak' | 'boil' | 'burst'
  floating?: boolean
  flame?: string
  sparks?: string
  splash?: boolean
  confinedGas?: string
  impact?: number
}
export type ReactionEffects = {
  heat?: boolean
  wallDrops?: boolean
  cloudColor?: string
  sparksColor?: string
  coating?: boolean
  solidChange?: boolean
  electrodes?: boolean
  light?: boolean
  dissolveSolid?: boolean
  suspension?: boolean
  presentation?: ReactionPresentation
}
export type ReactionConstraints = {
  /** A deposited solid blocks further reaction; only this fraction of solid reactant is accessible. */
  surfaceLimit?: { fraction: number; blockedBy: readonly string[] }
}
export type IgnitionRule = { singleGas?: boolean; ambientSolid?: string }
export type ReactionType = '化合' | '分解' | '置换' | '复分解' | '氧化还原' | '络合' | '其他'
export interface Rule {
  id: number
  lhs: Amounts
  rhs: Amounts
  type: ReactionType
  note: string
  trigger: Trigger
  cat?: string
  observation?: ObservationProfile
  effects: ReactionEffects
  constraints?: ReactionConstraints
  ignition?: IgnitionRule
  eq: string
}
export const rules: Rule[] = []
export function equation(side: Amounts, arrow = false) {
  return Object.entries(side)
    .map(
      ([s, n]) =>
        (n === 1 ? '' : n) +
        fmt(s) +
        (arrow ? (chemicals[s].phase === 's' ? '↓' : chemicals[s].phase === 'g' ? '↑' : '') : ''),
    )
    .join(' + ')
}
export function condition(r: Rule) {
  return [r.cat && fmt(r.cat), r.trigger !== '常温' && r.trigger].filter(Boolean).join('、') || '常温'
}
type EntryMetadata = { effects?: ReactionEffects; ignition?: IgnitionRule; type?: ReactionType }
const seen = new Set<string>()
function add(
  expr: string,
  type: ReactionType,
  note: string,
  trigger: Trigger = '常温',
  cat?: string,
  observation?: ObservationProfile,
  presentation?: ReactionPresentation & { surfaceLimit?: number },
  metadata: EntryMetadata = {},
) {
  const parse = (s: string) =>
    Object.fromEntries(
      s.split('+').map((part) => {
        const [, n, key] = part.match(/^(\d*)(.+)$/)!
        if (!chemicals[key]) throw Error(`未知物质: ${key}`)
        return [key, Number(n || 1)]
      }),
    )
  const [lhs, rhs] = expr.split('=').map(parse)
  const key = [lhs, rhs].map((x) => Object.keys(x).sort().join('+')).join('=')
  if (seen.has(key)) return
  seen.add(key)
  const incoming = Object.keys(lhs).map((k) => chemicals[k].phase)
  const eq =
    equation(lhs) +
    ' → ' +
    Object.entries(rhs)
      .map(([s, n]) => {
        const phase = chemicals[s].phase
        return (
          (n === 1 ? '' : n) +
          fmt(s) +
          (phase === 'g' && !incoming.includes('g')
            ? '↑'
            : phase === 's' && incoming.includes('aq') && !incoming.includes('s')
              ? '↓'
              : '')
        )
      })
      .join(' + ')
  const { surfaceLimit, ...display } = presentation ?? { vigor: 'weak' }
  const constraints: ReactionConstraints | undefined =
    surfaceLimit === undefined
      ? undefined
      : {
          surfaceLimit: {
            fraction: surfaceLimit,
            blockedBy: Object.keys(rhs).filter((id) => chemicals[id].phase === 's'),
          },
        }
  const effects: ReactionEffects = {
    // Defaults follow the activation/classification; entries can override individual channels.
    electrodes: trigger === '通电' && Object.keys(rhs).some((id) => ['s', 'g'].includes(chemicals[id].phase)),
    light: trigger === '光照',
    ...metadata.effects,
    ...(presentation && { presentation: display }),
  }
  rules.push({
    id: rules.length,
    lhs,
    rhs,
    type: metadata.type ?? type,
    note,
    trigger,
    cat,
    observation,
    constraints,
    effects,
    ignition: metadata.ignition,
    eq,
  })
}

const entryTags = {
  heat: { effects: { heat: true } },
  droplets: { effects: { wallDrops: true } },
  'brown-smoke': { effects: { cloudColor: '#98583c' } },
  'amber-smoke': { effects: { cloudColor: '#b88238' } },
  'white-smoke': { effects: { cloudColor: '#ffffff' } },
  sparks: { effects: { sparksColor: '#ffad4b' } },
  coating: { effects: { coating: true } },
  transform: { effects: { solidChange: true } },
  electrodes: { effects: { electrodes: true } },
  light: { effects: { light: true } },
  dissolve: { effects: { dissolveSolid: true } },
  suspension: { effects: { suspension: true } },
  'single-gas': { ignition: { singleGas: true } },
  other: { type: '其他' },
  complex: { type: '络合' },
} satisfies Record<string, EntryMetadata>

function lines(type: ReactionType, trigger: Trigger, list: string, cat?: string) {
  for (const line of list.trim().split('\n')) {
    const [eq, note, ...tags] = line.trim().split(/\s+/)
    const effects: ReactionEffects = {}
    const ignition: IgnitionRule = {}
    let observation: ObservationProfile | undefined
    let category: ReactionType | undefined
    for (const tag of tags) {
      const profile = observationProfiles.find((profile) => profile === tag)
      if (profile) {
        observation = profile
        continue
      }
      if (tag === 'ambient-solid') {
        const solid = eq
          .split('=')[0]
          .split('+')
          .map((id) => id.replace(/^\d+/, ''))
          .find((id) => chemicals[id].phase === 's')
        if (!solid) throw Error(`缺少夹持样品: ${eq}`)
        ignition.ambientSolid = solid
        continue
      }
      if (!Object.hasOwn(entryTags, tag)) throw Error(`未知反应标记: ${tag}`)
      const entry: EntryMetadata = entryTags[tag as keyof typeof entryTags]
      Object.assign(effects, entry.effects)
      Object.assign(ignition, entry.ignition)
      category = entry.type ?? category
    }
    add(eq, type, note, trigger, cat, observation, undefined, {
      effects,
      ignition: Object.keys(ignition).length ? ignition : undefined,
      type: category,
    })
  }
}
lines(
  '复分解',
  '常温',
  `
CuSO4+2NaOH=Cu(OH)2+Na2SO4 出现蓝色絮状沉淀。
HCl+NaOH=NaCl+H2O 酸碱中和，放出热量，pH趋向中性。 heat
CaCO3+2HCl=CaCl2+H2O+CO2 固体逐渐溶解，产生无色气泡。 dissolve
CO2+Ca(OH)2=CaCO3+H2O 澄清石灰水变浑浊。 suspension other
Na2CO3+2HCl=2NaCl+H2O+CO2 产生大量无色气泡。 rapid-gas
AgNO3+NaCl=AgCl+NaNO3 出现白色沉淀。
BaCl2+Na2SO4=BaSO4+2NaCl 出现白色沉淀。
FeCl3+3NaOH=Fe(OH)3+3NaCl 生成红褐色絮状沉淀。`,
)
add(
  'Fe+CuSO4=FeSO4+Cu',
  '置换',
  '铁表面析出红色铜，溶液由蓝色逐渐变成浅绿色。',
  '常温',
  undefined,
  undefined,
  undefined,
  { effects: { coating: true, solidChange: true } },
)
add('2H2O2=2H2O+O2', '分解', '二氧化锰催化过氧化氢分解，产生氧气。', '常温', 'MnO2', 'rapid-gas')
add('2H2O=2H2+O2', '分解', '阴极生成氢气，阳极生成氧气，体积比约为2∶1。', '通电')
lines(
  '化合',
  '常温',
  `
CaO+H2O=Ca(OH)2 白色固体与水反应，明显放热。 heat
CO2+H2O=H2CO3 部分二氧化碳溶于水，溶液显酸性。 dissolve
SO2+H2O=H2SO3 部分二氧化硫溶于水，溶液显酸性。 dissolve
SO3+H2O=H2SO4 生成硫酸，放出热量。 heat
P2O5+3H2O=2H3PO4 生成磷酸。
NH3+H2O=NH3·H2O 氨气溶于水，溶液显碱性。 dissolve
NH3+HCl:g=NH4Cl:s 出现白烟。 white-smoke
Na2O+H2O=2NaOH 生成氢氧化钠。
K2O+H2O=2KOH 生成氢氧化钾。
BaO+H2O=Ba(OH)2 生成氢氧化钡。
2NO+O2=2NO2 无色气体变红棕色。 transform
CO2+H2O+CaCO3=Ca(HCO3)2 二氧化碳过量，白色沉淀逐渐溶解。 dissolve
CO2+H2O+Na2CO3=2NaHCO3 生成碳酸氢钠。
CO2+H2O+K2CO3=2KHCO3 生成碳酸氢钾。
SO2+H2O+CaSO3=Ca(HSO3)2 白色沉淀逐渐消失。 dissolve
SO2+H2O+Na2SO3=2NaHSO3 生成亚硫酸氢钠。
CuSO4:s+5H2O=CuSO4·5H2O 白色粉末变蓝。 transform
4Fe(OH)2+O2+2H2O=4Fe(OH)3 沉淀由灰绿色逐渐变为红褐色。 transform`,
)
lines(
  '化合',
  '点燃',
  `
2Mg+O2=2MgO 发出耀眼白光，生成白色固体。 light ambient-solid
3Fe+2O2=Fe3O4 火星四射，生成黑色固体。 sparks single-gas
4Al+3O2=2Al2O3 发出强光，生成白色固体。 light
4P+5O2=2P2O5 大量白烟产生。 white-smoke ambient-solid
S+O2=SO2 燃烧，呈蓝紫色火焰。 ambient-solid
C+O2=CO2 碳剧烈燃烧，放出热量。 heat ambient-solid
2CO+O2=2CO2 产生蓝色火焰。
2H2+O2=2H2O 淡蓝色火焰，器壁有水滴生成。 gas-flash droplets
2Na+O2=Na2O2 发出黄色火焰，生成淡黄色固体。
2Fe+3Cl2=2FeCl3 产生棕褐色烟。 brown-smoke single-gas
Cu+Cl2=CuCl2 产生棕黄色烟。 amber-smoke
2Na+Cl2=2NaCl 产生白烟。 white-smoke
H2+Cl2=2HCl:g 生成氯化氢。
3Mg+N2=Mg3N2 生成氮化镁。`,
)
lines(
  '化合',
  '加热',
  `
2Cu+O2=2CuO 红色铜表面变黑。 coating transform
Fe+S=FeS 生成黑色固体。
2Cu+S=Cu2S 生成黑色固体。
`,
)
lines(
  '分解',
  '加热',
  `
2KMnO4:s=K2MnO4+MnO2+O2 紫黑色晶体分解，放出氧气。
Cu(OH)2=CuO+H2O 蓝色沉淀逐渐变黑。 transform
2Fe(OH)3=Fe2O3+3H2O 生成红棕色氧化铁。
2Al(OH)3=Al2O3+3H2O 生成白色固体。
Cu2(OH)2CO3=2CuO+CO2+H2O 绿色固体变黑，有气体和水滴产生。 droplets transform
2NaHCO3:s=Na2CO3:s+CO2+H2O 白色固体分解放出气体，管口出现水滴。 droplets
2NaHCO3=Na2CO3+CO2+H2O 产生气泡。
H2CO3=H2O+CO2 逸出二氧化碳。
H2SO3=H2O+SO2 逸出二氧化硫。
Ca(HCO3)2=CaCO3+CO2+H2O 出现白色沉淀和气泡。
Mg(HCO3)2=MgCO3+CO2+H2O 出现白色沉淀和气泡。
NH3·H2O=NH3+H2O 氨气逸出。
NH4Cl:s=NH3+HCl:g 生成气体，在冷处重新化合。
(NH4)2CO3:s=2NH3+H2O+CO2 有气体产生。
NH4HCO3:s=NH3+H2O+CO2 固体逐渐消失。 dissolve
2HgO=2Hg+O2 产生氧气。
2Ag2O=4Ag+O2 生成银和氧气。
2KNO3:s=2KNO2+O2 放出氧气。
CuSO4·5H2O=CuSO4:s+5H2O 蓝色晶体失去结晶水，变白。 transform
H2SiO3=SiO2+H2O 硅酸受热脱水。 transform
2H2O2=2H2O+O2 过氧化氢分解放出氧气。`,
)
add('2KClO3:s=2KCl:s+3O2', '分解', '气体逸出，二氧化锰作催化剂。', '加热', 'MnO2')
lines(
  '分解',
  '高温',
  `
CaCO3=CaO+CO2 白色固体分解，生成生石灰和二氧化碳。
MgCO3=MgO+CO2 生成白色氧化镁并放出气体。`,
)
lines(
  '分解',
  '光照',
  `
2HClO=2HCl+O2 次氯酸见光分解。
4HNO3:conc=4NO2+O2+2H2O 产生红棕色气体。
2AgCl=2Ag+Cl2 白色固体逐渐变暗。 transform
2AgBr=2Ag+Br2 浅黄色固体变暗。 transform`,
)
lines(
  '氧化还原',
  '常温',
  `
2Na+2H2O=2NaOH+H2 钠浮在水面，熔成小球，迅速游动并放热；模拟飞溅仅示意可能现象。 surface-splash heat
2K+2H2O=2KOH+H2 放热并产生气体；虚拟台面显示液面活动。 surface-motion heat
Ca+2H2O=Ca(OH)2+H2 有无色气泡产生。
2Na2O2+2H2O=4NaOH+O2 淡黄色固体消失，放出氧气。 dissolve
2Na2O2+2CO2=2Na2CO3:s+O2 生成氧气。
4Na+O2=2Na2O 钠表面失去金属光泽。 coating
Cl2+H2O=HCl+HClO 氯气部分溶于水并发生反应。 dissolve
Cl2+2NaOH=NaCl+NaClO+H2O 黄绿色逐渐消失。 dissolve
2Cl2+2Ca(OH)2=CaCl2+Ca(ClO)2+2H2O 生成次氯酸钙和氯化钙。
Cl2+2KI=2KCl+I2 溶液显棕色。
Cl2+2KBr=2KCl+Br2 溶液显橙色。
Cl2+2NaBr=2NaCl+Br2 溶液显橙色。
Cl2+2NaI=2NaCl+I2 析出碘。
Br2:aq+2KI=2KBr+I2 溴水颜色改变，生成碘。
Cl2+2FeCl2=2FeCl3 浅绿色转为黄色。
2FeCl3+Fe=3FeCl2 黄色逐渐变成浅绿色。 transform
2FeCl3+Cu=2FeCl2+CuCl2 铜溶解，溶液呈蓝绿色。 dissolve
2FeCl3+2KI=2FeCl2+2KCl+I2 生成碘，溶液变棕色。
2FeCl2+H2O2+2HCl=2FeCl3+2H2O 浅绿色转黄色。
2FeSO4+H2O2+H2SO4=Fe2(SO4)3+2H2O 浅绿色转黄色。
SO2+Cl2+2H2O=H2SO4+2HCl 氯水褪色。
SO2+Br2:aq+2H2O=H2SO4+2HBr 溴水褪色。
2H2S+SO2=3S+2H2O 出现淡黄色固体。
3NO2+H2O=2HNO3+NO 红棕色逐渐变浅。 transform
4NO2+O2+2H2O=4HNO3 气体体积减小。
4NO+3O2+2H2O=4HNO3 生成硝酸。
3Cu+8HNO3=3Cu(NO3)2+2NO+4H2O 铜溶解，溶液变蓝，产生无色气体。 transform dissolve
Cu+4HNO3:conc=Cu(NO3)2+2NO2+2H2O 铜溶解并放热，出现红棕色有毒二氧化氮烟气。 thermal-surge heat dissolve
3Ag+4HNO3=3AgNO3+NO+2H2O 银溶解，有气体产生。 dissolve
Ag+2HNO3:conc=AgNO3+NO2+H2O 银溶解，产生红棕色气体。 dissolve
Fe+4HNO3=Fe(NO3)3+NO+2H2O 铁溶解，产生无色气体。 dissolve
2KMnO4+5H2O2+3H2SO4=K2SO4+2MnSO4+5O2+8H2O 紫色褪去，气泡产生。
2KMnO4+10FeSO4+8H2SO4=K2SO4+2MnSO4+5Fe2(SO4)3+8H2O 紫色褪去。
2KMnO4+5SO2+2H2O=K2SO4+2MnSO4+2H2SO4 高锰酸钾溶液褪色。
2KMnO4+16HCl:conc=2KCl+2MnCl2+5Cl2+8H2O 紫色褪去，产生黄绿色气体。
NaClO+2HCl=NaCl+Cl2+H2O 有黄绿色气体生成。
2Al+2NaOH+2H2O=2NaAlO2+3H2 铝逐渐溶解并产生气泡。 dissolve`,
)
lines(
  '氧化还原',
  '加热',
  `
H2+CuO=Cu+H2O 黑色粉末变红，冷处出现水滴。 droplets transform
CO+CuO=Cu+CO2 黑色固体变为红色。
Cu+2H2SO4:conc=CuSO4+SO2+2H2O 铜溶解，液体翻腾并放出有毒二氧化硫。 thermal-surge dissolve
C+2H2SO4:conc=CO2+2SO2+2H2O 碳被氧化，放出气体。
C+4HNO3:conc=CO2+4NO2+2H2O 产生红棕色气体。
MnO2+4HCl:conc=MnCl2+Cl2+2H2O 生成黄绿色气体。
Mg+2H2O=Mg(OH)2+H2 产生气泡。`,
)
lines(
  '氧化还原',
  '高温',
  `
3Fe+4H2O:g=Fe3O4+4H2 生成黑色固体和无色气体。
Fe2O3+3CO=2Fe+3CO2 红棕色粉末逐渐变黑。 transform
Fe3O4+4CO=3Fe+4CO2 生成铁和二氧化碳。
Fe2O3+3H2=2Fe+3H2O 生成铁和水。
C+2CuO=2Cu+CO2 黑色粉末中出现红色固体。
C+CO2=2CO 产生一氧化碳。
C+H2O:g=CO+H2 生成水煤气。
SiO2+2C=Si+2CO 生成硅和一氧化碳。
4FeS2+11O2=2Fe2O3+8SO2 生成氧化铁和二氧化硫。`,
)
lines(
  '氧化还原',
  '点燃',
  `
2Mg+CO2=2MgO+C 镁在二氧化碳中燃烧，出现黑色碳粒。
2H2S+3O2=2SO2+2H2O 生成二氧化硫和水。`,
)
lines(
  '复分解',
  '常温',
  `
FeCl3+3KSCN=Fe(SCN)3+3KCl 溶液变为血红色（络合反应简式）。 complex
Ca(OH)2+SO2=CaSO3+H2O 出现白色沉淀。 other
2NaOH+SO2=Na2SO3+H2O 气体被吸收。 other
NaOH+NaHCO3=Na2CO3+H2O 生成碳酸钠。
Ca(OH)2+2NaHCO3=CaCO3+Na2CO3+2H2O 有白色沉淀生成。
Na2SiO3+2HCl=H2SiO3+2NaCl 析出白色胶状沉淀。
Na2SiO3+CO2+H2O=H2SiO3+Na2CO3 析出白色胶状沉淀。 other
2NaAlO2+CO2+3H2O=2Al(OH)3+Na2CO3 出现白色絮状沉淀。 other
Al(OH)3+NaOH=NaAlO2+2H2O 白色沉淀溶于强碱。 dissolve
Al2O3+2NaOH=2NaAlO2+H2O 两性氧化物溶于强碱。 dissolve
NaAlO2+HCl+H2O=Al(OH)3+NaCl 生成白色沉淀。
3NaAlO2+AlCl3+6H2O=4Al(OH)3+3NaCl 出现白色絮状沉淀。
2AlCl3+3Na2CO3+3H2O=2Al(OH)3+3CO2+6NaCl 生成白色沉淀并产生气泡。
2FeCl3+3Na2CO3+3H2O=2Fe(OH)3+3CO2+6NaCl 生成红褐色沉淀并产生气泡。
AgNO3+KBr=AgBr+KNO3 生成浅黄色沉淀。
AgNO3+KI=AgI+KNO3 生成黄色沉淀。
Pb(NO3)2+2KI=PbI2+2KNO3 生成金黄色沉淀。
CuSO4+H2S=CuS+H2SO4 生成黑色沉淀。
FeS+2HCl=FeCl2+H2S 有气体产生。
Na2S+2HCl=2NaCl+H2S 有气体产生。
Na2SO3+2HCl=2NaCl+SO2+H2O 有气体产生。
Na2SO3+H2SO4=Na2SO4+SO2+H2O 有气体产生。
Na2S2O3+H2SO4=Na2SO4+S+SO2+H2O 析出硫，出现浑浊。 suspension
Na2S2O3+2HCl=2NaCl+S+SO2+H2O 析出硫，出现浑浊。 suspension
Mg3N2+6H2O=3Mg(OH)2+2NH3 产生白色沉淀和气体。
Al2S3+6H2O=2Al(OH)3+3H2S 生成白色沉淀和气体。
2NaClO+CO2+H2O=Na2CO3+2HClO 生成次氯酸。 other
Ca(ClO)2+CO2+H2O=CaCO3+2HClO 生成白色沉淀。 other
Cu2(OH)2CO3+4HCl=2CuCl2+CO2+3H2O 绿色固体溶解，产生气泡。 dissolve
Fe3O4+8HCl=FeCl2+2FeCl3+4H2O 黑色固体溶解。 dissolve
SiO2+2NaOH=Na2SiO3+H2O 生成硅酸钠。 other`,
)
lines(
  '复分解',
  '加热',
  `
2NH4Cl:s+Ca(OH)2:s=CaCl2+2NH3+2H2O 铵盐与碱共热放出氨气。
NaCl:s+H2SO4:conc=NaHSO4+HCl:g 有氯化氢气体产生。`,
)
lines(
  '复分解',
  '高温',
  `
Na2CO3:s+SiO2=Na2SiO3:s+CO2 放出二氧化碳。 other
CaCO3+SiO2=CaSiO3+CO2 生成硅酸钙和二氧化碳。 other
CaO+SiO2=CaSiO3 生成硅酸钙。 other`,
)
add('2NaCl+2H2O=2NaOH+Cl2+H2', '氧化还原', '电解饱和食盐水，电极两侧分别产生气体。', '通电')
add('CuCl2=Cu+Cl2', '氧化还原', '阴极析出铜，阳极有气泡。', '通电')
add('2CuSO4+2H2O=2Cu+2H2SO4+O2', '氧化还原', '惰性电极上分别有铜析出和氧气生成。', '通电')
add('N2+O2=2NO', '化合', '放电条件下生成一氧化氮。', '通电')
add('2Al2O3=4Al+3O2', '分解', '电解熔融氧化铝（简化）。', '工业条件', undefined, undefined, undefined, {
  effects: { electrodes: true },
})
add('2NaCl:s=2Na+Cl2', '分解', '电解熔融氯化钠。', '工业条件', undefined, undefined, undefined, {
  effects: { electrodes: true },
})
add('2SO2+O2=2SO3', '化合', '催化氧化，按正向反应模拟。', '工业条件')
add('N2+3H2=2NH3', '化合', '高温高压、催化剂，按正向反应模拟。', '工业条件')
add('4NH3+5O2=4NO+6H2O', '氧化还原', '氨的催化氧化。', '工业条件')
const acids: Record<string, string> = { Cl: 'HCl', SO4: 'H2SO4', NO3: 'HNO3' }
const bases: Record<string, string> = {
  Na: 'NaOH',
  K: 'KOH',
  Ca: 'Ca(OH)2',
  Ba: 'Ba(OH)2',
  NH4: 'NH3·H2O',
  Fe: 'Fe(OH)2',
  Fe3: 'Fe(OH)3',
  Cu: 'Cu(OH)2',
  Zn: 'Zn(OH)2',
  Al: 'Al(OH)3',
  Mg: 'Mg(OH)2',
  Pb: 'Pb(OH)2',
}
const metalKey = (m: string) => (m === 'Fe3' ? 'Fe' : m)
const soluble = (s: string) => chemicals[s]?.phase === 'aq'
const t = (x: number, k: string) => (x === 1 ? '' : x) + k
const sub = (e: string, n: string, metadata?: EntryMetadata) =>
  add(e, '复分解', n, '常温', undefined, undefined, undefined, metadata)
for (const [m, base] of Object.entries(bases)) {
  const v = metals[m][1],
    oxide = mult(metalKey(m), 2 / gcd(v, 2)) + mult('O', v / gcd(v, 2))
  for (const [a, acid] of Object.entries(acids)) {
    const w = anions[a][1],
      d = lcm(v, w),
      s = salt(m, a)
    sub(
      `${t(d / v, base)}+${t(d / w, acid)}=${s}+${t(d, 'H2O')}`,
      !soluble(s) ? '生成沉淀和水。' : soluble(base) ? '发生中和反应，放出热量。' : '固体逐渐溶解。',
      { effects: { heat: soluble(s) && soluble(base), dissolveSolid: soluble(s) && !soluble(base) } },
    )
    const D = lcm(d, 2)
    if (m !== 'NH4' && chemicals[oxide])
      sub(
        `${t(D / lcm(v, 2), oxide)}+${t(D / w, acid)}=${t(D / d, s)}+${t(D / 2, 'H2O')}`,
        '金属氧化物与酸反应生成盐和水。',
      )
    const c = salt(m, 'CO3')
    if (chemicals[c])
      sub(
        `${t(D / lcm(v, 2), c)}+${t(D / w, acid)}=${t(D / d, s)}+${t(D / 2, 'H2O')}+${t(D / 2, 'CO2')}`,
        '碳酸盐遇酸，产生二氧化碳气泡。',
      )
    if (['Na', 'K', 'Ca', 'Mg'].includes(m))
      sub(
        `${t(D / v, mult(m, 1) + mult('HCO3', v))}+${t(D / w, acid)}=${t(D / d, s)}+${t(D, 'H2O')}+${t(D, 'CO2')}`,
        '有气泡产生。',
      )
    if (a !== 'NO3' && ['Mg', 'Zn', 'Fe', 'Al'].includes(m))
      add(
        `${t(D / v, m)}+${t(D / w, acid)}=${t(D / d, s)}+${t(D / 2, 'H2')}`,
        '置换',
        m === 'Mg'
          ? '镁迅速溶解并放热，密集的氢气气泡使液面翻腾，伴有白雾。'
          : m === 'Al'
            ? '铝的保护膜被酸逐渐破坏后，铝溶解并放热，液面翻腾并出现白雾（不模拟诱导时间）。'
            : m === 'Fe'
              ? '铁粉快速放热并冒出氢气泡；密闭时在模拟中会发生氢气闪爆。'
              : '金属逐渐溶解，放出无色气体。',
        '常温',
        undefined,
        undefined,
        m === 'Mg' || m === 'Al'
          ? { vigor: 'boil', splash: true }
          : m === 'Fe'
            ? { vigor: 'boil', splash: true, confinedGas: 'H2' }
            : undefined,
        { effects: { heat: m !== 'Zn', dissolveSolid: m !== 'Fe' } },
      )
    if (soluble(s) && !soluble(base))
      for (const b of ['Na', 'K', 'Ca', 'Ba', 'NH4']) {
        if (b === 'NH4' && ['Cu', 'Zn'].includes(m)) continue
        const y = metals[b][1],
          N = lcm(y, d)
        sub(
          `${t(N / d, s)}+${t(N / y, bases[b])}=${t(N / v, base)}+${t(N / lcm(y, w), salt(b, a))}`,
          `生成${({ Fe: '灰绿色', Fe3: '红褐色', Cu: '蓝色' } as Record<string, string>)[m] || '白色'}${chemicals[base].name}沉淀。`,
        )
      }
    if (soluble(s) && ['Ca', 'Ba', 'Mg', 'Zn', 'Fe', 'Pb'].includes(m))
      for (const b of ['Na', 'K']) sub(`${s}+${b}2CO3=${c}+${t(2 / w, salt(b, a))}`, '生成碳酸盐沉淀。')
    if (m === 'NH4')
      for (const b of ['Na', 'K', 'Ca', 'Ba']) {
        const y = metals[b][1],
          N = lcm(y, w)
        add(
          `${t(N / w, s)}+${t(N / y, bases[b])}=${salt(b, a)}+${t(N, 'H2O')}+${t(N, 'NH3')}`,
          '复分解',
          '铵盐与碱共热产生氨气。',
          '加热',
        )
      }
  }
  if (['Na', 'K', 'Ca', 'Ba'].includes(m)) {
    sub(`${t(2 / v, base)}+CO2=${salt(m, 'CO3')}+H2O`, v === 2 ? '溶液变浑浊。' : '二氧化碳被碱液吸收。', {
      type: '其他',
      effects: { suspension: v === 2 },
    })
    sub(`${t(2 / v, base)}+SO3=${salt(m, 'SO4')}+H2O`, '酸性氧化物与碱反应。', { type: '其他' })
    sub(`${t(2 / v, base)}+H2CO3=${salt(m, 'CO3')}+2H2O`, v === 2 ? '产生白色沉淀。' : '发生中和反应。', {
      effects: { heat: v !== 2 },
    })
  }
}
// Keep this established generated block in its original order; saved logs refer to rule IDs.
for (const a of ['Cl', 'SO4'])
  for (const m of ['Na', 'K', 'Ca', 'Ba', 'Mg', 'Al', 'Zn', 'Fe', 'Fe3', 'Cu', 'Ag', 'NH4', 'Pb', 'H']) {
    const s = m === 'H' ? acids[a] : salt(m, a)
    if (!soluble(s)) continue
    const v = m === 'H' ? 1 : metals[m][1],
      w = anions[a][1],
      N = lcm(v, w)
    for (const b of a === 'Cl' ? ['Ag'] : ['Ba'])
      for (const c of a === 'Cl' ? ['NO3'] : ['Cl', 'NO3']) {
        if (b === m) continue
        const p = m === 'H' ? acids[c] : salt(m, c)
        sub(
          `${s}+${t(N / w, salt(b, c))}=${t(N / w, salt(b, a))}+${t(N / v, p)}`,
          `生成白色${chemicals[salt(b, a)].name}沉淀。`,
        )
      }
  }
const series = ['Mg', 'Al', 'Zn', 'Fe', 'Pb', 'Cu', 'Ag']
for (const [i, m] of series.entries())
  for (const n of series.slice(i + 1))
    for (const a of ['Cl', 'SO4', 'NO3']) {
      const s = salt(n, a),
        p = salt(m, a)
      if (!soluble(s) || !soluble(p)) continue
      const v = metals[m][1],
        w = metals[n][1],
        q = anions[a][1],
        N = lcm(lcm(v, w), q)
      add(
        `${t(N / v, m)}+${t(N / lcm(w, q), s)}=${t(N / lcm(v, q), p)}+${t(N / w, n)}`,
        '置换',
        `较活泼的${metals[m][0].replace('亚', '')}置换出${metals[n][0].replace('亚', '')}。`,
      )
    }
for (const m of ['Fe', 'Zn', 'Cu', 'Pb', 'Ag'])
  for (const a of ['Cl', 'NO3', 'SO4']) {
    const s = salt(m, a),
      v = metals[m][1]
    if (!soluble(s)) continue
    sub(`${t(2 / v, s)}+Na2S=${mult(m, 2 / v)}S+${t(2 / anions[a][1], salt('Na', a))}`, '生成硫化物沉淀。')
  }
// Additional practical and qualitative analysis reactions.
lines(
  '复分解',
  '常温',
  `
2AgNO3+2NaOH=Ag2O+2NaNO3+H2O 得到棕褐色沉淀。
2AgNO3+Na2CO3=Ag2CO3+2NaNO3 生成淡黄色沉淀。
2AgNO3+K2CrO4=Ag2CrO4+2KNO3 生成砖红色沉淀。
3AgNO3+Na3PO4=Ag3PO4+3NaNO3 生成黄色沉淀。
AgNO3+NaBr=AgBr+NaNO3 生成浅黄色沉淀。
AgNO3+NaI=AgI+NaNO3 生成黄色沉淀。
AgNO3+HBr=AgBr+HNO3 出现浅黄色沉淀。
2AgNO3+H2S=Ag2S+2HNO3 出现黑色沉淀。
Pb(NO3)2+2NaI=PbI2+2NaNO3 出现金黄色沉淀。
Pb(NO3)2+2NaCl=PbCl2+2NaNO3 白色沉淀产生。
Pb(NO3)2+Na2SO4=PbSO4+2NaNO3 生成白色沉淀。
BaCl2+K2CrO4=BaCrO4+2KCl 生成黄色沉淀。
BaCl2+Na2SO3=BaSO3+2NaCl 生成白色沉淀。
BaSO3+2HCl=BaCl2+H2O+SO2 沉淀溶解，气泡产生。 dissolve
CaSO3+2HCl=CaCl2+H2O+SO2 沉淀溶解，气泡产生。 dissolve
CaCl2+Na2SO3=CaSO3+2NaCl 生成白色沉淀。
CaCl2+2NaF=CaF2+2NaCl 生成白色沉淀。
3CaCl2+2Na3PO4=Ca3(PO4)2+6NaCl 生成磷酸钙沉淀。
Ca3(PO4)2+6HCl=3CaCl2+2H3PO4 白色固体溶解。 dissolve
NaHSO3+HCl=NaCl+H2O+SO2 有气泡产生。
H3PO4+NaOH=NaH2PO4+H2O 磷酸部分中和，生成酸式盐。 heat
NaH2PO4+NaOH=Na2HPO4+H2O 磷酸二氢钠进一步中和。 heat
Na2HPO4+NaOH=Na3PO4+H2O 生成磷酸钠。
NaHSO4+NaOH=Na2SO4+H2O 发生中和反应。 heat
HBr+NaOH=NaBr+H2O 发生中和反应。 heat
HBr+KOH=KBr+H2O 发生中和反应。 heat
NaHSO3+NaOH=Na2SO3+H2O 酸式盐转化为正盐。 transform
NaHS+NaOH=Na2S+H2O 硫氢化钠进一步中和。 heat
H2S+NaOH=NaHS+H2O 吸收气体，生成硫氢化钠。
H2S:aq+NaOH=NaHS+H2O 氢硫酸部分中和。 heat
NaHS+HCl=NaCl+H2S 气体生成。
KOH+KHCO3=K2CO3+H2O 碳酸氢钾转化成碳酸钾。 transform
K2CO3+Ca(OH)2=CaCO3+2KOH 生成白色沉淀。
Na2CO3+Ca(OH)2=CaCO3+2NaOH 生成白色沉淀。
Na2CO3+Ba(OH)2=BaCO3+2NaOH 生成白色沉淀。
K2CO3+Ba(OH)2=BaCO3+2KOH 生成白色沉淀。
Na2SO4+Ba(OH)2=BaSO4+2NaOH 生成白色硫酸钡。
NaHCO3+Ca(OH)2=CaCO3+NaOH+H2O 石灰水过量时，生成白色沉淀。
Ca(HCO3)2+Ca(OH)2=2CaCO3+2H2O 产生白色沉淀。
Ca(HCO3)2+2NaOH=CaCO3+Na2CO3+2H2O 产生白色沉淀。
MgCl2+Ca(OH)2=Mg(OH)2+CaCl2 出现白色沉淀。
MgCO3+2NaOH=Mg(OH)2+Na2CO3 沉淀转化为氢氧化镁。 transform
Cu2(OH)2CO3+2H2SO4=2CuSO4+CO2+3H2O 绿色固体溶解，生成蓝色溶液。 dissolve
Fe3O4+4H2SO4=FeSO4+Fe2(SO4)3+4H2O 黑色固体逐渐溶解。 dissolve
Fe2O3·3H2O+6HCl=2FeCl3+6H2O 铁锈溶解，溶液呈黄色。 dissolve
Fe2O3·3H2O+3H2SO4=Fe2(SO4)3+6H2O 铁锈溶解，溶液呈黄色。 dissolve
Zn(OH)2+2NaOH=Na2ZnO2+2H2O 白色沉淀溶于过量强碱（简式）。 dissolve
ZnO+2NaOH=Na2ZnO2+H2O 两性氧化物与强碱反应（简式）。
MnSO4+2NaOH=Mn(OH)2+Na2SO4 浅色沉淀析出。
MnCl2+2NaOH=Mn(OH)2+2NaCl 浅色沉淀析出。
CrCl3+3NaOH=Cr(OH)3+3NaCl 生成灰绿色沉淀。
NiSO4+2NaOH=Ni(OH)2+Na2SO4 生成绿色沉淀。
NiCl2+2NaOH=Ni(OH)2+2NaCl 生成绿色沉淀。
CoCl2+2NaOH=Co(OH)2+2NaCl 出现蓝色沉淀，随后可变色。
CdSO4+Na2S=CdS+Na2SO4 生成黄色沉淀。
NiSO4+Na2S=NiS+Na2SO4 生成黑色沉淀。
CuSO4+(NH4)2S=CuS+(NH4)2SO4 生成黑色沉淀。
CuSO4+2NH3·H2O=Cu(OH)2+(NH4)2SO4 少量氨水使铜离子形成浅蓝色沉淀。
2KAl(SO4)2+6NaOH=2Al(OH)3+K2SO4+3Na2SO4 出现白色沉淀。
NH4HCO3+HCl=NH4Cl+CO2+H2O 有气泡产生。
NH4HCO3+2NaOH=Na2CO3+NH3·H2O+H2O 生成碳酸钠和一水合氨。
HClO+NaOH=NaClO+H2O 发生中和反应。 heat`,
)
lines(
  '络合',
  '常温',
  `
FeCl3+3NH4SCN=Fe(SCN)3+3NH4Cl 溶液变为血红色（简式）。
FeCl3+3NaSCN=Fe(SCN)3+3NaCl 溶液变为血红色（简式）。
AgCl+2NH3·H2O=Ag(NH3)2Cl+2H2O 白色沉淀溶于氨水。 dissolve
Cu(OH)2+4NH3·H2O=Cu(NH3)4(OH)2+4H2O 浅蓝色沉淀溶解，生成深蓝色溶液。 dissolve`,
)
lines(
  '氧化还原',
  '常温',
  `
4Fe+3O2+6H2O=2Fe2O3·3H2O 铁在潮湿环境缓慢锈蚀（总反应示意）。 coating
2Cu+O2+CO2+H2O=Cu2(OH)2CO3 铜表面逐渐形成绿色铜锈。 coating
2H2S:aq+O2=2S+2H2O 逐渐析出淡黄色硫。
SO2+2H2S:aq=3S+2H2O 淡黄色固体析出。
H2S+Cl2=2HCl+S 淡黄色固体生成，氯气颜色褪去。
SO2+H2O2=H2SO4 二氧化硫被氧化。
Na2SO3+H2O2=Na2SO4+H2O 亚硫酸钠被氧化。
2Na2SO3+O2=2Na2SO4 亚硫酸钠被氧化。
4FeSO4+O2+2H2SO4=2Fe2(SO4)3+2H2O 浅绿色溶液渐变黄色。
4FeCl2+O2+4HCl=4FeCl3+2H2O 浅绿色溶液渐变黄色。
Fe2(SO4)3+Fe=3FeSO4 溶液由黄色变浅绿色。
Fe2(SO4)3+Cu=2FeSO4+CuSO4 铜溶解，生成亚铁盐和铜盐。 dissolve
2FeCl3+H2S=2FeCl2+S+2HCl 生成淡黄色硫。
2CuSO4+4KI=2CuI+I2+2K2SO4 生成白色碘化亚铜与碘。
I2:aq+2Na2S2O3=2NaI+Na2S4O6 碘水褪色。
I2+2Na2S2O3=2NaI+Na2S4O6 碘被还原。
2NO2+2NaOH=NaNO2+NaNO3+H2O 红棕色气体被碱液吸收。
NO+NO2+2NaOH=2NaNO2+H2O 气体被碱液吸收。
2NO2+H2O2=2HNO3 气体被吸收。
Na2O2+SO2=Na2SO4 生成硫酸钠。
2Li+2H2O=2LiOH+H2 有气泡产生。
2CuCl2+4KI=2CuI+I2+4KCl 生成碘化亚铜和碘。
2FeCl3+2NaI=2FeCl2+2NaCl+I2 生成碘。
Si+2NaOH+H2O=Na2SiO3+2H2 有气泡产生。
K2Cr2O7+6FeSO4+7H2SO4=Cr2(SO4)3+3Fe2(SO4)3+K2SO4+7H2O 橙色逐渐褪去，形成绿色铬盐。`,
)
lines(
  '其他',
  '常温',
  `
K2Cr2O7+2KOH=2K2CrO4+H2O 橙色转为黄色。
2K2CrO4+H2SO4=K2Cr2O7+K2SO4+H2O 黄色转为橙色。
Na2Cr2O7+2NaOH=2Na2CrO4+H2O 橙色转为黄色。
2Na2CrO4+H2SO4=Na2Cr2O7+Na2SO4+H2O 黄色转为橙色。
NH3+HCl=NH4Cl 氨被稀盐酸吸收。
2NH3+H2SO4=(NH4)2SO4 氨被稀硫酸吸收。
NH3+HNO3=NH4NO3 氨被酸吸收。
Cl2:aq+2KI=2KCl+I2 加入氯水析出碘。
Cl2:aq+2KBr=2KCl+Br2:aq 溶液由浅黄绿色变为橙色。
Cl2:aq+2FeCl2=2FeCl3 浅绿色转为黄色。
Cl2:aq+SO2+2H2O=H2SO4+2HCl 氯水褪色。
Cl2:aq+2NaOH=NaCl+NaClO+H2O 氯水褪色。
Na2SO3+Cl2:aq+H2O=Na2SO4+2HCl 氯水褪色。
Na2SO3+Br2:aq+H2O=Na2SO4+2HBr 溴水褪色。
CaO+CO2=CaCO3 生成白色碳酸钙。
Na2O+CO2=Na2CO3:s 二氧化碳被吸收。`,
)
lines(
  '分解',
  '加热',
  `
2KClO3:s=2KCl:s+3O2 产生氧气。
Na2CO3·10H2O=Na2CO3:s+10H2O 失去结晶水。 transform
CaSO4·2H2O=CaSO4+2H2O 脱去结晶水。 transform
2AgNO3:s=2Ag+2NO2+O2 生成银和气体。
2Cu(NO3)2=2CuO+4NO2+O2 蒸干后继续受热，生成黑色氧化铜。
Mg(OH)2=MgO+H2O 白色氢氧化镁受热分解。`,
)
lines(
  '氧化还原',
  '高温',
  `
ZnO+C=Zn+CO 生成锌。
FeO+CO=Fe+CO2 氧化亚铁被还原。
2Fe2O3+3C=4Fe+3CO2 生成铁和二氧化碳（简式）。
C+H2O:g=CO+H2 生成一氧化碳和氢气。`,
)
add('MgCl2:s=Mg+Cl2', '分解', '电解熔融氯化镁。', '工业条件', undefined, undefined, undefined, {
  effects: { electrodes: true },
})

// Metal–acid demonstrations. Hydrogen displacement is not used for the concentrated oxidizing acids.
function metalAcid(
  sample: string,
  acid: 'HCl' | 'HCl:conc' | 'H2SO4',
  note: string,
  display?: ReactionPresentation & { surfaceLimit?: number },
  trigger: Trigger = '常温',
  effects: ReactionEffects = {},
) {
  const m = sample.split(':')[0],
    a = acid === 'H2SO4' ? 'SO4' : 'Cl'
  const valence = metals[m][1],
    charge = anions[a][1],
    n = lcm(lcm(valence, charge), 2)
  add(
    `${t(n / valence, sample)}+${t(n / charge, acid)}=${t(n / lcm(valence, charge), salt(m, a))}+${t(n / 2, 'H2')}`,
    '置换',
    note,
    trigger,
    undefined,
    undefined,
    display,
    { effects },
  )
}
const alkaliAcid: [string, string, string, number][] = [
  ['Li', '锂在液面游动，发出嘶声并放热，伴白雾与飞溅；爆燃情景以洋红闪焰作虚拟示意。', '#e74784', 0.58],
  ['Na', '钠形成银白小球在液面跳动，密集冒泡、放热并冒白雾，伴黄色火焰、爆鸣与飞溅。', '#ffcc48', 0.82],
  ['K', '钾在液面出现浅紫闪焰和火星，剧烈放热并爆炸，液体飞溅。', '#d0a5ff', 1],
  ['Rb', '铷接触酸液时剧烈放热，伴红紫色闪光、爆鸣和液体飞溅。', '#e968bf', 1.18],
  ['Cs', '铯接触酸液时剧烈放热，虚拟演示中以强闪光、冲击波和飞溅表现。', '#ad91ff', 1.36],
]
for (const [sample, note, flame, impact] of alkaliAcid)
  for (const acid of ['HCl', 'HCl:conc', 'H2SO4'] as const)
    metalAcid(
      sample,
      acid,
      note,
      {
        vigor: sample === 'Li' && acid !== 'HCl:conc' ? 'boil' : 'burst',
        floating: sample === 'Li' || sample === 'Na',
        flame: sample === 'Li' && acid !== 'HCl:conc' ? undefined : flame,
        splash: true,
        impact,
      },
      '常温',
      { heat: true, sparksColor: sample === 'K' ? '#ffad4b' : undefined },
    )

for (const [sample, note] of [
  ['Ca', '钙在液中剧烈翻滚冒泡，放热使液面翻腾，并出现白雾。'],
  ['Sr', '锶剧烈放热，涌出密集气泡和白雾，伴红色火星及液体飞溅。'],
  ['Ba', '钡剧烈放热并使液体暴沸飞溅；所得可溶性钡盐有毒，不作为毒气判定。'],
  ['Ra', '放射性元素的虚拟示意：镭遇酸放热并产生大量氢气，不模拟辐射。'],
]) {
  for (const acid of ['HCl', 'HCl:conc'] as const)
    metalAcid(
      sample,
      acid,
      note,
      {
        vigor: 'boil',
        splash: true,
        sparks: sample === 'Sr' ? '#ff564f' : undefined,
      },
      '常温',
      { heat: true, sparksColor: sample === 'Sr' ? '#ffad4b' : undefined },
    )
  metalAcid(
    sample,
    'H2SO4',
    '金属表面形成难溶硫酸盐覆盖层，只有少量气泡，反应显著减缓。',
    {
      vigor: 'weak',
      surfaceLimit: 0.1,
    },
    '常温',
    { coating: true },
  )
}
for (const sample of ['La', 'Ce', 'Eu', 'Yb', 'Mg', 'Al']) {
  const whiteMist = '金属溶解并放热，密集氢气气泡使液面翻腾，伴有白雾和飞溅。'
  const powder = '金属粉末迅速溶解并放热，液面暴沸飞溅；密闭时在模拟中会发生氢气闪爆。'
  metalAcid(sample, 'HCl:conc', whiteMist, { vigor: 'boil', splash: true }, '常温', {
    heat: true,
    dissolveSolid: true,
  })
  for (const acid of ['HCl', 'H2SO4'] as const)
    if (sample !== 'Mg' && sample !== 'Al')
      metalAcid(sample, acid, whiteMist, { vigor: 'boil', splash: true }, '常温', {
        heat: true,
        dissolveSolid: true,
      })
  for (const acid of ['HCl', 'HCl:conc', 'H2SO4'] as const)
    metalAcid(`${sample}:powder`, acid, powder, { vigor: 'boil', splash: true, confinedGas: 'H2' }, '常温', {
      heat: true,
      dissolveSolid: true,
    })
}
for (const sample of ['Fe', 'Zn:powder'])
  for (const acid of sample === 'Fe' ? (['HCl:conc'] as const) : (['HCl', 'HCl:conc', 'H2SO4'] as const))
    metalAcid(
      sample,
      acid,
      '粉末快速放热，产生密集氢气泡并溅出液滴；密闭时在模拟中会发生氢气闪爆。',
      {
        vigor: 'boil',
        splash: true,
        confinedGas: 'H2',
      },
      '常温',
      { heat: true },
    )
for (const acid of ['HCl', 'HCl:conc', 'H2SO4'] as const)
  metalAcid('Fe:piece', acid, '铁块逐渐溶解，产生无色气泡。', undefined, '常温', { dissolveSolid: true })
metalAcid('Zn', 'HCl:conc', '锌粒逐渐溶解，产生无色气泡。', undefined, '常温', { dissolveSolid: true })
metalAcid(
  'Ti:powder',
  'HCl:conc',
  '以受热时保护膜破坏后的放热、起泡和飞溅作定性示意。',
  {
    vigor: 'boil',
    splash: true,
    confinedGas: 'H2',
  },
  '加热',
  { heat: true },
)

const oxidizingAcid: ReactionPresentation = { vigor: 'boil', splash: true }
for (const sample of ['Mg', 'Mg:powder', 'Zn', 'Zn:powder', 'Cu:powder']) {
  const m = sample.split(':')[0]
  add(
    `${sample}+4HNO3:conc=${salt(m, 'NO3')}+2NO2+2H2O`,
    '氧化还原',
    '剧烈放热，出现红棕色有毒二氧化氮烟气，酸液翻腾飞溅；不生成氢气。',
    '常温',
    undefined,
    undefined,
    oxidizingAcid,
    { effects: { heat: true } },
  )
}
for (const sample of ['Mg', 'Mg:powder', 'Zn', 'Zn:powder', 'Cu:powder', 'Zr:powder']) {
  const m = sample.split(':')[0],
    q = metals[m][1] / 2
  add(
    `${sample}+${2 * q}H2SO4:conc=${salt(m, 'SO4')}+${t(q, 'SO2')}+${2 * q}H2O`,
    '氧化还原',
    '热浓硫酸下的定性示意：液体放热、翻腾飞溅，产生有毒二氧化硫，不生成氢气。',
    '加热',
    undefined,
    undefined,
    oxidizingAcid,
    { effects: { heat: true } },
  )
}
