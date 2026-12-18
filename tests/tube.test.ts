import { beforeEach, expect, it, vi } from 'vitest'
import { tubeContact, tubeTip } from '../src/model/tube'
import {
  blank,
  byId,
  get,
  hasTubeStopper,
  link,
  place,
  placeReagent,
  replace,
  schema,
  setBottleCap,
  setGasValve,
  setHoseEnd,
  startGasTube,
  unlink,
  undo,
} from '../src/model/store'

vi.stubGlobal('window', globalThis)
beforeEach(() => replace(blank()))

it('快速伸长时会命中路径上最近的开口，未到达时不接管', () => {
  const start = { x: 0, y: 0 },
    aim = { x: 150, y: 0 }
  const sockets = [
    { id: 1, x: 100, y: 0, radius: 8 },
    { id: 2, x: 60, y: 3, radius: 8 },
    { id: 3, x: 20, y: 11, radius: 8 },
  ]
  expect(tubeContact(start, tubeTip(start, aim, 40), sockets)).toBeUndefined()
  expect(tubeContact(start, tubeTip(start, aim, 140), sockets)?.id).toBe(2)
  expect(tubeTip(start, { x: 0, y: -10 }, 44)).toEqual({ x: 0, y: -44 })
})

it('普通容器先装上导管，另一端接好后才建立气路；带塞状态可保存并撤销', () => {
  place('flask', -100, 0)
  place('jar', 150, 0)
  const id = startGasTube(1)!
  expect(byId(get().lab, 1)?.to).toBeUndefined()
  expect(byId(get().lab, id)?.hoseEnds?.[0].target).toBe(1)
  expect(setHoseEnd(id, 1, 150, -100, 2, true)).toBe(true)
  expect(byId(get().lab, 1)).toMatchObject({ to: 2, linkedBy: id })
  expect(hasTubeStopper(get().lab, 2)).toBe(true)
  expect(schema.parse(JSON.parse(JSON.stringify(get().lab))).items[2].hoseEnds?.[1]).toMatchObject({
    target: 2,
    stopper: true,
  })
  unlink(1)
  expect(hasTubeStopper(get().lab, 2)).toBe(false)
  expect(byId(get().lab, 1)?.to).toBeUndefined()
  undo()
  expect(hasTubeStopper(get().lab, 2)).toBe(true)
})

it('气囊使用自带导管，不能插进闭盖容器；带塞接通后仍可供气', () => {
  placeReagent('O2', 0, 0)
  place('bottle', 150, 0)
  expect(link(1, 2, true)).toBe(false)
  expect(byId(get().lab, 1)?.to).toBeUndefined()
  setBottleCap(2, false)
  setGasValve(1, 'outlet', true)
  expect(link(1, 2, true)).toBe(true)
  expect(get().lab.items).toHaveLength(2)
  expect(byId(get().lab, 2)?.mix.O2).toBeGreaterThan(0)
  expect(hasTubeStopper(get().lab, 2)).toBe(true)
})
