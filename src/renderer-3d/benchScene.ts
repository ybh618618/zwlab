import * as T from 'three'
import type { ModelPose, PipePose } from '../model/three/bench'
import { createUnits, mesh } from '../model/three/units'
import { devices } from '../model/apparatus'
import {
  createSceneManager,
  type SceneManagerHandle,
  type SceneManagerOptions,
  type SceneManagerStats,
} from './sceneManager'
import { createTubeRenderer, type TubePose, type TubeVec3 } from './tubeRenderer'
import { createParticleSystem, type EmitterRequest } from './particleSystem'

export interface BenchSettings {
  background: string
  scale: number
  x: number
  y: number
  zoom: number
}

type ExtraPose = ModelPose & {
  emitters?: EmitterRequest[]
  fumeHood?: boolean
}

export interface BenchSceneOptions extends SceneManagerOptions {
  cobaltGlass?: boolean
  autoParticles?: boolean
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
  stats(): SceneManagerStats
  dispose(): void
}

/**
 * Drop-in replacement for model/three/bench.ts createBench using the upgraded
 * renderer-3d scene manager (narrow-FOV perspective / orthographic switch,
 * bounded orbit, best-view reset, context-loss self healing) while keeping the
 * same sync(width,height,poses,paths,settings) contract.
 */
export function createBenchScene(canvas: HTMLCanvasElement, options: BenchSceneOptions = {}): BenchSceneHandle {
  const sm = createSceneManager(canvas, {
    ...options,
    perspective: options.perspective !== false,
    autoQuality: options.autoQuality !== false,
  })
  const { scene, tracker } = sm
  const studio = new T.Color(0xf2f7fd)
  scene.background = studio
  const grid = new T.ShaderMaterial({
    uniforms: { bg: { value: studio }, pitch: { value: 22 }, offset: { value: new T.Vector2() } },
    vertexShader:
      'varying vec2 p; void main(){p=(modelMatrix*vec4(position,1.)).xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p; uniform vec3 bg; uniform vec2 offset; uniform float pitch;
      void main(){vec2 q=mod(p-offset+pitch*.5,pitch)-pitch*.5;float dotAlpha=1.-smoothstep(.65,1.22,length(q));gl_FragColor=vec4(mix(bg,bg*.79,dotAlpha*.53),1.);
      #include <colorspace_fragment>
      }`,
  })
  const gridGeom = tracker.trackGeometry(new T.PlaneGeometry(1, 1))
  const backdrop = mesh(gridGeom, grid)
  backdrop.position.z = -380
  scene.add(backdrop)
  const shadowG = tracker.trackGeometry(new T.PlaneGeometry(1, 1))
  const shadowM = tracker.trackMaterial(
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 u; void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 u; void main(){float x=length((u-.5)*2.);gl_FragColor=vec4(.09,.14,.23,.20*(1.-smoothstep(.09,1.,x)));}',
    }),
  )
  const assets = createUnits(scene, shadowG, shadowM)
  const { addUnit } = assets
  const tubes = createTubeRenderer({ tracker })
  scene.add(tubes.group)
  const particles = createParticleSystem({ tracker })
  scene.add(particles.points)

  const units = new Map<number, ReturnType<typeof addUnit>>()
  const tracks: { pose: ModelPose; unit: ReturnType<typeof addUnit>; index: number; element: HTMLElement }[] = []
  let pending = 0
  let lastW = 0
  let lastH = 0
  let currentEmitters: EmitterRequest[] = []
  let manualEmitters: EmitterRequest[] = []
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
    const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 1 / 60
    lastFrame = now
    particles.update(currentEmitters, {
      dt,
      time: now / 1000,
      now,
      cobaltGlass,
      fumeHood,
    })
    if (currentEmitters.length || particles.stats().active > 0) active = true
    sm.render(scene)
    if (active) invalidate()
  }

  const buildEmitters = (poses: readonly ModelPose[]): EmitterRequest[] => {
    const list: EmitterRequest[] = [...manualEmitters]
    for (const raw of poses) {
      const pose = raw as ExtraPose
      if (pose.emitters?.length) list.push(...pose.emitters)
      const v = pose.vessel
      if (!autoParticles || v.sealed || !(v.vol > 0)) continue
      if (v.temp >= 88) {
        const device = devices[v.key]
        const height = device?.height ?? 150
        const width = device?.width ?? 80
        const scale = pose.scale
        list.push({
          id: 'vapor-' + v.id,
          vesselId: v.id,
          kind: v.temp >= 96 ? 'boil' : 'vapor',
          count: 14,
          priority: 1,
          origin: [pose.left, -pose.top + height * scale * 0.58, (pose.z ?? 0) + 8],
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
        backdrop.scale.set(width, height, 1)
      }
      sm.setVesselCount(poses.length)
      const quality = sm.stats().quality
      const fast = sm.software || quality.tier === 'low' || poses.length > (width < 640 ? 9 : 20)
      studio.set(
        settings.background === '白色' ? 0xffffff : settings.background === '浅灰' ? 0xeff1f3 : 0xf2f7fd,
      )
      grid.uniforms.pitch.value = Math.max(10, 22 * settings.zoom)
      grid.uniforms.offset.value.set(settings.x * settings.scale, -settings.y * settings.scale)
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
      const tubePoses: TubePose[] = paths.map(({ id, curve, rubber }) => {
        const pts = [0, 1, 2, 3].map(
          (i) => [curve[i * 2], -curve[i * 2 + 1], -105 + (i % 2) * 4] as TubeVec3,
        ) as [TubeVec3, TubeVec3, TubeVec3, TubeVec3]
        return {
          id,
          kind: 'gas-tube',
          from: pts[0],
          to: pts[3],
          control: pts,
          color: rubber ? '#cc903f' : '#387cb2',
          radius: rubber ? 4.5 : 3.4,
        }
      })
      tubes.update(tubePoses)
      currentEmitters = buildEmitters(poses)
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
      assets.dispose()
      tubes.dispose()
      particles.dispose()
      grid.dispose()
      sm.dispose()
    },
  }
}

/** Alias matching the legacy createBench(canvas) signature. */
export const createBench = createBenchScene
