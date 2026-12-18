import { chemicals, indicators, rules, type Rule, type ObservationProfile } from './chemistry'
import { fluid, gases, solids, valveOpen, type Vessel } from './engine'

export const stockConcentration = (s: string) =>
  (({ 'HCl:conc': 12, 'HNO3:conc': 15, 'H2SO4:conc': 18, 'Ca(OH)2': 0.02 }) as Record<string, number>)[s] ??
  0.1
export const liquid = (s: string) => ['aq', 'l'].includes(chemicals[s]?.phase)
export const portion = (s: string, ml: number) => (indicators[s] ? '少量' : liquid(s) ? `${ml} mL` : '1 mmol')
// Mist is qualitative: humid air is assumed, not a vapour-pressure calculation.
export function plume(v?: Vessel) {
  if (!v || v.sealed || v.key === 'gasBag') return null
  const strength = (s: string) => (v.vol ? (v.mix[s] || 0) / v.vol : 0)
  const hcl = strength('HCl:conc')
  if (hcl > 6)
    return {
      kind: 'mist',
      color: '#ffffff',
      intensity: Math.min(1, (hcl - 6) / 6),
      note: '浓盐酸挥发，氯化氢遇空气中的水蒸气形成白雾。',
    }
  if (strength('HNO3:conc') > 12)
    return { kind: 'mist', color: '#fffef5', intensity: 0.65, note: '浓硝酸挥发，在潮湿空气中形成酸雾。' }
  if (v.mix.Br2) return { kind: 'vapor', color: '#b45124', intensity: 0.8, note: '溴挥发，出现红棕色蒸气。' }
  if (v.mix.I2 && v.temp >= 55)
    return { kind: 'vapor', color: '#8642db', intensity: 0.9, note: '碘受热升华，产生紫色蒸气。' }
  const gas = gases(v).find((s) => chemicals[s].color)
  if (gas)
    return {
      kind: 'vapor',
      color: chemicals[gas].color,
      intensity: 0.68,
      note: `可见有色气体：${chemicals[gas].name}。`,
    }
  if (v.vol && v.temp >= 85)
    return { kind: 'steam', color: '#f9fdff', intensity: 0.72, note: '热液面上方可见冷凝小水滴形成的白雾。' }
  return null
}
// Display palettes for gases already represented in the virtual combustion catalog.
const gasFlames = {
  H2: { label: '淡蓝色', outer: '#7eb2f0', core: '#ebf9ff' },
  CO: { label: '蓝色', outer: '#3574e4', core: '#badaff' },
  H2S: { label: '蓝紫色', outer: '#6b55d7', core: '#d6ceff' },
}
export type GasFlame = (typeof gasFlames)[keyof typeof gasFlames] & { gas: keyof typeof gasFlames }
export function outletFlame(bag: Vessel): GasFlame | undefined {
  if (bag.key !== 'gasBag' || bag.to || !valveOpen(bag, 'outlet')) return
  const contents = gases(bag)
  if (contents.length !== 1 || !Object.hasOwn(gasFlames, contents[0])) return
  const gas = contents[0] as keyof typeof gasFlames
  return { ...gasFlames[gas], gas }
}

export type Visual =
  | 'strip'
  | 'flame'
  | 'thermo'
  | 'smell'
  | 'breath'
  | 'weigh'
  | 'lamp-flare'
  | 'lamp-out'
  | 'splint-relight'
  | 'splint-out'
  | 'splint-flare'
export type Effect = {
  kind:
    | 'drop'
    | 'grains'
    | 'gas'
    | 'precipitate'
    | 'flame'
    | 'cloud'
    | 'diffuse'
    | 'stream'
    | 'inspection'
    | 'burst'
    | 'lamp-ignition'
  color: string
  visual?: Visual
  intensity?: number
  continuous?: boolean
  source?: number
  bubbles?: boolean
  surfaceParticle?: string
  burstStyle?: 'surface' | 'opening' | 'pressure'
  vigorousBubbles?: boolean
  boiling?: boolean
  spray?: boolean
  impact?: number
  burstDelay?: number
  wallDrops?: boolean
  settlingColor?: string
  cloudColor?: string
  previousLiquidColor?: string
  sparksColor?: string
  flameColor?: string
  reaction?: ReactionVisuals
}

export type ReactionVisuals = {
  gasRelease?: { color?: string }
  gasUptake?: { color?: string }
  solidChange?: { from?: string; to?: string; style: 'dissolve' | 'transform' | 'coat' }
  heat?: boolean
  cooling?: boolean
  light?: boolean
  electrodes?: { cathode?: string; anode?: string; deposit?: string; ratio?: number }
  schematic?: boolean
}

export function addition(s: string): Effect {
  const c = chemicals[s]
  return {
    kind: c?.phase === 's' ? 'grains' : c?.phase === 'g' ? 'gas' : 'drop',
    color:
      c?.color ||
      ({ litmus: '#9550d2', methyl: '#ffa424', universal: '#27bc75' } as Record<string, string>)[s] ||
      (c?.phase === 's' ? '#f3f4f9' : '#84ccff'),
  }
}
// Cloudiness is a qualitative illustration of suspended reaction products, not a solubility calculation.
const cloudyProducts = new Set(
  rules
    .filter((r) => r.effects.suspension)
    .flatMap((r) => Object.keys(r.rhs).filter((s) => chemicals[s].phase === 's')),
)
export function suspension(v: Vessel) {
  if (!v.vol || v.stock) return null
  const product = solids(v).find((s) => cloudyProducts.has(s))
  if (!product) return null
  return {
    color: chemicals[product].color || '#eaf1f5',
    opacity: Math.min(0.92, 0.61 + (14 * v.mix[product]) / v.vol),
  }
}

// Profiles describe only what to draw, not when the chemistry is allowed to run.
// Capture all visual channels independently so secondary products remain visible.
export const clearLiquidColor = '#addbff'
export function liquidTransition(before: Vessel | undefined, after: Vessel) {
  if (!before?.vol || !after.vol) return
  const previous = fluid(before) || clearLiquidColor
  if (previous !== (fluid(after) || clearLiquidColor)) return previous
}

export function visualTransition(before: Vessel | undefined, after: Vessel): Effect | undefined {
  const previousLiquidColor = liquidTransition(before, after)
  const dissolved =
    after.vol > 0 && before && solids(before).find((s) => before.mix[s] - (after.mix[s] || 0) > 1e-6)
  const thermal = before && after.vol > 0 && Math.abs(after.temp - before.temp) >= 0.5
  if (previousLiquidColor || dissolved || thermal)
    return {
      kind: 'diffuse',
      color: fluid(after) || clearLiquidColor,
      previousLiquidColor,
      reaction: {
        solidChange: dissolved ? { from: solidColor(dissolved), style: 'dissolve' } : undefined,
        heat: (thermal && after.temp > before!.temp) || undefined,
        cooling: (thermal && after.temp < before!.temp) || undefined,
      },
    }
}

type ObservationChannels = Pick<Effect, 'surfaceParticle' | 'burstStyle' | 'vigorousBubbles' | 'cloudColor'>
function observationChannels(
  v: Vessel,
  profile?: ObservationProfile,
  sourceColor?: string,
): ObservationChannels {
  switch (profile) {
    case 'surface-motion':
    case 'surface-splash':
      return v.vol > 0
        ? {
            surfaceParticle: sourceColor || '#dde4ef',
            burstStyle: profile === 'surface-splash' ? 'surface' : undefined,
          }
        : {}
    case 'gas-flash':
      return { burstStyle: 'opening' }
    case 'pressure-release':
      return { burstStyle: 'pressure' }
    case 'rapid-gas':
      return { vigorousBubbles: true }
    case 'thermal-surge':
      return { vigorousBubbles: true, cloudColor: '#c8d6e3' }
    default:
      return {}
  }
}

// Illustrations use the same channels as a reaction, but create no products or lab state.
export function previewObservation(v: Vessel, profile: ObservationProfile): Effect {
  const channels = observationChannels(v, profile)
  if (channels.burstStyle)
    return {
      ...channels,
      kind: 'burst',
      color: channels.burstStyle === 'pressure' ? '#70cbf2' : '#ffad4b',
    }
  return { ...channels, kind: 'gas', color: '#e0f6ff', bubbles: true }
}

const phase = (keys: string[], p: 's' | 'g') => keys.find((k) => chemicals[k].phase === p)
const solidColor = (s: string) => chemicals[s].color || '#f2efe4'
const coloredGas = (keys: string[]) => keys.find((k) => chemicals[k].phase === 'g' && chemicals[k].color)
const hasHeat = (r: Rule) => r.effects.heat

export function reactionEffect(v: Vessel, r: Rule): Effect {
  const products = Object.keys(r.rhs),
    reactants = Object.keys(r.lhs),
    solid = phase(products, 's'),
    gas = coloredGas(products) ?? phase(products, 'g'),
    sourceSolid = phase(reactants, 's'),
    sourceGas = coloredGas(reactants) ?? phase(reactants, 'g'),
    display = observationChannels(v, r.observation, sourceSolid ? chemicals[sourceSolid].color : undefined),
    presentation = r.effects.presentation,
    burstStyle =
      presentation?.vigor === 'burst'
        ? 'surface'
        : presentation?.confinedGas && v.sealed && v.mix[presentation.confinedGas]
          ? 'opening'
          : display.burstStyle,
    wallDrops = r.effects.wallDrops,
    cloudColor =
      r.effects.cloudColor ??
      (presentation && presentation.vigor !== 'weak'
        ? (gas && chemicals[gas].color) || '#f8fcff'
        : undefined),
    sparksColor = presentation?.sparks ?? r.effects.sparksColor,
    coated = !!solid && !!sourceSolid && (r.effects.coating || (r.type === '置换' && v.vol > 0)),
    changedSolid = !!solid && !!sourceSolid && (coated || !v.vol || r.effects.solidChange),
    electrodes =
      r.effects.electrodes && !!(gas || solid)
        ? {
            cathode: r.rhs.H2 ? '#d7f5ff' : undefined,
            anode: gas ? chemicals[gas].color || '#d7f5ff' : undefined,
            deposit: solid ? solidColor(solid) : undefined,
            ratio: r.rhs.H2 === 2 && r.rhs.O2 === 1 && r.lhs.H2O === 2 ? 2 : undefined,
          }
        : undefined,
    settlingColor =
      solid && !changedSolid && !electrodes && !cloudColor && r.trigger !== '点燃'
        ? solidColor(solid)
        : undefined
  const reaction: ReactionVisuals = {
    gasRelease:
      gas && !burstStyle && !cloudColor && !electrodes && r.trigger !== '点燃'
        ? { color: chemicals[gas].color || undefined }
        : undefined,
    gasUptake:
      sourceGas &&
      (!gas || (!!chemicals[sourceGas].color && sourceGas !== gas)) &&
      !cloudColor &&
      !burstStyle &&
      r.trigger === '常温' &&
      !r.rhs[sourceGas]
        ? { color: chemicals[sourceGas].color || undefined }
        : undefined,
    solidChange: changedSolid
      ? { from: solidColor(sourceSolid), to: solidColor(solid), style: coated ? 'coat' : 'transform' }
      : sourceSolid &&
          !r.rhs[sourceSolid] &&
          r.trigger !== '点燃' &&
          !display.surfaceParticle &&
          (!solid || r.effects.dissolveSolid)
        ? { from: solidColor(sourceSolid), style: 'dissolve' }
        : solid && r.trigger === '点燃' && !cloudColor
          ? { to: solidColor(solid), style: 'transform' }
          : undefined,
    heat: hasHeat(r) || undefined,
    light: r.effects.light || undefined,
    electrodes,
  }
  const channels = {
    ...display,
    bubbles: !!gas,
    vigorousBubbles: !!gas && (display.vigorousBubbles || (presentation && presentation.vigor !== 'weak')),
    boiling: !!presentation && presentation.vigor !== 'weak',
    spray: presentation?.splash,
    surfaceParticle:
      presentation?.floating && sourceSolid && v.vol ? solidColor(sourceSolid) : display.surfaceParticle,
    flameColor: presentation?.flame,
    impact: presentation?.impact,
    burstDelay: presentation?.vigor === 'burst' ? (presentation.floating ? 460 : 50) : undefined,
    wallDrops,
    settlingColor,
    cloudColor: cloudColor ?? display.cloudColor,
    sparksColor,
    reaction,
  }
  if (burstStyle) return { ...channels, kind: 'burst', burstStyle, color: presentation?.flame || '#ffad4b' }
  if (r.trigger === '点燃') {
    const fuel = (Object.keys(gasFlames) as Array<keyof typeof gasFlames>).find((gas) => r.lhs[gas])
    const flameColor = fuel
      ? gasFlames[fuel].outer
      : r.lhs.Mg || r.lhs.Al
        ? '#fffdef'
        : r.lhs.S
          ? '#6954da'
          : r.lhs.Na
            ? '#ffcc48'
            : '#ffa732'
    return { ...channels, kind: 'flame', color: flameColor, flameColor }
  }
  if (cloudColor) return { ...channels, kind: 'cloud', color: cloudColor }
  if (gas) return { ...channels, kind: 'gas', color: chemicals[gas].color || '#e0f6ff' }
  if (settlingColor) return { ...channels, kind: 'precipitate', color: settlingColor }
  if (!Object.values(reaction).some(Boolean)) reaction.schematic = true
  return { ...channels, kind: 'diffuse', color: fluid(v) || clearLiquidColor }
}

export function combinedReactionEffect(v: Vessel, reactions: Rule[], before?: Vessel): Effect | undefined {
  const results = reactions.map((r) => reactionEffect(v, r))
  const result = results.find((r) => r.kind === 'burst') ?? results.at(-1)
  if (!result) return
  const last = <K extends keyof Effect>(key: K) => results.findLast((r) => r[key])?.[key]
  const channel = <K extends keyof ReactionVisuals>(key: K) =>
    results.findLast((r) => r.reaction?.[key])?.reaction?.[key]
  const previousLiquidColor = liquidTransition(before, v)
  const solidChange = channel('solidChange')
  const reaction: ReactionVisuals = {
    // Keep colored gas if a simultaneous colorless product is delivered as well.
    gasRelease:
      results.findLast((r) => r.reaction?.gasRelease?.color)?.reaction?.gasRelease ?? channel('gasRelease'),
    gasUptake:
      results.findLast((r) => r.reaction?.gasUptake?.color)?.reaction?.gasUptake ?? channel('gasUptake'),
    solidChange,
    heat: channel('heat'),
    light: channel('light'),
    electrodes: channel('electrodes'),
  }
  const combined = {
    ...result,
    bubbles: results.some((r) => r.bubbles),
    vigorousBubbles: results.some((r) => r.vigorousBubbles),
    boiling: results.some((r) => r.boiling),
    spray: results.some((r) => r.spray),
    wallDrops: results.some((r) => r.wallDrops),
    surfaceParticle: last('surfaceParticle'),
    settlingColor: last('settlingColor'),
    cloudColor: last('cloudColor'),
    sparksColor: last('sparksColor'),
    flameColor: last('flameColor'),
    previousLiquidColor,
    reaction,
  }
  reaction.schematic =
    (!Object.values(reaction).some(Boolean) &&
      ![
        combined.burstStyle,
        combined.bubbles,
        combined.wallDrops,
        combined.surfaceParticle,
        combined.settlingColor,
        combined.cloudColor,
        combined.sparksColor,
        combined.flameColor,
        previousLiquidColor,
      ].some(Boolean)) ||
    undefined
  return combined
}
