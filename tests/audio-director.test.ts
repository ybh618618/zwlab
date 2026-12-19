import { describe, expect, it, vi } from 'vitest'
import { cueForEvent, createAudioDirector } from '../src/audio/director'

vi.mock('../src/model/audio', () => ({
  playSound: vi.fn(),
  setSoundBeds: vi.fn(),
  clearSoundScene: vi.fn(),
}))

describe('SimEvent audio director', () => {
  it('maps simulation events to procedural cues', () => {
    const cue = cueForEvent({ type: 'explosion', atMs: 10, vesselId: 2 })
    expect(cue?.kind).toBe('flash')
    expect(cue?.duration).toBe(1)
    expect(cueForEvent({ type: 'temperature-change', atMs: 1 })).toBeNull()
    expect(cueForEvent({ type: 'gas-evolve', atMs: 1, vesselId: 9 })?.kind).toBe('effervescence')
    expect(cueForEvent({ type: 'compliance-violation', atMs: 1, severity: 'danger' })?.kind).toBe('flash')
  })

  it('emits and clears through the director lifecycle', async () => {
    const audio = await import('../src/model/audio')
    const director = createAudioDirector()
    director.emit({ type: 'precipitation', atMs: 5, vesselId: 1 })
    expect(audio.playSound).toHaveBeenCalledTimes(1)
    director.emitMany([
      { type: 'phase-boil', atMs: 6, vesselId: 1 },
      { type: 'temperature-change', atMs: 7 },
    ])
    expect(audio.playSound).toHaveBeenCalledTimes(2)
    director.clear()
    expect(audio.clearSoundScene).toHaveBeenCalled()
    director.dispose()
    director.emit({ type: 'explosion', atMs: 8 })
    expect(audio.playSound).toHaveBeenCalledTimes(2)
  })
})
