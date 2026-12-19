import * as T from 'three'
import { vesselProfile, type Profile } from '../model/three/vessels'
import { ResourceTracker } from './resources'
import { createLiquidGeometry } from './vesselMesh'

export const GAS_COLORS: Record<string, string> = {
  Cl2: '#b9dd3c',
  NO2: '#a8412a',
  N2O4: '#b55a3a',
  Br2: '#b45124',
  I2: '#8642db',
  F2: '#e7f29a',
  O3: '#c6e8ff',
  ClO2: '#c9d94a',
  H2S_LIKE: '#d9e3c8',
}

export function gasColor(speciesId: string): string | undefined {
  const base = speciesId.split(':')[0]
  return GAS_COLORS[speciesId] ?? GAS_COLORS[base]
}

/** Concentration-based gas visibility (0 for no gas, saturating below 0.7). */
export function gasOpacity(amountMmol: number, headspaceMl = 100): number {
  if (!(amountMmol > 0)) return 0
  const density = amountMmol / Math.max(1, headspaceMl)
  const alpha = 0.05 + 0.55 * (1 - Math.exp(-18 * density))
  return Math.min(0.68, Math.max(0, alpha))
}

export interface GasAmount {
  id: string
  mmol: number
}

export function mixGasColor(amounts: readonly GasAmount[]): { color?: string; opacity: number; coloredMmol: number } {
  let r = 0,
    g = 0,
    b = 0,
    mass = 0,
    total = 0
  for (const { id, mmol } of amounts) {
    if (!(mmol > 0)) continue
    total += mmol
    const hex = gasColor(id)
    if (!hex) continue
    const c = new T.Color(hex)
    r += c.r * mmol
    g += c.g * mmol
    b += c.b * mmol
    mass += mmol
  }
  if (!(mass > 0)) return { opacity: 0, coloredMmol: 0 }
  const color = '#' + new T.Color(r / mass, g / mass, b / mass).getHexString()
  return { color, opacity: gasOpacity(mass), coloredMmol: mass }
}

export interface GasLayerInput {
  id: number | string
  key?: string
  profile?: Profile
  gasMmol: Record<string, number>
  headspaceMl?: number
  liquidPlaneWorldY?: number
  color?: string
  opacity?: number
}

export interface GasLayerSpec {
  id: number | string
  color: string
  opacity: number
  gases: string[]
  coloredMmol: number
}

export function buildGasLayers(inputs: readonly GasLayerInput[]): GasLayerSpec[] {
  const layers: GasLayerSpec[] = []
  for (const input of inputs) {
    const amounts = Object.entries(input.gasMmol)
      .filter(([, n]) => n > 0)
      .map(([id, mmol]) => ({ id, mmol }))
    const mixed = mixGasColor(amounts)
    if (!mixed.color) continue
    const opacity = input.opacity ?? mixed.opacity
    if (!(opacity > 0.01)) continue
    layers.push({
      id: input.id,
      color: input.color ?? mixed.color,
      opacity,
      gases: amounts.filter(({ id }) => gasColor(id)).map(({ id }) => id),
      coloredMmol: mixed.coloredMmol,
    })
  }
  return layers
}

const GAS_VERTEX = [
  'varying vec3 vWorldPos;',
  'varying vec3 vWorldNormal;',
  'varying vec3 vLocalPos;',
  'void main() {',
  '  vec4 wp = modelMatrix * vec4(position, 1.0);',
  '  vWorldPos = wp.xyz;',
  '  vWorldNormal = normalize(mat3(modelMatrix) * normal);',
  '  vLocalPos = position;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n')

const GAS_FRAGMENT = [
  'uniform vec3 uColor;',
  'uniform float uOpacity;',
  'uniform float uTime;',
  'uniform float uLiquidY;',
  'varying vec3 vWorldPos;',
  'varying vec3 vWorldNormal;',
  'varying vec3 vLocalPos;',
  'void main() {',
  '  if (vWorldPos.y < uLiquidY) discard;',
  '  vec3 N = normalize(vWorldNormal);',
  '  if (!gl_FrontFacing) N = -N;',
  '  vec3 V = normalize(cameraPosition - vWorldPos);',
  '  float fres = pow(1.0 - abs(dot(N, V)), 1.8);',
  '  float n1 = sin(vWorldPos.x * 0.06 + uTime * 0.35) * sin(vWorldPos.y * 0.075 - uTime * 0.22);',
  '  float n2 = sin((vWorldPos.z + vWorldPos.x * 0.4) * 0.09 + uTime * 0.17);',
  '  float fog = 0.62 + 0.24 * n1 + 0.14 * n2;',
  '  vec3 col = uColor * (0.86 + 0.22 * fog) + vec3(fres * 0.18);',
  '  float alpha = clamp(uOpacity * (0.7 + 0.45 * fog) + fres * 0.12, 0.0, 0.85);',
  '  gl_FragColor = vec4(col, alpha);',
  '  #include <colorspace_fragment>',
  '}',
].join('\n')

export interface GasRendererHandle {
  group: T.Group
  sync(inputs: readonly GasLayerInput[], time?: number): GasLayerSpec[]
  dispose(): void
  stats(): { layers: number; tracked: { geometries: number; materials: number }; disposed: { geometries: number; materials: number } }
}

export function createGasRenderer(opts: { tracker?: ResourceTracker } = {}): GasRendererHandle {
  const tracker = opts.tracker ?? new ResourceTracker()
  const group = new T.Group()
  const geometries = new Map<string, T.BufferGeometry>()
  const sphereGeometry = tracker.trackGeometry(new T.SphereGeometry(1, 16, 10))
  const layers = new Map<
    string,
    { mesh: T.Mesh; material: T.ShaderMaterial; inputKey: string; geometryKey: string }
  >()

  const cavityGeometry = (profile: Profile, key: string) => {
    const id = 'cavity:' + key
    let geometry = geometries.get(id)
    if (!geometry) {
      geometry = tracker.trackGeometry(createLiquidGeometry(profile, 24))
      geometries.set(id, geometry)
    }
    return geometry
  }

  const sync = (inputs: readonly GasLayerInput[], time = 0): GasLayerSpec[] => {
    const specs = buildGasLayers(inputs)
    const visible = new Set<string>()
    for (const input of inputs) {
      const spec = specs.find((s) => s.id === input.id)
      if (!spec) continue
      const id = String(input.id)
      visible.add(id)
      const key = input.key ?? ''
      const profile = input.profile ?? (key ? vesselProfile(key) : undefined)
      const geometryKey = profile ? 'cavity:' + key : 'sphere'
      if (!profile && !geometryKey) continue
      let layer = layers.get(id)
      if (!layer) {
        const material = tracker.trackMaterial(
          new T.ShaderMaterial({
            uniforms: {
              uColor: { value: new T.Color(spec.color) },
              uOpacity: { value: spec.opacity },
              uTime: { value: time },
              uLiquidY: { value: -1e6 },
            },
            vertexShader: GAS_VERTEX,
            fragmentShader: GAS_FRAGMENT,
            transparent: true,
            depthWrite: false,
            side: T.DoubleSide,
          }),
        )
        const mesh = new T.Mesh(profile ? cavityGeometry(profile, key) : sphereGeometry, material)
        mesh.renderOrder = 2
        mesh.frustumCulled = false
        group.add(mesh)
        layer = { mesh, material, inputKey: '', geometryKey: '' }
        layers.set(id, layer)
      }
      layer.inputKey = key
      layer.geometryKey = geometryKey
      const desiredGeometry = profile ? cavityGeometry(profile, key) : sphereGeometry
      if (layer.mesh.geometry !== desiredGeometry) layer.mesh.geometry = desiredGeometry
      if (profile) {
        layer.mesh.position.x = profile.x ?? 0
        layer.mesh.scale.setScalar(1)
      } else {
        layer.mesh.position.x = 0
        layer.mesh.scale.setScalar(36)
      }
      layer.material.uniforms.uColor.value.set(spec.color)
      layer.material.uniforms.uOpacity.value = spec.opacity
      layer.material.uniforms.uTime.value = time
      layer.material.uniforms.uLiquidY.value = input.liquidPlaneWorldY ?? -1e6
      layer.mesh.visible = true
    }
    for (const [id, layer] of layers) {
      if (!visible.has(id)) {
        layer.mesh.visible = false
      }
    }
    return specs
  }

  return {
    group,
    sync,
    dispose() {
      group.removeFromParent()
      for (const layer of layers.values()) {
        tracker.releaseMaterial(layer.material)
      }
      layers.clear()
      for (const geometry of geometries.values()) tracker.releaseGeometry(geometry)
      geometries.clear()
      tracker.releaseGeometry(sphereGeometry)
    },
    stats() {
      return {
        layers: [...layers.values()].filter((l) => l.mesh.visible).length,
        tracked: { geometries: tracker.counts().geometries, materials: tracker.counts().materials },
        disposed: { geometries: tracker.disposed().geometries, materials: tracker.disposed().materials },
      }
    },
  }
}
