export type SolubilityRule = { liquid: string; curve?: readonly number[]; dissolutionHeat?: number }
// Qualitative classroom data: mmol solute per mL water at 0..100 °C (20 °C steps).
export const solubilityRules: Record<string, SolubilityRule> = {
  'NH4NO3:s': { liquid: 'NH4NO3', curve: [14.8, 23.8, 37, 52, 72, 92], dissolutionHeat: -6.1 },
  'Na2S:s': { liquid: 'Na2S' },
  'Na2SO3:s': { liquid: 'Na2SO3' },
  'MgCl2:s': { liquid: 'MgCl2' },
  'Na2SiO3:s': { liquid: 'Na2SiO3' },
  'NaCl:s': { liquid: 'NaCl', curve: [6.1, 6.15, 6.27, 6.39, 6.57, 6.81], dissolutionHeat: -0.9 },
  'NaOH:s': { liquid: 'NaOH', dissolutionHeat: 10.6 },
  'NaHCO3:s': { liquid: 'NaHCO3' },
  'Na2CO3:s': { liquid: 'Na2CO3' },
  'KMnO4:s': { liquid: 'KMnO4' },
  'NH4Cl:s': { liquid: 'NH4Cl', curve: [5.5, 6.9, 8.56, 10.33, 12.27, 14.47], dissolutionHeat: -3.5 },
  'NH4HCO3:s': { liquid: 'NH4HCO3' },
  'KCl:s': { liquid: 'KCl', curve: [3.7, 4.56, 5.37, 6.13, 6.87, 7.59] },
  'CuSO4·5H2O': { liquid: 'CuSO4', curve: [0.9, 1.3, 1.78, 2.5, 3.45, 4.7] },
  'KNO3:s': { liquid: 'KNO3', curve: [1.32, 3.13, 6.32, 10.88, 16.72, 24.32], dissolutionHeat: -8.3 },
  'AgNO3:s': { liquid: 'AgNO3' },
  'KClO3:s': { liquid: 'KClO3' },
  'Ca(OH)2:s': { liquid: 'Ca(OH)2', curve: [0.025, 0.022, 0.019, 0.016, 0.013, 0.01] },
  'NaNO3:s': { liquid: 'NaNO3' },
  'Na2SO4:s': { liquid: 'Na2SO4' },
  '(NH4)2CO3:s': { liquid: '(NH4)2CO3' },
}
const solutionRules = new Map(
  Object.entries(solubilityRules).map(([crystal, rule]) => [rule.liquid, { crystal, rule }]),
)
export const crystalFor = (liquid: string) => solutionRules.get(liquid)?.crystal

export function solubility(k: string, temp: number) {
  const values = solutionRules.get(k)?.rule.curve
  if (!values) return 6
  const at = Math.max(0, Math.min(100, temp)) / 20,
    lo = Math.min(4, Math.floor(at))
  return values[lo] + (values[lo + 1] - values[lo]) * (at - lo)
}
