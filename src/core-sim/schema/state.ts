import { z } from 'zod'

const phase = z.enum(['aq', 'l', 'org', 's', 'g'])
const morphology = z.enum(['powder', 'crystal', 'floc', 'granule', 'strip', 'foil', 'block', 'coating'])
const portKind = z.enum([
  'opening', 'stopper-hole', 'sidearm', 'gas-in-long', 'gas-out-short',
  'coolant-in', 'coolant-out', 'clamp-socket', 'base-support', 'probe-slot',
])

export const speciesSpecSchema = z.object({
  id: z.string().min(1),
  formula: z.string().min(1),
  name: z.string().min(1),
  pinyin: z.string().default(''),
  pinyinInitials: z.string().optional(),
  aliases: z.array(z.string()).optional(),
  molarMass: z.number().positive(),
  phase,
  group: z.string().optional(),
  density: z.number().positive().optional(),
  boilingPoint: z.number().optional(),
  meltingPoint: z.number().optional(),
  vaporPressure25: z.number().nonnegative().optional(),
  waterMiscible: z.boolean().optional(),
  colorHex: z.string().optional(),
  molarAbsorptivity: z.number().nonnegative().optional(),
  solidMorphology: morphology.optional(),
  ions: z.record(z.string(), z.number()).optional(),
  pKa: z.array(z.number()).optional(),
  pKb: z.array(z.number()).optional(),
  lightSensitive: z.boolean().optional(),
  hazardTags: z.array(z.enum(['toxic-gas', 'corrosive', 'flammable', 'explosive', 'oxidizer'])).optional(),
  defaultConcentrationM: z.number().positive().optional(),
  solubility25M: z.number().nonnegative().optional(),
  dissolutionHeatKJPerMol: z.number().optional(),
  partitionKD: z.number().nonnegative().optional(),
  stages: z.array(z.enum(['初中', '高中必修', '高中选修'])).optional(),
  functionalGroups: z.array(z.string()).optional(),
  elementFormula: z.string().optional(),
  charge: z.number().int().optional(),
})

export const liquidPhaseSchema = z.object({
  solvent: z.enum(['water', 'organic']),
  volumeMl: z.number().nonnegative(),
  density: z.number().positive(),
  species: z.record(z.string(), z.number().nonnegative()),
})

export const solidEntrySchema = z.object({
  speciesId: z.string().min(1),
  mmol: z.number().nonnegative(),
  morphology,
  surfaceAreaFactor: z.number().positive(),
  settlingProgress: z.number().min(0).max(1),
  coatingOn: z.string().optional(),
})

export const vesselChemSchema = z.object({
  temperatureC: z.number().min(-273.15),
  pressureKPa: z.number().nonnegative(),
  aqueous: liquidPhaseSchema.optional(),
  organic: liquidPhaseSchema.optional(),
  solids: z.array(solidEntrySchema),
  gasMmol: z.record(z.string(), z.number().nonnegative()),
  indicators: z.record(z.string(), z.number().nonnegative()),
  airMmol: z.number().nonnegative().optional(),
  headspaceMl: z.number().nonnegative().optional(),
  dryResidue: z.array(solidEntrySchema).optional(),
})

export const portSchema = z.object({
  id: z.string(),
  kind: portKind,
  localPos: z.tuple([z.number(), z.number(), z.number()]),
  normal: z.tuple([z.number(), z.number(), z.number()]),
  sealedBy: z.string().optional(),
  connectedEdgeIds: z.array(z.string()).default([]),
})

export const edgeSchema = z.object({
  id: z.string(),
  kind: z.enum(['gas-tube', 'liquid-drop', 'coolant-hose', 'mount', 'wire']),
  from: z.object({ vesselId: z.number().int(), portId: z.string() }),
  to: z.object({ vesselId: z.number().int(), portId: z.string() }),
  sealed: z.boolean(),
  submerged: z.boolean().optional(),
})

export const apparatusGraphSchema = z.object({
  ports: z.record(z.string(), z.array(portSchema)),
  edges: z.array(edgeSchema),
})

export const complianceRecordSchema = z.object({
  id: z.string(),
  atMs: z.number(),
  severity: z.enum(['info', 'warning', 'danger']),
  code: z.string(),
  title: z.string(),
  detail: z.string(),
  vesselId: z.number().int().optional(),
  penalty: z.number(),
})

export const sensorSampleSchema = z.object({
  t: z.number(),
  temperatureC: z.number().optional(),
  ph: z.number().optional(),
  pressureKPa: z.number().optional(),
  conductivity: z.number().optional(),
  voltage: z.number().optional(),
  current: z.number().optional(),
})

export const worldVesselSchema = z.object({
  id: z.number().int().positive(),
  key: z.string(),
  name: z.string(),
  x: z.number(),
  y: z.number(),
  angle: z.number(),
  capMl: z.number().nonnegative(),
  sealed: z.boolean(),
  chem: vesselChemSchema,
  heat: z.object({
    active: z.boolean(),
    sourceKey: z.string().optional(),
    sourceId: z.number().int().optional(),
    powerW: z.number().optional(),
    targetC: z.number().optional(),
    hasMesh: z.boolean().optional(),
    elapsedS: z.number().optional(),
  }).optional(),
  stopcock: z.enum(['closed', 'half-drop', 'slow', 'fast', 'stream']).optional(),
  stock: z.string().optional(),
  stale: z.boolean().optional(),
  labels: z.object({ top: z.string().optional(), bottom: z.string().optional() }).optional(),
  showEquation: z.boolean().optional(),
  showParameters: z.boolean().optional(),
  on: z.boolean().optional(),
  elapsedMs: z.number().nonnegative().optional(),
  probe: z.object({
    kind: z.enum(['temperature', 'ph', 'pressure', 'conductivity', 'voltage']),
    active: z.boolean(),
  }).optional(),
  holder: z.number().int().optional(),
  legacy: z.record(z.string(), z.unknown()).optional(),
})

export const exposureSchema = z.object({
  concentrationPpm: z.number().nonnegative(),
  toxicMmol: z.number().nonnegative(),
  fumeHood: z.boolean(),
  shieldedVessels: z.array(z.number().int()),
})

export const worldStateSchema = z.object({
  schemaVersion: z.literal(2),
  name: z.string().max(120),
  timeMs: z.number().nonnegative(),
  timeScale: z.number().min(0).max(64),
  sequence: z.number().int().nonnegative(),
  vessels: z.array(worldVesselSchema).max(200),
  graph: apparatusGraphSchema,
  selectedId: z.number().int().nonnegative(),
  fumeHood: z.boolean(),
  exposure: exposureSchema,
  compliance: z.array(complianceRecordSchema).max(1000),
  sensors: z.object({
    running: z.boolean(),
    channels: z.array(z.string()),
    samples: z.record(z.string(), z.array(sensorSampleSchema).max(20000)),
    capacity: z.number().int().positive(),
  }),
  taskId: z.string().optional(),
  lesson: z.string().optional(),
  notes: z.string().max(20000).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

export const apparatusPackSchema = z.object({
  packVersion: z.literal(1),
  packId: z.string().min(1),
  name: z.string().min(1),
  species: z.array(speciesSpecSchema).default([]),
  rules: z.array(z.object({
    id: z.string().min(1),
    category: z.enum(['redox', 'decomposition', 'combustion', 'electrolysis', 'organic', 'complex', 'precipitation', 'neutralization']),
    lhs: z.record(z.string(), z.number().positive()),
    rhs: z.record(z.string(), z.number().positive()),
    catalyst: z.array(z.string()).optional(),
    minTempC: z.number().optional(),
    maxTempC: z.number().optional(),
    requiresIgnition: z.boolean().optional(),
    requiresLight: z.boolean().optional(),
    requiresElectrolysis: z.boolean().optional(),
    minAcidConcM: z.number().optional(),
    baseRate: z.number().nonnegative(),
    activationFactor: z.number().nonnegative(),
    deltaH_kJPerMol: z.number(),
    reversible: z.object({ logK25: z.number(), deltaH_kJ: z.number() }).optional(),
    observationHints: z.object({
      coating: z.boolean().optional(),
      flameColor: z.string().optional(),
      explosionRisk: z.enum(['gas-flash', 'surface-burst', 'thermal-runaway']).optional(),
    }).optional(),
    medium: phase.or(z.literal('any')).optional(),
    equation: z.string().optional(),
  })).default([]),
})
