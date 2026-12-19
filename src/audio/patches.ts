// Original procedural Foley, no recorded samples. Amplitudes are pre-mix, times are seconds.
export type Note = {
  at: number
  length: number
  level: number
  attack: number
  hold?: number
  hz: number
  end?: number
  wave?: OscillatorType
  filter?: BiquadFilterType
  q?: number
}
export type PatchOptions = {
  intensity?: number
  duration?: number
  contact?: number
  size?: number
  count?: number
  debris?: boolean
}
export type Patch = { bus: 'object' | 'liquid' | 'reaction' | 'feedback'; notes: Note[] }
export const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n))
export function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export const loopProfiles = {
  'gas-air': { low: 570, high: 3200, q: 0.75, level: 0.084, flutter: 16, depth: 0.12 },
  'gas-water': { low: 320, high: 940, q: 1.85, level: 0.13, flutter: 13, depth: 0.52 },
  'lamp-bed': { low: 240, high: 1230, q: 0.65, level: 0.04, flutter: 9, depth: 0.19 },
  'burner-bed': { low: 390, high: 1620, q: 0.77, level: 0.17, flutter: 18, depth: 0.2 },
  'jet-bed': { low: 470, high: 2580, q: 0.87, level: 0.22, flutter: 22, depth: 0.22 },
  'simmer-bed': { low: 340, high: 1810, q: 1.1, level: 0.1, flutter: 17, depth: 0.38 },
  'fume-hood-bed': { low: 110, high: 680, q: 0.72, level: 0.055, flutter: 3.5, depth: 0.06 },
} as const
export type LoopKind = keyof typeof loopProfiles

export type Sound =
  | 'glass-light'
  | 'glass-deep'
  | 'glass-shatter'
  | 'metal'
  | 'ceramic'
  | 'wood'
  | 'rubber'
  | 'paper'
  | 'cap-open'
  | 'cap-close'
  | 'couple'
  | 'detach'
  | 'valve-open'
  | 'valve-close'
  | 'drop'
  | 'dry-drop'
  | 'pour'
  | 'suction'
  | 'filter'
  | 'distill'
  | 'dissolve'
  | 'grains'
  | 'solid'
  | 'scoop'
  | 'stir'
  | 'rinse'
  | 'gas-pulse'
  | 'breath'
  | 'steam'
  | 'cool'
  | 'match'
  | 'ignite'
  | 'jet-start'
  | 'snuff'
  | 'heater'
  | 'electric'
  | 'light'
  | 'effervescence'
  | 'rapid-bubbles'
  | 'surface-fizz'
  | 'spark-crackle'
  | 'h2-pop'
  | 'splash'
  | 'flash'
  | 'pressure'
  | 'flame-reaction'
  | 'condensation'
  | 'settling'
  | 'cloud'
  | 'crystal'
  | 'readout'
  | 'weigh'
  | 'compliance-warn'
  | 'finish'
  | 'enable'
  | 'undo'
  | 'redo'

export function patch(kind: Sound, options: PatchOptions = {}, seed = 1): Patch {
  const notes: Note[] = [],
    rng = random(seed)
  const pick = (a: number, b: number) => a + (b - a) * rng()
  const strength = 0.5 + 0.65 * clamp(options.intensity ?? 0.6)
  const size = clamp(options.size ?? 0.5)
  const d = clamp(options.duration ?? 0.72, 0.09, 2.5)
  const detune = (1.15 - size * 0.31) * pick(0.975, 1.025)
  let bus: Patch['bus'] = 'object'
  const tone = (
    at: number,
    length: number,
    level: number,
    hz: number,
    end = hz,
    attack = 0.003,
    wave: OscillatorType = 'sine',
  ) => {
    notes.push({ at, length, level: level * strength, attack, hz: hz * detune, end: end * detune, wave })
  }
  const air = (
    at: number,
    length: number,
    level: number,
    hz: number,
    end = hz,
    q = 0.85,
    attack = 0.012,
    hold = 0,
    filter: BiquadFilterType = 'bandpass',
  ) => {
    notes.push({
      at,
      length,
      level: level * strength,
      attack,
      hold,
      hz: hz * detune,
      end: end * detune,
      q,
      filter,
    })
  }
  const modes = (at: number, ratio: number, level: number, tail: number, partials: number[]) =>
    partials.forEach((hz, i) => tone(at + i * 0.0006, tail * 0.7 ** i, level * 0.53 ** i, hz * ratio))
  const plop = (at: number, hz: number, level: number, tail: number, lift = 1.45) => {
    tone(at, tail, level, hz, hz * lift, 0.004)
    tone(at + 0.002, tail * 0.53, level * 0.27, hz * 2.2, hz * 2.4)
    air(at, tail * 0.8, level * 0.95, hz * 4.8, hz * 2.6, 1, 0.003)
  }
  const bubbles = (length: number, count: number, level: number, hz: number) => {
    for (let i = 0; i < count; i++) {
      const p = i / count
      const at = (p + pick(0, 0.6) / count) * length
      plop(at, hz * pick(0.67, 1.48), level * pick(0.52, 1) * (1 - p * 0.67), pick(0.028, 0.089))
    }
  }
  switch (kind) {
    case 'glass-light':
    case 'glass-deep': {
      const deep = kind === 'glass-deep'
      air(0, 0.029, 0.13, deep ? 1700 : 3600, 1100, 0.7, 0.001)
      tone(0, 0.063, 0.074, deep ? 315 : 470, 175)
      modes(0.002, deep ? 0.69 : 1, deep ? 0.114 : 0.096, deep ? 0.39 : 0.34, [1580, 2356, 3720, 5280])
      modes(0.05, deep ? 0.68 : 0.98, 0.028, 0.17, [1580, 2680])
      break
    }
    case 'glass-shatter': {
      bus = 'reaction'
      // Sharp brittle initial crack transient + snap body.
      air(0, 0.048, 0.44, 3800, 1450, 0.62, 0.001)
      air(0.006, 0.095, 0.34, 2650, 920, 0.72, 0.001)
      tone(0, 0.055, 0.16, 680, 185, 0.001, 'triangle')
      // Cascading randomized glass shard tinkles (bounded under 6200 Hz raw & 3.1s total).
      const shards = clamp(Math.round(options.count ?? 12), 8, 16)
      const span = Math.min(1.55, Math.max(0.45, d * 0.95))
      for (let i = 0; i < shards; i++) {
        const p = i / shards
        const at = 0.018 + p * p * span * 0.75 + pick(0, span * 0.22)
        const base = pick(1850, 3900)
        const amp = pick(0.032, 0.085) * (1 - p * 0.48)
        const tail = pick(0.09, 0.28)
        tone(at, tail, amp, base, base * pick(0.985, 1.015), 0.001)
        tone(at + 0.0008, tail * 0.65, amp * 0.56, Math.min(6100, base * 1.49), Math.min(6100, base * 1.49), 0.001)
        if (i % 2 === 0) air(at, pick(0.014, 0.032), amp * 1.45, pick(3200, 5600), 1750, 1.8, 0.001)
      }
      break
    }
    case 'metal':
      air(0, 0.067, 0.19, 2750, 740, 0.7, 0.001)
      modes(0.002, 1, 0.12, 0.23, [620, 1058, 2193, 3346])
      modes(0.036, 1.09, 0.065, 0.13, [620, 1058, 3310])
      break
    case 'ceramic':
      air(0, 0.041, 0.18, 1450, 1100, 1.2, 0.001)
      modes(0, 1, 0.13, 0.17, [405, 940, 1667, 2970])
      break
    case 'wood':
      air(0, 0.042, 0.2, 960, 520, 1.25, 0.001)
      modes(0, 1, 0.116, 0.08, [310, 558, 870])
      air(0.036, 0.049, 0.088, 1350, 560, 1.4, 0.002)
      break
    case 'rubber':
      air(0, 0.1, 0.13, 1150, 625, 1.3)
      tone(0.013, 0.071, 0.13, 195, 122, 0.005, 'triangle')
      break
    case 'paper':
      for (let i = 0; i < 5; i++)
        air(i * 0.025, pick(0.06, 0.11), pick(0.07, 0.15), pick(2200, 4200), 1500, 0.66)
      break
    case 'cap-open':
      air(0, 0.06, 0.11, 1950, 1150, 1.5)
      air(0.047, 0.049, 0.16, 2370, 750, 0.84, 0.001)
      tone(0.05, 0.08, 0.1, 240, 130)
      modes(0.05, 1, 0.033, 0.17, [1640, 2810, 4050])
      break
    case 'cap-close':
      air(0, 0.046, 0.1, 1280, 840)
      tone(0.037, 0.064, 0.15, 220, 105)
      air(0.035, 0.048, 0.14, 2050, 940, 0.8, 0.001)
      break
    case 'couple':
    case 'detach':
      air(0, 0.11, 0.18, kind === 'couple' ? 1400 : 590, kind === 'couple' ? 760 : 1750, 2.9)
      tone(kind === 'couple' ? 0.065 : 0.012, 0.084, 0.1, 210, 116)
      break
    case 'valve-open':
    case 'valve-close': {
      const opening = kind === 'valve-open'
      for (let i = 0; i < 3; i++)
        air(i * (opening ? 0.024 : 0.019), 0.031, 0.14, 1270 + i * 465, 860, 1.4, 0.001)
      modes(opening ? 0.004 : 0.037, opening ? 1.32 : 0.84, 0.079, 0.097, [490, 1272, 2151])
      break
    }
    case 'drop':
    case 'dry-drop': {
      bus = 'liquid'
      const count = clamp(Math.round(options.count ?? 1), 1, 7)
      for (let i = 0; i < count; i++) {
        const at = i * (d / count)
        if (kind === 'drop') plop(at, pick(495, 645), 0.197, 0.095, 1.55)
        else {
          plop(at, pick(320, 450), 0.132, 0.077, 1.17)
          modes(at + 0.004, 1, 0.034, 0.15, [1800, 2990])
        }
      }
      break
    }
    case 'pour':
      bus = 'liquid'
      air(0, d + 0.09, 0.3, 805, 1120, 1.1, 0.066, 0.74)
      air(0.03, d + 0.095, 0.23, 4800, 2250, 0.7, 0.048, 0.68)
      air(0.045, d + 0.045, 0.18, 300, 490, 1.15, 0.064, 0.51)
      bubbles(d * 0.99, Math.ceil(5 + d * 7), 0.094, 420)
      plop(d, 560, 0.05, 0.09)
      break
    case 'suction':
      bus = 'liquid'
      air(0, d + 0.1, 0.26, 370, 1370, 2.1, 0.04, 0.44)
      air(0.025, d, 0.21, 760, 2870, 0.85, 0.035, 0.33)
      plop(d * 0.72, 465, 0.126, 0.118, 0.57)
      tone(d * 0.89, 0.071, 0.058, 278, 180)
      break
    case 'filter':
    case 'distill': {
      bus = 'liquid'
      const distill = kind === 'distill'
      air(0, d + 0.13, distill ? 0.18 : 0.22, distill ? 2350 : 1040, distill ? 3950 : 1940, 0.85, 0.07, 0.67)
      if (!distill) air(0.035, d, 0.16, 650, 960, 1.1, 0.056, 0.61)
      const count = distill ? 3 : 5
      for (let i = 0; i < count; i++) {
        const at = (options.contact ?? d * 0.23) + (d * (0.65 * i)) / count + pick(0, 0.019)
        plop(at, pick(distill ? 675 : 410, distill ? 820 : 600), distill ? 0.156 : 0.078, 0.09)
        if (distill) modes(at, 1, 0.027, 0.21, [1770, 2980])
      }
      break
    }
    case 'dissolve':
      bus = 'liquid'
      air(0, Math.min(d + 0.18, 1.4), 0.14, 420, 760, 1.15, 0.06, 0.45)
      air(0.04, Math.min(d + 0.1, 1.2), 0.085, 1950, 1250, 0.9, 0.05, 0.35)
      bubbles(Math.min(d * 0.8, 0.95), 4, 0.045, 720)
      break
    case 'grains':
    case 'scoop': {
      const scoop = kind === 'scoop'
      air(0, scoop ? 0.29 : d + 0.065, scoop ? 0.23 : 0.17, scoop ? 1380 : 2300, 3400, 1.25, 0.035, 0.34)
      for (let i = 0; i < (scoop ? 6 : 15); i++) {
        const at = pick(0, scoop ? 0.24 : d)
        air(at, pick(0.018, 0.054), pick(0.095, 0.23), pick(1780, 4920), 1180, 1.9, 0.001)
      }
      if (scoop) modes(0.015, 1, 0.052, 0.16, [887, 1663, 3153])
      break
    }
    case 'solid':
      for (let i = 0; i < 3; i++) {
        const at = [0, 0.083, 0.141][i]
        air(at, 0.035, 0.18 * 0.63 ** i, 1870, 850, 0.9, 0.001)
        modes(at, 1 + 0.14 * i, 0.13 * 0.54 ** i, 0.14, [388, 1080, 1970, 2940])
      }
      break
    case 'stir':
      bus = 'liquid'
      for (let i = 0; i < 4; i++) {
        const at = i * 0.157
        air(at, 0.24, 0.22 - i * 0.025, 1100 + i * 130, 560, 1.18, 0.043)
        if (i !== 2)
          modes(at + pick(0.075, 0.11), pick(0.92, 1.06), 0.076 - i * 0.011, 0.18, [1490, 2380, 3370])
      }
      break
    case 'rinse':
      bus = 'liquid'
      air(0, 0.72, 0.38, 1380, 3020, 0.72, 0.076, 0.54)
      air(0.06, 0.53, 0.2, 880, 430, 1.12, 0.034, 0.34)
      air(0.32, 0.37, 0.18, 4890, 2670, 1.05, 0.035, 0.25)
      bubbles(0.63, 8, 0.105, 470)
      plop(0.68, 530, 0.116, 0.11, 0.89)
      break
    case 'gas-pulse':
    case 'breath':
    case 'steam':
    case 'cool':
      bus = 'liquid'
      if (kind === 'gas-pulse') {
        air(0, 0.55, 0.24, 2830, 1700, 0.65, 0.04, 0.4)
        if (size > 0.1) bubbles(0.46, 6, 0.1, 413)
      } else if (kind === 'breath') {
        air(0, 0.55, 0.36, 840, 410, 0.7, 0.087, 0.42)
        air(0.04, 0.42, 0.14, 2150, 1210, 1.25, 0.05, 0.27)
      } else if (kind === 'steam') {
        air(0, 0.79, 0.33, 3850, 2220, 0.7, 0.09, 0.48)
        bubbles(0.61, 9, 0.075, 640)
      } else {
        air(0, 0.57, 0.27, 530, 1110, 1.2, 0.042, 0.15)
        plop(0.063, 280, 0.147, 0.159)
        bubbles(0.45, 5, 0.067, 390)
      }
      break
    case 'match':
      bus = 'reaction'
      air(0, 0.105, 0.38, 2640, 4450, 0.75, 0.015, 0.3)
      air(0.057, 0.094, 0.23, 1580, 650, 0.8, 0.003)
      air(0.105, 0.32, 0.13, 2860, 1830, 1.1, 0.024)
      break
    case 'ignite':
    case 'jet-start':
    case 'flame-reaction': {
      bus = 'reaction'
      const jet = kind === 'jet-start',
        reaction = kind === 'flame-reaction'
      air(
        0,
        jet ? 0.58 : reaction ? 0.65 : 0.36,
        jet ? 0.37 : 0.34,
        jet ? 395 : 260,
        670,
        0.82,
        0.032,
        jet ? 0.48 : 0.16,
      )
      air(0.02, jet ? 0.51 : 0.34, 0.27, jet ? 2580 : 1710, 1100, 0.78, 0.025, 0.24)
      if (reaction)
        for (let i = 0; i < 6; i++)
          air(pick(0.15, 0.52), 0.043, pick(0.14, 0.23), pick(2400, 4370), 1430, 1.3, 0.001)
      break
    }
    case 'snuff':
      bus = 'reaction'
      air(0, 0.28, 0.29, 1650, 370, 0.85, 0.013)
      tone(0.014, 0.105, 0.065, 216, 76)
      break
    case 'heater':
      air(0, 0.055, 0.15, 1780, 880, 1.2, 0.002)
      modes(0, 1, 0.095, 0.11, [275, 620, 1120])
      break
    case 'electric':
      bus = 'feedback'
      air(0, 0.071, 0.17, 2340, 1250, 0.9, 0.003)
      tone(0.019, 0.23, 0.095, 124, 108, 0.016, 'triangle')
      tone(0.036, 0.14, 0.033, 620, 310, 0.009, 'triangle')
      break
    case 'light':
      bus = 'feedback'
      air(0, 0.11, 0.09, 1950, 3500, 1.65, 0.014)
      tone(0.026, 0.26, 0.066, 694, 910, 0.028)
      tone(0.072, 0.23, 0.042, 1391, 1435, 0.037)
      break
    case 'effervescence':
    case 'rapid-bubbles':
    case 'surface-fizz': {
      bus = 'reaction'
      const rapid = kind === 'rapid-bubbles',
        surface = kind === 'surface-fizz'
      air(0.004, rapid ? 1.42 : 0.96, rapid ? 0.29 : 0.15, surface ? 3780 : 2370, 3300, 0.76, 0.052, 0.44)
      if (rapid) air(0, 1.06, 0.21, 475, 710, 1.2, 0.019, 0.28)
      bubbles(
        rapid ? 1.12 : surface ? 0.46 : 0.92,
        rapid ? 17 : surface ? 12 : 10,
        rapid ? 0.148 : 0.106,
        surface ? 820 : rapid ? 415 : 545,
      )
      break
    }
    case 'spark-crackle': {
      bus = 'reaction'
      const span = Math.min(1.9, Math.max(0.28, d))
      air(0, Math.min(span + 0.14, 2.1), 0.16, 2900, 2100, 0.8, 0.025, 0.45)
      const sparks = clamp(Math.round(options.count ?? 14), 8, 20)
      for (let i = 0; i < sparks; i++) {
        const at = pick(0, span * 0.96)
        const len = pick(0.01, 0.03)
        air(at, len, pick(0.14, 0.34), pick(2600, 5600), pick(1200, 2400), pick(1.4, 3.0), 0.001)
        if (i % 3 === 0) {
          const pingHz = pick(1900, 4600)
          tone(at, pick(0.025, 0.055), pick(0.04, 0.085), pingHz, pingHz * 0.92, 0.001)
        }
      }
      break
    }
    case 'h2-pop':
      bus = 'reaction'
      // Crisp narrow-band hydrogen squeaky "pop" / bark for splint test.
      air(0, 0.034, 0.42, 1650, 520, 1.4, 0.001)
      tone(0.001, 0.095, 0.34, pick(720, 880), pick(210, 260), 0.002, 'sine')
      tone(0.002, 0.068, 0.14, pick(1380, 1620), pick(420, 540), 0.002, 'triangle')
      air(0.004, 0.14, 0.24, 980, 480, 2.8, 0.003)
      air(0.035, 0.12, 0.11, 2400, 1300, 0.9, 0.01)
      break
    case 'splash':
      bus = 'reaction'
      air(0, 0.26, 0.4, 1200, 850, 0.8, 0.004)
      plop(0.006, 320, 0.19, 0.14, 1.67)
      bubbles(0.48, 9, 0.12, 560)
      break
    case 'flash':
      bus = 'reaction'
      // Sharp transient punch + pressure blast + sub-bass thump + optional debris tail.
      air(0, 0.065, 0.51, 3200, 950, 0.65, 0.001)
      air(0.003, 0.28, 0.46, 620, 190, 0.85, 0.002)
      tone(0.002, 0.34, 0.42, 118, 38, 0.002, 'sine')
      tone(0.002, 0.18, 0.22, 245, 74, 0.002, 'triangle')
      air(0.09, 0.48, 0.17, 1100, 340, 0.85, 0.025)
      if (options.debris) {
        for (let i = 0; i < 8; i++) {
          const at = 0.08 + (i / 8) * 0.68 + pick(0, 0.09)
          const base = pick(1650, 4100)
          air(at, pick(0.016, 0.042), pick(0.07, 0.16), base, 980, 1.7, 0.001)
          if (i % 2 === 0) tone(at, pick(0.05, 0.14), pick(0.03, 0.065), base, base * 0.96, 0.001)
        }
      }
      break
    case 'pressure':
      bus = 'reaction'
      air(0, 0.16, 0.42, 872, 315, 0.78, 0.002)
      tone(0.005, 0.14, 0.17, 174, 78, 0.005)
      air(0.013, 0.69, 0.46, 4120, 1320, 0.91, 0.024, 0.28)
      break
    case 'condensation':
      bus = 'reaction'
      for (let i = 0; i < 4; i++) {
        const at = 0.027 + i * 0.104 + pick(0.014, 0.053)
        plop(at, pick(766, 1080), 0.046, 0.062)
        modes(at, pick(0.88, 1.04), 0.022, 0.15, [1900, 3170])
      }
      break
    case 'settling':
    case 'cloud':
    case 'crystal':
      // Intentional stylized observation markers, not literal sounds of precipitation/clouds.
      bus = 'reaction'
      if (kind === 'cloud') air(0.016, 0.6, 0.19, 580, 1220, 1.2, 0.108, 0.38)
      else
        for (let i = 0; i < 5; i++) {
          const at = i * 0.061 + pick(0, 0.025),
            crystal = kind === 'crystal'
          modes(
            at,
            crystal ? pick(0.9, 1.13) : 1.1 - i * 0.11,
            crystal ? 0.054 : 0.036,
            0.19,
            crystal ? [1710, 2360, 3970] : [740, 1310, 2470],
          )
          if (!crystal) air(at, 0.078, 0.085, 1660, 1170, 1.45, 0.009)
        }
      break
    case 'weigh':
    case 'readout':
      bus = 'feedback'
      if (kind === 'weigh') {
        modes(0, 1, 0.104, 0.1, [270, 810, 1380])
        air(0, 0.086, 0.12, 2150, 1050, 1.4, 0.004)
      }
      tone(kind === 'weigh' ? 0.09 : 0, 0.12, 0.083, kind === 'weigh' ? 740 : 1100, 860, 0.009)
      break
    case 'compliance-warn': {
      bus = 'feedback'
      // Calm descending two-tone caution chime (D5 -> A4), not celebratory and not explosive.
      const tones: [number, number, number, number][] = [
        [0, 0.24, 0.105, 587.33],
        [0.145, 0.34, 0.092, 440],
      ]
      for (const [at, length, level, hz] of tones) {
        tone(at, length, level, hz, hz, 0.014, 'sine')
        tone(at + 0.004, length * 0.65, level * 0.18, hz * 2, hz * 2, 0.01, 'sine')
      }
      break
    }
    case 'finish':
    case 'enable':
    case 'undo':
    case 'redo': {
      bus = 'feedback'
      const pitches =
        kind === 'finish'
          ? [392, 523.25, 659.25, 783.99]
          : kind === 'undo'
            ? [697, 520]
            : kind === 'redo'
              ? [520, 697]
              : [660, 880]
      pitches.forEach((hz, i) => {
        const at = i * (kind === 'finish' ? 0.092 : 0.067)
        tone(at, kind === 'finish' ? 0.41 : 0.19, 0.105 - i * 0.009, hz, hz, 0.009)
        tone(at + 0.002, 0.137, 0.023, hz * 2.003, hz * 2, 0.004)
      })
    }
  }
  return { bus, notes }
}
