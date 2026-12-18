import { LabMixer, type Bed, type Cue } from '../src/model/audio/mixer'
const rate = 32000
async function render(cues: Cue[], beds: Bed[] = [], cut?: number) {
  const ctx = new OfflineAudioContext(2, rate * 2.3, rate),
    mixer = new LabMixer(ctx)
  mixer.level(0.9, true)
  mixer.ambience(beds)
  for (const cue of cues) mixer.play(cue)
  if (cut != null) {
    void ctx.suspend(cut).then(() => {
      mixer.silence()
      return ctx.resume()
    })
  }
  const buffer = await ctx.startRendering()
  const left = buffer.getChannelData(0),
    right = buffer.getChannelData(1)
  const measure = (start: number, end: number) => {
    let peak = 0,
      l = 0,
      r = 0,
      diff = 0
    const from = Math.floor(start * rate),
      to = Math.min(left.length, Math.floor(end * rate))
    for (let i = from; i < to; i++) {
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
      l += left[i] ** 2
      r += right[i] ** 2
      diff += i ? (left[i] - left[i - 1]) ** 2 : 0
    }
    return {
      peak,
      l: Math.sqrt(l / (to - from)),
      r: Math.sqrt(r / (to - from)),
      edge: Math.sqrt(diff / (l || 1)),
    }
  }
  return {
    all: measure(0, 2.3),
    early: measure(0, 0.2),
    middle: measure(0.25, 0.8),
    late: measure(1.15, 2.3),
  }
}
export async function measureLabAudio() {
  const bed: Bed = { id: 'water', kind: 'gas-water', pan: 0.24, distance: 0.05, energy: 0.9 }
  return {
    glass: await render([{ kind: 'glass-light', pan: -0.7 }]),
    dry: await render([{ kind: 'dry-drop', pan: 0.65, delay: 0.27 }]),
    wet: await render([{ kind: 'drop', pan: 0.65, delay: 0.27 }]),
    pour: await render([{ kind: 'pour', duration: 0.7 }]),
    flash: await render([{ kind: 'flash' }]),
    pressure: await render([{ kind: 'pressure' }]),
    rapid: await render([{ kind: 'rapid-bubbles' }]),
    bed: await render([], [bed]),
    cut: await render([{ kind: 'flash', delay: 1.2 }], [bed], 0.53),
    peak: await render(
      Array.from({ length: 9 }, (_, i) => ({ kind: i < 5 ? 'flash' : 'pressure', intensity: 1 })),
      [bed],
    ),
  }
}
