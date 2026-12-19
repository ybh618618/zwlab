export type Phase = 'aq' | 'l' | 'org' | 's' | 'g'

export type SolidMorphology =
  | 'powder'
  | 'crystal'
  | 'floc'
  | 'granule'
  | 'strip'
  | 'foil'
  | 'block'
  | 'coating'

export type HazardTag =
  | 'toxic-gas'
  | 'corrosive'
  | 'flammable'
  | 'explosive'
  | 'oxidizer'

export interface SpeciesSpec {
  id: string
  formula: string
  name: string
  pinyin: string
  pinyinInitials?: string
  aliases?: string[]
  molarMass: number
  phase: Phase
  group?: string
  density?: number
  boilingPoint?: number
  meltingPoint?: number
  vaporPressure25?: number
  waterMiscible?: boolean
  colorHex?: string
  molarAbsorptivity?: number
  solidMorphology?: SolidMorphology
  ions?: Record<string, number>
  pKa?: number[]
  pKb?: number[]
  lightSensitive?: boolean
  hazardTags?: HazardTag[]
  /** Default stock molarity for solutions. */
  defaultConcentrationM?: number
  /** Saturation concentration at 25 C in mol/L. */
  solubility25M?: number
  /** Standard molar enthalpy of solution (kJ/mol), positive = endothermic. */
  dissolutionHeatKJPerMol?: number
  /** Partition coefficient c(organic)/c(aqueous). */
  partitionKD?: number
  /** Curriculum stage tags used by the 4D search. */
  stages?: ('初中' | '高中必修' | '高中选修')[]
  /** Functional group tags for organic search. */
  functionalGroups?: string[]
  elementFormula?: string
  /** Formal charge of the species (for plugin charge-conservation checks). */
  charge?: number
}

export interface LiquidPhaseState {
  solvent: 'water' | 'organic'
  volumeMl: number
  density: number
  species: Record<string, number> // mmol
}

export interface SolidEntry {
  speciesId: string
  mmol: number
  morphology: SolidMorphology
  surfaceAreaFactor: number
  settlingProgress: number
  coatingOn?: string
}

export interface VesselChemState {
  temperatureC: number
  pressureKPa: number
  aqueous?: LiquidPhaseState
  organic?: LiquidPhaseState
  solids: SolidEntry[]
  gasMmol: Record<string, number>
  indicators: Record<string, number>
  /** Air / inert gas present in the headspace (mmol). */
  airMmol?: number
  headspaceMl?: number
  /** Solids or liquid residues left after fully drying. */
  dryResidue?: SolidEntry[]
}

export type PortKind =
  | 'opening'
  | 'stopper-hole'
  | 'sidearm'
  | 'gas-in-long'
  | 'gas-out-short'
  | 'coolant-in'
  | 'coolant-out'
  | 'clamp-socket'
  | 'base-support'
  | 'probe-slot'

export interface ApparatusPort {
  id: string
  kind: PortKind
  localPos: [number, number, number]
  normal: [number, number, number]
  sealedBy?: string
  connectedEdgeIds: string[]
}

export interface ApparatusEdge {
  id: string
  kind: 'gas-tube' | 'liquid-drop' | 'coolant-hose' | 'mount' | 'wire'
  from: { vesselId: number; portId: string }
  to: { vesselId: number; portId: string }
  sealed: boolean
  submerged?: boolean
}

export interface ApparatusGraph {
  ports: Record<number, ApparatusPort[]>
  edges: ApparatusEdge[]
}

export type ReactionCategory =
  | 'redox'
  | 'decomposition'
  | 'combustion'
  | 'electrolysis'
  | 'organic'
  | 'complex'
  | 'precipitation'
  | 'neutralization'

export interface ReactionRuleV2 {
  id: string
  category: ReactionCategory
  lhs: Record<string, number>
  rhs: Record<string, number>
  catalyst?: string[]
  minTempC?: number
  maxTempC?: number
  requiresIgnition?: boolean
  requiresLight?: boolean
  requiresElectrolysis?: boolean
  minAcidConcM?: number
  baseRate: number
  activationFactor: number
  deltaH_kJPerMol: number
  reversible?: { logK25: number; deltaH_kJ: number }
  observationHints?: {
    coating?: boolean
    flameColor?: string
    explosionRisk?: 'gas-flash' | 'surface-burst' | 'thermal-runaway'
  }
  /** Reaction medium restriction: 'aq', 'organic' or 'any'. */
  medium?: Phase | 'any'
  /** Formula shown in logs and reports. */
  equation?: string
}

export type StopcockState = 'closed' | 'half-drop' | 'slow' | 'fast' | 'stream'

export interface VesselHeatState {
  active: boolean
  sourceKey?: string
  sourceId?: number
  powerW?: number
  targetC?: number
  hasMesh?: boolean
  elapsedS?: number
}

export interface SensorSample {
  t: number
  temperatureC?: number
  ph?: number
  pressureKPa?: number
  conductivity?: number
  voltage?: number
  current?: number
}

export interface ComplianceRecord {
  id: string
  atMs: number
  severity: 'info' | 'warning' | 'danger'
  code: string
  title: string
  detail: string
  vesselId?: number
  penalty: number
}

export interface WorldVessel {
  id: number
  key: string
  name: string
  x: number
  y: number
  angle: number
  capMl: number
  sealed: boolean
  chem: VesselChemState
  heat?: VesselHeatState
  stopcock?: StopcockState
  stock?: string
  stale?: boolean
  labels?: { top?: string; bottom?: string }
  showEquation?: boolean
  showParameters?: boolean
  /** Timed devices such as clock/burner/lamp. */
  on?: boolean
  elapsedMs?: number
  probe?: { kind: 'temperature' | 'ph' | 'pressure' | 'conductivity' | 'voltage'; active: boolean }
  /** Parent holder/apparatus id for grouped movement. */
  holder?: number
  /** Keep original legacy vessel snapshot when migrated from v1. */
  legacy?: Record<string, unknown>
}

export interface ExposureState {
  concentrationPpm: number
  toxicMmol: number
  fumeHood: boolean
  shieldedVessels: number[]
}

export interface WorldState {
  schemaVersion: 2
  name: string
  timeMs: number
  timeScale: number
  sequence: number
  vessels: WorldVessel[]
  graph: ApparatusGraph
  selectedId: number
  fumeHood: boolean
  exposure: ExposureState
  compliance: ComplianceRecord[]
  sensors: {
    running: boolean
    channels: string[]
    samples: Record<string, SensorSample[]>
    capacity: number
  }
  taskId?: string
  lesson?: string
  notes?: string
  metadata?: Record<string, unknown>
}

export interface SimEvent {
  type:
    | 'reaction-progress'
    | 'reaction-start'
    | 'reaction-complete'
    | 'precipitation'
    | 'dissolution'
    | 'phase-boil'
    | 'gas-evolve'
    | 'gas-flow'
    | 'flow'
    | 'temperature-change'
    | 'suck-back-alert'
    | 'vessel-crack'
    | 'glass-crack'
    | 'explosion'
    | 'spill'
    | 'compliance-violation'
    | 'phase-split'
    | 'extraction'
    | 'heating'
    | 'sensor-sample'
    | 'exposure'
    | 'notice'
    | 'stopcock'
  atMs: number
  vesselId?: number
  targetVesselId?: number
  ruleId?: string
  severity?: 'info' | 'warning' | 'danger'
  message?: string
  amountMmol?: number
  data?: Record<string, unknown>
}

export type Command =
  | { type: 'add-vessel'; vessel: WorldVessel }
  | { type: 'remove-vessel'; vesselId: number }
  | { type: 'move-vessel'; vesselId: number; x: number; y: number; group?: boolean }
  | { type: 'add-species'; vesselId: number; speciesId: string; mmol?: number; volumeMl?: number; concentrationM?: number; recordExposure?: boolean }
  | { type: 'pour'; fromId: number; toId: number; volumeMl: number; mode?: 'pour' | 'transfer' | 'filter' | 'distill' | 'gas' }
  | { type: 'set-stopcock'; vesselId: number; state: StopcockState }
  | { type: 'connect-port'; edge: ApparatusEdge }
  | { type: 'disconnect-port'; edgeId: string }
  | { type: 'toggle-heat'; vesselId: number; active: boolean; powerW?: number; targetC?: number; hasMesh?: boolean }
  | { type: 'set-time-scale'; timeScale: number }
  | { type: 'fast-forward'; maxSeconds?: number }
  | { type: 'advance'; dtMs: number; timeScale?: number }
  | { type: 'set-fume-hood'; on: boolean }
  | { type: 'seal-vessel'; vesselId: number; sealed: boolean }
  | { type: 'clear-vessel'; vesselId: number }
  | { type: 'filter'; fromId: number; toId: number; hasFunnel: boolean; hasFilterPaper: boolean }
  | { type: 'distill'; fromId: number; toId: number; volumeMl: number; hasCondenser?: boolean; coolantIn?: boolean; coolantOut?: boolean; thermometer?: boolean }
  | { type: 'weigh'; vesselId: number; tareG?: number }
  | { type: 'tare'; vesselId: number }
  | { type: 'shake-separatory'; vesselId: number }
  | { type: 'drain-phase'; vesselId: number; phase: 'organic' | 'aqueous'; toId?: number; volumeMl?: number }
  | { type: 'add-indicator'; vesselId: number; indicator: string; mmol?: number }
  | { type: 'set-sensor'; vesselId: number; kind: string; active: boolean }
  | { type: 'fill-to-mark'; vesselId: number }
  | { type: 'grind'; vesselId: number; strokes?: number }
  | { type: 'prepare-filter'; vesselId: number }
  | { type: 'flame-test'; vesselId: number }
  | { type: 'splint-test'; vesselId: number }
  | { type: 'ignite'; vesselId: number }
  | { type: 'stir'; vesselId: number; intensity?: number; durationS?: number }
  | { type: 'rotate-vessel'; vesselId: number; angle: number }
  | { type: 'set-electrolysis'; vesselId: number; active: boolean; voltageV?: number }
  | { type: 'set-light'; vesselId: number; active: boolean; intensity?: number }
  | { type: 'set-gas-valves'; vesselId: number; inlet?: boolean; outlet?: boolean }
  | { type: 'rename-vessel'; vesselId: number; name: string }
  | { type: 'set-display-flags'; vesselId: number; showEquation?: boolean; showParameters?: boolean; labels?: { top?: string; bottom?: string } }
  | { type: 'place-stopper'; vesselId: number; upright?: boolean; onTable?: boolean; placement?: 'upright' | 'inverted'; orientation?: 'upright' | 'inverted' }
  | { type: 'drip'; vesselId: number; fromId?: number; speciesId?: string; volumeMl?: number; touchedWall?: boolean; inserted?: boolean }
  | { type: 'read-meniscus'; vesselId: number; sight?: 'level' | 'upward' | 'downward' | 'up' | 'down' | '仰视' | '俯视' | '平视' }
  | { type: 'reset' }

export interface StepOutput {
  state: WorldState
  events: SimEvent[]
  commandsApplied: number
}
