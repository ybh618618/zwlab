import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { Vessel } from '../engine'
import { createUnits, lights, mesh } from './units'

export type ModelPose = {
  vessel: Vessel
  left: number
  top: number
  scale: number
  angle: number
  volume?: number
  color?: string
  z?: number
  track?: 'lamp' | 'blast'
}
export type PipePose = {
  id: string
  curve: [number, number, number, number, number, number, number, number]
  rubber?: boolean
}
export function createBench(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
  })
  if (!context) throw Error('WebGL 2 unavailable')
  const ext = context.getExtension('WEBGL_debug_renderer_info')
  const software = ext
    ? /swiftshader|llvmpipe|software/i.test(String(context.getParameter(ext.UNMASKED_RENDERER_WEBGL)))
    : false
  canvas.dataset.gpu = software ? 'software' : 'hardware'
  const renderer = new T.WebGLRenderer({ canvas, context, powerPreference: 'high-performance' })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(0, 1, 1, 0, 0.1, 3000)
  camera.position.z = 2100
  renderer.toneMapping = T.NeutralToneMapping
  renderer.toneMappingExposure = 1
  renderer.transmissionResolutionScale = 0.48
  let env: ReturnType<InstanceType<typeof T.PMREMGenerator>['fromScene']> | undefined
  if (!software) {
    const room = new RoomEnvironment(),
      pm = new T.PMREMGenerator(renderer)
    env = pm.fromScene(room, 0, 0.1, 100)
    scene.environment = env.texture
    room.dispose()
    pm.dispose()
  }
  lights(scene)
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
  const gridGeom = new T.PlaneGeometry(1, 1),
    backdrop = mesh(gridGeom, grid)
  backdrop.position.z = -380
  scene.add(backdrop)
  const shadowG = new T.PlaneGeometry(1, 1)
  const shadowM = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader:
      'varying vec2 u; void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 u; void main(){float x=length((u-.5)*2.);gl_FragColor=vec4(.09,.14,.23,.20*(1.-smoothstep(.09,1.,x)));}',
  })
  const assets = createUnits(scene, shadowG, shadowM)
  const { addUnit } = assets
  const units = new Map<number, ReturnType<typeof addUnit>>()
  const pipes = new Map<string, { input: string; mesh: T.Mesh }>()
  const tracks: { pose: ModelPose; unit: ReturnType<typeof addUnit>; index: number; element: HTMLElement }[] =
    []
  let pending = 0,
    lastW = 0,
    lastH = 0,
    lastDpr = 0
  function draw() {
    pending = 0
    let active = false
    for (const { pose, unit, index, element } of tracks) active = unit.track(pose, index, element) || active
    renderer.clear()
    renderer.render(scene, camera)
    if (active) invalidate()
  }
  function invalidate() {
    if (!pending) pending = requestAnimationFrame(draw)
  }
  return {
    sync(
      width: number,
      height: number,
      poses: ModelPose[],
      paths: PipePose[],
      settings: { background: string; scale: number; x: number; y: number; zoom: number },
    ) {
      if (width < 1 || height < 1) return
      const mobile = width < 640
      const fast = software || poses.length > (mobile ? 9 : 20)
      const dpr = Math.min(
        devicePixelRatio || 1,
        software ? Math.sqrt(480000 / (width * height)) : Infinity,
        fast ? 1 : mobile ? 1.35 : 1.65,
        Math.sqrt(2200000 / (width * height)),
      )
      if (lastW !== width || lastH !== height || lastDpr !== dpr) {
        lastW = width
        lastH = height
        lastDpr = dpr
        renderer.setPixelRatio(dpr)
        renderer.setSize(width, height, false)
        camera.left = -width / 2
        camera.right = width / 2
        camera.top = height / 2
        camera.bottom = -height / 2
        camera.updateProjectionMatrix()
        backdrop.scale.set(width, height, 1)
      }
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
      const ids = new Set(paths.map(({ id }) => id))
      for (const [id, pipe] of pipes)
        if (!ids.has(id)) {
          scene.remove(pipe.mesh)
          pipe.mesh.geometry.dispose()
          pipes.delete(id)
        }
      for (const { id, curve, rubber } of paths) {
        const input = `${rubber}:${curve.map((n) => Math.round(n * 10)).join(',')}`
        const previous = pipes.get(id)
        if (previous?.input === input) continue
        if (previous) {
          scene.remove(previous.mesh)
          previous.mesh.geometry.dispose()
        }
        const pts = Array.from(
          { length: 4 },
          (_, i) => new T.Vector3(curve[i * 2], -curve[i * 2 + 1], -105 + (i % 2) * 4),
        )
        const tube = new T.TubeGeometry(
          new T.CubicBezierCurve3(pts[0], pts[1], pts[2], pts[3]),
          24,
          rubber ? 4.5 : 3.4,
          8,
        )
        const m = mesh(tube, assets.material(rubber ? 'hose' : 'blue'))
        scene.add(m)
        pipes.set(id, { input, mesh: m })
      }
      invalidate()
    },
    dispose() {
      cancelAnimationFrame(pending)
      for (const unit of units.values()) unit.dispose()
      for (const { mesh } of pipes.values()) mesh.geometry.dispose()
      assets.dispose()
      for (const resource of [shadowM, grid, shadowG, gridGeom]) resource.dispose()
      env?.dispose()
      renderer.dispose()
    },
  }
}
