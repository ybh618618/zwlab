import * as T from 'three'
import { chemicals } from '../chemistry'
import { fluid, gases, solidPiece, solids, type Vessel } from '../engine'
import { heldPoint } from '../gasContact'
import { suspension } from '../phenomena'
import { buildModel, type Part, type ToolGeometry } from './models'
import { innerRadius, lathe, vesselProfile } from './vessels'

import type { ModelPose } from './bench'
import { devices } from '../apparatus'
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
  const emptyGeometry = new T.BufferGeometry()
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
    const liquidMat = new T.MeshPhysicalMaterial({
      color: 0x89c6e9,
      roughness: 0.15,
      metalness: 0.05,
      clearcoat: 0.56,
      transparent: false,
    })
    const liquid = mesh(emptyGeometry, liquidMat)
    let liquidKey = -1
    liquid.visible = false
    liquid.position.x = profile?.x ?? 0
    liquid.renderOrder = 0
    if (profile) body.add(liquid)
    const pelletMat = new T.MeshStandardMaterial({ color: 0xf7f3e3, roughness: 0.81 })
    const pellets = new T.InstancedMesh(grainGeometry, pelletMat, 23)
    pellets.count = 0
    pellets.frustumCulled = false
    if (profile || ['spoon', 'combust', 'paper', 'tweezers', 'tongs'].includes(v.key)) body.add(pellets)
    let pelletKey = ''
    const gasTint = v.stock ? chemicals[v.stock]?.color : undefined
    const skin = v.key === 'gasBag' && gasTint ? gasSkin.clone() : gasSkin
    if (gasTint && skin !== gasSkin) skin.color.set(gasTint)
    const bag = mesh(sphere, skin),
      bulb = mesh(sphere, materials.get('red')!),
      cap = mesh(flatCap, materials.get('rubber')!),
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
    if (v.key === 'lamp' || v.key === 'burner') body.add(cap)
    if (v.key === 'paper') body.add(folded)
    if (profile) body.add(stopper)
    const tintedGas =
      preview && profile && gasTint && gases(v).length
        ? mesh(
            lathe(
              profile.inner.map(([r, y]): [number, number] => [r * 0.93, y]),
              20,
            ),
            new T.MeshBasicMaterial({
              color: gasTint,
              transparent: true,
              opacity: 0.42,
              depthWrite: false,
              side: T.DoubleSide,
            }),
          )
        : undefined
    if (tintedGas) {
      tintedGas.position.x = profile!.x
      body.add(tintedGas)
    }
    const obj = new T.Object3D()
    let oldMode: boolean | undefined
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
        return element.getAnimations().some((a) => a.playState === 'running')
      },
      show(pose: ModelPose, fast: boolean, order: number) {
        const { vessel: item, left, top, scale, angle } = pose
        root.visible = true
        root.scale.setScalar(scale)
        root.position.set(left, -top, (pose.z ?? 0) + order * 0.16)
        turn.position.y = itemSize(item) * 0.5
        turn.rotation.z = -T.MathUtils.degToRad(angle)
        body.position.y = -turn.position.y
        // Rotate about the visual center so tool hit areas remain reliable.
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
          const level = Math.round(T.MathUtils.clamp(volume / (item.cap || 1), 0, 1) * 120)
          liquid.visible = level > 0
          if (liquid.visible && level !== liquidKey) {
            if (liquid.geometry !== emptyGeometry) liquid.geometry.dispose()
            const y0 = profile.inner[0][1] + 0.45
            const top = T.MathUtils.lerp(y0, profile.inner.at(-1)![1] - 3, level / 120)
            const r = (y: number) => Math.max(0.22, innerRadius(profile, y) - 0.48)
            liquid.geometry = lathe(
              [
                [0, y0],
                [r(y0), y0],
                ...profile.inner
                  .filter(([, y]) => y > y0 && y < top)
                  .map(([, y]): [number, number] => [r(y), y]),
                [r(top), top],
                [0, top],
              ],
              24,
            )
            liquidKey = level
          }
          const cloud = suspension(item),
            color = pose.color || cloud?.color || fluid(item) || '#89c6e9'
          liquidMat.color.set(color)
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
        if (item.key === 'gasBag') {
          const contents = gases(item),
            total = contents.reduce((n, k) => n + item.mix[k], 0)
          const swell = 0.22 + (0.78 * total) / (total + 0.25)
          bag.position.y = 46
          bag.scale.set(61, 39 * swell, 18 * swell)
        }
        if (item.key === 'syringe') piston.position.y = 49 + 90 * T.MathUtils.clamp(volume / item.cap, 0, 1)
        if (item.key === 'dropper' || item.key === 'dripBottle') {
          bulb.visible = item.key === 'dropper' || item.sealed
          bulb.scale.set(14, item.key === 'dropper' ? 31 : 21, 13)
          bulb.position.y = itemSize(item) - (item.key === 'dropper' ? 36 : 25)
        }
        if (item.key === 'lamp' || item.key === 'burner') {
          cap.visible = !item.on
          cap.position.y = itemSize(item) - 31
          cap.scale.set(17, 49, 17)
          cap.material = (fast ? fastGlass : materials).get('glass')!
        }
        if (item.key === 'paper') {
          folded.visible = !!(item.folded || item.holder)
          bodyParts.forEach(([, m]) => {
            m.visible = !folded.visible
          })
          folded.position.y = 4
        }
        const solid = solids(item)[0]
        const key = solid ? `${solid}:${Math.round(item.mix[solid] * 10)}` : ''
        if (key !== pelletKey) {
          pelletKey = key
          const held = ['tweezers', 'tongs'].includes(item.key)
          pellets.count = solid ? (held ? 1 : Math.min(23, 5 + Math.ceil(item.mix[solid] * 4))) : 0
          if (solid) pelletMat.color.set(chemicals[solid].color || '#edecdd')
          const y0 = profile ? profile.inner[0][1] + 2 : item.key === 'paper' ? 43 : itemSize(item) - 152
          const r = profile ? Math.max(3, innerRadius(profile, y0) * 0.8) : 16
          for (let i = 0; i < pellets.count; i++) {
            const rotation = i * 2.3999,
              radius = r * Math.sqrt((i + 1) / (pellets.count + 1))
            obj.position.set(
              (profile?.x ?? 0) + Math.cos(rotation) * radius,
              y0 + (i % 4) * 1.3,
              Math.sin(rotation) * radius,
            )
            obj.rotation.set(i * 0.82, rotation, i * 0.31)
            const piece = !!solid && solidPiece(solid)
            const strip = solid === 'Mg' || solid === 'Al'
            const size = Math.min(1, r / 12)
            if (piece && strip) obj.scale.set(8 * size, 1.6 * size, 2.4 * size)
            else if (piece) obj.scale.set(5.5 * size, 4.2 * size, 4.8 * size)
            else obj.scale.set(1.6 + (i % 4), 1.3 + (i % 3), 1.4 + (i % 5))
            if (held) {
              const at = heldPoint(item)
              obj.position.set(at.x - itemWidth(item) / 2, itemSize(item) - at.y, 6)
              obj.rotation.set(0.45, 0.2, 0.72)
              obj.scale.set(solid === 'Mg' || solid === 'Al' ? 11 : 7.5, 5, 5.8)
            }
            obj.updateMatrix()
            pellets.setMatrixAt(i, obj.matrix)
          }
          pellets.instanceMatrix.needsUpdate = true
        }
      },
      dispose() {
        scene.remove(root)
        if (liquid.geometry !== emptyGeometry) liquid.geometry.dispose()
        liquidMat.dispose()
        pelletMat.dispose()
        pellets.dispose()
        if (skin !== gasSkin) skin.dispose()
        tintedGas?.geometry.dispose()
        tintedGas?.material.dispose()
      },
    }
  }
  return {
    addUnit,
    material: (part: Part) => materials.get(part)!,
    dispose() {
      for (const g of assetCache.values()) for (const m of g.values()) m.dispose()
      for (const material of [...materials.values(), ...fastGlass.values(), gasSkin]) material.dispose()
      for (const geometry of [sphere, grainGeometry, flatCap, cupPaper, pistonG, knobG, stemG, emptyGeometry])
        geometry.dispose()
    },
  }
}
