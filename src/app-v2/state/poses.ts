import type { ModelPose, PipePose, RendererVessel } from '../../renderer-3d/types'
import { liquidVolume, portTemplates, type ApparatusPort, type WorldState, type WorldVessel } from '../../core-sim'
import { chemicals as legacyChemicals } from '../../core-sim/catalog/legacyChemistry'
import type { SolidInput, SolidMorphology } from '../../renderer-3d/solidRenderer'
import type { LiquidLayerInput } from '../../renderer-3d/vesselMesh'
import { flameColorFor, type EmitterRequest } from '../../renderer-3d/particleSystem'
import type { V2Fx } from '../contracts'
import { DEFAULT_VIEW, vesselBox, type BenchView, type VesselBox } from './geometry'
import { formatDeviceReading, formatVesselLabel, speciesColor, vesselColor, vesselLayers } from './selectors'

export { vesselBox, DEFAULT_VIEW } from './geometry'
export type { BenchView, VesselBox } from './geometry'

export const FX_EMITTER_TTL_MS = 3200
export const STIR_ANIM_TTL_MS = 2200

const hasLegacy = (id: string): boolean => Object.prototype.hasOwnProperty.call(legacyChemicals, id)

/** Build the structured vessel snapshot consumed by the renderer from a WorldState vessel. */
function rendererVessel(v: WorldVessel): RendererVessel {
  const legacy = v.legacy ?? {}
  const gasMmol: Record<string, number> = {}
  for (const [id, mmol] of Object.entries(v.chem.gasMmol)) {
    if (mmol > 1e-7 && hasLegacy(id)) gasMmol[id] = (gasMmol[id] ?? 0) + mmol
  }
  const stockColor = v.stock && hasLegacy(v.stock) ? legacyChemicals[v.stock]?.color || undefined : undefined
  return {
    id: v.id,
    key: v.key,
    cap: v.capMl,
    vol: liquidVolume(v),
    temp: v.chem.temperatureC,
    sealed: v.sealed,
    on: !!v.heat?.active || v.on === true,
    folded: legacy.folded === true,
    ...(v.holder !== undefined ? { holder: v.holder } : {}),
    ...(stockColor ? { stockColor } : {}),
    gasMmol,
  }
}

function liquidFillFraction(v: WorldVessel): number {
  const vol = liquidVolume(v)
  if (vol <= 0.01) return 0
  return Math.max(0.08, Math.min(0.85, vol / Math.max(1, v.capMl)))
}

/** Convert a VesselBox-relative height fraction (0=base, 1=mouth) into 3D world coords. */
function worldOrigin(box: VesselBox, yFrac: number, z = 6): [number, number, number] {
  return [round1(box.left), round1(-box.top + box.height * yFrac), z]
}

function emittersFor(
  v: WorldVessel,
  box: VesselBox,
  fxList: readonly V2Fx[],
  selected: boolean,
  fumeHood: boolean,
  cobaltGlass: boolean,
): EmitterRequest[] {
  const list: EmitterRequest[] = []
  const boost = selected ? 1 : 0
  const fill = liquidFillFraction(v)
  const liquidCenterY = fill > 0 ? fill * 0.45 : 0.25
  const surfaceY = fill > 0 ? Math.min(0.88, fill + 0.04) : 0.55
  const mouthY = 0.92
  const seenKinds = new Set<string>()
  const baseColor = vesselColor(v) ?? '#8fc9f8'

  for (const fx of fxList) {
    const dedupeKey = `${fx.kind}:${fx.variant ?? ''}`
    if (seenKinds.has(dedupeKey)) continue
    seenKinds.add(dedupeKey)

    switch (fx.kind) {
      case 'bubble': {
        const isBoil = fx.variant === 'boil'
        list.push({
          id: `fx-bubble-${v.id}`,
          vesselId: v.id,
          kind: isBoil ? 'boil' : 'bubble',
          count: isBoil ? 28 : 22,
          priority: (isBoil ? 64 : 56) + boost,
          origin: worldOrigin(box, isBoil ? surfaceY : liquidCenterY, 6),
          color: fx.color ?? baseColor,
          ...(fumeHood ? { fumeHood: true } : {}),
        })
        break
      }
      case 'gas':
        list.push({
          id: `fx-gas-${v.id}`,
          vesselId: v.id,
          kind: 'stream',
          count: 10,
          priority: 70 + boost,
          origin: worldOrigin(box, mouthY, 6),
          color: fx.color ?? '#cfe9ff',
          ...(fumeHood ? { fumeHood: true } : {}),
        })
        break
      case 'flow':
        list.push({
          id: `fx-flow-${v.id}`,
          vesselId: v.id,
          kind: 'stream',
          count: 10,
          priority: 68 + boost,
          origin: worldOrigin(box, v.key === 'sep' || v.key === 'buret' || v.key === 'rubberBuret' ? 0.05 : mouthY, 6),
          color: fx.color ?? baseColor,
          ...(fumeHood ? { fumeHood: true } : {}),
        })
        break
      case 'heat':
        list.push({
          id: `fx-heat-${v.id}`,
          vesselId: v.id,
          kind: 'vapor',
          count: 12,
          priority: 46 + boost,
          origin: worldOrigin(box, surfaceY, 6),
          color: fx.color ?? '#e6f2ff',
          ...(fumeHood ? { fumeHood: true } : {}),
        })
        break
      case 'cold':
        list.push({
          id: `fx-cold-${v.id}`,
          vesselId: v.id,
          kind: 'vapor',
          count: 6,
          priority: 40 + boost,
          origin: worldOrigin(box, surfaceY, 6),
          color: fx.color ?? '#eef7ff',
          ...(fumeHood ? { fumeHood: true } : {}),
        })
        break
      case 'flame': {
        const flameHex = fx.element
          ? flameColorFor(fx.element, { cobaltGlass, fallback: fx.color ?? '#ffb347' })
          : fx.color ?? '#ffb347'
        list.push({
          id: `fx-flame-${v.id}`,
          vesselId: v.id,
          kind: 'flame',
          count: 24,
          priority: 74 + boost,
          origin: worldOrigin(box, mouthY, 8),
          color: flameHex,
          ...(fumeHood ? { fumeHood: true } : {}),
        })
        break
      }
      case 'smoke': {
        const isMist = fx.variant === 'mist'
        list.push({
          id: `fx-smoke-${v.id}`,
          vesselId: v.id,
          kind: isMist ? 'mist' : 'smoke',
          count: isMist ? 10 : 14,
          priority: (isMist ? 38 : 52) + boost,
          origin: worldOrigin(box, mouthY, 7),
          color: fx.color ?? (isMist ? '#e4eef5' : '#9aa4ad'),
          ...(fumeHood ? { fumeHood: true } : {}),
        })
        break
      }
      case 'flash': {
        list.push({
          id: `fx-spark-${v.id}`,
          vesselId: v.id,
          kind: 'spark',
          count: fx.variant === 'explosion' ? 28 : 16,
          priority: 68 + boost,
          origin: worldOrigin(box, liquidCenterY, 8),
          color: fx.color ?? '#ffd27a',
          ...(fumeHood ? { fumeHood: true } : {}),
        })
        if (fx.variant === 'explosion' || fx.variant === 'crack') {
          list.push({
            id: `fx-splash-${v.id}`,
            vesselId: v.id,
            kind: 'splash',
            count: fx.variant === 'explosion' ? 22 : 12,
            priority: 88 + boost,
            origin: worldOrigin(box, Math.max(0.35, surfaceY), 8),
            color: baseColor,
            ...(fumeHood ? { fumeHood: true } : {}),
          })
        }
        break
      }
      case 'shake':
        list.push({
          id: `fx-shake-${v.id}`,
          vesselId: v.id,
          kind: 'mist',
          count: 8,
          priority: 36 + boost,
          origin: worldOrigin(box, surfaceY, 6),
          color: fx.color ?? '#eef5fa',
          ...(fumeHood ? { fumeHood: true } : {}),
        })
        break
      default:
        break
    }
  }

  // Continuous vapor above actively heated unsealed vessels containing liquid.
  if (v.heat?.active && !v.sealed && fill > 0 && !seenKinds.has('heat:')) {
    list.push({
      id: `heat-vapor-${v.id}`,
      vesselId: v.id,
      kind: 'vapor',
      count: 10,
      priority: 44 + boost,
      origin: worldOrigin(box, surfaceY, 6),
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
  cobaltGlass?: boolean
  /** Multi-FX map (vesselId -> list of active V2Fx). */
  fxMap?: Record<number, V2Fx[]>
  /** vesselId -> shatter wall timestamp (ms). */
  shatterMap?: Record<number, number>
  /** vesselId -> last stir wall timestamp (ms). */
  stirMap?: Record<number, number>
}

function resolveOptions(viewOrOpts: BenchView | BenchPoseOptions): {
  view: BenchView
  reducedMotion: boolean
  cobaltGlass: boolean
  fxMap?: Record<number, V2Fx[]>
  shatterMap?: Record<number, number>
  stirMap?: Record<number, number>
} {
  const raw = viewOrOpts as unknown as Record<string, unknown>
  if (raw && typeof raw.zoom === 'number') {
    return { view: viewOrOpts as BenchView, reducedMotion: false, cobaltGlass: false }
  }
  const opts = viewOrOpts as BenchPoseOptions
  return {
    view: opts?.view ?? DEFAULT_VIEW,
    reducedMotion: !!opts?.reducedMotion,
    cobaltGlass: !!opts?.cobaltGlass,
    fxMap: opts?.fxMap,
    shatterMap: opts?.shatterMap,
    stirMap: opts?.stirMap,
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function findVesselPort(world: Pick<WorldState, 'graph'>, vessel: WorldVessel, portId: string): ApparatusPort | undefined {
  const list = world.graph.ports[vessel.id]?.length ? world.graph.ports[vessel.id] : portTemplates(vessel.key)
  return list.find((p) => p.id === portId)
}

function portAnchor(box: VesselBox, port: ApparatusPort | undefined, fallbackYFrac = 0.9): { x: number; y: number } {
  if (!port) return { x: box.left, y: box.top - box.height * fallbackYFrac }
  const x = box.left + port.localPos[0] * box.width
  const y = box.top - (port.localPos[1] + 0.5) * box.height
  return { x, y }
}

function silverMirrorProgress(v: WorldVessel): number {
  const ag = v.chem.solids.find((s) => s.speciesId === 'Ag' && s.coatingOn === 'wall')
  if (!ag) return 0
  return Math.max(0.12, Math.min(1, ag.mmol / 0.5))
}

function hasTyndallColloid(v: WorldVessel): boolean {
  const aq = v.chem.aqueous
  if (!aq || aq.volumeMl <= 0.1) return false
  if ((aq.species['Fe(OH)3'] ?? 0) > 1e-5 || (aq.species['Fe(OH)3:colloid'] ?? 0) > 1e-5) return true
  return v.chem.solids.some((s) => s.speciesId === 'Fe(OH)3' && s.morphology === 'floc' && s.mmol > 1e-5)
}

function hasCondenserCoolant(world: Pick<WorldState, 'graph'>, v: WorldVessel): boolean {
  if (v.key !== 'condenser') return false
  return world.graph.edges.some(
    (e) => e.kind === 'coolant-hose' && (e.from.vesselId === v.id || e.to.vesselId === v.id),
  )
}

/** Convert apparatus edges into bezier pipe poses for the particle/tube renderer. */
export function buildPipePoses(world: Pick<WorldState, 'vessels' | 'graph'>, view: BenchView = DEFAULT_VIEW): PipePose[] {
  const byId = new Map(world.vessels.map((v) => [v.id, v]))
  const paths: PipePose[] = []
  for (const edge of world.graph.edges) {
    if (
      edge.kind !== 'gas-tube' &&
      edge.kind !== 'liquid-drop' &&
      edge.kind !== 'coolant-hose' &&
      edge.kind !== 'wire'
    ) {
      continue
    }
    const from = byId.get(edge.from.vesselId)
    const to = byId.get(edge.to.vesselId)
    if (!from || !to) continue
    const a = vesselBox(from, view)
    const b = vesselBox(to, view)
    const fromPort = findVesselPort(world, from, edge.from.portId)
    const toPort = findVesselPort(world, to, edge.to.portId)

    const p1 = portAnchor(a, fromPort, edge.kind === 'liquid-drop' ? 0.0 : 0.9)
    const p2 = portAnchor(b, toPort, 0.9)
    const scale = a.scale

    let curve: PipePose['curve']
    if (edge.kind === 'liquid-drop') {
      const midY = (p1.y + p2.y) / 2
      curve = [p1.x, p1.y, p1.x, midY, p2.x, midY, p2.x, p2.y].map(round1) as PipePose['curve']
    } else if (edge.kind === 'wire') {
      const droop = Math.max(p1.y, p2.y) + Math.max(18, 42 * scale)
      curve = [p1.x, p1.y, p1.x, droop, p2.x, droop, p2.x, p2.y].map(round1) as PipePose['curve']
    } else {
      const bend = Math.min(p1.y, p2.y) - Math.max(26, 68 * scale)
      curve = [p1.x, p1.y, p1.x, bend, p2.x, bend, p2.x, p2.y].map(round1) as PipePose['curve']
    }

    const active =
      edge.kind === 'liquid-drop'
        ? Boolean(from.stopcock && from.stopcock !== 'closed')
        : edge.kind === 'coolant-hose'
          ? true
          : edge.kind === 'gas-tube'
            ? Object.values(from.chem.gasMmol).some((m) => m > 0.02)
            : Boolean(from.on || to.on)

    paths.push({
      id: edge.id,
      kind: edge.kind,
      rubber: edge.kind === 'coolant-hose',
      active,
      curve,
      ...(edge.kind === 'coolant-hose' ? { color: '#4da6e8' } : {}),
      ...(edge.kind === 'wire' ? { color: '#d94c4c' } : {}),
    })
  }
  return paths
}

/**
 * Build renderer-3d poses and pipe paths from the authoritative WorldState.
 * Coordinates follow the DeskScene convention: left/top are the bottom-center anchor in
 * canvas-centred pixels for the supplied view (default zoom 1, pan 0).
 */
export function buildBenchPoses(
  world: WorldState,
  selection: number[] = [],
  fxOrMap: Record<number, V2Fx> | Record<number, V2Fx[]> = {},
  viewOrOpts: BenchView | BenchPoseOptions = DEFAULT_VIEW,
): { poses: ModelPose[]; paths: PipePose[] } {
  const { view, reducedMotion, cobaltGlass, fxMap: optFxMap, shatterMap, stirMap } = resolveOptions(viewOrOpts)
  const selected = new Set(selection)
  const now = Date.now()
  const poses: ModelPose[] = []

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

    // Collect multi-FX from opts.fxMap or fxOrMap (supports both Record<number, V2Fx> and Record<number, V2Fx[]>).
    const rawEntry = optFxMap?.[vessel.id] ?? fxOrMap[vessel.id]
    const list: V2Fx[] = Array.isArray(rawEntry) ? rawEntry : rawEntry ? [rawEntry] : []
    const freshList = list.filter((entry) => now - entry.at <= FX_EMITTER_TTL_MS)

    const fineSolids = solids.filter((s) => FINE_SOLIDS.has(s.morphology ?? 'powder')).reduce((sum, s) => sum + s.mmol, 0)
    const hasPrecipFx = freshList.some((entry) => entry.kind === 'precipitate')
    const turbidity = Math.min(0.6, (fineSolids > 1e-6 ? Math.min(0.25, fineSolids * 0.02) : 0) + (hasPrecipFx ? 0.3 : 0))
    const settling = solids.length ? solids.reduce((sum, s) => sum + (s.settlingProgress ?? 0), 0) / solids.length : 0

    const color = vesselColor(vessel)
    const label = formatVesselLabel(vessel)
    const reading = formatDeviceReading(vessel, world)
    const cracked = vessel.legacy?.cracked === true
    const shatterAt = shatterMap?.[vessel.id]
    const stirUntil = typeof vessel.legacy?.stirUntilMs === 'number' ? vessel.legacy.stirUntilMs : 0
    const stirWall = stirMap?.[vessel.id] ?? 0
    const stirring = stirUntil > world.timeMs || (stirWall > 0 && now - stirWall <= STIR_ANIM_TTL_MS)
    const lightOn = vessel.legacy?.light === true
    const tyndall = hasTyndallColloid(vessel)
    const silverMirror = silverMirrorProgress(vessel)
    const coolant = hasCondenserCoolant(world, vessel)
    const emulsion = typeof vessel.legacy?.emulsion === 'number' ? vessel.legacy.emulsion : 0

    const pose: ModelPose = {
      vessel: rendererVessel(vessel),
      left: box.left,
      top: box.top,
      scale: view.zoom,
      angle: vessel.angle,
      volume: liquidVolume(vessel),
      ...(color ? { color } : {}),
      layers,
      solids,
      ...(turbidity > 0 ? { turbidity } : {}),
      ...(settling > 0 ? { settlingProgress: settling } : {}),
      ...(vessel.stopcock ? { stopcock: vessel.stopcock } : {}),
      ...(emulsion > 0 ? { emulsion } : {}),
      ...(label ? { label } : {}),
      ...(reading ? { reading } : {}),
      ...(cracked ? { cracked: true } : {}),
      ...(shatterAt !== undefined ? { shatterAt } : {}),
      ...(stirring ? { stirring: true } : {}),
      ...(lightOn ? { lightOn: true } : {}),
      ...(tyndall ? { tyndall: true } : {}),
      ...(silverMirror > 0 ? { silverMirror } : {}),
      ...(coolant ? { coolant: true } : {}),
      ...(world.fumeHood ? { fumeHood: true } : {}),
      ...(reducedMotion ? {} : { emitters: emittersFor(vessel, box, freshList, selected.has(vessel.id), world.fumeHood, cobaltGlass) }),
    }
    poses.push(pose)
  }
  return { poses, paths: buildPipePoses(world, view) }
}

/** Convenience alias used by tests/UI code. */
export const buildPoses = buildBenchPoses
