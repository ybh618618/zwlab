import * as T from 'three'
import { devices } from '../core-sim'
import { buildModel, type Part, type ToolGeometry } from './models'
import { innerRadius, lathe, outerRadius, vesselProfile, type Profile } from './vessels'
import type { ModelPose, RendererVessel } from './types'
import { effectiveTurbidity } from './optical'
import {
  blendEmulsion,
  buildCurvedLabelGeometry,
  buildVolumeMarkGeometry,
  createGraduationLabelTexture,
  createLiquidGeometry,
  createLiquidMaterial,
  createLiquidSurface,
  fillBounds,
  solveHorizontalSurface,
  updateLiquidMaterial,
  updateLiquidSurface,
  volumeMarks,
  volumeTableFor,
  type LiquidLayerInput,
  type Vec3,
} from './vesselMesh'
import {
  createSolidGeometryTemplates,
  createSolidRenderer,
  type SolidRendererHandle,
} from './solidRenderer'
import { createGasRenderer, gasOpacity, mixGasColor } from './gasRenderer'

const itemSize = (v: RendererVessel) => devices[v.key]?.height ?? 150
const itemWidth = (v: RendererVessel) => devices[v.key]?.width ?? 80

const colors: Record<Exclude<Part, 'glass' | 'amber' | 'cobalt'>, [number, number, number]> = {
  ceramic: [0xeaf0f3, 0.22, 0.04],
  steel: [0xb4c2cf, 0.21, 0.86],
  iron: [0x3d4652, 0.36, 0.58],
  rubber: [0x303942, 0.78, 0.02],
  wood: [0xb07546, 0.62, 0],
  blue: [0x2e78b8, 0.28, 0.06],
  red: [0xc03944, 0.30, 0.06],
  paper: [0xf1ece0, 0.82, 0],
  lcd: [0x1c2c26, 0.22, 0.08],
  water: [0x82cde8, 0.12, 0.04],
  hose: [0xcf9342, 0.48, 0.03],
  brass: [0xd4a94a, 0.24, 0.88],
}

export function mesh(g: T.BufferGeometry, m: T.Material) {
  return new T.Mesh(g, m)
}

export function lights(scene: T.Scene) {
  const daylight = new T.DirectionalLight(0xfff7ee, 2.35),
    fill = new T.DirectionalLight(0xe4f3ff, 1.45)
  daylight.position.set(-400, 610, 640)
  fill.position.set(600, 250, -360)
  scene.add(daylight, fill, new T.HemisphereLight(0xf8fbff, 0x6f8092, 1.25))
}

/**
 * Transparent Fresnel optical glass shader (used for software GL / low tier
 * and subtle silhouette rim enhancement on hardware PBR glass).
 * Keeps center crystal-clear (~0.07 alpha) while giving crisp cool-white/slate edges.
 */
export function createFresnelGlassMaterial(amber = false, darkTheme = false): T.ShaderMaterial {
  const edge = amber
    ? new T.Color(darkTheme ? 0xffbf72 : 0x8f4e18)
    : new T.Color(darkTheme ? 0xeaf6ff : 0x2c4763)
  const body = amber ? new T.Color(0xc2762a) : new T.Color(darkTheme ? 0xcce8ff : 0xdcebf7)
  return new T.ShaderMaterial({
    uniforms: {
      uBodyColor: { value: body },
      uEdgeColor: { value: edge },
      uCenterAlpha: { value: amber ? 0.28 : 0.07 },
      uEdgeAlpha: { value: amber ? 0.78 : 0.55 },
      uPower: { value: 2.6 },
      uSpecColor: { value: new T.Color(0xffffff) },
    },
    vertexShader: [
      'varying vec3 vWorldPos;',
      'varying vec3 vWorldNormal;',
      'void main() {',
      '  vec4 wp = modelMatrix * vec4(position, 1.0);',
      '  vWorldPos = wp.xyz;',
      '  vWorldNormal = normalize(mat3(modelMatrix) * normal);',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uBodyColor;',
      'uniform vec3 uEdgeColor;',
      'uniform float uCenterAlpha;',
      'uniform float uEdgeAlpha;',
      'uniform float uPower;',
      'uniform vec3 uSpecColor;',
      'varying vec3 vWorldPos;',
      'varying vec3 vWorldNormal;',
      'void main() {',
      '  vec3 N = normalize(vWorldNormal);',
      '  if (!gl_FrontFacing) N = -N;',
      '  vec3 V = normalize(cameraPosition - vWorldPos);',
      '  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);',
      '  float fres = pow(1.0 - ndv, uPower);',
      '  vec3 L1 = normalize(vec3(-0.45, 0.72, 0.55));',
      '  vec3 L2 = normalize(vec3(0.65, 0.35, -0.45));',
      '  float spec1 = pow(max(dot(reflect(-L1, N), V), 0.0), 42.0);',
      '  float spec2 = pow(max(dot(reflect(-L2, N), V), 0.0), 28.0) * 0.45;',
      '  vec3 col = mix(uBodyColor, uEdgeColor, fres) + uSpecColor * (spec1 * 0.95 + spec2);',
      '  float alpha = clamp(mix(uCenterAlpha, uEdgeAlpha, fres) + spec1 * 0.35 + spec2 * 0.16, 0.0, 0.96);',
      '  gl_FragColor = vec4(col, alpha);',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
}

/**
 * High-contrast NB studio Fresnel glass used exclusively for apparatus thumbnails
 * (`addUnit(v, true)`) so borosilicate rims and walls stay crisp on both light and dark cards.
 */
export function createPreviewGlassMaterial(amber = false): T.ShaderMaterial {
  const material = createFresnelGlassMaterial(amber, false)
  if (amber) {
    material.uniforms.uEdgeColor.value.setHex(0x6e370c)
    material.uniforms.uBodyColor.value.setHex(0xc97b2c)
    material.uniforms.uCenterAlpha.value = 0.55
    material.uniforms.uEdgeAlpha.value = 0.95
  } else {
    material.uniforms.uEdgeColor.value.setHex(0x1e4d7b)
    material.uniforms.uBodyColor.value.setHex(0xbfe2fc)
    material.uniforms.uCenterAlpha.value = 0.28
    material.uniforms.uEdgeAlpha.value = 0.94
  }
  material.uniforms.uSpecColor.value.setHex(0xffffff)
  material.uniforms.uPower.value = 1.9
  return material
}

export function updateFresnelTheme(material: T.ShaderMaterial, amber: boolean, darkTheme: boolean) {
  if (!material.uniforms.uEdgeColor) return
  if (amber) {
    material.uniforms.uEdgeColor.value.setHex(darkTheme ? 0xffbf72 : 0x8f4e18)
    material.uniforms.uBodyColor.value.setHex(0xc2762a)
  } else {
    material.uniforms.uEdgeColor.value.setHex(darkTheme ? 0xeaf6ff : 0x2c4763)
    material.uniforms.uBodyColor.value.setHex(darkTheme ? 0xcce8ff : 0xdcebf7)
  }
}

/** Build a crisp front-panel readout CanvasTexture (balance grams, ammeter amps, voltmeter volts). */
function renderReadoutCanvas(
  canvas: HTMLCanvasElement,
  text: string,
  kind: 'balance' | 'ammeter' | 'voltmeter',
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height
  if (kind === 'balance') {
    ctx.fillStyle = '#132a24'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#336b59'
    ctx.lineWidth = 4
    ctx.strokeRect(2, 2, w - 4, h - 4)
    ctx.fillStyle = '#7dffcf'
    ctx.font = '700 44px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, w - 16, h * 0.52)
    ctx.fillStyle = 'rgba(125,255,207,0.55)'
    ctx.font = '600 14px ui-sans-serif, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText('CAL', 12, 18)
  } else {
    // Analog scale arc + crisp digital value for ammeter / voltmeter.
    ctx.fillStyle = '#f6f8fa'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = kind === 'ammeter' ? '#2e78b8' : '#c03944'
    ctx.lineWidth = 5
    ctx.strokeRect(2, 2, w - 4, h - 4)
    const cx = w * 0.5
    const cy = h * 0.86
    const r = Math.min(w * 0.4, h * 0.66)
    ctx.strokeStyle = '#334155'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(cx, cy, r, Math.PI * 1.16, Math.PI * 1.84)
    ctx.stroke()
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (1.16 + (i / 10) * 0.68)
      const r0 = i % 2 === 0 ? r - 12 : r - 7
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0)
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
      ctx.stroke()
    }
    const numeric = Math.abs(parseFloat(text) || 0)
    const maxScale = kind === 'ammeter' ? 3 : 15
    const frac = Math.min(1, Math.max(0, numeric / maxScale))
    const needleAngle = Math.PI * (1.16 + frac * 0.68)
    ctx.strokeStyle = '#dc2626'
    ctx.lineWidth = 3.5
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cx + Math.cos(needleAngle) * (r - 6), cy + Math.sin(needleAngle) * (r - 6))
    ctx.stroke()
    ctx.fillStyle = '#0f172a'
    ctx.font = '700 26px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(kind === 'ammeter' ? 'A' : 'V', cx, h * 0.42)
    ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.fillStyle = kind === 'ammeter' ? '#1d4ed8' : '#b91c1c'
    ctx.fillText(text, cx, h * 0.72)
  }
}

/** Build a white lab reagent label CanvasTexture wrapped around a bottle/vessel outer wall. */
function createReagentLabelTexture(label: string): T.CanvasTexture | null {
  if (typeof document === 'undefined' || !label.trim()) return null
  const w = 256
  const h = 128
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#fbfaf6'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = '#334155'
  ctx.lineWidth = 4
  ctx.strokeRect(4, 4, w - 8, h - 8)
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = 1.5
  ctx.strokeRect(10, 10, w - 20, h - 20)
  const lines = label.split(/\n|\\n/).map((s) => s.trim()).filter(Boolean)
  ctx.fillStyle = '#0f172a'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (lines.length === 1) {
    const text = lines[0]
    const fontSize = text.length > 10 ? 26 : text.length > 6 ? 32 : 38
    ctx.font = `700 ${fontSize}px ui-sans-serif, system-ui, sans-serif`
    ctx.fillText(text, w / 2, h / 2, w - 28)
  } else {
    ctx.font = '700 32px ui-sans-serif, system-ui, sans-serif'
    ctx.fillText(lines[0], w / 2, h * 0.36, w - 28)
    ctx.font = '500 20px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.fillStyle = '#334155'
    ctx.fillText(lines.slice(1).join(' '), w / 2, h * 0.68, w - 28)
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** Build subtle jagged crack lines over a vessel front outer wall. */
function buildCrackGeometry(profile: Profile): T.BufferGeometry {
  const [, yMax] = profile.outer.at(-1)!
  const yMid = (profile.outer[0][1] + yMax) * 0.52
  const rAt = (y: number) => Math.max(2, outerRadius(profile, y) + 0.65)
  const pts: number[] = []
  const chains: [number, number][][] = [
    [
      [-0.38, yMid + 22],
      [-0.12, yMid + 8],
      [0.05, yMid - 4],
      [0.24, yMid - 20],
      [0.42, yMid - 34],
    ],
    [
      [-0.12, yMid + 8],
      [-0.28, yMid - 10],
      [-0.36, yMid - 24],
    ],
    [
      [0.05, yMid - 4],
      [0.28, yMid + 10],
      [0.39, yMid + 24],
    ],
  ]
  for (const chain of chains) {
    for (let i = 0; i < chain.length - 1; i++) {
      const [a0, y0] = chain[i]
      const [a1, y1] = chain[i + 1]
      const r0 = rAt(y0)
      const r1 = rAt(y1)
      pts.push(Math.sin(a0) * r0, y0, Math.cos(a0) * r0)
      pts.push(Math.sin(a1) * r1, y1, Math.cos(a1) * r1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  return g
}

/** Stopcock handle rotation angle (radians) based on semantic stopcock state. */
export function stopcockAngle(state?: string): number {
  if (!state || state === 'closed' || state === 'off') return 0
  if (state === 'half-drop' || state === 'slow' || state === 'drop') return Math.PI / 4
  if (state === 'open' || state === 'fast' || state === 'stream' || state === 'on') return Math.PI / 2
  return 0
}

/** Anchor point of a solid held by tweezers or tongs. */
const heldPoint = (v: RendererVessel) => (v.key === 'tongs' ? { x: 45.5, y: 199 } : { x: 20, y: 172 })

export function createUnits(scene: T.Scene, shadowG?: T.BufferGeometry, shadowM?: T.Material) {
  let darkTheme = false
  const glass = (amber: boolean) =>
    new T.MeshPhysicalMaterial({
      color: amber ? 0xc07c36 : 0xffffff,
      transmission: amber ? 0.88 : 0.96,
      roughness: amber ? 0.08 : 0.03,
      metalness: 0.0,
      thickness: amber ? 4.5 : 2.0,
      ior: amber ? 1.5 : 1.48,
      attenuationColor: new T.Color(amber ? 0xc87020 : 0xeef9ff),
      attenuationDistance: amber ? 16 : 240,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.15,
    })
  const materials = new Map<Part, T.Material>([
    ['glass', glass(false)],
    ['amber', glass(true)],
    [
      'cobalt',
      new T.MeshPhysicalMaterial({
        color: 0x1642c8,
        roughness: 0.06,
        metalness: 0.02,
        transparent: true,
        opacity: 0.62,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    ],
  ])
  for (const [key, [color, roughness, metalness]] of Object.entries(colors))
    materials.set(key as Part, new T.MeshStandardMaterial({ color, roughness, metalness }))

  // Fast / software-GL glass uses a crisp Fresnel ShaderMaterial (never murky opaque pale-blue plastic!).
  const fastGlass = new Map<Part, T.Material>([
    ['glass', createFresnelGlassMaterial(false, darkTheme)],
    ['amber', createFresnelGlassMaterial(true, darkTheme)],
  ])
  // Dedicated high-contrast NB studio glass for apparatus thumbnails (`addUnit(v, true)`).
  const previewGlass = new Map<Part, T.Material>([
    ['glass', createPreviewGlassMaterial(false)],
    ['amber', createPreviewGlassMaterial(true)],
  ])
  // Subtle Fresnel rim overlay applied on hardware PBR glass so borosilicate edges stay crisp on any background.
  const rimGlass = createFresnelGlassMaterial(false, darkTheme)
  rimGlass.uniforms.uCenterAlpha.value = 0.02
  rimGlass.uniforms.uEdgeAlpha.value = 0.36
  const rimAmber = createFresnelGlassMaterial(true, darkTheme)
  rimAmber.uniforms.uCenterAlpha.value = 0.03
  rimAmber.uniforms.uEdgeAlpha.value = 0.42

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
  const flatCap = new T.CylinderGeometry(1, 1, 1, 32)
  const taperedStopperG = new T.CylinderGeometry(1.06, 0.86, 1, 32)
  const cupPaper = lathe(
    [
      [0, 0],
      [2, 0],
      [50, 53],
      [51, 54],
      [48, 54],
      [0, 2],
    ],
    32,
  )
  const pistonG = new T.CylinderGeometry(13, 13, 7, 24)
  const knobG = new T.CylinderGeometry(17, 17, 5, 24)
  const stemG = new T.CylinderGeometry(4, 4, 42, 16)
  const stopcockKeyG = new T.BoxGeometry(36, 7.5, 6.5)
  const stopcockPinG = new T.CylinderGeometry(5, 5, 16, 16)
  const thermoColG = new T.CylinderGeometry(2.3, 2.3, 1, 14)
  const wickGlowG = new T.SphereGeometry(5.5, 12, 8)
  const coolantJacketG = new T.CylinderGeometry(16.5, 16.5, 188, 24, 1, true)
  const hotplateDeckG = new T.CylinderGeometry(64, 64, 4.5, 40)
  const bathWaterG = new T.CylinderGeometry(74, 74, 2.2, 40)
  const tyndallBeamG = new T.CylinderGeometry(11, 16, 1, 20, 1, true)
  tyndallBeamG.rotateZ(Math.PI / 2)

  const gasSkin = new T.MeshPhysicalMaterial({
    color: 0x6faecb,
    roughness: 0.35,
    clearcoat: 0.5,
    metalness: 0.18,
    sheen: 0.45,
  })
  const coolantMat = new T.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.18,
    metalness: 0.05,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const crackMat = new T.LineBasicMaterial({
    color: 0xdcf2ff,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  })
  const tyndallMat = new T.MeshBasicMaterial({
    color: 0xfff8dc,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
  })
  const glassStopperMat = new T.MeshPhysicalMaterial({
    color: 0xddecf4,
    roughness: 0.22,
    metalness: 0.02,
    transparent: true,
    opacity: 0.82,
    clearcoat: 0.7,
  })
  const amberStopperMat = new T.MeshPhysicalMaterial({
    color: 0x995823,
    roughness: 0.26,
    metalness: 0.02,
    transparent: true,
    opacity: 0.88,
    clearcoat: 0.6,
  })
  const mirrorBaseMat = new T.MeshStandardMaterial({
    color: 0xeaf0f6,
    metalness: 0.96,
    roughness: 0.08,
    transparent: true,
    opacity: 0,
    side: T.BackSide,
    envMapIntensity: 1.5,
  })

  const liquidGeometries = new Map<string, T.BufferGeometry>()
  const mirrorGeometries = new Map<string, T.BufferGeometry>()
  const markGeometries = new Map<string, T.BufferGeometry>()
  const markMaterial = new T.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  })
  const previewMarkMaterial = new T.LineBasicMaterial({
    color: 0x1e3a5f,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  })
  const solidTemplates = createSolidGeometryTemplates()
  const unitThemes = new Set<(dark: boolean) => void>()

  const liquidGeometryFor = (key: string, profile: NonNullable<ReturnType<typeof vesselProfile>>) => {
    let geometry = liquidGeometries.get(key)
    if (!geometry) {
      geometry = createLiquidGeometry(profile, 40)
      liquidGeometries.set(key, geometry)
    }
    return geometry
  }
  const mirrorGeometryFor = (key: string, profile: NonNullable<ReturnType<typeof vesselProfile>>) => {
    let geometry = mirrorGeometries.get(key)
    if (!geometry) {
      const scaled = profile.inner.map(([r, y]) => [Math.max(0.15, r * 0.985), y] as const)
      geometry = lathe([...scaled], 40)
      mirrorGeometries.set(key, geometry)
    }
    return geometry
  }
  const marksGeometryFor = (
    key: string,
    cap: number,
    profile: NonNullable<ReturnType<typeof vesselProfile>>,
    dark: boolean,
  ) => {
    const marks = volumeMarks(key, cap)
    if (!marks.length) return undefined
    const id = `${key}:${Math.round(cap)}:${dark ? 'd' : 'l'}`
    let geometry = markGeometries.get(id)
    if (!geometry) {
      geometry = buildVolumeMarkGeometry(profile, marks, { darkTheme: dark })
      markGeometries.set(id, geometry)
    }
    return geometry
  }

  const addUnit = (v: RendererVessel, preview = false) => {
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
      bodyParts: [Part, T.Mesh][] = [],
      rimOverlays: { part: Part; mesh: T.Mesh }[] = []
    for (const [part, geometry] of parts) {
      const surface = mesh(geometry, (preview ? previewGlass.get(part) : undefined) ?? materials.get(part)!)
      body.add(surface)
      bodyParts.push([part, surface])
      if (part === 'glass' || part === 'amber') {
        const rim = mesh(geometry, part === 'amber' ? rimAmber : rimGlass)
        rim.renderOrder = 4
        rim.visible = !preview
        body.add(rim)
        rimOverlays.push({ part, mesh: rim })
      }
    }
    const profile = vesselProfile(v.key)
    const cap = v.cap || 100
    // Normal transparent liquid shader layers; geometry is static and clipped in world space.
    const liquidGeometry = profile ? liquidGeometryFor(v.key, profile) : undefined
    const liquidMeshes: T.Mesh[] = []
    const liquidMaterials: T.ShaderMaterial[] = []
    if (profile && liquidGeometry) {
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
    const liquidSurface = profile ? createLiquidSurface() : undefined
    if (liquidSurface) root.add(liquidSurface.mesh)
    const interfaceSurface = profile ? createLiquidSurface() : undefined
    if (interfaceSurface) {
      interfaceSurface.mesh.renderOrder = 4
      root.add(interfaceSurface.mesh)
    }

    // Real volumetric clipped gas renderer for this vessel (strictly clipped at uLiquidY!).
    const gasRenderer = profile ? createGasRenderer() : undefined
    if (gasRenderer) body.add(gasRenderer.group)

    // Outer-wall graduation ticks + crisp numeric CanvasTexture decal strip.
    let markMesh: T.LineSegments | undefined
    let gradLabelMesh: T.Mesh | undefined
    let gradLabelTex: T.CanvasTexture | null = null
    let gradLabelMat: T.MeshBasicMaterial | undefined
    let gradLabelGeo: T.BufferGeometry | undefined
    let markDarkState = preview ? false : darkTheme
    const rebuildMarks = (dark: boolean) => {
      if (!profile) return
      const effectiveDark = preview ? false : dark
      const marks = volumeMarks(v.key, cap)
      if (!marks.length) return
      const markGeometry = marksGeometryFor(v.key, cap, profile, effectiveDark)
      if (markGeometry) {
        if (markMesh) {
          markMesh.geometry = markGeometry
        } else {
          markMesh = new T.LineSegments(markGeometry, preview ? previewMarkMaterial : markMaterial)
          markMesh.position.x = profile.x ?? 0
          markMesh.renderOrder = 5
          body.add(markMesh)
        }
      }
      // Curved numeric label decal strip on outer wall.
      const isNarrow = v.key === 'buret' || v.key === 'rubberBuret' || v.key === 'pipette' || v.key === 'syringe'
      const yMin = marks.length === 1 ? Math.max(profile.outer[0][1], marks[0].y - 18) : Math.max(profile.outer[0][1] + 2, marks[0].y - 8)
      const yMax = marks.length === 1 ? Math.min(profile.outer.at(-1)![1] - 2, marks[0].y + 18) : Math.min(profile.outer.at(-1)![1] - 2, marks.at(-1)!.y + 12)
      const nextTex = createGraduationLabelTexture(v.key, cap, marks, yMin, yMax, effectiveDark)
      if (nextTex) {
        if (gradLabelTex) gradLabelTex.dispose()
        gradLabelTex = nextTex
        if (!gradLabelGeo) {
          gradLabelGeo = buildCurvedLabelGeometry(profile, yMin, yMax, isNarrow ? 1.55 : 0.92, 0.58)
        }
        if (!gradLabelMat) {
          gradLabelMat = new T.MeshBasicMaterial({
            map: gradLabelTex,
            transparent: true,
            depthWrite: false,
            side: T.FrontSide,
          })
        } else {
          gradLabelMat.map = gradLabelTex
          gradLabelMat.needsUpdate = true
        }
        if (!gradLabelMesh) {
          gradLabelMesh = mesh(gradLabelGeo, gradLabelMat)
          gradLabelMesh.position.x = profile.x ?? 0
          gradLabelMesh.renderOrder = 6
          body.add(gradLabelMesh)
        }
      }
      markDarkState = effectiveDark
    }
    rebuildMarks(preview ? false : darkTheme)
    const onTheme = (dark: boolean) => {
      if (preview) return
      if (dark !== markDarkState) rebuildMarks(dark)
    }
    unitThemes.add(onTheme)

    // Reagent label CanvasTexture decal on front outer wall.
    let reagentLabelMesh: T.Mesh | undefined
    let reagentLabelGeo: T.BufferGeometry | undefined
    let reagentLabelMat: T.MeshBasicMaterial | undefined
    let reagentLabelTex: T.CanvasTexture | null = null
    let lastReagentLabel = ''

    // Inner-wall reflective silver mirror shell.
    let mirrorMesh: T.Mesh | undefined
    let mirrorMat: T.MeshStandardMaterial | undefined

    // Crack overlay lines.
    let crackMesh: T.LineSegments | undefined

    // Tyndall scattering beam for Fe(OH)3 / colloids.
    let tyndallMesh: T.Mesh | undefined

    let solidRenderer: SolidRendererHandle | undefined
    const gasTint = v.stockColor
    const skin = v.key === 'gasBag' ? gasSkin.clone() : gasSkin
    if (v.key === 'gasBag' && gasTint) skin.color.set(gasTint)
    const bag = mesh(sphere, skin),
      bulb = mesh(sphere, materials.get('red')!),
      capMesh = mesh(flatCap, materials.get('rubber')!),
      stopper = mesh(taperedStopperG, materials.get('ceramic')!)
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
    // Dynamic stopcock handle for buret / rubberBuret / sep.
    let stopcockGroup: T.Group | undefined
    if (v.key === 'buret' || v.key === 'rubberBuret' || v.key === 'sep') {
      stopcockGroup = new T.Group()
      const handleMat = materials.get(v.key === 'rubberBuret' ? 'rubber' : 'blue')!
      const pin = mesh(stopcockPinG, handleMat)
      pin.rotation.x = Math.PI / 2
      const barHandle = mesh(stopcockKeyG, handleMat)
      barHandle.position.z = 9
      stopcockGroup.add(pin, barHandle)
      const h = itemSize(v)
      const sy = v.key === 'sep' ? h - 188 : h - 277
      stopcockGroup.position.set(0, sy, 0)
      body.add(stopcockGroup)
    }
    // Dynamic thermometer mercury/alcohol column.
    let thermoCol: T.Mesh | undefined
    if (v.key === 'thermo') {
      thermoCol = mesh(thermoColG, materials.get('red')!)
      body.add(thermoCol)
    }
    // Alcohol-lamp glowing wick base when lit.
    let wickGlow: T.Mesh | undefined
    let wickGlowMat: T.MeshBasicMaterial | undefined
    if (v.key === 'lamp') {
      wickGlowMat = new T.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9 })
      wickGlow = mesh(wickGlowG, wickGlowMat)
      wickGlow.position.set(0, itemSize(v) - 36, 0)
      wickGlow.visible = false
      body.add(wickGlow)
    }
    // Hotplate glowing deck when on.
    let hotplateDeck: T.Mesh | undefined
    let hotplateDeckMat: T.MeshStandardMaterial | undefined
    if (v.key === 'hotplate') {
      hotplateDeckMat = new T.MeshStandardMaterial({
        color: 0x3b424c,
        roughness: 0.45,
        metalness: 0.35,
        emissive: new T.Color(0x000000),
        emissiveIntensity: 0,
      })
      hotplateDeck = mesh(hotplateDeckG, hotplateDeckMat)
      hotplateDeck.position.set(0, 50, 0)
      body.add(hotplateDeck)
    }
    // Water bath shimmering surface.
    let bathWater: T.Mesh | undefined
    let bathWaterMat: T.MeshPhysicalMaterial | undefined
    if (v.key === 'bath') {
      bathWaterMat = new T.MeshPhysicalMaterial({
        color: 0x62bee6,
        roughness: 0.08,
        metalness: 0.02,
        transparent: true,
        opacity: 0.68,
        clearcoat: 0.9,
      })
      bathWater = mesh(bathWaterG, bathWaterMat)
      bathWater.position.set(0, 62, 0)
      body.add(bathWater)
    }
    // Condenser coolant jacket fill.
    let coolantMesh: T.Mesh | undefined
    if (v.key === 'condenser') {
      coolantMesh = mesh(coolantJacketG, coolantMat)
      coolantMesh.position.set(0, itemSize(v) - 134, 0)
      coolantMesh.visible = false
      coolantMesh.renderOrder = 2
      body.add(coolantMesh)
    }
    // Live LCD / meter readout canvas (balance, ammeter, voltmeter).
    let readoutCanvas: HTMLCanvasElement | undefined
    let readoutTex: T.CanvasTexture | undefined
    let readoutMat: T.MeshBasicMaterial | undefined
    let readoutGeo: T.PlaneGeometry | undefined
    let readoutMesh: T.Mesh | undefined
    let lastReadout = ''
    if (
      (v.key === 'balance' || v.key === 'ammeter' || v.key === 'voltmeter') &&
      typeof document !== 'undefined'
    ) {
      readoutCanvas = document.createElement('canvas')
      readoutCanvas.width = v.key === 'balance' ? 256 : 220
      readoutCanvas.height = v.key === 'balance' ? 72 : 160
      readoutTex = new T.CanvasTexture(readoutCanvas)
      readoutTex.colorSpace = T.SRGBColorSpace
      readoutMat = new T.MeshBasicMaterial({ map: readoutTex })
      const w = itemWidth(v)
      if (v.key === 'balance') {
        const depth = Math.max(96, w * 0.62)
        readoutGeo = new T.PlaneGeometry(w * 0.44, 15)
        readoutMesh = mesh(readoutGeo, readoutMat)
        readoutMesh.position.set(-w * 0.1, 22, depth * 0.5 + 8.5)
      } else {
        readoutGeo = new T.PlaneGeometry(w - 44, 37)
        readoutMesh = mesh(readoutGeo, readoutMat)
        readoutMesh.position.set(0, 74, 21.5)
      }
      body.add(readoutMesh)
      const initial = v.key === 'balance' ? '0.0 g' : v.key === 'ammeter' ? '0.00 A' : '0.00 V'
      renderReadoutCanvas(readoutCanvas, initial, v.key)
      readoutTex.needsUpdate = true
      lastReadout = initial
    }

    if (v.key === 'gasBag') body.add(bag)
    if (v.key === 'dropper' || v.key === 'dripBottle') body.add(bulb)
    if (v.key === 'lamp') body.add(capMesh)
    if (v.key === 'paper') body.add(folded)
    if (profile) body.add(stopper)

    let oldMode: boolean | undefined
    let liquidState: LiquidLayerInput[] = []
    let lastLiquidWorldY = -1e6
    let lastLiquidHeight = 0
    let lastAgitation = 0
    let lastTurbidity = 0
    let lastEmulsion = 0
    let lastGasMmol: Record<string, number> = {}
    let lastTemp = v.temp
    let lastCap = cap
    let lastVolume = v.vol
    let lastTyndall = false
    const initialTint = gasTint

    const refreshLiquid = (timeSec?: number) => {
      if (!profile || !liquidSurface) return
      const now = timeSec ?? (typeof performance !== 'undefined' ? performance.now() / 1000 : 0)
      if (!liquidState.length) {
        for (const liquid of liquidMeshes) liquid.visible = false
        liquidSurface.mesh.visible = false
        if (interfaceSurface) interfaceSurface.mesh.visible = false
        lastLiquidWorldY = -1e6
        lastLiquidHeight = 0
        return
      }
      const blended = blendEmulsion(liquidState, lastEmulsion)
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
      for (let i = 0; i < 2; i++) {
        const layer = blended[i]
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
          agitation: lastAgitation,
          turbidity: Math.min(1, lastTurbidity + lastEmulsion * 0.45),
        })
        if (i === 0 && blended.length >= 2 && interfaceSurface) {
          const centerWorld = body.localToWorld(new T.Vector3(profile.x ?? 0, solution.axisHeight, 0))
          const offset = root.worldToLocal(centerWorld.clone())
          const squish = 1 / Math.max(0.65, solution.normalLocal[1])
          updateLiquidSurface(interfaceSurface, {
            center: offset,
            radius: solution.surfaceRadius * squish,
            color: '#f5fbff',
            opacity: 0.42 * (1 - lastEmulsion * 0.7),
            time: now,
            agitation: lastAgitation,
          })
        } else if (blended.length < 2 && interfaceSurface) {
          interfaceSurface.mesh.visible = false
        }
        lowerWorldY = planeWorldY
        if (i === blended.length - 1) {
          lastLiquidWorldY = planeWorldY
          lastLiquidHeight = Math.max(0, solution.axisHeight - profile.inner[0][1])
          const centerWorld = body.localToWorld(new T.Vector3(profile.x ?? 0, solution.axisHeight, 0))
          const offset = root.worldToLocal(centerWorld.clone())
          const squish = 1 / Math.max(0.65, solution.normalLocal[1])
          updateLiquidSurface(liquidSurface, {
            center: offset,
            radius: solution.surfaceRadius * squish,
            color: layer.color,
            opacity: Math.min(0.92, (layer.opacity ?? 0.35) + lastTurbidity * 0.25),
            time: now,
            agitation: lastAgitation,
          })
        }
      }
      for (let i = blended.length; i < liquidMeshes.length; i++) liquidMeshes[i].visible = false
    }

    const refreshGas = (timeSec: number) => {
      if (!profile || !gasRenderer) return
      const headspace = Math.max(10, (lastCap || 100) - lastVolume)
      const amounts = Object.entries(lastGasMmol)
        .filter(([, mmol]) => mmol > 0)
        .map(([id, mmol]) => ({ id, mmol }))
      const mixed = mixGasColor(amounts)
      if (mixed.color) {
        gasRenderer.sync(
          [
            {
              id: v.id,
              key: v.key,
              profile,
              gasMmol: lastGasMmol,
              headspaceMl: headspace,
              liquidPlaneWorldY: lastLiquidWorldY,
              color: mixed.color,
              opacity: gasOpacity(mixed.coloredMmol, headspace),
            },
          ],
          timeSec,
        )
      } else {
        gasRenderer.sync([], timeSec)
      }
    }

    return {
      key: v.key,
      root,
      tick(timeSec: number) {
        if (profile && liquidState.length) {
          for (const mat of liquidMaterials) {
            if (mat.uniforms.uTime) mat.uniforms.uTime.value = timeSec
          }
          if (liquidSurface?.mesh.visible) liquidSurface.material.uniforms.uTime.value = timeSec
          if (interfaceSurface?.mesh.visible) interfaceSurface.material.uniforms.uTime.value = timeSec
        }
        if (profile && gasRenderer) {
          refreshGas(timeSec)
        }
        if (wickGlow && wickGlow.visible) {
          const pulse = 0.85 + 0.22 * Math.sin(timeSec * 19) + 0.1 * Math.cos(timeSec * 31)
          wickGlow.scale.setScalar(pulse)
        }
        if (bathWater) {
          bathWater.position.y = 62 + Math.sin(timeSec * 2.2) * 0.45
        }
        if (lastTyndall && tyndallMesh && tyndallMesh.visible) {
          tyndallMat.opacity = 0.22 + 0.04 * Math.sin(timeSec * 3.1)
        }
      },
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
        root.visible = true
        root.scale.setScalar(scale)
        root.position.set(left, -top, (pose.z ?? 0) + order * 0.16)
        turn.position.y = itemSize(item) * 0.5
        turn.rotation.z = -T.MathUtils.degToRad(angle)
        body.position.y = -turn.position.y
        body.rotation.x = preview ? 0.3 : 0.17
        body.rotation.y = preview ? -0.33 : 0
        body.position.y += (1 - Math.cos(body.rotation.x)) * turn.position.y
        // Ground contact shadow right beneath vessel base (NOT floating at z = -120!).
        if (shadow) {
          const baseW = Math.max(24, itemWidth(item) * 0.92)
          const baseD = Math.max(14, baseW * 0.52)
          shadow.scale.set(baseW, baseD, 1)
          shadow.rotation.x = -Math.PI / 2 + 0.17
          shadow.position.set(0, 4, 0)
          shadow.visible = pose.z == null
        }
        if (oldMode !== fast) {
          const glassOverride = preview ? previewGlass : fast ? fastGlass : undefined
          for (const [part, m] of bodyParts)
            m.material = glassOverride?.get(part) ?? materials.get(part)!
          for (const { mesh: rim } of rimOverlays) rim.visible = !fast && !preview
          oldMode = fast
        }
        const volume = pose.volume ?? item.vol
        lastVolume = volume
        lastCap = item.cap || 100
        lastTemp = item.temp
        lastGasMmol = item.gasMmol
        lastEmulsion = pose.emulsion ?? 0
        lastTurbidity = effectiveTurbidity(pose.turbidity ?? 0, pose.settlingProgress ?? 0)
        lastAgitation = Math.max(
          pose.stirring ? 0.72 : 0,
          item.temp >= 96 ? 1.0 : item.temp >= 84 ? (item.temp - 84) / 12 * 0.55 : 0,
        )
        const nowSec = typeof performance !== 'undefined' ? performance.now() / 1000 : 0
        if (profile) {
          liquidState = (pose.layers ?? []).filter((layer) => layer.volumeMl > 1e-5)
          refreshLiquid(nowSec)
          const [, rim] = profile.outer.at(-1)!
          const bottle = ['bottle', 'wide', 'amber'].includes(item.key)
          const jar = item.key === 'jar'
          // Render stoppers & glass plates cleanly on the LIVE bench too (removed !bottle && !jar hiding bug!).
          stopper.visible = item.sealed && item.key !== 'dripBottle'
          if (stopper.visible) {
            const r = (bottle || jar ? profile.outer : profile.inner).at(-1)![0]
            if (jar) {
              stopper.material = glassStopperMat
              stopper.scale.set(r * 1.12, 4.5, r * 1.12)
              stopper.position.set(profile.x, rim + 2.5, 0)
            } else if (bottle) {
              stopper.material = item.key === 'amber' ? amberStopperMat : glassStopperMat
              stopper.scale.set(r * 0.96, 17, r * 0.96)
              stopper.position.set(profile.x, rim + 7, 0)
            } else {
              stopper.material = materials.get('rubber')!
              stopper.scale.set(r * 1.06, 14, r * 1.06)
              stopper.position.set(profile.x, rim + 2, 0)
            }
          }
          // Volumetric clipped gas rendering in headspace above liquid.
          refreshGas(nowSec)

          // Reagent label decal on front outer wall.
          const labelText = (pose.label ?? '').trim()
          if (labelText !== lastReagentLabel) {
            lastReagentLabel = labelText
            if (reagentLabelTex) {
              reagentLabelTex.dispose()
              reagentLabelTex = null
            }
            if (labelText) {
              const nextTex = createReagentLabelTexture(labelText)
              if (nextTex) {
                reagentLabelTex = nextTex
                if (!reagentLabelGeo) {
                  const { yMin, yMax } = fillBounds(profile)
                  const span = yMax - yMin
                  const ly0 = yMin + span * (bottle ? 0.24 : 0.28)
                  const ly1 = yMin + span * (bottle ? 0.56 : 0.52)
                  reagentLabelGeo = buildCurvedLabelGeometry(profile, ly0, ly1, 0.88, 0.72, 6, 10)
                }
                if (!reagentLabelMat) {
                  reagentLabelMat = new T.MeshBasicMaterial({
                    map: reagentLabelTex,
                    transparent: true,
                    depthWrite: false,
                    side: T.FrontSide,
                  })
                } else {
                  reagentLabelMat.map = reagentLabelTex
                  reagentLabelMat.needsUpdate = true
                }
                if (!reagentLabelMesh) {
                  reagentLabelMesh = mesh(reagentLabelGeo, reagentLabelMat)
                  reagentLabelMesh.position.x = profile.x ?? 0
                  reagentLabelMesh.renderOrder = 6
                  body.add(reagentLabelMesh)
                }
                reagentLabelMesh.visible = true
              }
            } else if (reagentLabelMesh) {
              reagentLabelMesh.visible = false
            }
          }

          // Reflective metallic inner-wall silver mirror (pose.silverMirror or coatingOn === 'wall').
          const wallCoating = (pose.solids ?? []).find((s) => s.coatingOn === 'wall' && s.mmol > 0)
          const mirrorProgress = Math.max(
            pose.silverMirror ?? 0,
            wallCoating ? Math.min(1, 1 - Math.exp(-wallCoating.mmol / 0.2)) : 0,
          )
          if (mirrorProgress > 0.01) {
            if (!mirrorMesh) {
              mirrorMat = mirrorBaseMat.clone()
              mirrorMesh = mesh(mirrorGeometryFor(item.key, profile), mirrorMat)
              mirrorMesh.position.x = profile.x ?? 0
              mirrorMesh.renderOrder = 2.5
              body.add(mirrorMesh)
            }
            mirrorMat!.opacity = Math.min(0.95, mirrorProgress * 0.94)
            mirrorMesh.visible = true
          } else if (mirrorMesh) {
            mirrorMesh.visible = false
          }

          // Cracked glass fracture lines.
          if (pose.cracked) {
            if (!crackMesh) {
              crackMesh = new T.LineSegments(buildCrackGeometry(profile), crackMat)
              crackMesh.position.x = profile.x ?? 0
              crackMesh.renderOrder = 7
              body.add(crackMesh)
            }
            crackMesh.visible = true
          } else if (crackMesh) {
            crackMesh.visible = false
          }

          // Tyndall scattering beam for colloids.
          lastTyndall = !!pose.tyndall && volume > 0
          if (lastTyndall) {
            if (!tyndallMesh) {
              tyndallMesh = mesh(tyndallBeamG, tyndallMat)
              tyndallMesh.position.x = profile.x ?? 0
              tyndallMesh.renderOrder = 5
              body.add(tyndallMesh)
            }
            const beamY = profile.inner[0][1] + Math.max(18, lastLiquidHeight * 0.5)
            const widthSpan = Math.max(60, outerRadius(profile, beamY) * 2.8)
            tyndallMesh.scale.set(widthSpan, 1, 1)
            tyndallMesh.position.y = beamY
            tyndallMesh.visible = true
          } else if (tyndallMesh) {
            tyndallMesh.visible = false
          }
        }

        // All solids render together via morphology-grouped InstancedMesh + setColorAt.
        const solidInputs = (pose.solids ?? []).filter((solid) => solid.mmol > 0)
        if (solidInputs.length || solidRenderer) {
          const held = ['tweezers', 'tongs'].includes(item.key)
          let radius = 16
          if (held) {
            radius = 12
          } else if (profile) {
            const y0 = profile.inner[0][1] + 2
            radius = Math.max(4, innerRadius(profile, y0) * 0.82)
          }
          if (!solidRenderer) {
            solidRenderer = createSolidRenderer({ templates: solidTemplates, radius })
            body.add(solidRenderer.group)
          }
          if (held) {
            const at = heldPoint(item)
            solidRenderer.group.position.set(at.x - itemWidth(item) / 2, itemSize(item) - at.y, 6)
            solidRenderer.group.rotation.set(0.45, 0.2, 0.72)
          } else if (profile) {
            const y0 = profile.inner[0][1] + 2
            solidRenderer.group.position.set(profile.x ?? 0, y0, 0)
            solidRenderer.group.rotation.set(0, 0, 0)
          } else {
            const y0 = item.key === 'paper' ? 43 : itemSize(item) - 152
            solidRenderer.group.position.set(0, y0, 0)
            solidRenderer.group.rotation.set(0, 0, 0)
          }
          solidRenderer.update(solidInputs, 0.45, {
            radius,
            liquidHeight: lastLiquidHeight > 0 ? lastLiquidHeight : undefined,
            settlingProgress: pose.settlingProgress,
          })
        }

        if (item.key === 'gasBag') {
          const contents = Object.entries(item.gasMmol).filter(([, mmol]) => mmol > 0),
            total = contents.reduce((n, [, mmol]) => n + mmol, 0)
          const swell = 0.22 + (0.78 * total) / (total + 0.25)
          bag.position.y = 46
          bag.scale.set(61, 39 * swell, 18 * swell)
          const amounts = contents.map(([id, mmol]) => ({ id, mmol }))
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
        if (item.key === 'syringe') piston.position.y = 49 + 90 * T.MathUtils.clamp(volume / (item.cap || 20), 0, 1)
        if (item.key === 'dropper' || item.key === 'dripBottle') {
          bulb.visible = item.key === 'dropper' || item.sealed
          bulb.scale.set(14, item.key === 'dropper' ? 31 : 21, 13)
          bulb.position.y = itemSize(item) - (item.key === 'dropper' ? 36 : 25)
        }
        // Only alcohol lamp has a glass cap (NEVER burner!).
        if (item.key === 'lamp') {
          capMesh.visible = !item.on
          capMesh.position.y = itemSize(item) - 31
          capMesh.scale.set(17, 46, 17)
          capMesh.material = (preview ? previewGlass : fast ? fastGlass : materials).get('glass')!
          if (wickGlow) wickGlow.visible = !!item.on
        }
        // Rotatable stopcock handle.
        if (stopcockGroup) {
          stopcockGroup.rotation.z = stopcockAngle(pose.stopcock)
        }
        // Dynamic thermometer red mercury/alcohol column tracking item.temp (0..150 C).
        if (thermoCol) {
          const frac = T.MathUtils.clamp(lastTemp / 150, 0.06, 1)
          const colHeight = 14 + frac * 190
          thermoCol.scale.set(1, colHeight, 1)
          thermoCol.position.set(0, 16 + colHeight * 0.5, 0)
        }
        // Hotplate glowing deck when on.
        if (hotplateDeckMat) {
          if (item.on) {
            hotplateDeckMat.emissive.setHex(0xe84018)
            hotplateDeckMat.emissiveIntensity = 0.85
            hotplateDeckMat.color.setHex(0x6b2a1e)
          } else {
            hotplateDeckMat.emissive.setHex(0x000000)
            hotplateDeckMat.emissiveIntensity = 0
            hotplateDeckMat.color.setHex(0x3b424c)
          }
        }
        // Condenser coolant jacket fill.
        if (coolantMesh) {
          coolantMesh.visible = !!pose.coolant
        }
        // Live LCD / meter readout update.
        if (readoutCanvas && readoutTex && pose.reading && pose.reading !== lastReadout) {
          lastReadout = pose.reading
          renderReadoutCanvas(
            readoutCanvas,
            pose.reading,
            v.key as 'balance' | 'ammeter' | 'voltmeter',
          )
          readoutTex.needsUpdate = true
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
        unitThemes.delete(onTheme)
        scene.remove(root)
        for (const material of liquidMaterials) material.dispose()
        liquidSurface?.dispose()
        interfaceSurface?.dispose()
        solidRenderer?.dispose()
        gasRenderer?.dispose()
        if (gradLabelTex) gradLabelTex.dispose()
        gradLabelMat?.dispose()
        gradLabelGeo?.dispose()
        if (reagentLabelTex) reagentLabelTex.dispose()
        reagentLabelMat?.dispose()
        reagentLabelGeo?.dispose()
        mirrorMat?.dispose()
        crackMesh?.geometry.dispose()
        wickGlowMat?.dispose()
        hotplateDeckMat?.dispose()
        bathWaterMat?.dispose()
        readoutTex?.dispose()
        readoutMat?.dispose()
        readoutGeo?.dispose()
        if (skin !== gasSkin) skin.dispose()
      },
    }
  }
  const opacityFor = (gasAlpha: number) => Math.min(0.28, gasAlpha * 0.5)
  return {
    addUnit,
    material: (part: Part) => materials.get(part)!,
    fastGlassMaterial: (part: 'glass' | 'amber') => fastGlass.get(part)!,
    previewGlassMaterial: (part: 'glass' | 'amber') => previewGlass.get(part)!,
    setDarkTheme(dark: boolean) {
      if (dark === darkTheme) return
      darkTheme = dark
      updateFresnelTheme(fastGlass.get('glass') as T.ShaderMaterial, false, dark)
      updateFresnelTheme(fastGlass.get('amber') as T.ShaderMaterial, true, dark)
      updateFresnelTheme(rimGlass, false, dark)
      updateFresnelTheme(rimAmber, true, dark)
      for (const listener of unitThemes) listener(dark)
    },
    dispose() {
      unitThemes.clear()
      for (const g of assetCache.values()) for (const m of g.values()) m.dispose()
      for (const material of [
        ...materials.values(),
        ...fastGlass.values(),
        ...previewGlass.values(),
        rimGlass,
        rimAmber,
        gasSkin,
        coolantMat,
        crackMat,
        tyndallMat,
        glassStopperMat,
        amberStopperMat,
        mirrorBaseMat,
      ])
        material.dispose()
      for (const geometry of [
        sphere,
        grainGeometry,
        flatCap,
        taperedStopperG,
        cupPaper,
        pistonG,
        knobG,
        stemG,
        stopcockKeyG,
        stopcockPinG,
        thermoColG,
        wickGlowG,
        coolantJacketG,
        hotplateDeckG,
        bathWaterG,
        tyndallBeamG,
      ])
        geometry.dispose()
      markMaterial.dispose()
      previewMarkMaterial.dispose()
      for (const geometry of liquidGeometries.values()) geometry.dispose()
      for (const geometry of mirrorGeometries.values()) geometry.dispose()
      for (const geometry of markGeometries.values()) geometry.dispose()
      solidTemplates.dispose()
    },
  }
}
