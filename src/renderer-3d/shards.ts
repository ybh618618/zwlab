import * as T from 'three'

/** Reference playback duration (ms) of the glass-shatter choreography. */
export const blastDuration = 760

export type ShatterPose = {
  x: number
  y: number
  size: number
  delay: number
  duration: number
  seed: number
  reduced: boolean
}
const flightSpeed = 2.05
const nearEnd = 0.6

export type ShardView = { width: number; height: number; focal: number; offsetX: number; offsetY: number }
type Flight = { angle: number; size: number; spread: number; near: boolean; direct?: boolean }
type Motion = Flight & { x: number; y: number; ax: number; ay: number; spin: number }

// Work in projected screen coordinates to guarantee departures past the edges
// on both tall phones and ultrawide windows. Convert back to 3D at the chosen depth.
export function shardFlight(pose: ShatterPose, view: ShardView, piece: Flight, seconds: number) {
  const x = T.MathUtils.clamp(view.offsetX + pose.x, -view.width * 0.48, view.width * 0.48)
  const y = T.MathUtils.clamp(view.offsetY + pose.y, -view.height * 0.48, view.height * 0.48)
  const dx = Math.cos(piece.angle),
    dy = Math.sin(piece.angle)
  const shorter = Math.min(view.width, view.height)
  if (pose.reduced)
    return { x: x + dx * 84 * piece.spread, y: y + dy * 66 * piece.spread, z: 0, size: piece.size * 0.75 }
  if (piece.direct) {
    // Aim at the optical center first, then pass the camera toward a window edge.
    const approach = T.MathUtils.smoothstep(seconds, 0, 0.23)
    const drift = T.MathUtils.smoothstep(seconds, 0.29, 0.58)
    const lane = shorter * 0.025 * piece.spread
    const edgeX = Math.abs(dx) > 1e-6 ? (view.width * 0.5) / Math.abs(dx) : Infinity
    const edgeY = Math.abs(dy) > 1e-6 ? (view.height * 0.5) / Math.abs(dy) : Infinity
    const reach = lane + drift * (Math.min(edgeX, edgeY) + shorter * 0.73)
    const z = view.focal * 0.81 * T.MathUtils.smoothstep(seconds, 0, 0.49)
    const scale = 1 - z / view.focal
    return {
      x: T.MathUtils.lerp(x, dx * reach, approach) * scale,
      y: T.MathUtils.lerp(y, dy * reach, approach) * scale,
      z,
      size: piece.size * 1.28 * T.MathUtils.clamp(shorter / 620, 0.74, 1.65),
    }
  }
  const near = piece.near
  const t = seconds * flightSpeed
  // Start locally; a few fragments cross close to the camera before leaving the frame.
  const fromX = near ? x * 0.16 : x,
    fromY = near ? y * 0.16 : y
  const tx = Math.abs(dx) > 1e-6 ? ((dx > 0 ? view.width : -view.width) * 0.5 - fromX) / dx : Infinity
  const ty = Math.abs(dy) > 1e-6 ? ((dy > 0 ? view.height : -view.height) * 0.5 - fromY) / dy : Infinity
  const edge = Math.min(tx, ty)
  const travel = T.MathUtils.clamp(t / (near ? 1.04 : 1.31), 0, 1.25)
  const reach = edge + Math.max(128, shorter * (near ? 0.47 : 0.32))
  const offset = reach * Math.pow(travel, near ? 2.2 : 0.83) * piece.spread
  const converge = near ? Math.min(1, t * 3.6) : 0
  const z = near
    ? view.focal * Math.min(0.84, 0.91 * t)
    : view.focal * (0.1 + 0.2 * piece.spread) * Math.min(1, t)
  const scale = (view.focal - z) / view.focal
  const size = piece.size * (near ? 1.21 : 1) * T.MathUtils.clamp(shorter / 620, 0.74, 1.65)
  return {
    x: (T.MathUtils.lerp(x, fromX, converge) + dx * offset) * scale,
    y: (T.MathUtils.lerp(y, fromY, converge) + dy * offset) * scale,
    z,
    size,
  }
}

export function makeShardLayer(scene: T.Scene, pose: ShatterPose) {
  let seed = pose.seed
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const rotation = random() * 2 * Math.PI
  const batches = Array.from({ length: pose.reduced ? 3 : 4 }, (_, index) => {
    const near = index === 3
    const shape = new T.Shape()
    shape.moveTo(-0.47, -0.37)
    shape.lineTo(0.49, -0.24 + index * 0.07)
    shape.lineTo(0.17, 0.06)
    shape.lineTo(-0.25 + index * 0.16, 0.64)
    shape.closePath()
    const geo = new T.ExtrudeGeometry(shape, {
      depth: 0.052,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.021,
      bevelSegments: 1,
      steps: 1,
    })
    // Light front surfaces and darker fracture edges read clearly against the pale UI.
    const material = new T.MeshPhongMaterial({
      color: index % 2 ? 0x83bdd6 : 0xa7d8e8,
      specular: 0xe9fcff,
      shininess: 74,
      transparent: true,
      depthWrite: false,
    })
    const edge = new T.MeshPhongMaterial({
      color: 0x5a9bb7,
      specular: 0xc6f3ff,
      shininess: 58,
      transparent: true,
      depthWrite: false,
    })
    const count = near ? 10 : pose.reduced ? 10 : 18
    const mesh = new T.InstancedMesh(geo, [material, edge], count)
    mesh.renderOrder = near ? 4 : index
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
    const motion: Motion[] = Array.from({ length: count }, (_, i) => ({
      near,
      direct: near && i < 4,
      angle: rotation + ((i + index / 3 + (random() - 0.5) * 0.55) * 2 * Math.PI) / count,
      spread: 0.89 + random() * 0.23,
      x: (random() - 0.5) * 34,
      y: (random() - 0.5) * 27,
      ax: random() * 5,
      ay: random() * 5,
      spin: (random() - 0.5) * 8,
      size: near ? 42 + random() * 42 : 23 + random() * 39,
    }))
    return { mesh, material, edge, motion, near, geo }
  })
  const instance = new T.Object3D()
  const start = performance.now()
  const step = (now: number, view: ShardView) => {
    // Run the reference trajectories at the user-selected playback speed.
    const elapsed = now - start - pose.delay
    const seconds = pose.reduced ? 0.35 : (elapsed / pose.duration) * (blastDuration / 1000)
    const strength = T.MathUtils.clamp(Math.sqrt(pose.size / 130), 0.65, 1.38)
    let active = false
    for (const { mesh, motion, material, edge, near } of batches) {
      const end = near ? nearEnd : blastDuration / 1000
      mesh.visible = seconds >= 0 && seconds < end
      if (!mesh.visible) continue
      active = true
      const fade = T.MathUtils.clamp((end - seconds) / 0.13, 0, 1)
      material.opacity = 0.77 * fade
      edge.opacity = 0.98 * fade
      for (const [i, m] of motion.entries()) {
        const { x, y, z, size } = shardFlight(pose, view, m, seconds)
        const scatter = strength * (m.direct ? 0.28 * (1 - z / view.focal) : 1)
        instance.position.set(x + m.x * scatter, y + m.y * scatter, z)
        const spinTime = seconds * flightSpeed
        if (m.direct)
          instance.rotation.set(
            0.23 * Math.sin(m.ax + spinTime * 3),
            0.47 * Math.cos(m.ay + spinTime * 2),
            m.angle + m.spin * spinTime * 0.38,
          )
        else
          instance.rotation.set(m.ax + m.spin * spinTime, m.ay + (m.spin + 2) * spinTime, m.spin * spinTime)
        instance.scale.setScalar(size * strength)
        instance.updateMatrix()
        mesh.setMatrixAt(i, instance.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }
    return { active, pending: !pose.reduced && seconds < blastDuration / 1000 }
  }
  return {
    step,
    dispose() {
      for (const { mesh, material, edge, geo } of batches) {
        scene.remove(mesh)
        mesh.dispose()
        material.dispose()
        edge.dispose()
        geo.dispose()
      }
    },
  }
}

export function createFullscreenShards(canvas: HTMLCanvasElement, desk: HTMLElement, poses: ShatterPose[]) {
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  if (!context) return
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(50, 1, 30, 4000)
  renderer.setClearColor(0x000000, 0)
  const key = new T.DirectionalLight(0xe6f8ff, 2.25),
    rim = new T.DirectionalLight(0x8cb6d9, 1.25)
  key.position.set(-130, 250, 340)
  rim.position.set(175, -60, -310)
  scene.add(key, rim, new T.AmbientLight(0xe4f2ff, 1.45))
  const layers = poses.map((pose) => makeShardLayer(scene, pose))
  let frame = 0,
    view: ShardView
  const draw = (time: number) => {
    frame = 0
    let active = false,
      pending = false
    for (const layer of layers) {
      const state = layer.step(time, view)
      active ||= state.active
      pending ||= state.pending
    }
    // No opaque background and no full-screen flash: the existing workbench shows through.
    if (active) renderer.render(scene, camera)
    else renderer.clear()
    if (pending) frame = requestAnimationFrame(draw)
  }
  const resize = () => {
    const box = canvas.getBoundingClientRect(),
      origin = desk.getBoundingClientRect()
    if (!box.width || !box.height) return
    const { width, height } = box
    const focal = Math.max(490, height * 0.8)
    view = {
      width,
      height,
      focal,
      offsetX: origin.left + origin.width / 2 - box.left - width / 2,
      offsetY: box.top + height / 2 - origin.top - origin.height / 2,
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.1, Math.sqrt(1050000 / (width * height))))
    renderer.setSize(width, height, false)
    camera.position.z = focal
    camera.aspect = width / height
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(height / 2 / focal))
    camera.updateProjectionMatrix()
    if (!frame) frame = requestAnimationFrame(draw)
  }
  resize()
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)
  return () => {
    resizeObserver.disconnect()
    cancelAnimationFrame(frame)
    for (const layer of layers) layer.dispose()
    renderer.dispose()
  }
}
