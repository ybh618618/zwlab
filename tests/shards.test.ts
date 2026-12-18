import { describe, expect, it } from 'vitest'
import { shardFlight, type ShardView, type ShatterPose } from '../src/model/three/shards'

const pose: ShatterPose = { x: 215, y: -88, size: 150, seed: 1, delay: 0, duration: 760, reduced: false }
function projected(view: ShardView, point: ReturnType<typeof shardFlight>) {
  const scale = view.focal / (view.focal - point.z)
  return { x: point.x * scale, y: point.y * scale, size: point.size * scale }
}

describe('全屏 3D 碎片', () => {
  it.each([
    [390, 844],
    [1920, 1080],
    [2560, 720],
  ])('碎片能越过 %d×%d 的四个窗口边缘', (width, height) => {
    const view = { width, height, focal: height, offsetX: -90, offsetY: -28 }
    for (const [i, angle] of [0, Math.PI / 2, Math.PI, Math.PI * 1.5].entries()) {
      const piece = { angle, size: 45, spread: 0.89, near: false }
      const start = projected(view, shardFlight(pose, view, piece, 0))
      expect(start).toMatchObject({ x: 125, y: -116 })
      const finish = projected(view, shardFlight(pose, view, piece, 0.71))
      const axis = i % 2 ? 'y' : 'x'
      expect(finish[axis] * (i < 2 ? 1 : -1)).toBeGreaterThan((i % 2 ? height : width) / 2)
    }
  })

  it.each([
    [390, 844],
    [1920, 1080],
    [2560, 720],
  ])('偏在角落的爆点也会有大碎片冲过 %d×%d 的中央', (width, height) => {
    const view = { width, height, focal: Math.max(490, height * 0.8), offsetX: 0, offsetY: 0 }
    const corner = { ...pose, x: -width * 0.45, y: height * 0.4 }
    const piece = { angle: 0, size: 60, spread: 1, near: true, direct: true }
    const start = projected(view, shardFlight(corner, view, piece, 0))
    expect(start.x).toBeCloseTo(corner.x)
    for (const t of [0.23, 0.29]) {
      const p = projected(view, shardFlight(corner, view, piece, t))
      expect(Math.hypot(p.x, p.y)).toBeLessThan(Math.min(width, height) * 0.04)
      expect(p.size).toBeGreaterThan(start.size * 1.5)
    }
    expect(projected(view, shardFlight(corner, view, piece, 0.59)).x).toBeGreaterThan(width * 0.5)
  })

  it('近景碎片通过透视放大，减少动画时保持局部静态且不扑向镜头', () => {
    const view = { width: 1000, height: 720, focal: 576, offsetX: -180, offsetY: -30 }
    const piece = { angle: 0, size: 70, spread: 1, near: true }
    const start = projected(view, shardFlight(pose, view, piece, 0))
    const near = projected(view, shardFlight(pose, view, piece, 0.34))
    expect(near.size).toBeGreaterThan(start.size * 2)
    const reduced = { ...pose, reduced: true }
    const still = shardFlight(reduced, view, piece, 0.1)
    expect(still.z).toBe(0)
    expect(still).toEqual(shardFlight(reduced, view, piece, 1))
  })
})
