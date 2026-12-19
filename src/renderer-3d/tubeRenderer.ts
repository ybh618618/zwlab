import * as T from 'three'
import { ResourceTracker } from './resources'

export type TubeKind =
  | 'gas-tube'
  | 'liquid-drop'
  | 'coolant-hose'
  | 'coolant-in'
  | 'coolant-out'
  | 'wire'
  | 'mount'

export interface TubeStyle {
  color: string
  radius: number
  roughness: number
  metalness: number
  /** Fraction of horizontal span dropped at mid-curve (0 = straight). */
  sag: number
  /** Sideways bulge as a fraction of span to avoid cutting through glass. */
  bulge: number
  emissive?: string
}

export const TUBE_STYLES: Record<TubeKind, TubeStyle> = {
  'gas-tube': { color: '#d8e3ea', radius: 3.2, roughness: 0.22, metalness: 0.05, sag: 0.16, bulge: 0.22 },
  'liquid-drop': { color: '#8fd3f2', radius: 2.4, roughness: 0.18, metalness: 0.05, sag: 0.1, bulge: 0.08 },
  'coolant-hose': { color: '#3f8fd8', radius: 4.4, roughness: 0.5, metalness: 0.02, sag: 0.22, bulge: 0.25 },
  'coolant-in': { color: '#2f7fd6', radius: 4.4, roughness: 0.48, metalness: 0.02, sag: 0.2, bulge: 0.24 },
  'coolant-out': { color: '#d65745', radius: 4.4, roughness: 0.48, metalness: 0.02, sag: 0.2, bulge: 0.24 },
  wire: { color: '#c65a3f', radius: 2.2, roughness: 0.42, metalness: 0.25, sag: 0.34, bulge: 0.42 },
  mount: { color: '#8e99a4', radius: 3.8, roughness: 0.34, metalness: 0.72, sag: 0, bulge: 0 },
}

export type TubeVec3 = [number, number, number]
type Vec3 = TubeVec3

export interface TubePose {
  id: string
  kind: TubeKind
  from: Vec3
  to: Vec3
  /** Optional explicit cubic Bezier control points (overrides from/to sag). */
  control?: [Vec3, Vec3, Vec3, Vec3]
  fromPort?: string
  toPort?: string
  radius?: number
  color?: string
  sag?: number
  bulge?: number
}

export function portWorldPoint(
  anchor: { position: Vec3; rotationZ?: number; scale?: number },
  local: Vec3,
): Vec3 {
  const a = anchor.rotationZ ?? 0
  const s = anchor.scale ?? 1
  const c = Math.cos(a),
    sn = Math.sin(a)
  return [
    anchor.position[0] + (local[0] * c - local[1] * sn) * s,
    anchor.position[1] + (local[0] * sn + local[1] * c) * s,
    anchor.position[2] + local[2] * s,
  ]
}

/** Four cubic Bezier control points with deterministic gravity sag and side bulge. */
export function buildTubePoints(
  from: Vec3,
  to: Vec3,
  kind: TubeKind,
  opts: { sag?: number; bulge?: number } = {},
): [Vec3, Vec3, Vec3, Vec3] {
  const style = TUBE_STYLES[kind] ?? TUBE_STYLES['gas-tube']
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dz = to[2] - from[2]
  const span = Math.hypot(dx, dy, dz)
  const sag = (opts.sag ?? style.sag) * span
  const bulge = (opts.bulge ?? style.bulge) * span
  const horizontal = Math.hypot(dx, dz) || 1
  // Perpendicular in the XZ plane so hoses bow outward instead of through glass.
  const px = -dz / horizontal
  const pz = dx / horizontal
  const p0: Vec3 = [...from]
  const p3: Vec3 = [...to]
  const p1: Vec3 = [
    from[0] + dx * 0.32 + px * bulge,
    from[1] + dy * 0.18 - sag * 0.7,
    from[2] + dz * 0.32 + pz * bulge,
  ]
  const p2: Vec3 = [
    from[0] + dx * 0.68 + px * bulge,
    from[1] + dy * 0.82 - sag * 1.05,
    from[2] + dz * 0.68 + pz * bulge,
  ]
  return [p0, p1, p2, p3]
}

export function sampleTubeCurve(points: readonly [Vec3, Vec3, Vec3, Vec3], samples = 24): Vec3[] {
  const curve = new T.CubicBezierCurve3(
    new T.Vector3(...points[0]),
    new T.Vector3(...points[1]),
    new T.Vector3(...points[2]),
    new T.Vector3(...points[3]),
  )
  return Array.from({ length: samples + 1 }, (_, i) => {
    const p = curve.getPoint(i / samples)
    return [p.x, p.y, p.z] as Vec3
  })
}

export function tubeSignature(tube: TubePose): string {
  const q = (v: number) => Math.round(v * 10) / 10
  return [
    tube.kind,
    q(tube.from[0]),
    q(tube.from[1]),
    q(tube.from[2]),
    q(tube.to[0]),
    q(tube.to[1]),
    q(tube.to[2]),
    tube.radius ?? '',
    tube.color ?? '',
    tube.sag ?? '',
    tube.bulge ?? '',
    tube.control
      ? tube.control.flat().map(q).join(',')
      : '',
  ].join('|')
}

export interface TubeRendererHandle {
  group: T.Group
  update(tubes: readonly TubePose[]): void
  dispose(): void
  stats(): { tubes: number; tracked: { geometries: number; materials: number }; disposed: { geometries: number; materials: number } }
}

export function createTubeRenderer(opts: { tracker?: ResourceTracker } = {}): TubeRendererHandle {
  const tracker = opts.tracker ?? new ResourceTracker()
  const group = new T.Group()
  const materials = new Map<string, T.MeshStandardMaterial>()
  const meshes = new Map<string, { holder: T.Group; mesh: T.Mesh; signature: string }>()
  const collarGeometry = tracker.trackGeometry(new T.CylinderGeometry(1, 1.15, 1, 12))
  const collarMaterial = tracker.trackMaterial(
    new T.MeshStandardMaterial({ color: 0x3a434d, roughness: 0.72, metalness: 0.08 }),
  )

  const materialFor = (kind: TubeKind, colorOverride?: string) => {
    const style = TUBE_STYLES[kind] ?? TUBE_STYLES['gas-tube']
    const key = kind + ':' + (colorOverride ?? style.color)
    let material = materials.get(key)
    if (!material) {
      const isGlassTube = kind === 'gas-tube' && (!colorOverride || colorOverride === style.color)
      material = tracker.trackMaterial(
        new T.MeshStandardMaterial({
          color: colorOverride ?? style.color,
          roughness: isGlassTube ? 0.12 : style.roughness,
          metalness: isGlassTube ? 0.06 : style.metalness,
          emissive: style.emissive ? new T.Color(style.emissive) : 0x000000,
          transparent: kind === 'liquid-drop' || isGlassTube,
          opacity: kind === 'liquid-drop' ? 0.8 : isGlassTube ? 0.68 : 1,
        }),
      )
      materials.set(key, material)
    }
    return material
  }

  const needsCollars = (kind: TubeKind) =>
    kind === 'gas-tube' || kind === 'coolant-hose' || kind === 'coolant-in' || kind === 'coolant-out'

  return {
    group,
    update(tubes) {
      const visible = new Set<string>()
      for (const tube of tubes) {
        visible.add(tube.id)
        const signature = tubeSignature(tube)
        const style = TUBE_STYLES[tube.kind] ?? TUBE_STYLES['gas-tube']
        let entry = meshes.get(tube.id)
        if (!entry || entry.signature !== signature) {
          if (entry) {
            group.remove(entry.holder)
            tracker.releaseGeometry(entry.mesh.geometry)
          }
          const points =
            tube.control ??
            buildTubePoints(tube.from, tube.to, tube.kind, {
              sag: tube.sag,
              bulge: tube.bulge,
            })
          const curve = new T.CubicBezierCurve3(
            new T.Vector3(...points[0]),
            new T.Vector3(...points[1]),
            new T.Vector3(...points[2]),
            new T.Vector3(...points[3]),
          )
          const rad = tube.radius ?? style.radius
          const geometry = tracker.trackGeometry(
            new T.TubeGeometry(curve, 32, rad, 10, false),
          )
          const holder = new T.Group()
          holder.name = 'tube:' + tube.id
          const mesh = new T.Mesh(geometry, materialFor(tube.kind, tube.color))
          mesh.renderOrder = 2
          mesh.frustumCulled = false
          holder.add(mesh)
          if (needsCollars(tube.kind)) {
            const up = new T.Vector3(0, 1, 0)
            for (const t of [0, 1] as const) {
              const pt = curve.getPoint(t)
              const tan = curve.getTangent(t).normalize()
              const collar = new T.Mesh(collarGeometry, collarMaterial)
              collar.position.copy(pt)
              collar.quaternion.setFromUnitVectors(up, t === 0 ? tan : tan.clone().negate())
              collar.scale.set(rad * 1.48, rad * 2.1, rad * 1.48)
              collar.renderOrder = 3
              holder.add(collar)
            }
          }
          group.add(holder)
          entry = { holder, mesh, signature }
          meshes.set(tube.id, entry)
        } else {
          entry.mesh.material = materialFor(tube.kind, tube.color)
        }
      }
      for (const [id, entry] of [...meshes]) {
        if (visible.has(id)) continue
        group.remove(entry.holder)
        tracker.releaseGeometry(entry.mesh.geometry)
        meshes.delete(id)
      }
    },
    dispose() {
      group.removeFromParent()
      for (const entry of meshes.values()) {
        group.remove(entry.holder)
        tracker.releaseGeometry(entry.mesh.geometry)
      }
      meshes.clear()
      for (const material of materials.values()) tracker.releaseMaterial(material)
      materials.clear()
      tracker.releaseGeometry(collarGeometry)
      tracker.releaseMaterial(collarMaterial)
    },
    stats() {
      return {
        tubes: meshes.size,
        tracked: { geometries: tracker.counts().geometries, materials: tracker.counts().materials },
        disposed: { geometries: tracker.disposed().geometries, materials: tracker.disposed().materials },
      }
    },
  }
}
