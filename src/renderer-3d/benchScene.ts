import * as T from 'three'
import { devices } from '../core-sim'
import type { ModelPose, PipePose } from './types'
import { createUnits, mesh } from './units'
import {
  createSceneManager,
  type OrbitState,
  type SceneManagerHandle,
  type SceneManagerOptions,
  type SceneManagerStats,
} from './sceneManager'
import { TUBE_STYLES, createTubeRenderer, type TubeKind, type TubePose, type TubeVec3 } from './tubeRenderer'
import { createParticleSystem, type EmitterRequest } from './particleSystem'

export interface BenchSettings {
  background: string
  scale: number
  x: number
  y: number
  zoom: number
}

export interface BenchSceneOptions extends SceneManagerOptions {
  cobaltGlass?: boolean
  autoParticles?: boolean
}

export interface BenchThemePalette {
  dark: boolean
  bgHex: number
  wallTopHex: number
  wallBottomHex: number
  benchTopHex: number
  benchEdgeHex: number
  lineHex: number
}

export function resolveBenchTheme(background: string): BenchThemePalette {
  if (background === '暗房') {
    return {
      dark: true,
      bgHex: 0x070b12,
      wallTopHex: 0x060a10,
      wallBottomHex: 0x0e1623,
      benchTopHex: 0x151e2b,
      benchEdgeHex: 0x0d141f,
      lineHex: 0x26354a,
    }
  }
  if (background === '深色') {
    return {
      dark: true,
      bgHex: 0x101824,
      wallTopHex: 0x0f1722,
      wallBottomHex: 0x1c2838,
      benchTopHex: 0x222e3e,
      benchEdgeHex: 0x141d28,
      lineHex: 0x324258,
    }
  }
  if (background === '白色') {
    return {
      dark: false,
      bgHex: 0xf9fbfd,
      wallTopHex: 0xffffff,
      wallBottomHex: 0xf1f5f9,
      benchTopHex: 0xe6edf3,
      benchEdgeHex: 0xcbd5e1,
      lineHex: 0xd5dfe8,
    }
  }
  if (background === '浅灰') {
    return {
      dark: false,
      bgHex: 0xe5e9ee,
      wallTopHex: 0xe9edf1,
      wallBottomHex: 0xd9e0e7,
      benchTopHex: 0xcad3dc,
      benchEdgeHex: 0xadb8c4,
      lineHex: 0xbac5d0,
    }
  }
  // '默认' bright airy modern laboratory
  return {
    dark: false,
    bgHex: 0xeaf1f8,
    wallTopHex: 0xf2f7fc,
    wallBottomHex: 0xdee8f2,
    benchTopHex: 0xd0dce8,
    benchEdgeHex: 0xb1c1d2,
    lineHex: 0xc0cfe0,
  }
}

/** Pure helper that splits PipePose list into solid TubePoses vs animated liquid-drop EmitterRequests. */
export function partitionPipePoses(paths: readonly PipePose[]): {
  tubes: TubePose[]
  droplets: EmitterRequest[]
} {
  const tubes: TubePose[] = []
  const droplets: EmitterRequest[] = []
  for (const pipe of paths) {
    const kind: TubeKind = pipe.kind ?? (pipe.rubber ? 'coolant-hose' : 'gas-tube')
    const { id, curve } = pipe
    if (kind === 'liquid-drop') {
      if (pipe.active === false) continue
      droplets.push({
        id: 'drop-' + id,
        vesselId: id,
        kind: 'droplet',
        count: 6,
        priority: 4,
        origin: [curve[0], -curve[1], 12],
        target: [curve[6], -curve[7], 12],
        color: pipe.color ?? '#8fd3f2',
        spread: 1.5,
        size: 5.5,
        speed: 1.0,
      })
      continue
    }
    const style = TUBE_STYLES[kind] ?? TUBE_STYLES['gas-tube']
    const pts = [0, 1, 2, 3].map(
      (i) => [curve[i * 2], -curve[i * 2 + 1], -8 + (i === 1 || i === 2 ? 6 : 0)] as TubeVec3,
    ) as [TubeVec3, TubeVec3, TubeVec3, TubeVec3]
    tubes.push({
      id,
      kind,
      from: pts[0],
      to: pts[3],
      control: pts,
      color: pipe.color ?? (pipe.rubber && !pipe.kind ? '#cc903f' : style.color),
      radius: pipe.rubber && !pipe.kind ? 4.5 : style.radius,
    })
  }
  return { tubes, droplets }
}

export interface BenchSceneHandle {
  sceneManager: SceneManagerHandle
  sync(
    width: number,
    height: number,
    poses: ModelPose[],
    paths: PipePose[],
    settings: BenchSettings,
  ): void
  setCameraMode(mode: 'perspective' | 'orthographic'): void
  toggleCameraMode(): 'perspective' | 'orthographic'
  getCameraMode(): 'perspective' | 'orthographic'
  orbitBy(dxPixels: number, dyPixels: number): void
  setOrbit(yaw: number, pitch: number, zoom?: number): void
  resetView(): void
  setCobaltGlass(on: boolean): void
  setFumeHood(on: boolean): void
  emit(emitters: readonly EmitterRequest[]): void
  projectToScreen(worldX: number, worldY: number, worldZ?: number): { x: number; y: number } | null
  onOrbitChange(listener: (orbit: OrbitState, mode: 'perspective' | 'orthographic') => void): () => void
  stats(): SceneManagerStats
  dispose(): void
}

/**
 * Bench scene built on the upgraded renderer-3d scene manager (narrow-FOV
 * perspective / orthographic switch, bounded orbit, best-view reset,
 * context-loss self healing) with a realistic laboratory bench backdrop,
 * ground contact shadows, shockwave group, shards, live liquid animation,
 * and theme-aware glass/graduation styling.
 */
export function createBenchScene(canvas: HTMLCanvasElement, options: BenchSceneOptions = {}): BenchSceneHandle {
  const initialPalette = resolveBenchTheme(options.background ?? '默认')
  const sm = createSceneManager(canvas, {
    ...options,
    background: `#${initialPalette.bgHex.toString(16).padStart(6, '0')}`,
    perspective: options.perspective !== false,
    autoQuality: options.autoQuality !== false,
  })
  const { scene, tracker } = sm
  const studio = new T.Color(initialPalette.bgHex)
  scene.background = studio

  // Back wall gradient + subtle laboratory tile/dot grid.
  const wallMat = tracker.trackMaterial(
    new T.ShaderMaterial({
      uniforms: {
        uTop: { value: new T.Color(initialPalette.wallTopHex) },
        uBottom: { value: new T.Color(initialPalette.wallBottomHex) },
        uLine: { value: new T.Color(initialPalette.lineHex) },
        uPitch: { value: 26 },
        uOffset: { value: new T.Vector2() },
      },
      vertexShader:
        'varying vec2 vUv; varying vec2 vWorld; void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.); vWorld=wp.xy; gl_Position=projectionMatrix*viewMatrix*wp; }',
      fragmentShader: `varying vec2 vUv; varying vec2 vWorld;
        uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uLine; uniform float uPitch; uniform vec2 uOffset;
        void main(){
          vec3 bg = mix(uBottom, uTop, smoothstep(0.0, 0.9, vUv.y));
          vec2 q = mod(vWorld - uOffset + uPitch * 0.5, uPitch) - uPitch * 0.5;
          float dotA = (1.0 - smoothstep(0.55, 1.15, length(q))) * 0.28;
          gl_FragColor = vec4(mix(bg, uLine, dotA), 1.0);
          #include <colorspace_fragment>
        }`,
      depthWrite: false,
    }),
  )
  const wallGeom = tracker.trackGeometry(new T.PlaneGeometry(1, 1))
  const backdrop = mesh(wallGeom, wallMat)
  backdrop.position.z = -420
  backdrop.renderOrder = -10
  scene.add(backdrop)

  // Chemical-resistant laboratory bench tabletop surface + crisp front bevel edge.
  const benchMat = tracker.trackMaterial(
    new T.ShaderMaterial({
      uniforms: {
        uTop: { value: new T.Color(initialPalette.benchTopHex) },
        uBack: { value: new T.Color(initialPalette.wallBottomHex) },
        uLine: { value: new T.Color(initialPalette.lineHex) },
      },
      vertexShader:
        'varying vec2 vUv; varying vec3 vWorld; void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.); vWorld=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }',
      fragmentShader: `varying vec2 vUv; varying vec3 vWorld;
        uniform vec3 uTop; uniform vec3 uBack; uniform vec3 uLine;
        void main(){
          // Subtle phenolic-resin laboratory bench shading + gentle perspective horizon fade.
          float grain = fract(sin(dot(floor(vWorld.xz * 0.8), vec2(12.9898, 78.233))) * 43758.5453) * 0.018;
          vec3 base = mix(uTop, uBack, smoothstep(0.55, 1.0, vUv.y)) + grain;
          float gridX = 1.0 - smoothstep(0.0, 0.018, abs(fract(vWorld.x / 120.0) - 0.5));
          float gridZ = 1.0 - smoothstep(0.0, 0.024, abs(fract(vWorld.y / 64.0) - 0.5));
          float seam = max(gridX, gridZ) * 0.10;
          gl_FragColor = vec4(mix(base, uLine, seam), 1.0);
          #include <colorspace_fragment>
        }`,
      depthWrite: false,
    }),
  )
  const benchEdgeMat = tracker.trackMaterial(
    new T.MeshStandardMaterial({
      color: initialPalette.benchEdgeHex,
      roughness: 0.45,
      metalness: 0.08,
    }),
  )
  const benchGeom = tracker.trackGeometry(new T.PlaneGeometry(1, 1))
  const benchSurface = mesh(benchGeom, benchMat)
  benchSurface.position.set(0, -180, -140)
  benchSurface.renderOrder = -8
  scene.add(benchSurface)
  const benchEdgeGeom = tracker.trackGeometry(new T.BoxGeometry(1, 10, 14))
  const benchEdge = mesh(benchEdgeGeom, benchEdgeMat)
  benchEdge.position.set(0, -340, -134)
  benchEdge.renderOrder = -7
  scene.add(benchEdge)

  const shadowG = tracker.trackGeometry(new T.PlaneGeometry(1, 1))
  const shadowM = tracker.trackMaterial(
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 u; void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 u; void main(){float x=length((u-.5)*2.);gl_FragColor=vec4(.06,.10,.16,.28*(1.-smoothstep(.08,1.,x)));}',
    }),
  )
  const assets = createUnits(scene, shadowG, shadowM)
  const { addUnit } = assets
  const tubes = createTubeRenderer({ tracker })
  scene.add(tubes.group)
  const particles = createParticleSystem({ tracker })
  scene.add(particles.points)
  // Fix: mount shockwaveGroup in the scene so explosion/shatter shockwaves actually render!
  scene.add(particles.shockwaveGroup)

  const units = new Map<number, ReturnType<typeof addUnit>>()
  const tracks: { pose: ModelPose; unit: ReturnType<typeof addUnit>; index: number; element: HTMLElement }[] = []
  const shatteredKeys = new Set<string>()
  let pending = 0
  let lastW = 0
  let lastH = 0
  let currentEmitters: EmitterRequest[] = []
  let manualEmitters: EmitterRequest[] = []
  let pipeDroplets: EmitterRequest[] = []
  let cobaltGlass = options.cobaltGlass ?? false
  let fumeHood = false
  let lastFrame = 0
  let disposed = false
  const autoParticles = options.autoParticles !== false

  const invalidate = () => {
    if (pending || disposed) return
    pending = requestAnimationFrame(() => draw())
  }
  const draw = () => {
    pending = 0
    if (disposed) return
    let active = false
    for (const { pose, unit, index, element } of tracks) active = unit.track(pose, index, element) || active
    const now = typeof performance !== 'undefined' ? performance.now() : 0
    const timeSec = now / 1000
    const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 1 / 60
    lastFrame = now
    // Animate liquid ripples, meniscus, gas turbulence, wick flicker, bath water, and Tyndall beam.
    for (const unit of units.values()) unit.tick(timeSec)
    particles.update(currentEmitters, {
      dt,
      time: timeSec,
      now,
      cobaltGlass,
      fumeHood,
    })
    if (currentEmitters.length || particles.stats().active > 0 || units.size > 0) active = true
    sm.render(scene)
    if (active) invalidate()
  }

  const resolveOrigin = (pose: ModelPose, yFrac = 0.56): [number, number, number] => {
    const device = devices[pose.vessel.key]
    const height = device?.height ?? 150
    return [pose.left, -pose.top + height * pose.scale * yFrac, (pose.z ?? 0) + 6]
  }

  const buildEmitters = (poses: readonly ModelPose[], droplets: readonly EmitterRequest[]): EmitterRequest[] => {
    const poseById = new Map<number, ModelPose>()
    for (const pose of poses) poseById.set(pose.vessel.id, pose)
    const normalize = (req: EmitterRequest, fallbackPose?: ModelPose): EmitterRequest => {
      if (req.origin) return req
      const match =
        fallbackPose ?? (typeof req.vesselId === 'number' ? poseById.get(req.vesselId) : undefined)
      if (!match) return req
      return { ...req, origin: resolveOrigin(match) }
    }
    const list: EmitterRequest[] = [
      ...manualEmitters.map((e) => normalize(e)),
      ...droplets,
    ]
    for (const pose of poses) {
      if (pose.emitters?.length) {
        for (const req of pose.emitters) list.push(normalize(req, pose))
      }
      const v = pose.vessel
      const device = devices[v.key]
      const height = device?.height ?? 150
      const width = device?.width ?? 80
      const scale = pose.scale
      const z = (pose.z ?? 0) + 8

      // Trigger real 3D glass shards + shockwave on shatterAt / explosion events.
      if (pose.shatterAt != null) {
        const sKey = `${v.id}:${pose.shatterAt}`
        if (!shatteredKeys.has(sKey)) {
          shatteredKeys.add(sKey)
          particles.spawnShardBurst(
            {
              x: pose.left,
              y: -pose.top + height * scale * 0.45,
              size: Math.max(80, Math.max(width, height) * scale),
              delay: 0,
              duration: 760,
              seed: v.id * 997 + (pose.shatterAt % 10000),
              reduced: false,
            },
            {
              width: Math.max(320, lastW || 1280),
              height: Math.max(240, lastH || 720),
              focal: Math.max(490, (lastH || 720) * 0.8),
              offsetX: 0,
              offsetY: 0,
            },
          )
          list.push({
            id: 'shock-' + sKey,
            vesselId: v.id,
            kind: 'shockwave',
            count: 24,
            priority: 10,
            origin: [pose.left, -pose.top + height * scale * 0.45, z],
            color: '#e8f6ff',
            size: 10,
            speed: 1.3,
          })
        }
      }

      if (!autoParticles) continue

      // Auto-emit realistic layered flames for lit alcohol lamps & Bunsen/blast burners.
      if ((v.key === 'lamp' || v.key === 'burner') && v.on) {
        const tipY = -pose.top + height * scale * (v.key === 'lamp' ? 0.82 : 0.78)
        list.push({
          id: 'flame-outer-' + v.id,
          vesselId: v.id,
          kind: 'flame',
          count: v.key === 'burner' ? 18 : 12,
          priority: 8,
          origin: [pose.left, tipY, z],
          spread: v.key === 'burner' ? 8 * scale : 6 * scale,
          color: v.key === 'burner' ? '#58a8ff' : '#ff9d2e',
          size: v.key === 'burner' ? 11 * scale : 13 * scale,
          speed: v.key === 'burner' ? 1.55 : 1.0,
        })
        list.push({
          id: 'flame-core-' + v.id,
          vesselId: v.id,
          kind: 'flame',
          count: 8,
          priority: 9,
          origin: [pose.left, tipY - 2 * scale, z + 1],
          spread: 3.5 * scale,
          color: v.key === 'burner' ? '#b8e6ff' : '#4a90ff',
          size: v.key === 'burner' ? 7 * scale : 8 * scale,
          speed: 1.15,
        })
      }

      // Glowing ember / flame tip for lit splint or match.
      if ((v.key === 'splint' || v.key === 'match') && v.on) {
        list.push({
          id: 'splint-glow-' + v.id,
          vesselId: v.id,
          kind: v.key === 'splint' ? 'ember' : 'flame',
          count: 6,
          priority: 7,
          origin: [pose.left, -pose.top + height * scale * 0.92, z],
          spread: 3 * scale,
          color: v.key === 'splint' ? '#ff6a1a' : '#ffba42',
          size: 7 * scale,
          speed: 0.75,
        })
      }

      if (v.sealed) continue

      // Purple I2 sublimation vapor when warm.
      if ((v.gasMmol.I2 ?? 0) > 0 && v.temp >= 55) {
        list.push({
          id: 'i2-subl-' + v.id,
          vesselId: v.id,
          kind: 'vapor',
          count: 10,
          priority: 3,
          origin: [pose.left, -pose.top + height * scale * 0.62, z],
          spread: Math.max(5, width * scale * 0.16),
          color: '#9b59e6',
          fumeHood: pose.fumeHood ?? fumeHood,
        })
      }

      if (!(v.vol > 0)) continue
      if (v.temp >= 88) {
        list.push({
          id: 'vapor-' + v.id,
          vesselId: v.id,
          kind: v.temp >= 96 ? 'boil' : 'vapor',
          count: v.temp >= 96 ? 16 : 12,
          priority: 2,
          origin: [pose.left, -pose.top + height * scale * 0.58, z],
          spread: Math.max(6, width * scale * 0.16),
          color: v.temp >= 96 ? '#eaf6ff' : '#f7fbff',
          fumeHood: pose.fumeHood ?? fumeHood,
        })
      }
    }
    return list
  }

  return {
    sceneManager: sm,
    sync(width, height, poses, paths, settings) {
      if (width < 1 || height < 1 || disposed) return
      if (lastW !== width || lastH !== height) {
        lastW = width
        lastH = height
        sm.resize(width, height)
        backdrop.scale.set(width * 2.2, height * 2.2, 1)
      }
      sm.setVesselCount(poses.length)
      const quality = sm.stats().quality
      const fast = sm.software || quality.tier === 'low' || poses.length > (width < 640 ? 9 : 20)

      // Update theme palette for lab backdrop, tabletop, glass rims & graduation etchings.
      const palette = resolveBenchTheme(settings.background)
      studio.setHex(palette.bgHex)
      wallMat.uniforms.uTop.value.setHex(palette.wallTopHex)
      wallMat.uniforms.uBottom.value.setHex(palette.wallBottomHex)
      wallMat.uniforms.uLine.value.setHex(palette.lineHex)
      wallMat.uniforms.uPitch.value = Math.max(12, 26 * settings.zoom)
      wallMat.uniforms.uOffset.value.set(settings.x * settings.scale, -settings.y * settings.scale)
      benchMat.uniforms.uTop.value.setHex(palette.benchTopHex)
      benchMat.uniforms.uBack.value.setHex(palette.wallBottomHex)
      benchMat.uniforms.uLine.value.setHex(palette.lineHex)
      benchEdgeMat.color.setHex(palette.benchEdgeHex)
      assets.setDarkTheme(palette.dark)

      // Position horizontal tabletop beneath the bench plane without slicing vessels.
      const lowestY = poses.length
        ? Math.min(...poses.map((p) => -p.top))
        : -height * 0.25
      const tableTopY = Math.max(-height * 0.45, Math.min(-height * 0.08, lowestY + 32))
      const benchSpanH = Math.max(140, height * 0.6)
      benchSurface.scale.set(width * 2.2, benchSpanH, 1)
      benchSurface.position.set(0, tableTopY - benchSpanH * 0.34, -140)
      benchEdge.scale.set(width * 2.2, 1, 1)
      benchEdge.position.set(0, tableTopY - benchSpanH * 0.84, -134)

      const visible = new Set(poses.map(({ vessel }) => vessel.id))
      for (const [id, model] of units)
        if (!visible.has(id)) {
          units.delete(id)
          model.dispose()
        }
      const onBench = [...poses].sort((a, b) => a.top - b.top)
      tracks.length = 0
      for (const [index, pose] of onBench.entries()) {
        const { vessel } = pose
        let unit = units.get(vessel.id)
        if (unit?.key !== vessel.key) {
          unit?.dispose()
          unit = addUnit(vessel)
          units.set(vessel.id, unit)
        }
        unit.show(pose, fast, index)
        if (pose.track) {
          const query =
            pose.track === 'lamp'
              ? `.lampIgnition[data-motion-source="${vessel.id}"]`
              : `[data-blast-vessel="${vessel.id}"] .blastGlass`
          const element = canvas.parentElement?.querySelector<HTMLElement>(query)
          if (element) tracks.push({ pose, unit, index, element })
        }
      }
      const { tubes: tubePoses, droplets } = partitionPipePoses(paths)
      pipeDroplets = droplets
      tubes.update(tubePoses)
      currentEmitters = buildEmitters(poses, pipeDroplets)
      particles.setCobaltGlass(cobaltGlass)
      invalidate()
    },
    setCameraMode(mode) {
      sm.setCameraMode(mode)
    },
    toggleCameraMode() {
      return sm.toggleCameraMode()
    },
    getCameraMode() {
      return sm.getCameraMode()
    },
    orbitBy(dxPixels, dyPixels) {
      sm.orbitBy(dxPixels, dyPixels)
    },
    setOrbit(yaw, pitch, zoom) {
      sm.setOrbit(yaw, pitch, zoom)
    },
    resetView() {
      sm.resetView()
    },
    setCobaltGlass(on) {
      cobaltGlass = on
      particles.setCobaltGlass(on)
      invalidate()
    },
    setFumeHood(on) {
      fumeHood = on
      invalidate()
    },
    emit(emitters) {
      manualEmitters = [...emitters]
      invalidate()
    },
    projectToScreen(worldX, worldY, worldZ = 0) {
      if (lastW < 1 || lastH < 1) return null
      const v = new T.Vector3(worldX, worldY, worldZ)
      v.project(sm.camera)
      if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || v.z < -1 || v.z > 1) return null
      return {
        x: (v.x * 0.5 + 0.5) * lastW,
        y: (-v.y * 0.5 + 0.5) * lastH,
      }
    },
    onOrbitChange(listener) {
      return sm.onOrbitChange(listener)
    },
    stats() {
      return sm.stats()
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (pending) {
        cancelAnimationFrame(pending)
        pending = 0
      }
      for (const unit of units.values()) unit.dispose()
      units.clear()
      shatteredKeys.clear()
      assets.dispose()
      tubes.dispose()
      particles.dispose()
      sm.dispose()
    },
  }
}

/** Alias for the historical createBench(canvas) signature. */
export const createBench = createBenchScene
