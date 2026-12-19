import { describe, expect, it } from 'vitest'
import { patch, type Sound } from '../src/audio/patches'
import {
  benchBeds,
  deviceSound,
  reactionSounds,
  spatial,
  transferSound,
  type SceneVessel,
} from '../src/audio/scenes'

const sounds = {
  'glass-light': true,
  'glass-deep': true,
  'glass-shatter': true,
  metal: true,
  ceramic: true,
  wood: true,
  rubber: true,
  paper: true,
  'cap-open': true,
  'cap-close': true,
  couple: true,
  detach: true,
  'valve-open': true,
  'valve-close': true,
  drop: true,
  'dry-drop': true,
  pour: true,
  suction: true,
  filter: true,
  distill: true,
  dissolve: true,
  grains: true,
  solid: true,
  scoop: true,
  stir: true,
  rinse: true,
  'gas-pulse': true,
  breath: true,
  steam: true,
  cool: true,
  match: true,
  ignite: true,
  'jet-start': true,
  snuff: true,
  heater: true,
  electric: true,
  light: true,
  effervescence: true,
  'rapid-bubbles': true,
  'surface-fizz': true,
  'spark-crackle': true,
  'h2-pop': true,
  splash: true,
  flash: true,
  pressure: true,
  'flame-reaction': true,
  condensation: true,
  settling: true,
  cloud: true,
  crystal: true,
  readout: true,
  weigh: true,
  'compliance-warn': true,
  finish: true,
  enable: true,
  undo: true,
  redo: true,
} satisfies Record<Sound, true>

describe('procedural audio design', () => {
  it('defines safe finite envelopes and bounded synthesis for every patch', () => {
    for (const kind of Object.keys(sounds) as Sound[]) {
      for (const duration of [0.09, 0.7, 2.5]) {
        const { notes } = patch(kind, { duration, intensity: 1, size: 0, count: 16, debris: true }, 10321)
        expect(notes.length, kind).toBeGreaterThan(0)
        expect(notes.length, kind).toBeLessThanOrEqual(80)
        for (const note of notes) {
          expect(note.at, kind).toBeGreaterThanOrEqual(0)
          expect(note.at + note.length, kind).toBeLessThan(3.2)
          expect(note.attack, kind).toBeLessThan(note.length)
          expect(note.level, kind).toBeGreaterThan(0.00015)
          expect(note.level, kind).toBeLessThan(0.65)
          expect(note.hz, kind).toBeLessThan(8000)
          expect(note.hz, kind).toBeGreaterThan(0)
        }
      }
    }
    expect(patch('pour', {}, 1234)).toEqual(patch('pour', {}, 1234))
    expect(patch('pour', {}, 1234)).not.toEqual(patch('pour', {}, 4321))
    const plainFlash = patch('flash', { intensity: 1 }, 99)
    const debrisFlash = patch('flash', { intensity: 1, debris: true }, 99)
    expect(debrisFlash.notes.length).toBeGreaterThan(plainFlash.notes.length)
    expect(plainFlash.notes.some((n) => n.hz < 160 && n.wave === 'sine')).toBe(true)
    const shatter = patch('glass-shatter', { intensity: 1, duration: 0.9 }, 42)
    expect(shatter.bus).toBe('reaction')
    expect(shatter.notes.length).toBeGreaterThan(15)
    const pop = patch('h2-pop', { intensity: 0.9 }, 42)
    expect(pop.bus).toBe('reaction')
    expect(pop.notes.some((n) => n.wave === 'sine' && (n.end ?? n.hz) < n.hz)).toBe(true)
    const warn = patch('compliance-warn', { intensity: 0.6 }, 42)
    expect(warn.bus).toBe('feedback')
    const warnWaves = warn.notes.filter((n) => n.wave === 'sine' && n.level > 0.05)
    expect(warnWaves.length).toBe(2)
    expect(warnWaves[1]!.hz).toBeLessThan(warnWaves[0]!.hz)
  })

  it('maps materials and independent observation channels, leaving pure color change silent', () => {
    const make = (key: string, cap = 0): SceneVessel => ({ key, cap, x: 0, y: 0 })
    const colors = { color: '#88ddff', settlingColor: '#ffaa33', cloudColor: '#ffffff' }
    expect(deviceSound(make('beaker', 250))).toBe('glass-deep')
    expect(['tube', 'stand', 'rack', 'paper', 'mortar', 'hose'].map((key) => deviceSound(make(key)))).toEqual(
      ['glass-light', 'metal', 'wood', 'paper', 'ceramic', 'rubber'],
    )
    expect(reactionSounds({ kind: 'diffuse', color: '#bbccff' }, true)).toEqual([])
    expect(
      reactionSounds({ kind: 'gas', bubbles: true, ...colors, wallDrops: true }, true).map((c) => c.kind),
    ).toEqual(['effervescence', 'condensation', 'settling'])
    expect(reactionSounds({ kind: 'gas', bubbles: true, color: '#fff' }, false)[0]?.kind).toBe('gas-pulse')
    expect(reactionSounds({ kind: 'burst', burstStyle: 'opening', color: '#ffad4b' }, false)[0]?.kind).toBe(
      'flash',
    )
    expect(reactionSounds({ kind: 'burst', burstStyle: 'pressure', color: '#70cbf2' }, false)[0]?.kind).toBe(
      'pressure',
    )
    expect(
      reactionSounds({ kind: 'gas', bubbles: true, vigorousBubbles: true, cloudColor: '#c8d6e3' }, true)[0]
        ?.kind,
    ).toBe('rapid-bubbles')
    expect(reactionSounds({ kind: 'burst', burstStyle: 'surface', color: '#fff' }, true)[0]?.kind).toBe(
      'splash',
    )
  })

  it('places drop impacts on the shared timeline and changes delivery by amount and receiving surface', () => {
    const source: SceneVessel = { key: 'dropper', x: 0, y: 0, cap: 3, vol: 2 }
    const target: SceneVessel = { key: 'tube', x: 50, y: 0, cap: 20, vol: 0 }
    const dry = transferSound(source, target, '滴加', 0.05)
    target.vol = 1
    const wet = transferSound(source, target, '滴加', 0.05)
    expect(dry.cue.kind).toBe('dry-drop')
    expect(wet.cue.kind).toBe('drop')
    expect(wet.cue.count).toBe(1)
    // 滴加 0.05 mL: 550 ms transfer, contact at 43% of the timeline.
    expect(wet.cue.delay).toBeCloseTo((550 * 0.43) / 1000)
    expect(wet.impact).toBeGreaterThan(wet.cue.delay!)
    expect(transferSound(source, target, '滴加', 0.6, undefined, true).cue.count).toBeGreaterThan(1)
    const filtration = transferSound(source, target, '过滤', 1)
    expect(filtration.cue.kind).toBe('filter')
    // 过滤 1 mL: 1485 ms transfer, phase begin 27%, contact 44%.
    expect(filtration.cue.delay).toBeCloseTo((0.27 * 1485) / 1000)
    expect(filtration.cue.delay! + filtration.cue.contact!).toBeCloseTo((0.44 * 1485) / 1000)
    expect(transferSound(source, target, '倾倒', 1, 0.7).cue.duration).toBeLessThan(0.2)
    source.vol = 0
    source.mix = { MnO2: 0.7 }
    expect(transferSound(source, target, '倾倒', 1).cue.kind).toBe('grains')
  })

  it('selects sustained layers based on gas path, immersion, valve and heat state', () => {
    const bag: SceneVessel = { id: 1, key: 'gasBag', x: -90, y: 0, cap: 0, vol: 0 }
    const v: SceneVessel = { id: 2, key: 'beaker', x: 110, y: 0, cap: 250, vol: 0 }
    const lamp: SceneVessel = { id: 3, key: 'lamp', x: 110, y: 165, cap: 0 }
    const view = { x: 0, y: 0, zoom: 1 },
      bench = { items: [bag, v, lamp] }
    const scene = (ready = true) =>
      benchBeds(bench, view, null, () => ready).map(({ kind, pan, energy }) => ({ kind, pan, energy }))
    expect(scene()).toEqual([])
    bag.gasValves = { inlet: false, outlet: true }
    expect(scene()).toEqual([])
    bag.mix = { H2: 1 }
    expect(scene()[0].kind).toBe('gas-air')
    const before = scene()[0].energy
    bag.gasRate = 2
    expect(scene()[0].energy).toBeGreaterThan(before)
    bag.on = true
    expect(scene()[0].kind).toBe('jet-bed')
    bag.to = v.id
    v.vol = 25
    expect(scene()[0]).toMatchObject({ kind: 'gas-water', pan: expect.any(Number) })
    expect(scene()[0].pan).toBeGreaterThan(0)
    expect(scene(false)).toEqual([])
    bag.gasValves.outlet = false
    expect(scene()).toEqual([])
    lamp.on = true
    v.heatSource = lamp.id
    v.temp = 100
    expect(scene().map((s) => s.kind)).toEqual(['simmer-bed', 'lamp-bed'])
    lamp.on = false
    expect(scene()).toEqual([])
    expect(spatial({ x: -110, y: 0 }, view, null).pan).toBeLessThan(0)
  })
})
