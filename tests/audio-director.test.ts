import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cueForEvent,
  cuesForEvent,
  createAudioDirector,
  computeWorldBeds,
  syncWorldBeds,
  playLabFoley,
  type LabFoleyAction,
} from '../src/audio/director'
import type { WorldState, WorldVessel } from '../src/core-sim/types'

vi.mock('../src/audio', () => ({
  playSound: vi.fn(),
  setSoundBeds: vi.fn(),
  clearSoundScene: vi.fn(),
}))

function makeVessel(overrides: Partial<WorldVessel> & Pick<WorldVessel, 'id' | 'key'>): WorldVessel {
  return {
    name: overrides.key,
    x: 0,
    y: 0,
    angle: 0,
    capMl: 250,
    sealed: false,
    chem: {
      temperatureC: 25,
      pressureKPa: 101.3,
      solids: [],
      gasMmol: {},
      indicators: {},
    },
    ...overrides,
  }
}

function makeWorld(vessels: WorldVessel[], extra: Partial<WorldState> = {}): WorldState {
  return {
    schemaVersion: 2,
    name: 'test',
    timeMs: 0,
    timeScale: 1,
    sequence: 1,
    vessels,
    graph: { ports: {}, edges: [] },
    selectedId: 0,
    fumeHood: false,
    exposure: { concentrationPpm: 0, toxicMmol: 0, fumeHood: false, shieldedVessels: [] },
    compliance: [],
    sensors: { running: false, channels: [], samples: {}, capacity: 100 },
    ...extra,
  }
}

describe('SimEvent audio director', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
  })

  it('maps simulation events to realistic procedural cues', () => {
    expect(cueForEvent({ type: 'explosion', atMs: 10, vesselId: 2 })?.kind).toBe('flash')
    expect(cueForEvent({ type: 'explosion', atMs: 10, vesselId: 2 })?.intensity).toBe(1)
    expect(cuesForEvent({ type: 'explosion', atMs: 10, vesselId: 2, data: { cracked: true } }).map((c) => c.kind)).toEqual([
      'flash',
      'glass-shatter',
    ])

    // Cracked glass must shatter, never polite glass-deep clink.
    expect(cueForEvent({ type: 'vessel-crack', atMs: 1, vesselId: 1 })?.kind).toBe('glass-shatter')
    expect(cueForEvent({ type: 'glass-crack', atMs: 1, vesselId: 1 })?.kind).toBe('glass-shatter')

    // Flow must distinguish gas, drop/stopcock, and liquid pour.
    expect(cueForEvent({ type: 'flow', atMs: 1, data: { gas: true } })?.kind).toBe('gas-pulse')
    expect(cueForEvent({ type: 'flow', atMs: 1, data: { stopcock: true, volumeMl: 1 } })?.kind).toBe('drop')
    expect(cueForEvent({ type: 'flow', atMs: 1, data: { volumeMl: 0.05 } })?.kind).toBe('drop')
    expect(cueForEvent({ type: 'flow', atMs: 1, data: { volumeMl: 15 } })?.kind).toBe('pour')
    expect(cueForEvent({ type: 'flow', atMs: 1 })?.kind).toBe('pour')

    // Reaction start: only bubbles when gas is evolved.
    expect(cueForEvent({ type: 'reaction-start', atMs: 1 })).toBeNull()
    expect(cueForEvent({ type: 'reaction-start', atMs: 1, data: { gas: true } })?.kind).toBe('effervescence')
    expect(cueForEvent({ type: 'reaction-start', atMs: 1, data: { sparks: true } })?.kind).toBe('spark-crackle')
    expect(cueForEvent({ type: 'reaction-start', atMs: 1, data: { precipitate: true } })?.kind).toBe('settling')

    // Dissolution: gentle swirl for liquid dissolve, grains only for dry grinding.
    expect(cueForEvent({ type: 'dissolution', atMs: 1 })?.kind).toBe('dissolve')
    expect(cueForEvent({ type: 'dissolution', atMs: 1, data: { grind: true } })?.kind).toBe('grains')

    // Heating on/off.
    expect(cueForEvent({ type: 'heating', atMs: 1, data: { active: true } })?.kind).toBe('ignite')
    expect(cueForEvent({ type: 'heating', atMs: 1, data: { active: false } })?.kind).toBe('valve-close')

    // Stopcock open/close.
    expect(cueForEvent({ type: 'stopcock', atMs: 1, data: { state: 'closed' } })?.kind).toBe('valve-close')
    expect(cueForEvent({ type: 'stopcock', atMs: 1, data: { state: 'slow' } })?.kind).toBe('valve-open')

    // Compliance violations use calm warning chime, never finish or flash.
    expect(cueForEvent({ type: 'compliance-violation', atMs: 1, severity: 'warning' })?.kind).toBe('compliance-warn')
    expect(cueForEvent({ type: 'compliance-violation', atMs: 1, severity: 'danger' })?.kind).toBe('compliance-warn')

    // Splint notices.
    expect(cueForEvent({ type: 'notice', atMs: 1, data: { splintResult: 'pop' } })?.kind).toBe('h2-pop')
    expect(cueForEvent({ type: 'notice', atMs: 1, data: { splint: 'pop' } })?.kind).toBe('h2-pop')
    expect(cueForEvent({ type: 'notice', atMs: 1, data: { splintResult: 'relight' } })?.kind).toBe('ignite')
    expect(cueForEvent({ type: 'notice', atMs: 1, data: { splintResult: 'extinguish' } })?.kind).toBe('snuff')

    expect(cueForEvent({ type: 'temperature-change', atMs: 1 })).toBeNull()
    expect(cueForEvent({ type: 'gas-evolve', atMs: 1, vesselId: 9 })?.kind).toBe('effervescence')
  })

  it('maps vessel screen x accurately to stereo pan [-0.85, 0.85] with centered fallback', () => {
    const ctx = {
      vessels: [
        { id: 1, x: -500 },
        { id: 2, x: 0 },
        { id: 3, x: 250 },
        { id: 4, x: 999 },
      ],
      viewportWidth: 1000,
    }
    expect(cueForEvent({ type: 'spill', atMs: 1, vesselId: 1 }, ctx)?.pan).toBeCloseTo(-0.85)
    expect(cueForEvent({ type: 'spill', atMs: 1, vesselId: 2 }, ctx)?.pan).toBeCloseTo(0)
    expect(cueForEvent({ type: 'spill', atMs: 1, vesselId: 3 }, ctx)?.pan).toBeCloseTo(0.5)
    expect(cueForEvent({ type: 'spill', atMs: 1, vesselId: 4 }, ctx)?.pan).toBeCloseTo(0.85)
    expect(cueForEvent({ type: 'spill', atMs: 1, vesselId: 99 }, ctx)?.pan).toBe(0)
    expect(cueForEvent({ type: 'spill', atMs: 1, vesselId: 1 })?.pan).toBe(0)
  })

  it('computes and syncs continuous world beds including fume hood, heat, boiling, and gas evolution', async () => {
    const audio = await import('../src/audio')
    const lamp = makeVessel({ id: 1, key: 'lamp', x: -200, on: true })
    const burner = makeVessel({ id: 2, key: 'burner', x: 200, on: true })
    const boiler = makeVessel({
      id: 3,
      key: 'beaker',
      x: 200,
      chem: {
        temperatureC: 98,
        pressureKPa: 101.3,
        aqueous: { solvent: 'water', volumeMl: 50, density: 1, species: {} },
        solids: [],
        gasMmol: { H2: 0.8 },
        indicators: {},
      },
    })
    const sealedJar = makeVessel({
      id: 4,
      key: 'jar',
      x: -100,
      sealed: true,
      chem: { temperatureC: 25, pressureKPa: 101.3, solids: [], gasMmol: { Cl2: 2 }, indicators: {} },
    })
    const world = makeWorld([lamp, burner, boiler, sealedJar], { fumeHood: true })
    const beds = computeWorldBeds(world, 800)
    const kinds = new Set(beds.map((b) => b.kind))
    expect(kinds.has('fume-hood-bed')).toBe(true)
    expect(kinds.has('lamp-bed')).toBe(true)
    expect(kinds.has('burner-bed')).toBe(true)
    expect(kinds.has('simmer-bed')).toBe(true)
    expect(kinds.has('gas-water')).toBe(true)
    expect(beds.find((b) => b.kind === 'lamp-bed')?.pan).toBeCloseTo(-0.5)
    expect(beds.find((b) => b.kind === 'burner-bed')?.pan).toBeCloseTo(0.5)
    expect(beds.some((b) => b.id.includes(':4'))).toBe(false)

    const synced = syncWorldBeds(world, 800)
    expect(audio.setSoundBeds).toHaveBeenCalledWith(synced)
  })

  it('plays all interaction Foley actions with clamped pan', async () => {
    const audio = await import('../src/audio')
    const actions: LabFoleyAction[] = [
      'pickup',
      'place',
      'cap-open',
      'cap-close',
      'couple',
      'detach',
      'stir',
      'scoop',
      'weigh',
      'drop',
      'pour',
      'ignite',
      'undo',
      'redo',
      'snap',
    ]
    for (const action of actions) {
      const cue = playLabFoley(action, action === 'pickup' ? -2 : 0.4)
      expect(cue.pan).toBeGreaterThanOrEqual(-0.85)
      expect(cue.pan).toBeLessThanOrEqual(0.85)
    }
    expect(audio.playSound).toHaveBeenCalledTimes(actions.length)
  })

  it('emits and clears through the director lifecycle', async () => {
    const audio = await import('../src/audio')
    const director = createAudioDirector()
    const ctx = { vessels: [{ id: 1, x: -200 }], viewportWidth: 800 }
    director.emit({ type: 'precipitation', atMs: 5, vesselId: 1 }, ctx)
    expect(audio.playSound).toHaveBeenCalledTimes(1)
    expect(audio.playSound).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'settling', pan: -0.5 }))
    director.emitMany(
      [
        { type: 'phase-boil', atMs: 6, vesselId: 1 },
        { type: 'temperature-change', atMs: 7 },
        { type: 'explosion', atMs: 8, vesselId: 1, data: { cracked: true } },
      ],
      ctx,
    )
    expect(audio.playSound).toHaveBeenCalledTimes(4)
    director.clear()
    expect(audio.clearSoundScene).toHaveBeenCalled()
    director.dispose()
    director.emit({ type: 'explosion', atMs: 9 })
    expect(audio.playSound).toHaveBeenCalledTimes(4)
  })
})
