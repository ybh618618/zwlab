import * as T from 'three'
import { chemicals } from '../chemistry'
import { fluid, gases, liquids, pH, solidPiece, solids, type Vessel } from '../engine'
import { heldPoint } from '../gasContact'
import { suspension } from '../phenomena'
import { buildModel, type Part, type ToolGeometry } from './models'
import { innerRadius, lathe, vesselProfile } from './vessels'
import type { ModelPose } from './bench'
import { devices } from '../apparatus'
import { SOLUTE_OPTICAL, computeLiquidOptical, type OpticalComponent } from '../../renderer-3d/optical'
import {
  buildVolumeMarkGeometry,
  createLiquidGeometry,
  createLiquidMaterial,
  createLiquidSurface,
  solveHorizontalSurface,
  updateLiquidMaterial,
  updateLiquidSurface,
  volumeMarks,
  volumeTableFor,
  type LiquidLayerInput,
  type Vec3,
} from '../../renderer-3d/vesselMesh'
import {
  createSolidGeometryTemplates,
  createSolidRenderer,
  type SolidInput,
  type SolidMorphology,
  type SolidRendererHandle,
} from '../../renderer-3d/solidRenderer'
import { gasOpacity, mixGasColor } from '../../renderer-3d/gasRenderer'

const itemSize = (v: Vessel) => devices[v.key].height
const itemWidth = (v: Vessel) => devices[v.key].width

const colors: Record<Exclude<Part, 'glass' | 'amber'>, [number, number, number]> = {
  ceramic: [0xe8edf0, 0.22, 0.04],
  steel: [0xa5b3c0, 0.23, 0.79],
  iron: [0x424c58, 0.36, 0.55],
  rubber: [0x343e46, 0.77, 0],
  wood: [0xae7343, 0.61, 0],
  blue: [0x387cb2, 0.29, 0.04],
  red: [0xb2434c, 0.32, 0.05],
  paper: [0xece6d5, 0.81, 0],
  lcd: [0xabceba, 0.28, 0.08],
  water: [0x9fd8f0, 0.23, 0.03],
  hose: [0xcc903f, 0.47, 0.03],
}

export function mesh(g: T.BufferGeometry, m: T.Material) {
  return new T.Mesh(g, m)
}

export function lights(scene: T.Scene) {
  const daylight = new T.DirectionalLight(0xfff5eb, 2.25),
    fill = new T.DirectionalLight(0xe4f3ff, 1.38)
  daylight.position.set(-400, 610, 640)
  fill.position.set(600, 250, -360)
  scene.add(daylight, fill, new T.HemisphereLight(0xf7fbff, 0x718293, 1.25))
}

type PoseExtras = ModelPose & {
  layers?: LiquidLayerInput[]
  solids?: SolidInput[]
  settlingProgress?: number
  turbidity?: number
}
const FLOCCULENT = new Set(['Cu(OH)2', 'Fe(OH)3', 'Al(OH)3', 'AgCl', 'Mg(OH)2', 'CuCO3'])
const STRIP_SOLIDS = new Set(['Mg', 'Al'])

function legacySolidInputs(item: Vessel, pose: PoseExtras): SolidInput[] {
  if (pose.solids) return pose.solids.filter((solid) => solid.mmol > 0)
  const cloud = suspension(item)
  return solids(item).map((speciesId) => {
    const piece = solidPiece(speciesId)
    const morphology: SolidMorphology = piece
      ? STRIP_SOLIDS.has(speciesId)
        ? 'strip'
        : 'block'
      : FLOCCULENT.has(speciesId) || (cloud && chemicals[speciesId]?.color === cloud.color)
        ? 'floc'
        : 'powder'
    return {
      speciesId,
      mmol: item.mix[speciesId],
      morphology,
      color: chemicals[speciesId]?.color || undefined,
      settlingProgress: pose.settlingProgress,
    }
  })
}

function legacyLiquidLayers(item: Vessel, pose: PoseExtras): LiquidLayerInput[] {
  if (pose.layers) return pose.layers.filter((layer) => layer.volumeMl > 1e-5)
  const volume = pose.volume ?? item.vol
  if (!(volume > 0.01)) return []
  const components: OpticalComponent[] = []
  for (const species of liquids(item)) {
    const spec = chemicals[species]
    if (!spec?.color) continue
    const props = SOLUTE_OPTICAL[species] ?? SOLUTE_OPTICAL[species.split(':')[0]]
    const concentrationM = item.vol > 0 ? (item.mix[species] ?? 0) / item.vol : 0.1
    components.push(
      props
        ? { color: props.color, concentrationM, molarAbsorptivity: props.molarAbsorptivity }
        : { color: spec.color, concentrationM },
    )
  }
  const ph = pH(item)
  const cloud = suspension(item)
  const optical = computeLiquidOptical({
    components,
    indicator: item.indicator && ph !== null ? { kind: item.indicator, ph } : undefined,
    turbidity: pose.turbidity ?? (cloud ? Math.min(1, cloud.opacity) : 0),
    settlingProgress: pose.settlingProgress ?? 0,
    scatterColor: cloud?.color,
    baseOpacity: 0.16,
  })
  let color = pose.color || optical.color
  if (!pose.color && !components.length && !item.indicator && !cloud) {
    const legacy = fluid(item)
    if (legacy) color = legacy
  }
  return [{ volumeMl: Math.min(volume, item.cap || volume), color, opacity: pose.color ? Math.max(0.28, optical.opacity) : optical.opacity, kind: 'aq' }]
}

export function createUnits(scene: T.Scene, shadowG?: T.BufferGeometry, shadowM?: T.Material) {
  const glass = (amber: boolean) =>
    new T.MeshPhysicalMaterial({
      color: amber ? 0xb4773c : 0xeaf9fc,
      transmission: 0.94,
      roughness: amber ? 0.14 : 0.095,
      thickness: amber ? 6 : 3.3,
      ior: 1.47,
      attenuationColor: new T.Color(amber ? 0xc27635 : 0xd8f6ff),
      attenuationDistance: amber ? 8 : 36,
      clearcoat: 0.64,
      clearcoatRoughness: 0.12,
      envMapIntensity: 0.88,
    })
  const materials = new Map<Part, T.Material>([
    ['glass', glass(false)],
    ['amber', glass(true)],
  ])
  for (const [key, [color, roughness, metalness]] of Object.entries(colors))
    materials.set(key as Part, new T.MeshStandardMaterial({ color, roughness, metalness }))
  const fastGlass = new Map<Part, T.Material>([
    [
      'glass',
      new T.MeshPhysicalMaterial({
        color: 0xaed5e6,
        roughness: 0.16,
        transparent: true,
        opacity: 0.33,
        clearcoat: 0.6,
        metalness: 0.17,
        depthWrite: false,
      }),
    ],
    [
      'amber',
      new T.MeshPhysicalMaterial({
        color: 0xb5763e,
        roughness: 0.23,
        transparent: true,
        opacity: 0.6,
        clearcoat: 0.5,
        depthWrite: false,
      }),
    ],
  ])
  const assetCache = new Map<string, ToolGeometry>()
  const geo = (key: string) => {
    let found = assetCache.get(key)
    if (!found) {
      found = buildModel(key)
      assetCache.set(key, found)
    }
    return found
  }
  const sphere = new T.SphereGeometry(1, 20, 12)
  const grainGeometry = new T.IcosahedronGeometry(1, 0)
  const flatCap = new T.CylinderGeometry(1, 1, 1, 26)
  const cupPaper = lathe(
    [
      [0, 0],
      [2, 0],
      [50, 53],
      [51, 54],
      [48, 54],
      [0, 2],
    ],
    25,
  )
  const pistonG = new T.CylinderGeometry(13, 13, 7, 20)
  const knobG = new T.CylinderGeometry(17, 17, 5, 20)
  const stemG = new T.CylinderGeometry(4, 4, 42, 14)
  const gasSkin = new T.MeshPhysicalMaterial({
    color: 0x6faecb,
    roughness: 0.35,
    clearcoat: 0.5,
    metalness: 0.18,
    sheen: 0.45,
  })
  const liquidGeometries = new Map<string, T.BufferGeometry>()
  const gasGeometries = new Map<string, T.BufferGeometry>()
  const markGeometries = new Map<string, T.BufferGeometry>()
  const markMaterial = new T.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  })
  const solidTemplates = createSolidGeometryTemplates()

  const liquidGeometryFor = (key: string, profile: NonNullable<ReturnType<typeof vesselProfile>>) => {
    let geometry = liquidGeometries.get(key)
    if (!geometry) {
      geometry = createLiquidGeometry(profile, 24)
      liquidGeometries.set(key, geometry)
    }
    return geometry
  }
  const gasGeometryFor = (key: string, profile: NonNullable<ReturnType<typeof vesselProfile>>) => {
    let geometry = gasGeometries.get(key)
    if (!geometry) {
      geometry = createLiquidGeometry(profile, 20)
      gasGeometries.set(key, geometry)
    }
    return geometry
  }
  const marksGeometryFor = (key: string, cap: number, profile: NonNullable<ReturnType<typeof vesselProfile>>) => {
    const marks = volumeMarks(key, cap)
    if (!marks.length) return undefined
    const id = key + ':' + Math.round(cap)
    let geometry = markGeometries.get(id)
    if (!geometry) {
      geometry = buildVolumeMarkGeometry(profile, marks)
      markGeometries.set(id, geometry)
    }
    return geometry
  }

  const addUnit = (v: Vessel, preview = false) => {
    const root = new T.Group(),
      turn = new T.Group(),
      body = new T.Group(),
      shadow = shadowG && shadowM ? mesh(shadowG, shadowM) : undefined
    if (shadow) {
      shadow.renderOrder = -1
      root.add(shadow)
    }
    root.add(turn)
    turn.add(body)
    scene.add(root)
    const parts = geo(v.key),
      bodyParts: [Part, T.Mesh][] = []
    for (const [part, geometry] of parts) {
      const surface = mesh(geometry, materials.get(part)!)
      body.add(surface)
      bodyParts.push([part, surface])
    }
    const profile = vesselProfile(v.key)
    const cap = v.cap || 100
    // Normal transparent liquid shader layers; geometry is static and clipped in world space.
    const liquidGeometry = profile ? liquidGeometryFor(v.key, profile) : undefined
    const liquidMeshes: T.Mesh[] = []
    const liquidMaterials: T.ShaderMaterial[] = []
    if (profile && liquidGeometry) {
      for (let i = 0; i < 2; i++) {
        if (i === 0) {
          const material = createLiquidMaterial()
          const surface = mesh(liquidGeometry, material)
          surface.position.x = profile.x ?? 0
          surface.visible = false
          surface.frustumCulled = false
          surface.renderOrder = 3
          body.add(surface)
          liquidMeshes.push(surface)
          liquidMaterials.push(material)
        }
      }
    }
    const liquidSurface = profile ? createLiquidSurface() : undefined
    if (liquidSurface) root.add(liquidSurface.mesh)
    let gasMesh: T.Mesh | undefined
    let gasMaterial: T.MeshBasicMaterial | undefined
    let markMesh: T.LineSegments | undefined
    if (profile) {
      const markGeometry = marksGeometryFor(v.key, cap, profile)
      if (markGeometry) {
        markMesh = new T.LineSegments(markGeometry, markMaterial)
        markMesh.position.x = profile.x ?? 0
        markMesh.renderOrder = 4
        body.add(markMesh)
      }
    }
    let solidRenderer: SolidRendererHandle | undefined
    const gasTint = v.stock ? chemicals[v.stock]?.color : undefined
    const skin = v.key === 'gasBag' ? gasSkin.clone() : gasSkin
    if (v.key === 'gasBag' && gasTint) skin.color.set(gasTint)
    const bag = mesh(sphere, skin),
      bulb = mesh(sphere, materials.get('red')!),
      capMesh = mesh(flatCap, materials.get('rubber')!),
      stopper = mesh(flatCap, materials.get('ceramic')!)
    const folded = mesh(cupPaper, materials.get('paper')!)
    const piston = new T.Group()
    if (v.key === 'syringe') {
      const stem = mesh(stemG, materials.get('steel')!),
        tip = mesh(knobG, materials.get('blue')!)
      stem.position.y = 22
      tip.position.y = 44
      piston.add(mesh(pistonG, materials.get('rubber')!), stem, tip)
      body.add(piston)
    }
    if (v.key === 'gasBag') body.add(bag)
    if (v.key === 'dropper' || v.key === 'dripBottle') body.add(bulb)
    if (v.key === 'lamp' || v.key === 'burner') body.add(capMesh)
    if (v.key === 'paper') body.add(folded)
    if (profile) body.add(stopper)
    let oldMode: boolean | undefined
    let liquidState: LiquidLayerInput[] = []
    const initialTint = gasTint

    const refreshLiquid = () => {
      if (!profile || !liquidSurface) return
      if (!liquidState.length) {
        for (const liquid of liquidMeshes) liquid.visible = false
        liquidSurface.mesh.visible = false
        return
      }
      root.updateMatrixWorld(true)
      const bodyWorldPos = new T.Vector3()
      body.getWorldPosition(bodyWorldPos)
      const inverse = new T.Quaternion()
      body.getWorldQuaternion(inverse).invert()
      const normal = new T.Vector3(0, 1, 0).applyQuaternion(inverse)
      const normalLocal: Vec3 = [normal.x, normal.y, normal.z]
      const scaleY = root.scale.y
      const table = volumeTableFor(v.key, 64)
      let cumulative = 0
      let lowerWorldY = -1e6
      const now = typeof performance !== 'undefined' ? performance.now() / 1000 : 0
      for (let i = 0; i < 2; i++) {
        const layer = liquidState[i]
        let liquid = liquidMeshes[i]
        if (!layer) {
          if (liquid) liquid.visible = false
          continue
        }
        if (!liquid) {
          const material = createLiquidMaterial()
          liquid = mesh(liquidGeometry!, material)
          liquid.position.x = profile.x ?? 0
          liquid.frustumCulled = false
          body.add(liquid)
          liquidMeshes.push(liquid)
          liquidMaterials.push(material)
        }
        cumulative += layer.volumeMl
        const solution = solveHorizontalSurface(
          profile,
          cumulative,
          cap,
          { normalLocal },
          { segments: 64, table },
        )
        const planeWorldY = bodyWorldPos.y + scaleY * solution.planeY
        liquid.visible = true
        liquid.renderOrder = 3 + i
        updateLiquidMaterial(liquidMaterials[i], {
          color: layer.color,
          opacity: layer.opacity ?? 0.35,
          planeWorldY,
          lowerWorldY: i === 0 ? -1e6 : lowerWorldY,
          meniscus: solution.surfaceRadius * 0.12,
          time: now,
        })
        lowerWorldY = planeWorldY
        if (i === liquidState.length - 1) {
          const centerWorld = body.localToWorld(new T.Vector3(profile.x ?? 0, solution.axisHeight, 0))
          const offset = root.worldToLocal(centerWorld.clone())
          const squish = 1 / Math.max(0.65, solution.normalLocal[1])
          updateLiquidSurface(liquidSurface, {
            center: offset,
            radius: solution.surfaceRadius * squish,
            color: layer.color,
            opacity: layer.opacity ?? 0.35,
            time: now,
          })
        }
      }
      for (let i = liquidState.length; i < liquidMeshes.length; i++) liquidMeshes[i].visible = false
    }

    return {
      key: v.key,
      root,
      track(pose: ModelPose, order: number, element: HTMLElement) {
        const style = getComputedStyle(element)
        if (pose.track === 'blast') {
          root.visible = parseFloat(style.opacity) > 0.13
          return root.visible && element.getAnimations().some((a) => a.playState === 'running')
        }
        const transform = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform)
        const angle = Math.atan2(transform.b, transform.a)
        const dx = (36 - itemSize(pose.vessel) / 2) * pose.scale
        root.position.set(
          pose.left + transform.e + dx * (Math.sin(angle) - Math.sin(T.MathUtils.degToRad(pose.angle))),
          -pose.top - transform.f + dx * (Math.cos(angle) - Math.cos(T.MathUtils.degToRad(pose.angle))),
          (pose.z ?? 0) + order * 0.16,
        )
        turn.rotation.z = -angle
        refreshLiquid()
        return element.getAnimations().some((a) => a.playState === 'running')
      },
      show(pose: ModelPose, fast: boolean, order: number) {
        const { vessel: item, left, top, scale, angle } = pose
        const extra = pose as PoseExtras
        root.visible = true
        root.scale.setScalar(scale)
        root.position.set(left, -top, (pose.z ?? 0) + order * 0.16)
        turn.position.y = itemSize(item) * 0.5
        turn.rotation.z = -T.MathUtils.degToRad(angle)
        body.position.y = -turn.position.y
        body.rotation.x = preview ? 0.3 : 0.17
        body.rotation.y = preview ? -0.33 : 0
        body.position.y += (1 - Math.cos(body.rotation.x)) * turn.position.y
        if (shadow) {
          shadow.scale.set(Math.max(12, itemWidth(item) * 0.91), 24, 1)
          shadow.position.set(0, 1, -120)
          shadow.visible = pose.z == null
        }
        if (oldMode !== fast) {
          for (const [part, m] of bodyParts)
            m.material = (fast ? fastGlass.get(part) : undefined) ?? materials.get(part)!
          oldMode = fast
        }
        const volume = pose.volume ?? item.vol
        if (profile) {
          liquidState = legacyLiquidLayers(item, extra)
          refreshLiquid()
          const [, rim] = profile.outer.at(-1)!
          const bottle = ['bottle', 'wide', 'amber'].includes(item.key)
          const jar = item.key === 'jar'
          stopper.visible = item.sealed && item.key !== 'dripBottle' && (preview || (!bottle && !jar))
          if (stopper.visible) {
            const r = (preview ? profile.outer : profile.inner).at(-1)![0]
            stopper.material = jar ? fastGlass.get('glass')! : materials.get(bottle ? 'iron' : 'ceramic')!
            stopper.scale.set(r * 1.09, jar ? 4 : bottle ? 14 : 9, r * 1.09)
            stopper.position.set(profile.x, rim + (jar ? 2 : bottle ? 5 : -1.5), 0)
          }
        }
        // All solids render together via morphology-grouped InstancedMesh + setColorAt.
        const solidInputs = legacySolidInputs(item, extra)
        if (solidInputs.length || solidRenderer) {
          if (!solidRenderer) {
            solidRenderer = createSolidRenderer({ templates: solidTemplates })
            body.add(solidRenderer.group)
          }
          const held = ['tweezers', 'tongs'].includes(item.key)
          let radius = 16
          if (held) {
            const at = heldPoint(item)
            solidRenderer.group.position.set(at.x - itemWidth(item) / 2, itemSize(item) - at.y, 6)
            solidRenderer.group.rotation.set(0.45, 0.2, 0.72)
            radius = 12
          } else if (profile) {
            const y0 = profile.inner[0][1] + 2
            radius = Math.max(3, innerRadius(profile, y0) * 0.82)
            solidRenderer.group.position.set(profile.x ?? 0, y0, 0)
            solidRenderer.group.rotation.set(0, 0, 0)
          } else {
            const y0 = item.key === 'paper' ? 43 : itemSize(item) - 152
            solidRenderer.group.position.set(0, y0, 0)
            solidRenderer.group.rotation.set(0, 0, 0)
            radius = 16
          }
          solidRenderer.update(solidInputs, 0.45, { radius })
        }
        // Coloured gas volume on the main bench (not just previews).
        if (profile) {
          const amounts = gases(item)
            .map((id) => ({ id, mmol: item.mix[id] ?? 0 }))
            .filter((entry) => entry.mmol > 0)
          const mixed = mixGasColor(amounts)
          if (mixed.color) {
            if (!gasMesh) {
              gasMaterial = new T.MeshBasicMaterial({
                color: mixed.color,
                transparent: true,
                opacity: 0.3,
                depthWrite: false,
                side: T.DoubleSide,
              })
              gasMesh = mesh(gasGeometryFor(item.key, profile), gasMaterial)
              gasMesh.position.x = profile.x ?? 0
              gasMesh.frustumCulled = false
              gasMesh.renderOrder = 2
              body.add(gasMesh)
            }
            const headspace = Math.max(10, (item.cap || 100) - volume)
            const opacity = gasOpacity(mixed.coloredMmol, headspace)
            gasMaterial!.color.set(mixed.color)
            gasMaterial!.opacity = opacity
            gasMesh!.visible = opacity > 0.01
          } else if (gasMesh) {
            gasMesh.visible = false
          }
        }
        if (item.key === 'gasBag') {
          const contents = gases(item),
            total = contents.reduce((n, k) => n + item.mix[k], 0)
          const swell = 0.22 + (0.78 * total) / (total + 0.25)
          bag.position.y = 46
          bag.scale.set(61, 39 * swell, 18 * swell)
          const amounts = contents.map((id) => ({ id, mmol: item.mix[id] ?? 0 }))
          const mixed = mixGasColor(amounts)
          const tint = mixed.color ?? initialTint
          if (tint) skin.color.set(tint)
          else skin.color.set(0x6faecb)
          const nextOpacity = mixed.color ? Math.min(1, 0.72 + opacityFor(mixed.opacity)) : 1
          const nextTransparent = !!mixed.color
          if (skin.transparent !== nextTransparent) {
            skin.transparent = nextTransparent
            skin.needsUpdate = true
          }
          skin.opacity = nextOpacity
        }
        if (item.key === 'syringe') piston.position.y = 49 + 90 * T.MathUtils.clamp(volume / item.cap, 0, 1)
        if (item.key === 'dropper' || item.key === 'dripBottle') {
          bulb.visible = item.key === 'dropper' || item.sealed
          bulb.scale.set(14, item.key === 'dropper' ? 31 : 21, 13)
          bulb.position.y = itemSize(item) - (item.key === 'dropper' ? 36 : 25)
        }
        if (item.key === 'lamp' || item.key === 'burner') {
          capMesh.visible = !item.on
          capMesh.position.y = itemSize(item) - 31
          capMesh.scale.set(17, 49, 17)
          capMesh.material = (fast ? fastGlass : materials).get('glass')!
        }
        if (item.key === 'paper') {
          folded.visible = !!(item.folded || item.holder)
          bodyParts.forEach(([, m]) => {
            m.visible = !folded.visible
          })
          folded.position.y = 4
        }
      },
      dispose() {
        scene.remove(root)
        for (const material of liquidMaterials) material.dispose()
        liquidSurface?.dispose()
        solidRenderer?.dispose()
        gasMaterial?.dispose()
        if (skin !== gasSkin) skin.dispose()
      },
    }
  }
  const opacityFor = (gasAlpha: number) => Math.min(0.28, gasAlpha * 0.5)
  return {
    addUnit,
    material: (part: Part) => materials.get(part)!,
    dispose() {
      for (const g of assetCache.values()) for (const m of g.values()) m.dispose()
      for (const material of [...materials.values(), ...fastGlass.values(), gasSkin]) material.dispose()
      for (const geometry of [
        sphere,
        grainGeometry,
        flatCap,
        cupPaper,
        pistonG,
        knobG,
        stemG,
      ])
        geometry.dispose()
      markMaterial.dispose()
      for (const geometry of liquidGeometries.values()) geometry.dispose()
      for (const geometry of gasGeometries.values()) geometry.dispose()
      for (const geometry of markGeometries.values()) geometry.dispose()
      solidTemplates.dispose()
    },
  }
}
