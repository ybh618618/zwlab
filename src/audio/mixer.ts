import { clamp, loopProfiles, patch, random, type LoopKind, type PatchOptions, type Sound } from './patches'

export type Position = { pan: number; distance: number }
export type Cue = PatchOptions & Partial<Position> & { kind: Sound; delay?: number; group?: string }
export type Bed = Position & { id: string; kind: LoopKind; energy: number }
const headroom = 0.79
const floor = 0.00015
const maxScenes = 8
export const maxBeds = 5
const busLevel = { object: 0.75, liquid: 0.87, reaction: 0.8, feedback: 0.64 }
class Route {
  readonly input: GainNode
  private readonly panner?: StereoPannerNode
  constructor(ctx: BaseAudioContext, destination: AudioNode, reflection: AudioNode, wet: number) {
    this.input = ctx.createGain()
    if (typeof ctx.createStereoPanner === 'function') this.panner = ctx.createStereoPanner()
    const out = this.panner ?? this.input
    if (this.panner) this.input.connect(this.panner)
    out.connect(destination)
    if (wet) out.connect(reflection)
  }
  place(position: Partial<Position>, time: number, scale: number, immediate = false) {
    const gain = scale * (1 - 0.49 * clamp(position.distance ?? 0))
    const pan = clamp(position.pan ?? 0, -0.85, 0.85)
    if (immediate) {
      this.input.gain.value = gain
      if (this.panner) this.panner.pan.value = pan
    } else {
      this.input.gain.setTargetAtTime(gain, time, 0.045)
      this.panner?.pan.setTargetAtTime(pan, time, 0.063)
    }
  }
  disconnect() {
    this.input.disconnect()
    this.panner?.disconnect()
  }
}
type Scene = {
  group?: string
  route: Route
  gate: GainNode
  priority: number
  voices: Set<AudioScheduledSourceNode>
}
type Ambience = {
  kind: LoopKind
  route: Route
  gate: GainNode
  source: AudioBufferSourceNode
  wobble: OscillatorNode
  low: BiquadFilterNode
  high: BiquadFilterNode
  level: GainNode
  modulation: GainNode
  energy: number
}

export class LabMixer {
  private readonly output: GainNode
  private readonly focus: GainNode
  private readonly bedsBus: GainNode
  private readonly send: GainNode
  private readonly channels: Record<keyof typeof busLevel, GainNode>
  private readonly noise: AudioBuffer
  private readonly scenes = new Set<Scene>()
  private readonly beds = new Map<string, Ambience>()
  private readonly rng = random(11239819)
  constructor(private readonly ctx: BaseAudioContext) {
    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -13
    compressor.knee.value = 14
    compressor.ratio.value = 7
    compressor.attack.value = 0.003
    compressor.release.value = 0.16
    this.output = ctx.createGain()
    this.output.gain.value = 0
    const highPass = ctx.createBiquadFilter()
    highPass.type = 'highpass'
    highPass.frequency.value = 59
    highPass.Q.value = 0.62
    this.focus = ctx.createGain()
    this.bedsBus = ctx.createGain()
    this.bedsBus.gain.value = 0.85
    this.bedsBus
      .connect(this.focus)
      .connect(highPass)
      .connect(compressor)
      .connect(this.output)
      .connect(ctx.destination)
    this.channels = {
      object: ctx.createGain(),
      liquid: ctx.createGain(),
      reaction: ctx.createGain(),
      feedback: ctx.createGain(),
    }
    for (const kind of Object.keys(this.channels) as (keyof typeof busLevel)[]) {
      this.channels[kind].gain.value = busLevel[kind]
      this.channels[kind].connect(highPass)
    }
    this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 2.83), ctx.sampleRate)
    const samples = this.noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = this.rng() * 2 - 1
    // Small stereo bench reflections, not a long hall reverb or an ambient noise track.
    this.send = ctx.createGain()
    this.send.gain.value = 0.115
    const room = ctx.createConvolver()
    room.normalize = false
    const impulse = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 0.16), ctx.sampleRate)
    for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
      const taps = impulse.getChannelData(channel)
      for (let i = 0; i < 39; i++) {
        const time = 0.01 + channel * 0.004 + i * 0.0035 + this.rng() * 0.0022
        taps[Math.floor(time * ctx.sampleRate)] = (i % 2 ? 1 : -1) * 0.28 * Math.exp(-time * 34)
      }
    }
    room.buffer = impulse
    this.send.connect(room).connect(highPass)
  }
  level(volume: number, immediate = false) {
    const gain = headroom * clamp(volume) ** 1.55
    if (immediate) this.output.gain.value = gain
    else this.output.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.016)
  }
  play(cue: Cue) {
    const { ctx } = this
    const now = ctx.currentTime
    const { kind } = cue
    const priority = ['flash', 'pressure', 'glass-shatter', 'h2-pop', 'finish'].includes(kind)
      ? 3
      : kind === 'compliance-warn' || ['phenomenon-preview', 'audition'].includes(cue.group ?? '')
        ? 2
        : 1
    if (cue.group) this.cancel(cue.group)
    if (this.scenes.size >= maxScenes) {
      const victim = [...this.scenes].find((scene) => scene.priority <= priority)
      if (!victim) return
      this.release(victim)
    }
    const { bus, notes } = patch(kind, cue, (this.rng() * 4294967296) >>> 0)
    if (!notes.length) return
    const route = new Route(ctx, this.channels[bus], this.send, bus === 'feedback' ? 0 : 1)
    route.place(cue, now, 1, true)
    const gate = ctx.createGain()
    gate.connect(route.input)
    const scene: Scene = { group: cue.group, route, gate, voices: new Set(), priority }
    this.scenes.add(scene)
    const start = now + 0.009 + clamp(cue.delay ?? 0, 0, 3)
    if (priority === 3 && kind !== 'finish') {
      this.focus.gain.setTargetAtTime(0.55, start, 0.021)
      this.focus.gain.setTargetAtTime(1, start + 0.28, 0.09)
    }
    for (const note of notes) {
      const at = start + note.at,
        end = at + note.length
      const peak = at + note.attack,
        ease = peak + (end - peak) * (note.hold ?? 0)
      const volume = ctx.createGain()
      volume.gain.setValueAtTime(floor, at)
      volume.gain.linearRampToValueAtTime(note.level, peak)
      if (ease > peak) volume.gain.linearRampToValueAtTime(note.level * 0.8, ease)
      volume.gain.exponentialRampToValueAtTime(floor, end)
      volume.connect(gate)
      let oscillator: AudioScheduledSourceNode, filter: BiquadFilterNode | undefined
      const pitch = (param: AudioParam) => {
        param.setValueAtTime(note.hz, at)
        if (note.end && note.end !== note.hz)
          param.exponentialRampToValueAtTime(note.end, at + note.length * 0.81)
      }
      if (note.wave) {
        const voice = ctx.createOscillator()
        voice.type = note.wave
        pitch(voice.frequency)
        oscillator = voice
        voice.connect(volume)
        voice.start(at)
      } else {
        const voice = ctx.createBufferSource()
        voice.buffer = this.noise
        voice.loop = true
        filter = ctx.createBiquadFilter()
        filter.type = note.filter ?? 'bandpass'
        filter.Q.value = note.q ?? 0.9
        pitch(filter.frequency)
        oscillator = voice
        voice.connect(filter).connect(volume)
        voice.start(at, this.rng() * this.noise.duration)
      }
      scene.voices.add(oscillator)
      oscillator.onended = () => {
        oscillator.disconnect()
        filter?.disconnect()
        volume.disconnect()
        scene.voices.delete(oscillator)
        if (!scene.voices.size) {
          gate.disconnect()
          route.disconnect()
          this.scenes.delete(scene)
        }
      }
      oscillator.stop(end + 0.001)
    }
  }
  private release(scene: Scene) {
    const t = this.ctx.currentTime
    this.scenes.delete(scene)
    scene.gate.gain.setTargetAtTime(0, t, 0.006)
    for (const voice of scene.voices) voice.stop(t + 0.025)
  }
  cancel(group: string) {
    for (const scene of this.scenes) if (scene.group === group) this.release(scene)
  }
  silence() {
    for (const scene of this.scenes) this.release(scene)
    this.focus.gain.cancelScheduledValues(this.ctx.currentTime)
    this.focus.gain.setTargetAtTime(1, this.ctx.currentTime, 0.05)
    this.ambience([])
  }
  ambience(ordered: Bed[]) {
    const desired = ordered.slice(0, maxBeds)
    for (const [id, layer] of this.beds) {
      if (!desired.some((b) => b.id === id && b.kind === layer.kind)) {
        this.beds.delete(id)
        this.fadeBed(layer)
      }
    }
    const now = this.ctx.currentTime
    for (const bed of desired) {
      const layer = this.beds.get(bed.id) ?? this.newBed(bed)
      layer.route.place(bed, now, 1 / Math.sqrt(Math.max(1, desired.length)))
      if (layer.energy === bed.energy) continue
      layer.energy = bed.energy
      const p = loopProfiles[bed.kind],
        e = clamp(bed.energy)
      layer.level.gain.setTargetAtTime(p.level * (0.22 + 0.78 * e), now, 0.085)
      layer.low.frequency.setTargetAtTime(p.low * (0.8 + e * 0.36), now, 0.1)
      layer.high.frequency.setTargetAtTime(p.high * (0.71 + e * 0.48), now, 0.1)
      layer.wobble.frequency.setTargetAtTime(p.flutter * (0.58 + e * 0.63), now, 0.1)
    }
  }
  private newBed(bed: Bed): Ambience {
    const { ctx } = this,
      now = ctx.currentTime,
      p = loopProfiles[bed.kind]
    const route = new Route(ctx, this.bedsBus, this.send, 0)
    route.place(bed, now, 1, true)
    const source = ctx.createBufferSource(),
      low = ctx.createBiquadFilter(),
      high = ctx.createBiquadFilter()
    low.type = 'highpass'
    low.Q.value = 0.6
    low.frequency.value = p.low
    high.type = 'lowpass'
    high.Q.value = p.q
    high.frequency.value = p.high
    const level = ctx.createGain(),
      gate = ctx.createGain(),
      flutter = ctx.createGain()
    const wobble = ctx.createOscillator(),
      modulation = ctx.createGain()
    wobble.frequency.value = p.flutter
    modulation.gain.value = p.depth
    wobble.connect(modulation).connect(flutter.gain)
    flutter.gain.value = 0.8
    level.gain.value = p.level * 0.57
    gate.gain.value = 0
    gate.gain.setTargetAtTime(1, now, 0.094)
    source.buffer = this.noise
    source.loop = true
    source.connect(low).connect(high).connect(flutter).connect(level).connect(gate).connect(route.input)
    source.start(now, this.rng() * this.noise.duration)
    wobble.start(now)
    source.onended = () => {
      for (const node of [source, low, high, flutter, level, gate, wobble, modulation]) node.disconnect()
      route.disconnect()
    }
    const layer = { kind: bed.kind, route, gate, source, wobble, low, high, level, modulation, energy: -1 }
    this.beds.set(bed.id, layer)
    return layer
  }
  private fadeBed(layer: Ambience) {
    const now = this.ctx.currentTime
    layer.gate.gain.cancelScheduledValues(now)
    layer.gate.gain.setTargetAtTime(0, now, 0.021)
    layer.source.stop(now + 0.13)
    layer.wobble.stop(now + 0.13)
  }
}
