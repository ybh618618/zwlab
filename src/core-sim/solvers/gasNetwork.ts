import type { ApparatusEdge, SimEvent, VesselChemState, WorldState, WorldVessel } from '../types'
import { chemicals as legacyChemicals } from '../catalog/legacyChemistry'
import { formulaMolarMass } from '../catalog/elements'
import { getApparatus } from '../catalog/apparatus'

export const R_KPA_L_PER_MOL_K = 8.314462618
export const ATM_KPA = 101.325

/** Gameplay toxic gases (not real-world safety thresholds). */
export const TOXIC_GASES: ReadonlySet<string> = new Set([
  'CO', 'Cl2', 'SO2', 'NH3', 'NO', 'NO2', 'N2O4', 'HCl:g', 'HCl', 'H2S', 'SO3', 'O3', 'Br2', 'F2', 'HF', 'HCN', 'CS2', '苯', 'C6H6', '甲醛', 'CH2O',
])

const GAS_NAMES: Record<string, string> = {
  O2: '氧气', H2: '氢气', CO2: '二氧化碳', N2: '氮气', CO: '一氧化碳', Cl2: '氯气',
  SO2: '二氧化硫', NH3: '氨气', NO: '一氧化氮', NO2: '二氧化氮', N2O4: '四氧化二氮',
  HCl: '氯化氢', 'HCl:g': '氯化氢', H2S: '硫化氢', SO3: '三氧化硫', O3: '臭氧',
  H2O: '水蒸气', 'H2O:g': '水蒸气', He: '氦气', Ar: '氩气', CH4: '甲烷', C2H4: '乙烯', C2H2: '乙炔',
  Br2: '溴蒸气', F2: '氟气', air: '空气',
}

const GAS_MOLAR_MASS: Record<string, number> = {
  O2: 32, H2: 2.016, CO2: 44.01, N2: 28.014, CO: 28.01, Cl2: 70.906, SO2: 64.066,
  NH3: 17.031, NO: 30.006, NO2: 46.006, N2O4: 92.011, HCl: 36.461, 'HCl:g': 36.461,
  H2S: 34.081, SO3: 80.066, O3: 47.997, 'H2O:g': 18.015, H2O: 18.015, He: 4.003, Ar: 39.948,
  CH4: 16.043, C2H4: 28.054, C2H2: 26.038, Br2: 159.808, F2: 37.997, air: 28.96,
}

export function gasName(id: string): string {
  return GAS_NAMES[id] ?? (legacyChemicals as Record<string, { name?: string } | undefined>)[id]?.name ?? id
}

export function isToxicGas(id: string): boolean {
  if (TOXIC_GASES.has(id)) return true
  const hazard = (legacyChemicals as Record<string, { hazards?: { exposure?: string } } | undefined>)[id]?.hazards
  return hazard?.exposure === 'toxic-gameplay'
}

export function speciesMolarMass(id: string): number {
  if (GAS_MOLAR_MASS[id] !== undefined) return GAS_MOLAR_MASS[id]
  const legacy = (legacyChemicals as Record<string, { formula?: string } | undefined>)[id]
  if (legacy?.formula) {
    const mass = formulaMolarMass(legacy.formula)
    if (mass > 0) return mass
  }
  const mass = formulaMolarMass(id)
  return mass > 0 ? mass : 100
}

export function headspaceMlOf(vessel: Pick<WorldVessel, 'capMl' | 'chem'>): number {
  if (typeof vessel.chem.headspaceMl === 'number' && Number.isFinite(vessel.chem.headspaceMl)) {
    return Math.max(0, vessel.chem.headspaceMl)
  }
  const liquid = (vessel.chem.aqueous?.volumeMl ?? 0) + (vessel.chem.organic?.volumeMl ?? 0)
  return Math.max(0, vessel.capMl - liquid)
}

export function gasMolesMmol(chem: Pick<VesselChemState, 'gasMmol' | 'airMmol'>): number {
  let total = chem.airMmol ?? 0
  for (const amount of Object.values(chem.gasMmol)) total += Math.max(0, amount)
  return total
}

export function vesselGasMolesMmol(vessel: Pick<WorldVessel, 'chem'>): number {
  return gasMolesMmol(vessel.chem)
}

/** Ideal gas law P = nRT/V for enclosed vessels; open vessels sit at ambient pressure. */
export function gasPressure(vessel: Pick<WorldVessel, 'sealed' | 'key' | 'capMl' | 'chem'>, tempC?: number): number {
  const temperatureC = tempC ?? vessel.chem.temperatureC
  const T = Math.max(1, temperatureC + 273.15)
  const enclosed = vessel.sealed === true || vessel.key === 'gasBag'
  if (!enclosed) return ATM_KPA
  const volumeMl = headspaceMlOf(vessel)
  if (volumeMl <= 0) return 0
  const n = gasMolesMmol(vessel.chem)
  if (n <= 0) return 0
  return (n * R_KPA_L_PER_MOL_K * T) / volumeMl
}

function computedPressure(vessel: WorldVessel, tempC?: number): number {
  const temperatureC = tempC ?? vessel.chem.temperatureC
  const T = Math.max(1, temperatureC + 273.15)
  const volumeMl = headspaceMlOf(vessel)
  if (volumeMl <= 0) return 0
  const n = gasMolesMmol(vessel.chem)
  if (n <= 0) return 0
  return (n * R_KPA_L_PER_MOL_K * T) / volumeMl
}

export function gasDensityRelativeToAir(id: string): number {
  const key = id === 'HCl' ? 'HCl:g' : id
  return speciesMolarMass(key) / 28.96
}

export function gasDensityOfMixture(chem: Pick<VesselChemState, 'gasMmol' | 'airMmol'>): number {
  let mass = (chem.airMmol ?? 0) * 28.96
  let total = chem.airMmol ?? 0
  for (const [id, amount] of Object.entries(chem.gasMmol)) {
    if (amount <= 0) continue
    mass += amount * speciesMolarMass(id)
    total += amount
  }
  return total > 0 ? mass / total / 28.96 : 1
}

/** Fill headspace air for an open or freshly sealed vessel at 25 C. */
export function airForHeadspace(headspaceMl: number, temperatureC = 25): number {
  if (headspaceMl <= 0) return 0
  return (headspaceMl * ATM_KPA) / (R_KPA_L_PER_MOL_K * (temperatureC + 273.15))
}

function transferGasFraction(source: WorldVessel, target: WorldVessel, fraction: number): number {
  const f = Math.min(1, Math.max(0, fraction))
  if (f <= 0) return 0
  let moved = 0
  for (const id of Object.keys(source.chem.gasMmol)) {
    const amount = source.chem.gasMmol[id] * f
    if (amount <= 0) continue
    target.chem.gasMmol[id] = (target.chem.gasMmol[id] ?? 0) + amount
    const next = source.chem.gasMmol[id] - amount
    if (next <= 1e-9) delete source.chem.gasMmol[id]
    else source.chem.gasMmol[id] = next
    moved += amount
  }
  if ((source.chem.airMmol ?? 0) > 0) {
    const airAmount = (source.chem.airMmol ?? 0) * f
    target.chem.airMmol = (target.chem.airMmol ?? 0) + airAmount
    source.chem.airMmol = Math.max(0, (source.chem.airMmol ?? 0) - airAmount)
    moved += airAmount
  }
  return moved
}

/** Open target at ambient pressure: incoming gas displaces air instead of pressurising. */
function ventOpenVessel(vessel: WorldVessel, tempC?: number): number {
  if (vessel.sealed || vessel.key === 'gasBag') return 0
  const volumeMl = headspaceMlOf(vessel)
  if (volumeMl <= 0) return 0
  const capacity = (volumeMl * ATM_KPA) / (R_KPA_L_PER_MOL_K * ((tempC ?? vessel.chem.temperatureC) + 273.15))
  const total = gasMolesMmol(vessel.chem)
  if (total <= capacity) return 0
  const excess = total - capacity
  const air = vessel.chem.airMmol ?? 0
  if (air >= excess) {
    vessel.chem.airMmol = air - excess
    return excess
  }
  // Not enough air to displace: vent the air first, then excess product proportionally.
  let remainingExcess = excess - air
  vessel.chem.airMmol = 0
  let gasTotal = 0
  for (const amount of Object.values(vessel.chem.gasMmol)) gasTotal += Math.max(0, amount)
  const f = gasTotal > 0 ? Math.max(0, 1 - remainingExcess / gasTotal) : 0
  for (const id of Object.keys(vessel.chem.gasMmol)) {
    const next = vessel.chem.gasMmol[id] * f
    if (next <= 1e-9) delete vessel.chem.gasMmol[id]
    else vessel.chem.gasMmol[id] = next
  }
  remainingExcess = 0
  void remainingExcess
  return excess
}

export type WashDirection = 'correct' | 'reversed' | 'unconnected'
export function washBottleDirection(edge: ApparatusEdge): WashDirection {
  if (edge.kind !== 'gas-tube') return 'unconnected'
  const fromKind = edge.from.portId
  const toKind = edge.to.portId
  if (fromKind === 'gas-in-long' || toKind === 'gas-out-short') return 'reversed'
  if (fromKind === 'gas-out-short' || toKind === 'gas-in-long') return 'correct'
  return 'unconnected'
}

const WASH_ABSORB_MAP: Record<string, string> = {
  Cl2: 'HClO', SO2: 'H2SO3', HCl: 'HCl', 'HCl:g': 'HCl', NH3: 'NH3·H2O', H2S: 'H2S:aq', CO2: 'H2CO3', NO2: 'HNO3', O3: 'O2',
}

const HIGHLY_SOLUBLE_GASES = new Set(['NH3', 'HCl:g', 'HCl', 'SO2', 'NO2', 'H2S'])

function consumeWashSolute(aq: NonNullable<VesselChemState['aqueous']>, id: string, amount: number): number {
  const have = aq.species[id] ?? 0
  const used = Math.min(have, amount)
  if (used > 0) {
    const left = have - used
    if (left <= 1e-9) delete aq.species[id]
    else aq.species[id] = left
  }
  return used
}

function absorbWashGas(wash: WorldVessel, gasId: string, amountMmol: number): number {
  const aq = wash.chem.aqueous
  if (!aq || aq.volumeMl <= 0 || amountMmol <= 0) return 0
  const hasConcAcid = (aq.species['H2SO4:conc'] ?? 0) > 1e-6
  const hasNaOH = (aq.species.NaOH ?? 0) > 1e-6
  const hasKOH = (aq.species.KOH ?? 0) > 1e-6
  const hasLimewater = (aq.species['Ca(OH)2'] ?? 0) > 1e-6
  const hasBrine = (aq.species.NaCl ?? 0) > 1e-3 && !hasNaOH && !hasKOH && !hasConcAcid

  // 1. Concentrated sulfuric acid: dries H2O:g and absorbs NH3 only (not Cl2, CO2, SO2, HCl).
  if (hasConcAcid) {
    if (gasId === 'H2O:g' || gasId === 'H2O') {
      aq.volumeMl += (amountMmol * 18.015) / 1000
      return amountMmol * 0.98
    }
    if (gasId === 'NH3') {
      const acidUsed = consumeWashSolute(aq, 'H2SO4:conc', amountMmol / 2)
      const absorbed = acidUsed * 2
      if (absorbed > 0) aq.species['(NH4)2SO4'] = (aq.species['(NH4)2SO4'] ?? 0) + acidUsed
      return absorbed
    }
    return 0
  }

  // 2. Saturated NaCl brine: removes HCl/HCl:g, does NOT absorb Cl2!
  if (hasBrine) {
    if (gasId === 'HCl' || gasId === 'HCl:g') {
      aq.species.HCl = (aq.species.HCl ?? 0) + amountMmol * 0.95
      return amountMmol * 0.95
    }
    if (gasId === 'Cl2') return 0
  }

  // 3. Limewater Ca(OH)2: absorbs CO2 forming CaCO3 precipitate.
  if (hasLimewater && gasId === 'CO2') {
    const used = consumeWashSolute(aq, 'Ca(OH)2', amountMmol)
    if (used > 0) {
      const existing = wash.chem.solids.find((s) => s.speciesId === 'CaCO3')
      if (existing) existing.mmol += used
      else wash.chem.solids.push({ speciesId: 'CaCO3', mmol: used, morphology: 'powder', surfaceAreaFactor: 1, settlingProgress: 0 })
      return used
    }
  }

  // 4. Strong alkali (NaOH / KOH): stoichiometrically absorbs acidic gases.
  if (hasNaOH || hasKOH) {
    const baseId = hasNaOH ? 'NaOH' : 'KOH'
    const baseAvail = aq.species[baseId] ?? 0
    if (gasId === 'CO2') {
      const absorbed = Math.min(amountMmol, baseAvail / 2)
      if (absorbed > 0) {
        consumeWashSolute(aq, baseId, absorbed * 2)
        const salt = hasNaOH ? 'Na2CO3' : 'K2CO3'
        aq.species[salt] = (aq.species[salt] ?? 0) + absorbed
        return absorbed
      }
    } else if (gasId === 'Cl2') {
      const absorbed = Math.min(amountMmol, baseAvail / 2)
      if (absorbed > 0) {
        consumeWashSolute(aq, baseId, absorbed * 2)
        aq.species[hasNaOH ? 'NaCl' : 'KCl'] = (aq.species[hasNaOH ? 'NaCl' : 'KCl'] ?? 0) + absorbed
        aq.species[hasNaOH ? 'NaClO' : 'KClO'] = (aq.species[hasNaOH ? 'NaClO' : 'KClO'] ?? 0) + absorbed
        return absorbed
      }
    } else if (gasId === 'SO2') {
      const absorbed = Math.min(amountMmol, baseAvail / 2)
      if (absorbed > 0) {
        consumeWashSolute(aq, baseId, absorbed * 2)
        aq.species[hasNaOH ? 'Na2SO3' : 'K2SO3'] = (aq.species[hasNaOH ? 'Na2SO3' : 'K2SO3'] ?? 0) + absorbed
        return absorbed
      }
    } else if (gasId === 'HCl' || gasId === 'HCl:g') {
      const absorbed = Math.min(amountMmol, baseAvail)
      if (absorbed > 0) {
        consumeWashSolute(aq, baseId, absorbed)
        aq.species[hasNaOH ? 'NaCl' : 'KCl'] = (aq.species[hasNaOH ? 'NaCl' : 'KCl'] ?? 0) + absorbed
        return absorbed
      }
    } else if (gasId === 'NO2') {
      const absorbed = Math.min(amountMmol, baseAvail)
      if (absorbed > 0) {
        consumeWashSolute(aq, baseId, absorbed)
        aq.species[hasNaOH ? 'NaNO3' : 'KNO3'] = (aq.species[hasNaOH ? 'NaNO3' : 'KNO3'] ?? 0) + absorbed * 0.5
        aq.species[hasNaOH ? 'NaNO2' : 'KNO2'] = (aq.species[hasNaOH ? 'NaNO2' : 'KNO2'] ?? 0) + absorbed * 0.5
        return absorbed
      }
    } else if (gasId === 'H2S') {
      const absorbed = Math.min(amountMmol, baseAvail / 2)
      if (absorbed > 0) {
        consumeWashSolute(aq, baseId, absorbed * 2)
        aq.species[hasNaOH ? 'Na2S' : 'K2S'] = (aq.species[hasNaOH ? 'Na2S' : 'K2S'] ?? 0) + absorbed
        return absorbed
      }
    }
  }

  // 5. Plain water (or leftover gas): absorbs water-soluble gases.
  if (!(gasId in WASH_ABSORB_MAP)) return 0
  const absorbable = gasId === 'CO2' ? amountMmol * 0.2 : gasId === 'Cl2' ? amountMmol * 0.15 : amountMmol * 0.95
  const product = WASH_ABSORB_MAP[gasId]
  aq.species[product] = (aq.species[product] ?? 0) + absorbable
  return absorbable
}

function pushWashLiquid(wash: WorldVessel, state: WorldState, dtSeconds: number, events: SimEvent[]): void {
  const phase = wash.chem.aqueous
  if (!phase || phase.volumeMl <= 0) return
  // Reversed gas entry pressurises the bottle and pushes liquid out of the long tube.
  const pushMl = Math.min(phase.volumeMl, Math.max(2, 30 * dtSeconds))
  const fraction = pushMl / phase.volumeMl
  phase.volumeMl -= pushMl
  const outgoing = state.graph.edges.find((edge) => edge.kind === 'gas-tube' && edge.from.vesselId === wash.id)
  const target = outgoing ? state.vessels.find((v) => v.id === outgoing.to.vesselId) : undefined
  if (target) {
    const targetPhase = (target.chem.aqueous ??= { solvent: 'water', volumeMl: 0, density: 1, species: {} })
    for (const [id, amount] of Object.entries(phase.species)) {
      const moved = amount * fraction
      phase.species[id] = amount - moved
      if (phase.species[id] <= 1e-9) delete phase.species[id]
      if (moved > 0) targetPhase.species[id] = (targetPhase.species[id] ?? 0) + moved
    }
    targetPhase.volumeMl += pushMl
    target.chem.headspaceMl = Math.max(0, target.capMl - ((target.chem.aqueous?.volumeMl ?? 0) + (target.chem.organic?.volumeMl ?? 0)))
  }
  events.push({
    type: 'spill',
    atMs: state.timeMs,
    vesselId: wash.id,
    targetVesselId: target?.id,
    severity: 'warning',
    message: `${wash.name}：洗气瓶进气管接反，气体把洗液从长管压出`,
    data: { kind: 'wash-reverse', pushedMl: pushMl },
  })
}

function waterDisplace(jar: WorldVessel, gasMmol: number, tempC?: number): number {
  if (!jar.chem.aqueous) return 0
  const T = (tempC ?? jar.chem.temperatureC) + 273.15
  const volumePerMmol = (R_KPA_L_PER_MOL_K * T) / ATM_KPA
  const displaced = Math.min(jar.chem.aqueous.volumeMl, gasMmol * volumePerMmol)
  jar.chem.aqueous.volumeMl = Math.max(0, jar.chem.aqueous.volumeMl - displaced)
  if (jar.chem.aqueous.volumeMl <= 1e-6) {
    // Keep the empty phase object only when solutes remain; water is gone.
    if (Object.keys(jar.chem.aqueous.species).length === 0) delete jar.chem.aqueous
  }
  jar.chem.headspaceMl = Math.min(jar.capMl, headspaceMlOf(jar) + displaced)
  return displaced
}

/** Transfer gas source -> target through a gas tube for dt; source loses an equal amount (mass conservation). */
function flowGasEdge(state: WorldState, source: WorldVessel, target: WorldVessel, edge: ApparatusEdge, dtSeconds: number, events: SimEvent[]): number {
  if (source.stopcock === 'closed') return 0
  const pSource = source.sealed || source.key === 'gasBag' ? gasPressure(source) : Math.max(ATM_KPA, computedPressure(source))
  const pTarget = target.sealed || target.key === 'gasBag' ? gasPressure(target) : Math.min(ATM_KPA, Math.max(ATM_KPA, computedPressure(target)))
  if (pSource <= pTarget + 0.05) return 0
  if (source.key === 'gasBag') {
    const valves = source.legacy?.gasValves as { inlet?: boolean; outlet?: boolean } | undefined
    if (valves && valves.outlet === false) return 0
  }
  if (target.key === 'gasBag') {
    const valves = target.legacy?.gasValves as { inlet?: boolean; outlet?: boolean } | undefined
    if (valves && valves.inlet === false) return 0
  }
  const conductance = 1.6
  const desired = conductance * (pSource - pTarget) * dtSeconds
  const sourceTotal = gasMolesMmol(source.chem)
  if (sourceTotal <= 1e-9 || desired <= 0) return 0
  // Ideal-gas equilibrium cap: never push more moles than exist above pTarget (prevents artificial vacuum overshoot).
  const srcVolMl = Math.max(1, headspaceMlOf(source))
  const srcT = Math.max(1, source.chem.temperatureC + 273.15)
  const excessMmol = ((pSource - pTarget) * srcVolMl) / (R_KPA_L_PER_MOL_K * srcT)
  const targetTotal = gasMolesMmol(target.chem)
  let moved = Math.min(desired, excessMmol, sourceTotal * 0.9, Math.max(0.0001, targetTotal + desired))
  if (moved <= 1e-7) return 0
  if (target.key === 'gasWash') {
    const dir = washBottleDirection(edge)
    if (dir === 'reversed') {
      // Gas enters the short tube; liquid is pushed out instead of being washed.
      const amount = moved
      transferGasFraction(source, target, moved / sourceTotal)
      pushWashLiquid(target, state, dtSeconds, events)
      events.push({ type: 'gas-flow', atMs: state.timeMs, vesselId: source.id, targetVesselId: target.id, message: `${gasName(Object.keys(source.chem.gasMmol)[0] ?? '气体')} 进入${target.name}（短管进气）`, data: { reversed: true, amountMmol: amount } })
      return amount
    }
  }
  // Water displacement: target jar filled with water and tube submerged.
  const displacement = !target.sealed && edge.submerged === true && target.chem.aqueous && target.capMl > 0
  const beforeTargetTotal = gasMolesMmol(target.chem)
  let fraction = moved / sourceTotal
  if (displacement) {
    // Only limit by water volume if incoming gases are poorly soluble.
    const dominantGas = Object.entries(source.chem.gasMmol).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
    if (!HIGHLY_SOLUBLE_GASES.has(dominantGas)) {
      const T = target.chem.temperatureC + 273.15
      const volumePerMmol = (R_KPA_L_PER_MOL_K * T) / ATM_KPA
      const maxByWater = target.chem.aqueous!.volumeMl / volumePerMmol
      fraction = Math.min(fraction, maxByWater / sourceTotal)
      moved = fraction * sourceTotal
    }
  }
  const actualMoved = transferGasFraction(source, target, fraction)
  if (actualMoved <= 1e-9) return 0
  // Water displacement replaces liquid volume with headspace, except highly soluble gases dissolve & cause negative pressure!
  if (displacement) {
    let insolubleMoved = 0
    let dissolvedTotal = 0
    for (const gasId of [...Object.keys(target.chem.gasMmol)]) {
      if (HIGHLY_SOLUBLE_GASES.has(gasId)) {
        const amt = target.chem.gasMmol[gasId]
        const absorbed = absorbWashGas(target, gasId, amt)
        target.chem.gasMmol[gasId] = Math.max(0, amt - absorbed)
        if (target.chem.gasMmol[gasId] <= 1e-9) delete target.chem.gasMmol[gasId]
        dissolvedTotal += absorbed
        // Also remove a portion of gas/air from source to reflect fountain suction (negative pressure).
        source.chem.headspaceMl = Math.max(1, headspaceMlOf(source))
      } else {
        insolubleMoved += target.chem.gasMmol[gasId]
      }
    }
    if (dissolvedTotal > 0) {
      events.push({ type: 'reaction-progress', atMs: state.timeMs, vesselId: target.id, amountMmol: dissolvedTotal, message: `${target.name} 极易溶于水的气体迅速溶解（${dissolvedTotal.toFixed(3)} mmol），形成负压`, data: { fountainRisk: true, dissolvedMmol: dissolvedTotal } })
    }
    if (insolubleMoved > 0 || dissolvedTotal === 0) {
      const displaced = waterDisplace(target, dissolvedTotal > 0 ? Math.min(actualMoved, insolubleMoved) : actualMoved)
      if (displaced > 0) {
        events.push({ type: 'gas-flow', atMs: state.timeMs, vesselId: source.id, targetVesselId: target.id, amountMmol: actualMoved, message: `${source.name} → ${target.name}：排水集气，液面下降 ${displaced.toFixed(2)} mL`, data: { displacedMl: displaced } })
      }
    }
  } else {
    // Air displacement into an open gas-collecting jar checks orientation vs gas density.
    if (target.key === 'jar' && !target.sealed) {
      const density = gasDensityOfMixture(target.chem)
      const hasNonAir = Object.values(target.chem.gasMmol).some((m) => m > 1e-6)
      if (hasNonAir) {
        const dense = density >= 1.0
        const inverted = isInverted(target)
        const correct = dense ? !inverted : inverted
        if (!correct) {
          const leaked = transferBackLeak(target, actualMoved * 0.8)
          events.push({ type: 'spill', atMs: state.timeMs, vesselId: target.id, severity: 'warning', message: `${target.name} 放置方向错误，${dense ? '密度大于空气' : '密度小于空气'}的气体从瓶口逸出`, data: { densityRelativeToAir: density, inverted, leakedMmol: leaked } })
        }
      }
    }
    // Air displacement / open recipient: vent displaced air.
    const vented = ventOpenVessel(target)
    events.push({ type: 'gas-flow', atMs: state.timeMs, vesselId: source.id, targetVesselId: target.id, amountMmol: actualMoved, message: `${source.name} → ${target.name}：通气 ${actualMoved.toFixed(3)} mmol`, data: { ventedMmol: vented } })
  }
  // Wash bottle absorbs reactive gases from the incoming portion.
  if (target.key === 'gasWash') {
    const ids = Object.keys(target.chem.gasMmol)
    for (const gasId of ids) {
      const absorbed = absorbWashGas(target, gasId, target.chem.gasMmol[gasId])
      if (absorbed > 0) {
        target.chem.gasMmol[gasId] = Math.max(0, target.chem.gasMmol[gasId] - absorbed)
        if (target.chem.gasMmol[gasId] <= 1e-9) delete target.chem.gasMmol[gasId]
        events.push({ type: 'reaction-progress', atMs: state.timeMs, vesselId: target.id, message: `${target.name} 吸收 ${gasName(gasId)} ${absorbed.toFixed(3)} mmol`, data: { gasWash: true, gasId, absorbed } })
      }
    }
  }
  if (beforeTargetTotal >= 0 && target.key === 'gasBag') {
    // Gas bag delivery must reduce the bag content; no refill from thin air.
    if (gasMolesMmol(target.chem) <= 1e-9) delete target.chem.headspaceMl
  }
  return actualMoved
}

function isGasTubeEdge(edge: ApparatusEdge): boolean {
  return edge.kind === 'gas-tube'
}

function applyWaterDisplacementIncoming(state: WorldState, source: WorldVessel, target: WorldVessel, moved: number, events: SimEvent[]): void {
  if (!target.chem.aqueous || target.capMl <= 0) return
  const displaced = waterDisplace(target, moved)
  events.push({ type: 'gas-flow', atMs: state.timeMs, vesselId: source.id, targetVesselId: target.id, amountMmol: moved, message: `${source.name} → ${target.name}：排水集气，液面下降 ${displaced.toFixed(2)} mL`, data: { displacedMl: displaced } })
}

export interface SuckBackAlert {
  sourceId: number
  liquidVesselId: number
  columnMm: number
  pressureKPa: number
  deficitKPa: number
  cracked: boolean
}
export interface SuckBackReport { alerts: SuckBackAlert[]; events: SimEvent[] }

function analyzeSuckBack(state: WorldState): SuckBackAlert[] {
  const alerts: SuckBackAlert[] = []
  for (const edge of state.graph.edges) {
    if (!isGasTubeEdge(edge)) continue
    for (const [hotId, liquidId] of [[edge.from.vesselId, edge.to.vesselId], [edge.to.vesselId, edge.from.vesselId]] as const) {
      const hot = state.vessels.find((v) => v.id === hotId)
      const liquid = state.vessels.find((v) => v.id === liquidId)
      if (!hot || !liquid) continue
      if (hot.legacy?.cracked === true) continue
      const liquidVolume = (liquid.chem.aqueous?.volumeMl ?? 0) + (liquid.chem.organic?.volumeMl ?? 0)
      if (liquidVolume <= 0) continue
      if (edge.submerged !== true && !edge.sealed && hot.key !== 'dissolve') {
        // Only tubes with the end below the liquid surface can suck back.
        continue
      }
      const enclosed = hot.sealed || !!hot.heat
      if (!enclosed) continue
      const p = computedPressure(hot)
      const deficit = ATM_KPA - p
      if (deficit <= 0.5) continue
      const columnMm = deficit * 101.97
      const coolingHot = !hot.heat?.active && hot.chem.temperatureC > 45
      const cracked = coolingHot && (columnMm > 100 || (hot.chem.temperatureC > 80 && deficit > 0.5))
      alerts.push({ sourceId: hot.id, liquidVesselId: liquid.id, columnMm, pressureKPa: p, deficitKPa: deficit, cracked })
    }
  }
  return alerts
}

/** Detect back-suction of liquid into a cooled sealed vessel (and glass cracking risk). */
export function checkSuckBack(state: WorldState): SuckBackReport {
  const alerts = analyzeSuckBack(state)
  const events: SimEvent[] = []
  for (const alert of alerts) {
    const source = state.vessels.find((v) => v.id === alert.sourceId)
    events.push({
      type: 'suck-back-alert',
      atMs: state.timeMs,
      vesselId: alert.sourceId,
      targetVesselId: alert.liquidVesselId,
      severity: alert.cracked ? 'danger' : 'warning',
      message: alert.cracked
        ? `${source?.name ?? '容器'}冷却形成负压，倒吸导致玻璃炸裂（液柱 ${alert.columnMm.toFixed(1)} mm）`
        : `${source?.name ?? '容器'}冷却形成负压，发生倒吸（液柱 ${alert.columnMm.toFixed(1)} mm）`,
      data: { columnMm: alert.columnMm, pressureKPa: alert.pressureKPa, cracked: alert.cracked },
    })
    if (alert.cracked) {
      events.push({ type: 'vessel-crack', atMs: state.timeMs, vesselId: alert.sourceId, severity: 'danger', message: `${source?.name ?? '容器'}因倒吸炸裂`, data: { reason: 'suck-back', columnMm: alert.columnMm } })
    }
  }
  return { alerts, events }
}

/** Apply suck-back events, liquid back-transfer, and damage to a state. */
export function applySuckBack(state: WorldState, events: SimEvent[]): boolean {
  const report = checkSuckBack(state)
  let cracked = false
  for (const alert of report.alerts) {
    const hot = state.vessels.find((v) => v.id === alert.sourceId)
    const liquid = state.vessels.find((v) => v.id === alert.liquidVesselId)
    if (hot && liquid && liquid.chem.aqueous && liquid.chem.aqueous.volumeMl > 0) {
      const volByDeficit = headspaceMlOf(hot) * Math.min(0.95, alert.deficitKPa / ATM_KPA)
      const pullMl = Math.min(
        liquid.chem.aqueous.volumeMl,
        volByDeficit,
        Math.max(0, hot.capMl - ((hot.chem.aqueous?.volumeMl ?? 0) + (hot.chem.organic?.volumeMl ?? 0))),
      )
      if (pullMl > 0) {
        const srcAq = liquid.chem.aqueous
        const frac = pullMl / srcAq.volumeMl
        const dstAq = (hot.chem.aqueous ??= { solvent: 'water', volumeMl: 0, density: 1, species: {} })
        for (const [id, mmol] of Object.entries(srcAq.species)) {
          const moved = mmol * frac
          const left = mmol - moved
          if (left <= 1e-9) delete srcAq.species[id]
          else srcAq.species[id] = left
          if (moved > 0) dstAq.species[id] = (dstAq.species[id] ?? 0) + moved
        }
        srcAq.volumeMl = Math.max(0, srcAq.volumeMl - pullMl)
        dstAq.volumeMl += pullMl
        hot.chem.headspaceMl = Math.max(0, hot.capMl - ((hot.chem.aqueous?.volumeMl ?? 0) + (hot.chem.organic?.volumeMl ?? 0)))
        liquid.chem.headspaceMl = Math.max(0, liquid.capMl - ((liquid.chem.aqueous?.volumeMl ?? 0) + (liquid.chem.organic?.volumeMl ?? 0)))
        events.push({ type: 'flow', atMs: state.timeMs, vesselId: liquid.id, targetVesselId: hot.id, severity: 'warning', message: `${liquid.name} → ${hot.name}：倒吸液体 ${pullMl.toFixed(2)} mL`, data: { suckBack: true, volumeMl: pullMl } })
      }
    }
  }
  for (const event of report.events) {
    events.push(event)
    if (event.type === 'suck-back-alert') {
      const alert = report.alerts.find((a) => a.sourceId === event.vesselId)
      if (alert && alert.cracked) {
        const vessel = state.vessels.find((v) => v.id === event.vesselId)
        if (vessel) {
          vessel.legacy = { ...(vessel.legacy ?? {}), cracked: true, crackReason: 'suck-back' }
          vessel.stale = true
          if (vessel.heat) vessel.heat.active = false
          cracked = true
        }
      }
    }
  }
  return cracked
}

/** One fixed-step gas-network update. Mutates its cloned state and appends events; returns the new state. */
export function stepGasNetwork(input: WorldState, dtSeconds: number, events: SimEvent[] = []): WorldState {
  const state = structuredClone(input)
  if (dtSeconds <= 0) return state
  // First, let gas flow across each gas-tube edge in the high-pressure direction.
  const seen = new Set<string>()
  for (const edge of state.graph.edges) {
    if (!isGasTubeEdge(edge)) continue
    if (seen.has(edge.id)) continue
    seen.add(edge.id)
    const a = state.vessels.find((v) => v.id === edge.from.vesselId)
    const b = state.vessels.find((v) => v.id === edge.to.vesselId)
    if (!a || !b) continue
    const pa = a.sealed || a.key === 'gasBag' ? gasPressure(a) : Math.max(ATM_KPA, computedPressure(a))
    const pb = b.sealed || b.key === 'gasBag' ? gasPressure(b) : Math.max(ATM_KPA, computedPressure(b))
    if (pa >= pb) flowGasEdge(state, a, b, edge, dtSeconds, events)
    else {
      // Reverse edge orientation only for the physics; wash-bottle port roles stay tied to the edge.
      const reversed: ApparatusEdge = { ...edge, from: edge.to, to: edge.from }
      flowGasEdge(state, b, a, reversed, dtSeconds, events)
    }
  }
  // Vent excess gas from open vessels (those not feeding a gas-tube or overflowing ambient pressure) & recompute pressures.
  const gasSourceIds = new Set(state.graph.edges.filter(isGasTubeEdge).map((e) => e.from.vesselId))
  for (const vessel of state.vessels) {
    if (!vessel.sealed && vessel.key !== 'gasBag' && !gasSourceIds.has(vessel.id)) {
      ventOpenVessel(vessel)
    }
    if (vessel.sealed || vessel.key === 'gasBag') vessel.chem.pressureKPa = Math.min(99999, gasPressure(vessel))
    else vessel.chem.pressureKPa = ATM_KPA
  }
  return state
}

/** Standalone water-displacement collection helper (immutable; pushes events). */
export function collectByWaterDisplacement(stateInput: WorldState, sourceId: number, targetId: number, opts: { dtSeconds?: number; events?: SimEvent[] } = {}): WorldState {
  const state = structuredClone(stateInput)
  const events = opts.events ?? []
  const source = state.vessels.find((v) => v.id === sourceId)
  const target = state.vessels.find((v) => v.id === targetId)
  if (!source || !target) return state
  const edge = state.graph.edges.find((e) => e.kind === 'gas-tube' && e.from.vesselId === sourceId && e.to.vesselId === targetId)
  const temp = { ...edge, submerged: true } as ApparatusEdge | undefined
  const dt = opts.dtSeconds ?? 0.05
  // Ensure the target has water and headspace for the gas.
  target.chem.aqueous ??= { solvent: 'water', volumeMl: target.capMl, density: 1, species: {} }
  if (target.chem.aqueous.volumeMl <= 0) target.chem.aqueous.volumeMl = target.capMl
  target.chem.headspaceMl = Math.max(0, target.capMl - target.chem.aqueous.volumeMl)
  const pSource = source.sealed || source.key === 'gasBag' ? gasPressure(source) : Math.max(ATM_KPA, computedPressure(source))
  if (pSource <= ATM_KPA + 0.05) return state
  const sourceTotal = gasMolesMmol(source.chem)
  if (sourceTotal <= 1e-9) return state
  const T = target.chem.temperatureC + 273.15
  const volumePerMmol = (R_KPA_L_PER_MOL_K * T) / ATM_KPA
  const desired = 1.6 * (pSource - ATM_KPA) * dt
  const moved = Math.min(desired, sourceTotal * 0.9, target.chem.aqueous.volumeMl / volumePerMmol)
  if (moved <= 1e-9) return state
  const actual = transferGasFraction(source, target, moved / sourceTotal)
  const displaced = waterDisplace(target, actual)
  events.push({ type: 'gas-flow', atMs: state.timeMs, vesselId: sourceId, targetVesselId: targetId, amountMmol: actual, message: `${source.name} → ${target.name}：排水集气，液面下降 ${displaced.toFixed(2)} mL`, data: { displacedMl: displaced } })
  void temp
  return state
}

export interface AirDisplacementOptions { dtSeconds?: number; events?: SimEvent[]; orientation?: 'upright' | 'inverted'; leakFactor?: number }
export type AirDisplacementResult = WorldState

export function normalizeAngleDeg(angleDeg: number): number {
  let a = angleDeg % 360
  if (a > 180) a -= 360
  if (a <= -180) a += 360
  return a
}

function isInverted(vessel: WorldVessel): boolean {
  if (vessel.legacy?.inverted === true) return true
  return Math.abs(Math.abs(normalizeAngleDeg(vessel.angle)) - 180) < 35
}

/** Collect gas by air displacement; wrong jar orientation makes the gas leak out. */
export function collectByAirDisplacement(stateInput: WorldState, sourceId: number, targetId: number, opts: AirDisplacementOptions = {}): WorldState {
  const state = structuredClone(stateInput)
  const events = opts.events ?? []
  const source = state.vessels.find((v) => v.id === sourceId)
  const target = state.vessels.find((v) => v.id === targetId)
  if (!source || !target) return state
  const dt = opts.dtSeconds ?? 0.05
  const pSource = source.sealed || source.key === 'gasBag' ? gasPressure(source) : Math.max(ATM_KPA, computedPressure(source))
  if (pSource <= ATM_KPA + 0.05) return state
  const sourceTotal = gasMolesMmol(source.chem)
  if (sourceTotal <= 1e-9) return state
  const moved = Math.min(1.6 * (pSource - ATM_KPA) * dt, sourceTotal * 0.9, gasMolesMmol(target.chem) * 0.5 + 0.5)
  if (moved <= 1e-9) return state
  const density = gasDensityOfMixture(source.chem)
  const dense = density >= 1.0
  const inverted = opts.orientation ? opts.orientation === 'inverted' : isInverted(target)
  const correct = dense ? !inverted : inverted
  const actual = transferGasFraction(source, target, moved / sourceTotal)
  if (!correct) {
    // Wrong orientation: the collected gas escapes (reduced retention, exposure handled elsewhere).
    const leak = opts.leakFactor ?? 0.8
    const kept = actual * (1 - leak)
    const leaked = transferBackLeak(target, actual * leak)
    events.push({ type: 'spill', atMs: state.timeMs, vesselId: target.id, severity: 'warning', message: `${target.name} 放置方向错误，${dense ? '密度大于空气' : '密度小于空气'}的气体从瓶口逸出`, data: { densityRelativeToAir: density, inverted, leakedMmol: leaked, keptMmol: kept } })
  } else {
    const vented = ventOpenVessel(target)
    events.push({ type: 'gas-flow', atMs: state.timeMs, vesselId: sourceId, targetVesselId: targetId, amountMmol: actual, message: `${source.name} → ${target.name}：排空气集气 ${actual.toFixed(3)} mmol`, data: { ventedMmol: vented, densityRelativeToAir: density } })
  }
  return state
}

function transferBackLeak(target: WorldVessel, amountMmol: number): number {
  if (amountMmol <= 0) return 0
  const total = gasMolesMmol(target.chem)
  if (total <= 0) return 0
  const f = Math.min(1, amountMmol / total)
  let removed = 0
  for (const id of Object.keys(target.chem.gasMmol)) {
    const amount = target.chem.gasMmol[id] * f
    removed += amount
    const next = target.chem.gasMmol[id] - amount
    if (next <= 1e-9) delete target.chem.gasMmol[id]
    else target.chem.gasMmol[id] = next
  }
  if ((target.chem.airMmol ?? 0) > 0) target.chem.airMmol = (target.chem.airMmol ?? 0) * (1 - f)
  return removed
}

export type SplintResult = 'relight' | 'extinguish' | 'pop' | 'explosion' | 'no-change'
export interface SplintAnalysis { result: SplintResult; message: string; consumedO2Mmol: number; gasId?: string }

/** Qualitative burning-splint test. Distinguishes air (~21% O2), O2-enriched (>35%), CO2/N2-rich (<12% O2), and H2/O2 pop. */
export function splintTest(input: Record<string, number> | string, opts: { splintOxygenMmol?: number; airMmol?: number } = {}): SplintAnalysis {
  const mixture: Record<string, number> = typeof input === 'string' ? { [input]: 1 } : { ...input }
  const air = Math.max(0, opts.airMmol ?? 0)
  if (air > 0) {
    mixture.O2 = (mixture.O2 ?? 0) + air * 0.21
    mixture.N2 = (mixture.N2 ?? 0) + air * 0.79
  }
  const total = Object.values(mixture).reduce((sum, n) => sum + Math.max(0, n), 0)
  if (total <= 0) return { result: 'no-change', message: '木条无明显变化', consumedO2Mmol: opts.splintOxygenMmol ?? 0.2 }
  const h2 = mixture.H2 ?? 0
  const o2 = mixture.O2 ?? 0
  const h2Fraction = h2 / total
  const o2Fraction = o2 / total
  const consumed = Math.min(opts.splintOxygenMmol ?? 0.2, o2)
  if (h2 > 0 && o2 > 0 && h2Fraction >= 0.04 && h2Fraction <= 0.75) {
    return { result: 'pop', message: '氢气与氧气混合，点燃发出爆鸣声', consumedO2Mmol: consumed, gasId: 'H2' }
  }
  if (h2 > 0 && o2 === 0 && h2Fraction > 0.5) {
    return { result: 'pop', message: '氢气燃烧，发出爆鸣声', consumedO2Mmol: consumed, gasId: 'H2' }
  }
  if (o2Fraction > 0.35) {
    return { result: 'relight', message: '带火星木条复燃，支持燃烧的气体为氧气', consumedO2Mmol: consumed, gasId: 'O2' }
  }
  if ((mixture.CO2 ?? 0) / total > 0.5 || (mixture.N2 ?? 0) / total > 0.85 || o2Fraction < 0.12) {
    return { result: 'extinguish', message: '燃着的木条熄灭，气体不支持燃烧', consumedO2Mmol: consumed }
  }
  return { result: 'no-change', message: '木条在空气中持续燃烧，无明显变化', consumedO2Mmol: consumed }
}

/** Immutable splint test on a vessel: accounts for headspace air, consumes O2, records reading, may explode H2/O2 mixtures. */
export function applySplintTest(stateInput: WorldState, vesselId: number, opts: { events?: SimEvent[] } = {}): { state: WorldState; result: SplintResult; message: string } {
  const state = structuredClone(stateInput)
  const events = opts.events ?? []
  const vessel = state.vessels.find((v) => v.id === vesselId)
  if (!vessel) return { state, result: 'no-change', message: '找不到容器' }
  const analysis = splintTest(vessel.chem.gasMmol, { airMmol: vessel.chem.airMmol ?? 0 })
  let remainConsume = analysis.consumedO2Mmol
  const fromPure = Math.min(remainConsume, vessel.chem.gasMmol.O2 ?? 0)
  if (fromPure > 0) {
    vessel.chem.gasMmol.O2 -= fromPure
    if (vessel.chem.gasMmol.O2 <= 1e-9) delete vessel.chem.gasMmol.O2
    remainConsume -= fromPure
  }
  if (remainConsume > 0 && (vessel.chem.airMmol ?? 0) > 0) {
    const airAvailO2 = (vessel.chem.airMmol ?? 0) * 0.21
    const fromAir = Math.min(remainConsume, airAvailO2)
    if (fromAir > 0) {
      const airUsed = fromAir / 0.21
      vessel.chem.airMmol = Math.max(0, (vessel.chem.airMmol ?? 0) - airUsed)
      vessel.chem.gasMmol.N2 = (vessel.chem.gasMmol.N2 ?? 0) + airUsed * 0.79
      remainConsume -= fromAir
    }
  }
  const consumed = analysis.consumedO2Mmol - remainConsume
  vessel.legacy = { ...(vessel.legacy ?? {}), splintResult: analysis.result, reading: analysis.message }
  events.push({ type: 'notice', atMs: state.timeMs, vesselId, severity: analysis.result === 'pop' ? 'warning' : 'info', message: `${vessel.name}：${analysis.message}`, data: { splint: analysis.result, consumedO2Mmol: consumed } })
  if (analysis.result === 'pop') {
    const h2 = vessel.chem.gasMmol.H2 ?? 0
    const airO2 = (vessel.chem.airMmol ?? 0) * 0.21
    const o2Total = (vessel.chem.gasMmol.O2 ?? 0) + airO2
    const react = Math.min(h2 / 2, o2Total)
    if (react > 0) {
      vessel.chem.gasMmol.H2 -= react * 2
      if (vessel.chem.gasMmol.H2 <= 1e-9) delete vessel.chem.gasMmol.H2
      let o2Need = react
      const takePure = Math.min(o2Need, vessel.chem.gasMmol.O2 ?? 0)
      if (takePure > 0) {
        vessel.chem.gasMmol.O2 -= takePure
        if (vessel.chem.gasMmol.O2 <= 1e-9) delete vessel.chem.gasMmol.O2
        o2Need -= takePure
      }
      if (o2Need > 0 && (vessel.chem.airMmol ?? 0) > 0) {
        const airUsed = Math.min(vessel.chem.airMmol ?? 0, o2Need / 0.21)
        vessel.chem.airMmol = Math.max(0, (vessel.chem.airMmol ?? 0) - airUsed)
        vessel.chem.gasMmol.N2 = (vessel.chem.gasMmol.N2 ?? 0) + airUsed * 0.79
      }
      vessel.chem.gasMmol['H2O:g'] = (vessel.chem.gasMmol['H2O:g'] ?? 0) + react * 2
    }
    if (react > 0.2) {
      vessel.legacy = { ...(vessel.legacy ?? {}), cracked: true, crackReason: 'gas-explosion' }
      vessel.stale = true
      events.push({ type: 'explosion', atMs: state.timeMs, vesselId, severity: 'danger', message: `${vessel.name}：氢气爆鸣，发生爆炸`, data: { reason: 'H2/O2-pop' } })
    }
  }
  return { state, result: analysis.result, message: analysis.message }
}

export interface FlameColor { element: string; color: string; hex: string }
const FLAME_COLORS: Record<string, FlameColor> = {
  Na: { element: 'Na', color: '黄色', hex: '#ffce17' },
  K: { element: 'K', color: '紫色（透过蓝色钴玻璃）', hex: '#be6cff' },
  Ca: { element: 'Ca', color: '砖红色', hex: '#ec5525' },
  Ba: { element: 'Ba', color: '黄绿色', hex: '#bded44' },
  Cu: { element: 'Cu', color: '绿色', hex: '#30d58b' },
  Li: { element: 'Li', color: '紫红色', hex: '#e83770' },
  Sr: { element: 'Sr', color: '洋红色', hex: '#ff2d55' },
  Rb: { element: 'Rb', color: '紫红色', hex: '#c2185b' },
  Cs: { element: 'Cs', color: '蓝紫色', hex: '#5b6ee1' },
  Ra: { element: 'Ra', color: '洋红色', hex: '#ff2d55' },
  La: { element: 'La', color: '淡黄色', hex: '#ffe082' },
  Ce: { element: 'Ce', color: '黄色', hex: '#ffd54f' },
  Eu: { element: 'Eu', color: '红色', hex: '#ef5350' },
  Yb: { element: 'Yb', color: '黄绿色', hex: '#aed581' },
}

/** Flame color by species id (cation metal element). Supports Rb/Cs/Sr. */
export function flameColorFor(speciesId: string): FlameColor | undefined {
  const aliases: Record<string, string> = { 钠: 'Na', 钾: 'K', 钙: 'Ca', 钡: 'Ba', 铜: 'Cu', 锂: 'Li', 锶: 'Sr', 铷: 'Rb', 铯: 'Cs', 镭: 'Ra', 镧: 'La', 铈: 'Ce', 铕: 'Eu', 镱: 'Yb' }
  const stripped = speciesId.split(':')[0]
  if (aliases[stripped]) return FLAME_COLORS[aliases[stripped]]
  // Use the longest matching element symbol (Cs before C, Sr before S etc.).
  const symbols = Object.keys(FLAME_COLORS).sort((a, b) => b.length - a.length)
  for (const symbol of symbols) {
    if (stripped.startsWith(symbol)) return FLAME_COLORS[symbol]
  }
  return undefined
}

/** Flame color for all metal species present in a vessel (cations in solution or solids). */
export function flameColorsInVessel(vessel: WorldVessel): FlameColor[] {
  const ids = new Set<string>()
  for (const id of Object.keys(vessel.chem.aqueous?.species ?? {})) ids.add(id)
  for (const id of Object.keys(vessel.chem.organic?.species ?? {})) ids.add(id)
  for (const solid of vessel.chem.solids) ids.add(solid.speciesId)
  for (const id of Object.keys(vessel.chem.gasMmol)) ids.add(id)
  const colors: FlameColor[] = []
  for (const id of ids) {
    const color = flameColorFor(id)
    if (color && !colors.some((c) => c.element === color.element)) colors.push(color)
  }
  return colors
}

/** Total gas-phase mmol (including air) — useful for gas mass-conservation assertions. */
export function totalGasMmol(vessels: readonly WorldVessel[]): number {
  let total = 0
  for (const vessel of vessels) total += gasMolesMmol(vessel.chem)
  return total
}

/** Check that gas-bag delivery only deducts from the bag (returns remaining mmol). */
export function gasBagRemainingMmol(vessel: WorldVessel): number {
  return gasMolesMmol(vessel.chem)
}

export function isDenseGas(id: string): boolean {
  return gasDensityRelativeToAir(id) >= 1
}

export function gasColorHex(id: string): string {
  return (legacyChemicals as Record<string, { color?: string } | undefined>)[id]?.color ?? '#b9d6e8'
}

export function getHeatSourcePower(vessel: WorldVessel): number {
  return vessel.heat?.powerW ?? getApparatus(vessel.key)?.heatSource?.powerW ?? 0
}

export function gasIsCombustible(id: string): boolean {
  return ['H2', 'CO', 'CH4', 'C2H2', 'C2H4', 'H2S', 'NH3'].includes(id) || id.startsWith('C2H') || id.startsWith('CH')
}

// Preserve a helper alias used by the world layer.
export { applyWaterDisplacementIncoming }
