import type { ModelPose, PipePose } from '../../model/three/bench'
import { liquidVolume, normalizeSpeciesId, type WorldState, type WorldVessel } from '../../core-sim'
import { chemicals as legacyChemicals } from '../../core-sim/catalog/legacyChemistry'
import type { SolidInput, SolidMorphology } from '../../renderer-3d/solidRenderer'
import type { LiquidLayerInput } from '../../renderer-3d/vesselMesh'
import type { EmitterRequest } from '../../renderer-3d/particleSystem'
import type { V2Fx } from '../contracts'
import { DEFAULT_VIEW, vesselBox, type BenchView, type VesselBox } from './geometry'
import { speciesColor, vesselColor, vesselLayers } from './selectors'

export { vesselBox, DEFAULT_VIEW } from './geometry'
export type { BenchView, VesselBox } from './geometry'

type PoseExtras = {
  layers?: LiquidLayerInput[]
  solids?: SolidInput[]
  turbidity?: number
  settlingProgress?: number
  emitters?: EmitterRequest[]
}

type RendererPose = ModelPose & PoseExtras

const hasLegacy = (id: string): boolean => Object.prototype.hasOwnProperty.call(legacyChemicals, id)

/** Build the legacy-like Vessel object expected by renderer-3d units from a WorldState vessel. */
function legacyVessel(v: WorldVessel): ModelPose['vessel'] {
  const mix: Record<string, number> = {}
  const add = (id: string, mmol: number) => {
    if (!(mmol > 1e-7) || !hasLegacy(id)) return
    mix[id] = (mix[id] ?? 0) + mmol
  }
  const aq = v.chem.aqueous
  if (aq && aq.volumeMl > 0) {
    add('H2O', aq.volumeMl / 0.018 + (aq.species.H2O ?? 0))
    for (const [id, mmol] of Object.entries(aq.species)) if (id !== 'H2O') add(normalizeSpeciesId(id), mmol)
  }
  const org = v.chem.organic
  if (org && org.volumeMl > 0) {
    for (const [id, mmol] of Object.entries(org.species)) add(normalizeSpeciesId(id), mmol)
  }
  for (const solid of v.chem.solids) add(solid.speciesId, solid.mmol)
  for (const [id, mmol] of Object.entries(v.chem.gasMmol)) add(id, mmol)
  const indicator = Object.entries(v.chem.indicators).find(([, mmol]) => mmol > 0)?.[0] ?? ''
  const legacy = v.legacy ?? {}
  const vessel = {
    id: v.id,
    key: v.key,
    name: v.name,
    x: v.x,
    y: v.y,
    angle: v.angle,
    temp: v.chem.temperatureC,
    cap: v.capMl,
    vol: liquidVolume(v),
    mix,
    indicator,
    sealed: v.sealed,
    on: !!v.heat?.active || v.on === true,
    folded: legacy.folded === true,
    ...(v.holder !== undefined ? { holder: v.holder } : {}),
    ...(v.stock && hasLegacy(v.stock) ? { stock: v.stock } : {}),
    ...(v.labels?.top ? { topLabel: v.labels.top } : {}),
    ...(v.labels?.bottom ? { bottomLabel: v.labels.bottom } : {}),
    ...(v.showEquation !== undefined ? { showEquation: v.showEquation } : {}),
    ...(v.showParameters !== undefined ? { showParameters: v.showParameters } : {}),
  }
  return vessel as unknown as ModelPose['vessel']
}

const FX_EMITTER: Partial<Record<V2Fx['kind'], { kind: EmitterRequest['kind']; count: number; priority: number; color?: string }>> = {
  bubble: { kind: 'bubble', count: 24, priority: 56 },
  gas: { kind: 'stream', count: 10, priority: 70 },
  flow: { kind: 'stream', count: 10, priority: 68 },
  heat: { kind: 'vapor', count: 12, priority: 46, color: '#e6f2ff' },
  cold: { kind: 'vapor', count: 6, priority: 40, color: '#eef7ff' },
  flame: { kind: 'flame', count: 24, priority: 74, color: '#ffb347' },
  smoke: { kind: 'mist', count: 10, priority: 40 },
  shake: { kind: 'mist', count: 8, priority: 36 },
}

export const FX_EMITTER_TTL_MS = 3200

function emittersFor(v: WorldVessel, fx: V2Fx | undefined, selected: boolean, fumeHood: boolean): EmitterRequest[] {
  const list: EmitterRequest[] = []
  const boost = selected ? 1 : 0
  if (fx) {
    const spec = FX_EMITTER[fx.kind]
    if (spec) {
      list.push({
        id: `fx-${fx.kind}-${v.id}`,
        vesselId: v.id,
        kind: spec.kind,
        count: spec.count,
        priority: spec.priority + boost,
        color: fx.color ?? spec.color ?? vesselColor(v) ?? '#8fc9f8',
        ...(fumeHood ? { fumeHood: true } : {}),
      })
    }
  }
  if (v.heat?.active && !v.sealed) {
    list.push({
      id: `heat-vapor-${v.id}`,
      vesselId: v.id,
      kind: 'vapor',
      count: 10,
      priority: 44 + boost,
      color: '#e6f2ff',
      ...(fumeHood ? { fumeHood: true } : {}),
    })
  }
  return list
}

const FINE_SOLIDS = new Set(['powder', 'floc'])

function solidInputsFor(v: WorldVessel): SolidInput[] {
  return v.chem.solids
    .filter((s) => s.mmol > 1e-7)
    .map((s) => ({
      speciesId: s.speciesId,
      mmol: s.mmol,
      morphology: (s.morphology ?? 'powder') as SolidMorphology,
      color: speciesColor(s.speciesId) ?? '#e8edf0',
      settlingProgress: s.settlingProgress,
      surfaceAreaFactor: s.surfaceAreaFactor,
      ...(s.coatingOn ? { coatingOn: s.coatingOn } : {}),
    }))
}

export interface BenchPoseOptions {
  view?: BenchView
  reducedMotion?: boolean
}

function resolveOptions(viewOrOpts: BenchView | BenchPoseOptions): { view: BenchView; reducedMotion: boolean } {
  const maybe = viewOrOpts as BenchPoseOptions
  const raw = viewOrOpts as unknown as Record<string, unknown>
  if (raw && typeof raw.zoom === 'number') return { view: viewOrOpts as BenchView, reducedMotion: false }
  return { view: maybe?.view ?? DEFAULT_VIEW, reducedMotion: !!maybe?.reducedMotion }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function anchorTop(box: VesselBox): { x: number; y: number } {
  return { x: box.left, y: box.top - box.height * 0.9 }
}

/** Convert apparatus edges into bezier pipe poses for the particle/tube renderer. */
export function buildPipePoses(world: Pick<WorldState, 'vessels' | 'graph'>, view: BenchView = DEFAULT_VIEW): PipePose[] {
  const byId = new Map(world.vessels.map((v) => [v.id, v]))
  const paths: PipePose[] = []
  for (const edge of world.graph.edges) {
    if (edge.kind !== 'gas-tube' && edge.kind !== 'liquid-drop' && edge.kind !== 'coolant-hose') continue
    const from = byId.get(edge.from.vesselId)
    const to = byId.get(edge.to.vesselId)
    if (!from || !to) continue
    const a = vesselBox(from, view)
    const b = vesselBox(to, view)
    const scale = a.scale
    let x1: number
    let y1: number
    let x2: number
    let y2: number
    if (edge.kind === 'liquid-drop') {
      x1 = a.left
      y1 = a.top + 4 * scale
      const target = anchorTop(b)
      x2 = target.x
      y2 = target.y
    } else {
      const source = anchorTop(a)
      const target = anchorTop(b)
      x1 = source.x
      y1 = source.y
      x2 = target.x
      y2 = target.y
    }
    const bend = Math.min(y1, y2) - Math.max(26, 68 * scale)
    const curve = [x1, y1, x1, bend, x2, bend, x2, y2].map(round1) as PipePose['curve']
    paths.push({ id: edge.id, rubber: edge.kind === 'coolant-hose', curve })
  }
  return paths
}

/**
 * Build renderer-3d poses and pipe paths from the authoritative WorldState.
 * Coordinates follow the legacy DeskScene convention: left/top are the bottom-center anchor in
 * canvas-centred pixels for the supplied view (default zoom 1, pan 0).
 */
export function buildBenchPoses(
  world: WorldState,
  selection: number[] = [],
  fx: Record<number, V2Fx> = {},
  viewOrOpts: BenchView | BenchPoseOptions = DEFAULT_VIEW,
): { poses: ModelPose[]; paths: PipePose[] } {
  const { view, reducedMotion } = resolveOptions(viewOrOpts)
  const selected = new Set(selection)
  const now = Date.now()
  const poses: RendererPose[] = []
  for (const vessel of world.vessels) {
    if (vessel.key === 'label') continue
    const box = vesselBox(vessel, view)
    const layers: LiquidLayerInput[] = vesselLayers(vessel).map((layer) => ({
      volumeMl: layer.volumeMl,
      color: layer.color,
      opacity: layer.opacity,
      kind: layer.phase,
    }))
    const solids = solidInputsFor(vessel)
    const fxEntry = fx[vessel.id]
    const freshFx = fxEntry && now - fxEntry.at <= FX_EMITTER_TTL_MS ? fxEntry : undefined
    const fineSolids = solids.filter((s) => FINE_SOLIDS.has(s.morphology ?? 'powder')).reduce((sum, s) => sum + s.mmol, 0)
    const turbidity = Math.min(0.6, (fineSolids > 1e-6 ? Math.min(0.25, fineSolids * 0.02) : 0) + (freshFx?.kind === 'precipitate' ? 0.3 : 0))
    const settling = solids.length ? solids.reduce((sum, s) => sum + (s.settlingProgress ?? 0), 0) / solids.length : 0
    const pose: RendererPose = {
      vessel: legacyVessel(vessel),
      left: box.left,
      top: box.top,
      scale: view.zoom,
      angle: vessel.angle,
      volume: liquidVolume(vessel),
      ...(vesselColor(vessel) ? { color: vesselColor(vessel) } : {}),
      layers,
      solids,
      ...(turbidity > 0 ? { turbidity } : {}),
      ...(settling > 0 ? { settlingProgress: settling } : {}),
      ...(reducedMotion ? {} : { emitters: emittersFor(vessel, freshFx, selected.has(vessel.id), world.fumeHood) }),
    }
    poses.push(pose)
  }
  return { poses: poses as unknown as ModelPose[], paths: buildPipePoses(world, view) }
}

/** Convenience alias used by tests/UI code. */
export const buildPoses = buildBenchPoses
