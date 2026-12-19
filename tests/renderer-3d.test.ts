import { describe, expect, it } from 'vitest'
import * as T from 'three'
import { ResourceTracker } from '../src/renderer-3d/resources'
import {
  CLEAR_WATER_COLOR,
  SOLUTE_OPTICAL,
  computeLiquidOptical,
  effectiveTurbidity,
  hexToRgb,
  indicatorColor,
  liquidOpacity,
  mixBeerLambert,
  phenolphthaleinIntensity,
  rgbToHsl,
} from '../src/renderer-3d/optical'
import {
  GRADUATION_SPECS,
  VOLUME_TABLE_SEGMENTS,
  blendEmulsion,
  buildVolumeMarkGeometry,
  createLiquidGeometry,
  createVesselMesh,
  heightAtVolumeFraction,
  heightForVolume,
  solveHorizontalSurface,
  volumeAtHeight,
  volumeBelowHorizontalPlane,
  volumeMarks,
  volumeTableFor,
} from '../src/renderer-3d/vesselMesh'
import { innerRadius, outerRadius, vesselProfile } from '../src/renderer-3d/vessels'
import {
  SOLID_MORPHOLOGY_CAPS,
  approach,
  coatingCoverage,
  coatingFromSolid,
  createCoatingMaterial,
  createSolidRenderer,
  planSolidInstances,
} from '../src/renderer-3d/solidRenderer'
import {
  buildGasLayers,
  createGasRenderer,
  gasColor,
  gasOpacity,
  mixGasColor,
} from '../src/renderer-3d/gasRenderer'
import {
  FLAME_COLORS,
  MAX_PARTICLES,
  allocateParticles,
  applyFumeHoodBias,
  cobaltGlassFilter,
  createParticleSystem,
  flameColorFor,
  flameElementOf,
  overflowStreamRequest,
  pourStreamPoint,
  ParticlePool,
  suckBackRequest,
} from '../src/renderer-3d/particleSystem'
import {
  TUBE_STYLES,
  buildTubePoints,
  createTubeRenderer,
  portWorldPoint,
  sampleTubeCurve,
  tubeSignature,
} from '../src/renderer-3d/tubeRenderer'
import {
  CRYSTAL_IDS,
  CRYSTAL_STRUCTURES,
  SHARE_BY_ROLE,
  cartToFrac,
  coordinationShell,
  fracToCart,
  roleForFraction,
  sharingNetCount,
  sharingStateAt,
  sharingSteps,
} from '../src/renderer-3d/crystalViewer'
import { createMicroSimulation, ionsFromVessel, ION_SPECS } from '../src/renderer-3d/microView'
import {
  createFresnelGlassMaterial,
  createPreviewGlassMaterial,
  createUnits,
  stopcockAngle,
  updateFresnelTheme,
} from '../src/renderer-3d/units'
import { partitionPipePoses, resolveBenchTheme } from '../src/renderer-3d/benchScene'
import {
  AdaptiveQuality,
  MaterialCache,
  ORBIT_LIMITS,
  applyOrbitDelta,
  clampOrbit,
  initialContextState,
  qualityProfile,
  resetOrbit,
  transitionContext,
} from '../src/renderer-3d/sceneManager'
import {
  getSharedRenderer,
  resetSharedRenderer,
  sharedRendererSource,
} from '../src/renderer-3d/sharedRenderer'
import {
  MIN_VISIBLE_THUMBNAIL_PIXELS,
  THUMBNAIL_ALPHA_THRESHOLD,
  THUMBNAIL_SIZE,
  cachedThumbnail,
  clearThumbnailCache,
  hasVisibleThumbnailPixels,
  requestThumbnail,
  thumbnailStats,
} from '../src/renderer-3d/thumbnails'

describe('optical / beer-lambert', () => {
  it('Cu2+ blue + Fe3+ yellow mixes subtractively to yellow-green', () => {
    const cu = mixBeerLambert([
      { ...SOLUTE_OPTICAL['Cu2+'], concentrationM: 0.1 },
    ])
    const fe = mixBeerLambert([
      { ...SOLUTE_OPTICAL['Fe3+'], concentrationM: 0.1 },
    ])
    const both = mixBeerLambert([
      { ...SOLUTE_OPTICAL['Cu2+'], concentrationM: 0.1 },
      { ...SOLUTE_OPTICAL['Fe3+'], concentrationM: 0.1 },
    ])
    expect(cu.rgb[2]).toBeGreaterThan(cu.rgb[0])
    expect(cu.rgb[2]).toBeGreaterThan(cu.rgb[1])
    expect(fe.rgb[0]).toBeGreaterThan(fe.rgb[2])
    expect(fe.rgb[1]).toBeGreaterThan(fe.rgb[2])
    expect(both.rgb[1]).toBeGreaterThan(both.rgb[2])
    expect(both.rgb[1]).toBeGreaterThanOrEqual(both.rgb[0])
    expect(both.rgb[0]).toBeGreaterThan(both.rgb[2])
    expect(both.color).not.toBe(cu.color)
    expect(both.color).not.toBe(fe.color)
  })

  it('concentration increases absorbance and deepens colour', () => {
    const dilute = mixBeerLambert([{ ...SOLUTE_OPTICAL['Cu2+'], concentrationM: 0.05 }])
    const conc = mixBeerLambert([{ ...SOLUTE_OPTICAL['Cu2+'], concentrationM: 0.8 }])
    const lum = (c: string) => {
      const [r, g, b] = hexToRgb(c)
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    expect(lum(conc.color)).toBeLessThan(lum(dilute.color))
    expect(conc.absorbance[0]).toBeGreaterThan(dilute.absorbance[0])
    const opDilute = computeLiquidOptical({
      components: [{ ...SOLUTE_OPTICAL['Cu2+'], concentrationM: 0.05 }],
    })
    const opConc = computeLiquidOptical({
      components: [{ ...SOLUTE_OPTICAL['Cu2+'], concentrationM: 0.8 }],
    })
    expect(opConc.opacity).toBeGreaterThan(opDilute.opacity)
    expect(opDilute.opacity).toBeGreaterThan(0)
    expect(opConc.opacity).toBeLessThan(0.96)
  })

  it('phenolphthalein varies continuously across pH 8.0-9.8', () => {
    expect(phenolphthaleinIntensity(7.5)).toBe(0)
    expect(phenolphthaleinIntensity(8.0)).toBe(0)
    expect(phenolphthaleinIntensity(9.8)).toBe(1)
    expect(phenolphthaleinIntensity(10.6)).toBe(1)
    const mid = phenolphthaleinIntensity(8.9)
    expect(mid).toBeGreaterThan(0.2)
    expect(mid).toBeLessThan(0.8)
    expect(phenolphthaleinIntensity(8.5)).toBeLessThan(phenolphthaleinIntensity(9.2))
    const clear = indicatorColor('phenol', 7.4)
    const pink = indicatorColor('phenol', 9.8)
    expect(pink).not.toBe(clear)
    expect(hexToRgb(pink)[0]).toBeGreaterThan(hexToRgb(clear)[0])
    const optical = computeLiquidOptical({
      components: [{ ...SOLUTE_OPTICAL['Cu2+'], concentrationM: 0.1 }],
      indicator: { kind: 'phenol', ph: 9.2 },
    })
    expect(optical.phenolphthalein).toBeGreaterThan(0.5)
    expect(optical.indicatorColor).toBeDefined()
  })

  it('turbidity settles with settlingProgress and lowers opacity', () => {
    expect(effectiveTurbidity(0.8, 0)).toBeCloseTo(0.8)
    expect(effectiveTurbidity(0.8, 1)).toBe(0)
    expect(effectiveTurbidity(0.8, 0.5)).toBeLessThan(effectiveTurbidity(0.8, 0.2))
    const cloudy = computeLiquidOptical({ turbidity: 0.8, settlingProgress: 0 })
    const settled = computeLiquidOptical({ turbidity: 0.8, settlingProgress: 0.95 })
    expect(cloudy.opacity).toBeGreaterThan(settled.opacity)
    expect(cloudy.color).not.toBe(settled.color)
    expect(liquidOpacity({ absorbance: [0, 0, 0] })).toBeLessThan(0.2)
    expect(liquidOpacity({ absorbance: [2, 1, 0.5] })).toBeLessThanOrEqual(0.96)
    expect(liquidOpacity({ absorbance: [2, 1, 0.5] })).toBeGreaterThan(liquidOpacity({ absorbance: [0.2, 0.1, 0] }))
    expect(computeLiquidOptical({}).color).toBeTruthy()
    expect(CLEAR_WATER_COLOR).toMatch(/^#/)
  })
})

describe('vesselMesh volume integral and horizontal surface', () => {
  it('256-segment table is monotonic and consistent with exact integral', () => {
    expect(VOLUME_TABLE_SEGMENTS).toBe(256)
    for (const key of ['beaker', 'flask', 'vol', 'cylinder', 'tube']) {
      const table = volumeTableFor(key)
      expect(table.segments, key).toBe(256)
      expect(table.heights.length, key).toBe(257)
      expect(table.volumes.length, key).toBe(257)
      for (let i = 1; i < table.volumes.length; i++) {
        expect(table.volumes[i], key + ':' + i).toBeGreaterThan(table.volumes[i - 1])
        expect(table.heights[i], key + ':' + i).toBeGreaterThan(table.heights[i - 1])
      }
      const profile = vesselProfile(key)
      for (const f of [0.1, 0.35, 0.7, 1]) {
        const y = heightAtVolumeFraction(table, f)
        const vol = volumeAtHeight(profile, y, table.inset)
        expect(vol / table.totalVolume, key + '@' + f).toBeCloseTo(f, 3)
      }
    }
  })

  it('graduation marks align with real volumes and volumetric flask ring', () => {
    const volTable = volumeTableFor('vol')
    const volMarks = volumeMarks('vol', 100)
    expect(volMarks).toHaveLength(1)
    expect(volMarks[0].fraction).toBe(1)
    expect(volMarks[0].major).toBe(true)
    expect(volMarks[0].y).toBeCloseTo(heightForVolume(volTable, 100, 100), 6)
    expect(volMarks[0].label).toContain('100')
    const cyl = volumeMarks('cylinder', 100)
    expect(cyl.length).toBe(50)
    for (let i = 1; i < cyl.length; i++) expect(cyl[i].y).toBeGreaterThan(cyl[i - 1].y)
    const majors = cyl.filter((m) => m.major)
    expect(majors).toHaveLength(10)
    expect(majors[0].label).toBe('10')
    expect(majors.at(-1)!.volumeMl).toBeCloseTo(100)
    const beaker = volumeMarks('beaker', 250)
    expect(beaker.every((m) => m.y > 0 && m.y <= vesselProfile('beaker')!.inner.at(-1)![1])).toBe(true)
    const geometry = buildVolumeMarkGeometry(vesselProfile('beaker')!, beaker)
    expect(geometry.getAttribute('position').count).toBeGreaterThan(beaker.length * 3)
    geometry.dispose()
    expect(volumeMarks('rod', 0)).toHaveLength(0)
  })

  it('tilted horizontal plane compensates volume and triggers overflow', () => {
    const profile = vesselProfile('beaker')!
    const table = volumeTableFor('beaker')
    const upright = solveHorizontalSurface(profile, 120, 250, { tiltX: 0, tiltZ: 0 }, { segments: 256 })
    expect(upright.converged).toBe(true)
    expect(upright.planeY).toBeCloseTo(heightForVolume(table, 120, 250), 1)
    const tilted = solveHorizontalSurface(profile, 120, 250, { tiltZ: 0.42 }, { segments: 256 })
    expect(tilted.converged).toBe(true)
    expect(tilted.normalLocal[0]).not.toBe(0)
    expect(tilted.axisOffset).not.toBeCloseTo(upright.axisOffset, 0.5)
    const volBelow = volumeBelowHorizontalPlane(profile, tilted.normalLocal, tilted.axisOffset, { segments: 256 })
    const expected = (120 / 250) * table.totalVolume
    expect(Math.abs(volBelow - expected) / expected).toBeLessThan(0.02)
    expect(tilted.overflowing).toBe(false)
    const overflow = solveHorizontalSurface(profile, 248, 250, { tiltZ: 0.45 }, { segments: 128 })
    expect(overflow.overflowing).toBe(true)
    expect(overflow.overflowMl).toBeGreaterThan(5)
    expect(overflow.planeY + (profile.x ?? 0) * 0).toBeLessThanOrEqual(overflow.rimLowestY + 1e-3)
    const empty = solveHorizontalSurface(profile, 0, 250, { tiltZ: 0.3 })
    expect(empty.overflowing).toBe(false)
    expect(empty.geometricVolume).toBe(0)
    const normal = solveHorizontalSurface(profile, 60, 250, { normalLocal: [0, 1, 0] }, { segments: 64 })
    expect(normal.normalLocal[1]).toBeCloseTo(1)
    expect(innerRadius(profile, 50)).toBeGreaterThan(0)
    const twoPhase = blendEmulsion(
      [
        { volumeMl: 50, color: '#2f7ee8', opacity: 0.3 },
        { volumeMl: 30, color: '#e8c23a', opacity: 0.3 },
      ],
      0,
    )
    expect(twoPhase).toHaveLength(2)
    const emulsion = blendEmulsion(twoPhase, 1)
    expect(emulsion).toHaveLength(1)
    expect(emulsion[0].volumeMl).toBe(80)
    expect(emulsion[0].opacity).toBeGreaterThan(twoPhase[0].opacity ?? 0)
  })

  it('vessel mesh shader clips in world space and disposes tracked resources', () => {
    const handle = createVesselMesh({ key: 'beaker', capMl: 250 })
    const geometry = createLiquidGeometry(handle.profile)
    expect(geometry.getAttribute('position').count).toBeGreaterThan(3)
    geometry.dispose()
    const result = handle.update({ layers: [{ volumeMl: 80, color: '#2f7ee8', opacity: 0.4, kind: 'aq' }, { volumeMl: 30, color: '#e8c23a', opacity: 0.5, kind: 'org' }], tiltX: 0.25 })
    expect(result.active).toBe(false)
    let mat: T.ShaderMaterial | undefined
    handle.root.traverse((child) => {
      const mesh = child as T.Mesh
      const material = mesh.material as T.ShaderMaterial | undefined
      if (!mat && material?.isShaderMaterial && material.uniforms?.uPlanePoint) mat = material
    })
    expect(mat).toBeDefined()
    expect(mat!.fragmentShader).toContain('uPlanePoint')
    expect(mat!.transparent).toBe(true)
    expect(mat!.depthWrite).toBe(false)
    const tracked = handle.tracker.tracked().total
    expect(tracked).toBeGreaterThan(0)
    handle.dispose()
    expect(handle.tracker.counts().total).toBe(0)
    expect(handle.tracker.disposed().total).toBe(tracked)
  })
})

describe('solidRenderer instancing and coating', () => {
  it('groups multiple solids by morphology with shared templates and caps', () => {
    const plan = planSolidInstances([
      { speciesId: 'CuO', mmol: 1, morphology: 'powder' },
      { speciesId: 'AgCl', mmol: 0.5, morphology: 'floc' },
      { speciesId: 'Fe:piece', mmol: 0.2, morphology: 'strip' },
      { speciesId: 'I2', mmol: 0.3, morphology: 'crystal' },
      { speciesId: 'CuO', mmol: 2, morphology: 'powder' },
    ])
    expect(plan.groups).toHaveLength(4)
    expect(new Set(plan.groups.map((g) => g.morphology)).size).toBe(4)
    expect(plan.total).toBe(plan.instances.length)
    expect(plan.groups.reduce((sum, g) => sum + g.count, 0)).toBe(plan.total)
    for (const group of plan.groups) {
      expect(group.count).toBeLessThanOrEqual(SOLID_MORPHOLOGY_CAPS[group.morphology])
      expect(group.instances.every((i) => i.speciesId && i.color && Number.isFinite(i.scale))).toBe(true)
    }
    expect(plan.speciesCount.CuO).toBeGreaterThan(2)
    const colors = new Set(plan.instances.map((i) => i.color))
    expect(colors.size).toBeGreaterThanOrEqual(4)
    const capped = planSolidInstances(
      [{ speciesId: 'CuO', mmol: 5, morphology: 'powder' }],
      { maxPerMorphology: { powder: 3 } },
    )
    expect(capped.total).toBe(3)
    const trimmed = planSolidInstances(
      [
        { speciesId: 'CuO', mmol: 5, morphology: 'powder' },
        { speciesId: 'AgCl', mmol: 5, morphology: 'floc' },
      ],
      { maxTotal: 12 },
    )
    expect(trimmed.total).toBeLessThanOrEqual(12)
    expect(trimmed.speciesCount.CuO ?? 0).toBeGreaterThan(0)
    expect(trimmed.speciesCount.AgCl ?? 0).toBeGreaterThan(0)
  })

  it('smoothly interpolates growth/dissolution and coating coverage', () => {
    const half = approach(0, 1, 0.1, 7)
    expect(half).toBeCloseTo(1 - Math.exp(-0.7), 6)
    expect(approach(0, 1, 0.2, 7)).toBeGreaterThan(half)
    expect(approach(1, 0, 0.1, 7)).toBeCloseTo(Math.exp(-0.7), 6)
    expect(approach(0.5, 0.5, 0.1, 7)).toBe(0.5)
    expect(coatingCoverage(0)).toBe(0)
    expect(coatingCoverage(0.25)).toBeGreaterThan(coatingCoverage(0.05))
    expect(coatingCoverage(100)).toBeLessThanOrEqual(1)
    const spec = coatingFromSolid({ speciesId: 'Cu', mmol: 0.5, morphology: 'coating', coatingOn: 'Fe' })
    expect(spec).toMatchObject({ substrateId: 'Fe', coatingId: 'Cu' })
    const material = createCoatingMaterial('#7f8790', '#b87333')
    material.setCoverage(0.4)
    expect(material.uniforms.uCoverage.value).toBeCloseTo(0.4)
    material.setCoverage(3)
    expect(material.uniforms.uCoverage.value).toBe(1)
    material.dispose()
  })

  it('solid renderer creates instanced meshes, colors and disposes resources', () => {
    const tracker = new ResourceTracker()
    const renderer = createSolidRenderer({ tracker })
    const plan = renderer.update(
      [
        { speciesId: 'CuO', mmol: 0.6, morphology: 'powder' },
        { speciesId: 'AgCl', mmol: 0.8, morphology: 'floc' },
        { speciesId: 'Cu', mmol: 0.4, morphology: 'coating', coatingOn: 'Fe' },
      ],
      0.016,
    )
    expect(plan.total).toBeGreaterThan(0)
    const stats = renderer.stats()
    expect(stats.groups).toBeGreaterThanOrEqual(2)
    expect(stats.instances).toBe(stats.instances)
    expect(stats.instances).toBeGreaterThan(0)
    const instanced = renderer.group.children.filter((child): child is T.InstancedMesh => (child as T.InstancedMesh).isInstancedMesh)
    expect(instanced.length).toBeGreaterThanOrEqual(2)
    expect(instanced.some((mesh) => mesh.count > 0 && mesh.instanceColor !== null)).toBe(true)
    // Removed solids fade smoothly instead of vanishing in one frame.
    renderer.update([], 0.016)
    const faded = renderer.stats().instances
    expect(faded).toBeGreaterThan(0)
    renderer.clear()
    expect(renderer.stats().instances).toBe(0)
    renderer.dispose()
    expect(tracker.counts().total).toBe(0)
    expect(tracker.disposed().total).toBeGreaterThan(0)
  })
})

describe('gas renderer', () => {
  it('maps colored gases and concentration to opacity', () => {
    expect(gasColor('Cl2')).toBeTruthy()
    expect(gasColor('NO2')).toBeTruthy()
    expect(gasColor('Br2')).toBeTruthy()
    expect(gasColor('I2')).toBeTruthy()
    expect(gasColor('O2')).toBeUndefined()
    expect(gasOpacity(0)).toBe(0)
    expect(gasOpacity(1)).toBeGreaterThan(0)
    expect(gasOpacity(5)).toBeGreaterThan(gasOpacity(1))
    expect(gasOpacity(1000)).toBeLessThanOrEqual(0.68)
    const mixed = mixGasColor([
      { id: 'Cl2', mmol: 1 },
      { id: 'Br2', mmol: 1 },
    ])
    expect(mixed.color).toBeTruthy()
    expect(mixed.color).not.toBe(gasColor('Cl2'))
    const mixedO2 = mixGasColor([{ id: 'O2', mmol: 5 }])
    expect(mixedO2.color).toBeUndefined()
    const layers = buildGasLayers([
      { id: 1, key: 'gasWash', gasMmol: { Cl2: 1.2 }, headspaceMl: 100 },
      { id: 2, key: 'gasWash', gasMmol: { O2: 10 } },
    ])
    expect(layers).toHaveLength(1)
    expect(layers[0].gases).toContain('Cl2')
  })

  it('gas renderer syncs volume meshes and releases resources', () => {
    const tracker = new ResourceTracker()
    const gas = createGasRenderer({ tracker })
    const specs = gas.sync(
      [
        { id: 1, key: 'gasWash', gasMmol: { NO2: 2 }, headspaceMl: 120 },
        { id: 2, key: 'gasWash', gasMmol: { Br2: 0 } },
      ],
      1.2,
    )
    expect(specs).toHaveLength(1)
    expect(gas.stats().layers).toBe(1)
    gas.sync([{ id: 1, key: 'gasWash', gasMmol: {} }])
    expect(gas.stats().layers).toBe(0)
    gas.dispose()
    expect(tracker.counts().total).toBe(0)
    expect(tracker.disposed().total).toBeGreaterThan(0)
  })
})

describe('particle pool, flame spectrum and effects', () => {
  it('caps the unified GPU pool at 4000 and allocates by vessel priority', () => {
    expect(MAX_PARTICLES).toBe(4000)
    const requests = [
      { id: 'low', vesselId: 2, kind: 'mist' as const, count: 2000, priority: 1 },
      { id: 'high', vesselId: 1, kind: 'bubble' as const, count: 3000, priority: 10 },
    ]
    const plan = allocateParticles(requests)
    expect(plan.total).toBe(4000)
    expect(plan.dropped).toBe(1000)
    expect(plan.capacity).toBe(4000)
    const high = plan.entries.find((e) => e.id === 'high')!
    const low = plan.entries.find((e) => e.id === 'low')!
    expect(high.granted).toBe(3000)
    expect(low.granted).toBe(1000)
    expect(high.start + high.granted).toBeLessThanOrEqual(plan.total)
    expect(plan.entries.reduce((sum, e) => sum + e.granted, 0)).toBe(4000)
    const many = allocateParticles([
      { id: 'a', vesselId: 1, kind: 'bubble', count: 3000 },
      { id: 'b', vesselId: 1, kind: 'flame', count: 3000 },
    ])
    expect(many.total).toBeLessThanOrEqual(MAX_PARTICLES)
    expect(many.dropped).toBe(2000)
    expect(new ParticlePool().capacity).toBe(4000)
    const empty = allocateParticles([])
    expect(empty.total).toBe(0)
  })

  it('provides procedural flame spectrum including Sr/Rb/Cs and cobalt glass filter', () => {
    for (const element of ['Sr', 'Rb', 'Cs', 'Na', 'K', 'Cu', 'Li', 'Ca', 'Ba']) {
      expect(FLAME_COLORS[element], element).toBeTruthy()
    }
    expect(flameElementOf('SrCl2')).toBe('Sr')
    expect(flameElementOf('RbNO3')).toBe('Rb')
    expect(flameElementOf('Cs2CO3')).toBe('Cs')
    expect(flameElementOf('CuSO4')).toBe('Cu')
    expect(flameElementOf('NaCl')).toBe('Na')
    const na = flameColorFor('NaCl')
    const naCobalt = flameColorFor('NaCl', { cobaltGlass: true })
    expect(naCobalt).not.toBe(na)
    const hueBefore = rgbToHsl(hexToRgb(na)).h
    const hueAfter = rgbToHsl(hexToRgb(naCobalt)).h
    expect(hueBefore).toBeGreaterThan(35)
    expect(hueBefore).toBeLessThan(70)
    expect(hueAfter < 30 || hueAfter > 70).toBe(true)
    const filtered = cobaltGlassFilter('#f5c518')
    expect(filtered).not.toBe('#f5c518')
    expect(flameColorFor('SrCl2', { cobaltGlass: true })).not.toBe(flameColorFor('SrCl2'))
  })

  it('particle system update respects pool limit and disposes GPU resources', () => {
    const tracker = new ResourceTracker()
    const particles = createParticleSystem({ capacity: 4000, tracker })
    const plan = particles.update(
      [
        {
          id: 'bubbles',
          vesselId: 1,
          kind: 'bubble',
          count: 4500,
          priority: 5,
          origin: [0, 30, 0],
          spread: 15,
        },
      ],
      { dt: 0.016, time: 1 },
    )
    expect(plan.total).toBe(4000)
    expect(particles.stats().capacity).toBe(4000)
    expect(particles.stats().granted).toBe(4000)
    expect(particles.stats().active).toBeLessThanOrEqual(4000)
    particles.setCobaltGlass(true)
    expect(particles.stats().cobaltGlass).toBe(true)
    const streamPlan = particles.update(
      [
        {
          id: 'pour',
          vesselId: 2,
          kind: 'stream',
          count: 40,
          origin: [0, 80, 0],
          target: [40, 20, 0],
          color: '#2f7ee8',
        },
        {
          id: 'mist',
          vesselId: 3,
          kind: 'mist',
          count: 20,
          origin: [-40, 80, 0],
          fumeHood: true,
        },
      ],
      { dt: 0.016, time: 1.1, fumeHood: true },
    )
    expect(streamPlan.total).toBeLessThanOrEqual(4000)
    expect(streamPlan.dropped).toBe(0)
    particles.dispose()
    expect(tracker.counts().total).toBe(0)
    expect(tracker.disposed().total).toBeGreaterThan(0)
    const p0 = pourStreamPoint([0, 0, 0], [20, 0, 0], 0, 10)
    const p1 = pourStreamPoint([0, 0, 0], [20, 0, 0], 1, 10)
    const pm = pourStreamPoint([0, 0, 0], [20, 0, 0], 0.5, 10)
    expect(p0).toEqual([0, 0, 0])
    expect(p1).toEqual([20, 0, 0])
    expect(pm[1]).toBeGreaterThan(0)
    const bias = applyFumeHoodBias([0, 10, 0], true)
    expect(bias[0]).toBeLessThan(0)
    expect(applyFumeHoodBias([0, 10, 0], false)).toEqual([0, 10, 0])
    const back = suckBackRequest('back', 1, [10, 20, 0], [0, 50, 0])
    expect(back.kind).toBe('stream')
    expect(back.origin).toEqual([10, 20, 0])
    expect(back.target).toEqual([0, 50, 0])
    const spill = overflowStreamRequest('spill', 2, [0, 80, 0], [40, 20, 0])
    expect(spill.priority).toBe(2)
  })
})

describe('tube renderer', () => {
  it('builds sagging flexible curves and manages tube meshes', () => {
    const points = buildTubePoints([0, 50, 0], [80, 50, 0], 'wire')
    expect(points[0]).toEqual([0, 50, 0])
    expect(points[3]).toEqual([80, 50, 0])
    expect(points[1][1]).toBeLessThan(50)
    expect(points[2][1]).toBeLessThan(50)
    const sampled = sampleTubeCurve(points, 24)
    expect(sampled).toHaveLength(25)
    expect(sampled.every((p) => p.every(Number.isFinite))).toBe(true)
    const straight = buildTubePoints([0, 50, 0], [80, 50, 0], 'mount')
    expect(straight[1][1]).toBeCloseTo(50)
    expect(straight[2][1]).toBeCloseTo(50)
    expect(TUBE_STYLES['coolant-in'].color).not.toBe(TUBE_STYLES['coolant-out'].color)
    expect(portWorldPoint({ position: [10, 20, 0], rotationZ: Math.PI / 2, scale: 2 }, [1, 0, 0])[0]).toBeCloseTo(10)
    expect(portWorldPoint({ position: [10, 20, 0], rotationZ: Math.PI / 2, scale: 2 }, [1, 0, 0])[1]).toBeCloseTo(22)
    const tracker = new ResourceTracker()
    const renderer = createTubeRenderer({ tracker })
    renderer.update([
      { id: 'gas', kind: 'gas-tube', from: [0, 50, 0], to: [80, 60, 0] },
      { id: 'cool', kind: 'coolant-hose', from: [0, 20, 0], to: [90, 30, 0] },
    ])
    expect(renderer.stats().tubes).toBe(2)
    expect(renderer.group.children).toHaveLength(2)
    const before = tubeSignature({ id: 'gas', kind: 'gas-tube', from: [0, 50, 0], to: [80, 60, 0] })
    expect(tubeSignature({ id: 'gas', kind: 'gas-tube', from: [0, 51, 0], to: [80, 60, 0] })).not.toBe(before)
    renderer.update([{ id: 'gas', kind: 'gas-tube', from: [0, 51, 0], to: [80, 60, 0] }])
    expect(renderer.stats().tubes).toBe(1)
    renderer.dispose()
    expect(tracker.counts().total).toBe(0)
    expect(tracker.disposed().total).toBeGreaterThan(0)
  })
})

describe('crystal structures and sharing animation', () => {
  it('covers all 11 structures with correct net counts and coordination', () => {
    expect(CRYSTAL_IDS).toHaveLength(11)
    const expectedNet: Record<string, Record<string, number>> = {
      NaCl: { Na: 4, Cl: 4 },
      CsCl: { Cs: 1, Cl: 1 },
      diamond: { C: 8 },
      graphite: { C: 4 },
      dryIce: { C: 4, O: 8 },
      SiO2: { Si: 8, O: 16 },
      Cu: { Cu: 4 },
      Fe: { Fe: 2 },
      Mg: { Mg: 2 },
      CaF2: { Ca: 4, F: 8 },
      ice: { O: 8, H: 16 },
    }
    for (const id of CRYSTAL_IDS) {
      const spec = CRYSTAL_STRUCTURES[id]
      expect(spec.name.length, id).toBeGreaterThan(0)
      expect(spec.atoms.length, id).toBeGreaterThan(0)
      expect(sharingNetCount(spec), id).toEqual(expectedNet[id])
    }
    expect(SHARE_BY_ROLE.corner).toBe(1 / 8)
    expect(SHARE_BY_ROLE.edge).toBe(1 / 4)
    expect(SHARE_BY_ROLE.face).toBe(1 / 2)
    expect(SHARE_BY_ROLE.interior).toBe(1)
    const expectedCoordination: [keyof typeof CRYSTAL_STRUCTURES, string, number][] = [
      ['NaCl', 'Na', 6],
      ['NaCl', 'Cl', 6],
      ['CsCl', 'Cs', 8],
      ['diamond', 'C', 4],
      ['graphite', 'C', 3],
      ['SiO2', 'Si', 4],
      ['Cu', 'Cu', 12],
      ['Fe', 'Fe', 8],
      ['Mg', 'Mg', 12],
      ['CaF2', 'Ca', 8],
      ['CaF2', 'F', 4],
      ['ice', 'O', 4],
    ]
    for (const [id, element, count] of expectedCoordination) {
      const spec = CRYSTAL_STRUCTURES[id]
      const index = spec.atoms.findIndex((a) => a.element === element)
      expect(index, id + ':' + element).toBeGreaterThanOrEqual(0)
      expect(coordinationShell(spec, index).count, id + ':' + element).toBe(count)
    }
  })

  it('animates atom sharing counts and converts fractional coordinates', () => {
    expect(roleForFraction([0, 0, 0])).toEqual({ role: 'corner', share: 1 / 8 })
    expect(roleForFraction([0.5, 0, 0])).toEqual({ role: 'edge', share: 1 / 4 })
    expect(roleForFraction([0.5, 0.5, 0])).toEqual({ role: 'face', share: 1 / 2 })
    expect(roleForFraction([0.5, 0.5, 0.5])).toEqual({ role: 'interior', share: 1 })
    const nacl = CRYSTAL_STRUCTURES.NaCl
    const steps = sharingSteps(nacl)
    expect(steps.map((s) => s.role)).toEqual(['corner', 'edge', 'face', 'interior'])
    expect(steps[0].counts.Cl).toBe(8)
    expect(steps[0].contributions.Cl).toBeCloseTo(1)
    expect(steps[1].counts.Na).toBe(12)
    expect(steps[1].contributions.Na).toBeCloseTo(3)
    expect(steps[2].contributions.Cl).toBeCloseTo(3)
    expect(steps[3].contributions.Na).toBeCloseTo(1)
    const state0 = sharingStateAt(nacl, 0, 900)
    expect(state0.stepIndex).toBe(0)
    expect(state0.done).toBe(false)
    const stateMid = sharingStateAt(nacl, 950, 900)
    expect(stateMid.stepIndex).toBe(1)
    expect(stateMid.current?.role).toBe('edge')
    expect(stateMid.net.Cl).toBeCloseTo(1)
    const done = sharingStateAt(nacl, 5000, 900)
    expect(done.done).toBe(true)
    expect(done.net.Na).toBeCloseTo(4)
    expect(done.net.Cl).toBeCloseTo(4)
    for (const id of CRYSTAL_IDS) {
      const spec = CRYSTAL_STRUCTURES[id]
      const p: [number, number, number] = [0.23, 0.41, 0.67]
      const cart = fracToCart(spec.vectors, p)
      const back = cartToFrac(spec.vectors, cart)
      expect(back[0], id).toBeCloseTo(p[0], 5)
      expect(back[1], id).toBeCloseTo(p[1], 5)
      expect(back[2], id).toBeCloseTo(p[2], 5)
    }
  })
})

describe('micro ion view simulation', () => {
  it('precipitates AgCl and neutralizes H+ + OH- on collision', () => {
    const precip = createMicroSimulation({
      seed: 7,
      ions: [
        { kind: 'Ag+', count: 1 },
        { kind: 'Cl-', count: 1 },
      ],
    })
    expect(precip.state.ions).toHaveLength(2)
    expect(precip.state.ions[0].hydration).toBeGreaterThan(0)
    precip.state.ions[0].x = 50
    precip.state.ions[0].y = 35
    precip.state.ions[1].x = 50.5
    precip.state.ions[1].y = 35
    precip.state.ions[0].vx = 0
    precip.state.ions[0].vy = 0
    precip.state.ions[1].vx = 0
    precip.state.ions[1].vy = 0
    const events = precip.step(0.016)
    expect(events.some((e) => e.type === 'precipitation')).toBe(true)
    expect(precip.state.ions).toHaveLength(0)
    expect(precip.state.precipitates).toHaveLength(1)
    expect(precip.state.reactions.precipitation).toBe(1)
    for (let i = 0; i < 200; i++) precip.step(0.016)
    expect(precip.state.precipitates[0].settled).toBe(true)
    const neutral = createMicroSimulation({
      seed: 9,
      ions: [
        { kind: 'H+', count: 1 },
        { kind: 'OH-', count: 1 },
      ],
    })
    neutral.state.ions[0].x = 20
    neutral.state.ions[0].y = 20
    neutral.state.ions[1].x = 20.4
    neutral.state.ions[1].y = 20
    neutral.state.ions[0].vx = 0
    neutral.state.ions[0].vy = 0
    neutral.state.ions[1].vx = 0
    neutral.state.ions[1].vy = 0
    const nEvents = neutral.step(0.016)
    expect(nEvents.some((e) => e.type === 'neutralization')).toBe(true)
    expect(neutral.state.ions).toHaveLength(0)
    expect(neutral.state.reactions.neutralization).toBe(1)
    expect(neutral.state.reactions.water).toBe(1)
    expect(ION_SPECS['Ag+'].label).toContain('Ag')
    const a = createMicroSimulation({ seed: 123 })
    const b = createMicroSimulation({ seed: 123 })
    for (let i = 0; i < 20; i++) {
      a.step(0.02)
      b.step(0.02)
    }
    expect(a.state.ions.map((i) => [i.kind, i.x.toFixed(4), i.y.toFixed(4)])).toEqual(
      b.state.ions.map((i) => [i.kind, i.x.toFixed(4), i.y.toFixed(4)]),
    )
  })
})

describe('scene manager logic, quality and resources', () => {
  it('runs the context-lost restore state machine', () => {
    let state = initialContextState()
    expect(state.phase).toBe('active')
    state = transitionContext(state, 'lost')
    expect(state).toMatchObject({ phase: 'lost', losses: 1, restores: 0, rebuilds: 0 })
    state = transitionContext(state, 'lost')
    expect(state.losses).toBe(1)
    state = transitionContext(state, 'restored')
    expect(state).toMatchObject({ phase: 'rebuilding', restores: 1, rebuilds: 0 })
    state = transitionContext(state, 'restored')
    expect(state.phase).toBe('rebuilding')
    state = transitionContext(state, 'rebuild-complete')
    expect(state).toMatchObject({ phase: 'active', generation: 1, rebuilds: 1 })
    state = transitionContext(state, 'rebuild-complete')
    expect(state.generation).toBe(1)
    state = transitionContext(state, 'lost')
    state = transitionContext(state, 'dispose')
    expect(state.phase).toBe('disposed')
    const frozen = transitionContext(state, 'restored')
    expect(frozen).toEqual(state)
  })

  it('clamps narrow-FOV orbit ranges and resets best view', () => {
    expect(ORBIT_LIMITS).toEqual({ yaw: 30, pitch: 25 })
    const start = resetOrbit()
    expect(start).toEqual({ yaw: 0, pitch: 0, zoom: 1 })
    const moved = applyOrbitDelta(start, 1000, -1000)
    expect(moved.yaw).toBe(ORBIT_LIMITS.yaw)
    expect(moved.pitch).toBe(-ORBIT_LIMITS.pitch)
    expect(clampOrbit({ yaw: -99, pitch: 99, zoom: 9 })).toEqual({
      yaw: -30,
      pitch: 25,
      zoom: 3.2,
    })
    expect(applyOrbitDelta(start, -5, 5, 1).yaw).toBe(-5)
  })

  it('selects adaptive quality tiers and rebuilds material caches', () => {
    const high = qualityProfile({ width: 900, height: 640, vesselCount: 4 })
    const software = qualityProfile({ width: 900, height: 640, software: true })
    const heavy = qualityProfile({ width: 900, height: 640, vesselCount: 40 })
    const slow = qualityProfile({ width: 900, height: 640, frameMs: 45 })
    expect(high.tier).toBe('high')
    expect(software.tier).toBe('low')
    expect(software.dpr).toBeLessThanOrEqual(1)
    expect(heavy.tier).toBe('medium')
    expect(slow.tier).toBe('low')
    expect(slow.maxParticles).toBeLessThanOrEqual(4000)
    expect(high.maxParticles).toBe(4000)
    const adaptive = new AdaptiveQuality({ width: 900, height: 640, dpr: 2 })
    expect(adaptive.profile.tier).toBe('high')
    for (let i = 0; i < 30; i++) adaptive.sample(50)
    expect(adaptive.profile.tier).toBe('low')
    const cache = new MaterialCache()
    let made = 0
    const first = cache.register('glass', () => {
      made++
      return new T.MeshBasicMaterial({ color: 0xffffff })
    })
    expect(made).toBe(1)
    expect(cache.size).toBe(1)
    expect(cache.get('glass')).toBe(first)
    let rebuiltWith: T.Material | undefined
    cache.onRebuild((materials) => {
      rebuiltWith = materials.get('glass')
    })
    cache.rebuild()
    expect(cache.rebuildCount).toBe(1)
    expect(made).toBe(2)
    expect(rebuiltWith).toBeDefined()
    expect(rebuiltWith).not.toBe(first)
    expect(cache.dispose()).toBe(1)
    expect(cache.size).toBe(0)
  })

  it('tracks disposed resources and shared renderer registry safely without DOM', () => {
    const tracker = new ResourceTracker()
    const geometry = tracker.trackGeometry(new T.BoxGeometry(1, 1, 1))
    const material = tracker.trackMaterial(new T.MeshBasicMaterial())
    expect(tracker.counts()).toMatchObject({ geometries: 1, materials: 1, total: 2 })
    expect(tracker.releaseGeometry(geometry)).toBe(true)
    expect(tracker.releaseGeometry(geometry)).toBe(false)
    expect(tracker.disposed()).toMatchObject({ geometries: 1, total: 1 })
    tracker.trackGeometry(geometry)
    const second = tracker.disposeAll()
    expect(second.total).toBe(2)
    expect(tracker.counts().total).toBe(0)
    expect(tracker.disposed().total).toBe(3)
    material.dispose()
    resetSharedRenderer()
    expect(sharedRendererSource()).toBe('none')
    expect(getSharedRenderer(false)).toBeUndefined()
  })

  it('keeps the thumbnail API compatible without a DOM', () => {
    expect(THUMBNAIL_SIZE).toBeGreaterThan(0)
    expect(typeof cachedThumbnail).toBe('function')
    expect(typeof requestThumbnail).toBe('function')
    clearThumbnailCache()
    expect(cachedThumbnail('missing')).toBeUndefined()
    const stats = thumbnailStats()
    expect(stats.cacheLimit).toBeLessThanOrEqual(64)
    expect(stats.queueSize).toBe(0)
  })
})

describe('upgraded renderer-3d realism checks', () => {
  it('buret and rubberBuret graduations run top-down (0 at top, capMl strictly above stopcock)', () => {
    for (const key of ['buret', 'rubberBuret']) {
      const marks = volumeMarks(key, 50)
      expect(marks.length).toBeGreaterThanOrEqual(50)
      const zero = marks.find((m) => m.volumeMl === 0)!
      const full = marks.find((m) => m.volumeMl === 50)!
      expect(zero, key).toBeDefined()
      expect(full, key).toBeDefined()
      // 0 mL must be higher than 50 mL.
      expect(zero.y, key).toBeGreaterThan(full.y)
      // 50 mL must sit strictly above the stopcock (stopcockY = 329 - 277 = 52).
      expect(full.y, key).toBeGreaterThan(52)
    }
    expect(GRADUATION_SPECS.flask).toBeDefined()
    expect(GRADUATION_SPECS.sep).toBeDefined()
    expect(volumeMarks('flask', 250).length).toBeGreaterThan(0)
    expect(volumeMarks('sep', 100).length).toBeGreaterThan(0)
  })

  it('graduation marks sit on the OUTER wall and swap ink contrast for dark theme', () => {
    const profile = vesselProfile('beaker')!
    const marks = volumeMarks('beaker', 250)
    const lightGeo = buildVolumeMarkGeometry(profile, marks, { darkTheme: false })
    const darkGeo = buildVolumeMarkGeometry(profile, marks, { darkTheme: true })
    const pos = lightGeo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i)
      const r = Math.hypot(x, z)
      expect(r).toBeGreaterThan(outerRadius(profile, y))
    }
    const lightCol = lightGeo.getAttribute('color')
    const darkCol = darkGeo.getAttribute('color')
    expect(darkCol.getX(0)).toBeGreaterThan(lightCol.getX(0))
    lightGeo.dispose()
    darkGeo.dispose()
  })

  it('fastGlass uses a transparent Fresnel ShaderMaterial instead of murky opaque plastic', () => {
    const mat = createFresnelGlassMaterial(false, false)
    expect(mat.isShaderMaterial).toBe(true)
    expect(mat.transparent).toBe(true)
    expect(mat.depthWrite).toBe(false)
    expect(mat.uniforms.uCenterAlpha.value).toBeLessThan(0.12)
    expect(mat.uniforms.uEdgeAlpha.value).toBeGreaterThan(0.4)
    const lightEdge = mat.uniforms.uEdgeColor.value.clone()
    updateFresnelTheme(mat, false, true)
    expect(mat.uniforms.uEdgeColor.value.getHex()).not.toBe(lightEdge.getHex())
    mat.dispose()
  })

  it('high-res 1920x1200/2K displays stay on high tier (no low-tier trap)', () => {
    const fullHdPlus = qualityProfile({ width: 1920, height: 1200, vesselCount: 4 })
    expect(fullHdPlus.tier).toBe('high')
    const qhd = qualityProfile({ width: 2560, height: 1440, vesselCount: 6 })
    expect(qhd.tier).toBe('high')
    const sw = qualityProfile({ width: 1920, height: 1200, software: true })
    expect(sw.tier).toBe('low')
  })

  it('resolveBenchTheme makes dark/darkroom modes genuinely dark', () => {
    const lum = (hex: number) => {
      const c = new T.Color(hex)
      return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
    }
    const day = resolveBenchTheme('默认')
    const dark = resolveBenchTheme('深色')
    const darkroom = resolveBenchTheme('暗房')
    expect(day.dark).toBe(false)
    expect(dark.dark).toBe(true)
    expect(darkroom.dark).toBe(true)
    expect(lum(dark.bgHex)).toBeLessThan(0.12)
    expect(lum(darkroom.bgHex)).toBeLessThan(0.05)
    expect(lum(day.bgHex)).toBeGreaterThan(0.7)
  })

  it('partitionPipePoses renders liquid-drop as droplets with NO thick solid pipe', () => {
    const { tubes, droplets } = partitionPipePoses([
      { id: 'drop1', curve: [10, 20, 10, 40, 10, 60, 10, 80], kind: 'liquid-drop', active: true },
      { id: 'dropClosed', curve: [10, 20, 10, 40, 10, 60, 10, 80], kind: 'liquid-drop', active: false },
      { id: 'gas1', curve: [0, 0, 20, 0, 40, 20, 60, 20], kind: 'gas-tube' },
      { id: 'cool1', curve: [0, 0, 20, 0, 40, 20, 60, 20], kind: 'coolant-in' },
    ])
    expect(tubes.map((t) => t.id)).toEqual(['gas1', 'cool1'])
    expect(droplets).toHaveLength(1)
    expect(droplets[0].kind).toBe('droplet')
    expect(droplets[0].origin).toEqual([10, -20, 12])
    expect(droplets[0].target).toEqual([10, -80, 12])
  })

  it('particleSystem mounts shockwave ring meshes into shockwaveGroup and cleans them up', () => {
    const tracker = new ResourceTracker()
    const ps = createParticleSystem({ tracker })
    ps.update(
      [{ id: 'boom', vesselId: 1, kind: 'shockwave', count: 16, origin: [10, 20, 5] }],
      { dt: 0.016, time: 0.1, now: 100 },
    )
    expect(ps.shockwaveGroup.children).toHaveLength(1)
    // After duration elapses, shockwave is removed and material released.
    ps.update([], { dt: 0.016, time: 1.0, now: 900 })
    expect(ps.shockwaveGroup.children).toHaveLength(0)
    ps.dispose()
    expect(tracker.counts().total).toBe(0)
  })

  it('gasRenderer clips colored gas strictly above liquidPlaneWorldY', () => {
    const tracker = new ResourceTracker()
    const gas = createGasRenderer({ tracker })
    gas.sync([{ id: 1, key: 'beaker', gasMmol: { Cl2: 2 }, liquidPlaneWorldY: 42 }], 0.5)
    let shaderMat: T.ShaderMaterial | undefined
    gas.group.traverse((obj) => {
      const m = (obj as T.Mesh).material as T.ShaderMaterial | undefined
      if (m?.isShaderMaterial && m.uniforms?.uLiquidY) shaderMat = m
    })
    expect(shaderMat).toBeDefined()
    expect(shaderMat!.fragmentShader).toContain('if (vWorldPos.y < uLiquidY) discard')
    expect(shaderMat!.uniforms.uLiquidY.value).toBe(42)
    gas.dispose()
  })

  it('units renders inner-wall silver mirror, hides burner cap, and rotates stopcocks', () => {
    expect(stopcockAngle('closed')).toBe(0)
    expect(stopcockAngle('half-drop')).toBeCloseTo(Math.PI / 4)
    expect(stopcockAngle('open')).toBeCloseTo(Math.PI / 2)
    const scene = new T.Scene()
    const assets = createUnits(scene)
    const tube = {
      id: 1,
      key: 'tube',
      cap: 20,
      vol: 10,
      temp: 25,
      sealed: false,
      on: false,
      folded: false,
      gasMmol: {},
    }
    const unit = assets.addUnit(tube)
    unit.show(
      {
        vessel: tube,
        left: 0,
        top: 0,
        scale: 1,
        angle: 0,
        silverMirror: 0.9,
        solids: [{ speciesId: 'Ag', mmol: 0.5, coatingOn: 'wall', morphology: 'coating' }],
      },
      false,
      0,
    )
    let hasMirror = false
    unit.root.traverse((obj) => {
      const mesh = obj as T.Mesh
      const mat = mesh.material as T.MeshStandardMaterial | undefined
      if (mesh.visible && mat?.isMeshStandardMaterial && mat.metalness >= 0.9 && mat.side === T.BackSide) {
        hasMirror = true
      }
    })
    expect(hasMirror).toBe(true)
    unit.dispose()
    assets.dispose()
  })

  it('solidRenderer honors settlingProgress and uses distinct morphology materials', () => {
    const suspended = planSolidInstances(
      [{ speciesId: 'AgCl', mmol: 1, morphology: 'floc', settlingProgress: 0 }],
      { radius: 20, liquidHeight: 80 },
    )
    const settled = planSolidInstances(
      [{ speciesId: 'AgCl', mmol: 1, morphology: 'floc', settlingProgress: 1 }],
      { radius: 20, liquidHeight: 80 },
    )
    const avgY = (plan: ReturnType<typeof planSolidInstances>) =>
      plan.instances.reduce((s, i) => s + i.position[1], 0) / plan.instances.length
    expect(avgY(suspended)).toBeGreaterThan(avgY(settled) + 15)

    const tracker = new ResourceTracker()
    const sr = createSolidRenderer({ tracker, radius: 30 })
    sr.update(
      [
        { speciesId: 'AgCl', mmol: 0.5, morphology: 'floc' },
        { speciesId: 'Fe', mmol: 0.5, morphology: 'strip' },
        { speciesId: 'CuO', mmol: 0.5, morphology: 'powder' },
      ],
      0.1,
    )
    const mats = sr.group.children
      .filter((c): c is T.InstancedMesh => (c as T.InstancedMesh).isInstancedMesh)
      .map((m) => m.material as T.MeshStandardMaterial)
    expect(mats.length).toBe(3)
    expect(new Set(mats).size).toBe(3)
    sr.dispose()
    expect(tracker.counts().total).toBe(0)
  })

  it('microView maps dynamic vessel species/gases/solids/pH and precipitates BaSO4', () => {
    const mapped = ionsFromVessel({
      species: { CuSO4: 2, HCl: 1, KMnO4: 0.5 },
      gasMmol: { CO2: 1.5, Cl2: 0.4 },
      solids: [{ speciesId: 'AgCl', mmol: 0.3 }],
      ph: 2.1,
      temperatureC: 60,
    })
    const kinds = mapped.ions.map((i) => i.kind)
    expect(kinds).toContain('Cu2+')
    expect(kinds).toContain('SO4^2-')
    expect(kinds).toContain('H+')
    expect(kinds).toContain('Cl-')
    expect(kinds).toContain('MnO4-')
    expect(mapped.gases.map((g) => g.kind)).toContain('CO2')
    expect(mapped.gases.map((g) => g.kind)).toContain('Cl2')
    expect(mapped.solids).toHaveLength(1)

    const sim = createMicroSimulation({
      seed: 42,
      ions: [
        { kind: 'Ba2+', count: 1 },
        { kind: 'SO4^2-', count: 1 },
      ],
      temperatureC: 70,
    })
    sim.state.ions[0].x = 40
    sim.state.ions[0].y = 30
    sim.state.ions[1].x = 40.5
    sim.state.ions[1].y = 30
    const ev = sim.step(0.016)
    expect(ev.some((e) => e.species === 'BaSO4')).toBe(true)
    sim.setTemperature(90)
    expect(sim.state.temperatureC).toBe(90)
  })

  it('uses high-contrast NB preview glass and crisp graduation ticks without regressing live glass', () => {
    const clearPreview = createPreviewGlassMaterial(false)
    const amberPreview = createPreviewGlassMaterial(true)
    expect(clearPreview.uniforms.uEdgeColor.value.getHex()).toBe(0x1e4d7b)
    expect(clearPreview.uniforms.uBodyColor.value.getHex()).toBe(0xbfe2fc)
    expect(clearPreview.uniforms.uCenterAlpha.value).toBeCloseTo(0.28)
    expect(clearPreview.uniforms.uEdgeAlpha.value).toBeCloseTo(0.94)
    expect(clearPreview.uniforms.uPower.value).toBeCloseTo(1.9)
    expect(amberPreview.uniforms.uEdgeColor.value.getHex()).toBe(0x6e370c)
    expect(amberPreview.uniforms.uBodyColor.value.getHex()).toBe(0xc97b2c)
    expect(amberPreview.uniforms.uCenterAlpha.value).toBeCloseTo(0.55)
    expect(amberPreview.uniforms.uEdgeAlpha.value).toBeCloseTo(0.95)
    clearPreview.dispose()
    amberPreview.dispose()

    const scene = new T.Scene()
    const assets = createUnits(scene)
    const beaker = {
      id: 1,
      key: 'beaker',
      cap: 250,
      vol: 0,
      temp: 25,
      sealed: false,
      on: false,
      folded: false,
      gasMmol: {},
    }
    const amberBottle = { ...beaker, id: 2, key: 'amber', cap: 100 }
    const previewBeaker = assets.addUnit(beaker, true)
    const previewAmber = assets.addUnit(amberBottle, true)
    const liveBeaker = assets.addUnit({ ...beaker, id: 3 }, false)

    previewBeaker.show({ vessel: beaker, left: 0, top: 0, scale: 1, angle: 0 }, true, 0)
    previewAmber.show({ vessel: amberBottle, left: 0, top: 0, scale: 1, angle: 0 }, true, 0)
    liveBeaker.show({ vessel: beaker, left: 0, top: 0, scale: 1, angle: 0 }, true, 0)

    const pGlass = assets.previewGlassMaterial('glass')
    const pAmber = assets.previewGlassMaterial('amber')
    const fGlass = assets.fastGlassMaterial('glass')
    expect(pGlass).not.toBe(fGlass)

    const collectMaterials = (root: T.Object3D) => {
      const mats: T.Material[] = []
      const lineMats: T.LineBasicMaterial[] = []
      root.traverse((obj) => {
        if (obj instanceof T.Mesh && obj.visible) mats.push(obj.material as T.Material)
        if (obj instanceof T.LineSegments && obj.visible) lineMats.push(obj.material as T.LineBasicMaterial)
      })
      return { mats, lineMats }
    }

    const pb = collectMaterials(previewBeaker.root)
    const pa = collectMaterials(previewAmber.root)
    const lb = collectMaterials(liveBeaker.root)
    expect(pb.mats).toContain(pGlass)
    expect(pb.mats).not.toContain(fGlass)
    expect(pa.mats).toContain(pAmber)
    expect(lb.mats).toContain(fGlass)
    expect(lb.mats).not.toContain(pGlass)
    expect(pb.lineMats.some((m) => Math.abs(m.opacity - 0.95) < 1e-6)).toBe(true)
    expect(lb.lineMats.some((m) => Math.abs(m.opacity - 0.88) < 1e-6)).toBe(true)

    // Preview glass stays high-contrast even when bench switches to dark theme.
    const edgeBefore = (pGlass as T.ShaderMaterial).uniforms.uEdgeColor.value.getHex()
    assets.setDarkTheme(true)
    expect((pGlass as T.ShaderMaterial).uniforms.uEdgeColor.value.getHex()).toBe(edgeBefore)
    expect((fGlass as T.ShaderMaterial).uniforms.uEdgeColor.value.getHex()).not.toBe(0x2c4763)

    previewBeaker.dispose()
    previewAmber.dispose()
    liveBeaker.dispose()
    assets.dispose()
  })

  it('guards thumbnail readback against blank or near-empty transparent buffers', () => {
    const empty = new Uint8Array(THUMBNAIL_SIZE * THUMBNAIL_SIZE * 4)
    expect(hasVisibleThumbnailPixels(empty)).toBe(false)

    // 15 pixels above threshold is still treated as blank.
    for (let i = 0; i < MIN_VISIBLE_THUMBNAIL_PIXELS - 1; i++) {
      empty[i * 4 + 3] = THUMBNAIL_ALPHA_THRESHOLD + 5
    }
    expect(hasVisibleThumbnailPixels(empty)).toBe(false)

    // Low-alpha dust does not count.
    for (let i = 0; i < 100; i++) {
      empty[(50 + i) * 4 + 3] = THUMBNAIL_ALPHA_THRESHOLD
    }
    expect(hasVisibleThumbnailPixels(empty)).toBe(false)

    // 16th pixel strictly above alpha 20 passes the guard.
    empty[(MIN_VISIBLE_THUMBNAIL_PIXELS - 1) * 4 + 3] = THUMBNAIL_ALPHA_THRESHOLD + 1
    expect(hasVisibleThumbnailPixels(empty)).toBe(true)
  })
})
