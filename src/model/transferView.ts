import type { Transfer, Vessel } from './engine'

export type TransferMotion = {
  sample: Vessel
  target: Vessel
  to: number
  mode: Transfer
  color: string
  amount: number
  serial: number
  duration: number
  started: number
  stagedTilt?: number
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const between = (t: number, lo: number, hi: number) => clamp01((t - lo) / (hi - lo))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (x: number) => x * x * (3 - 2 * x)

export function transferDuration(mode: Transfer, amount: number, dry: boolean) {
  if (mode === '滴加') return amount <= 0.05 ? 550 : 760 + Math.min(600, 190 * Math.sqrt(amount))
  if (mode === '移取') return 720 + Math.min(480, 105 * Math.sqrt(amount))
  if (mode === '过滤' || mode === '蒸馏') return 1400 + Math.min(680, 85 * Math.sqrt(amount))
  return dry ? 1190 : 1050 + Math.min(900, 105 * Math.sqrt(amount))
}

export function transferPhases(mode: Transfer) {
  const continuous = mode === '倾倒' || mode === '过滤'
  const begin = continuous ? 0.27 : 0.17
  const finish = continuous ? 0.73 : 0.79
  const runoff = mode === '过滤' || mode === '蒸馏'
  return { begin, finish, receive: begin + (runoff ? 0.11 : 0) }
}

export const transferContact = (mode: Transfer, dry: boolean) =>
  mode === '过滤' || mode === '蒸馏' ? 0.44 : mode === '滴加' ? 0.43 : dry ? 0.42 : 0.35

export function transferFrame(mode: Transfer, fraction: number) {
  const t = clamp01(fraction)
  const mounted = mode === '倾倒' || mode === '过滤' || mode === '滴加' || mode === '移取'
  const { begin, finish, receive } = transferPhases(mode)
  const inlet = smooth(between(t, begin, finish))
  const outlet = receive > begin ? smooth(between(t, receive, finish + 0.12)) : inlet
  return {
    time: t,
    approach: mounted ? smooth(between(t, 0, begin)) * (1 - smooth(between(t, finish + 0.035, 1))) : 0,
    inlet,
    outlet,
    flow: smooth(between(t, begin, begin + 0.11)) * (1 - smooth(between(t, finish - 0.08, finish))),
    runoff:
      smooth(between(t, begin + 0.11, begin + 0.23)) * (1 - smooth(between(t, finish + 0.05, finish + 0.12))),
  }
}
export type TransferFrame = ReturnType<typeof transferFrame>

export function colorBetween(a: string, b: string, t: number) {
  const hex = (c: string) =>
    /^#[0-9a-f]{3}$/i.test(c) ? '#' + [...c.slice(1)].map((n) => n + n).join('') : c
  const x = hex(a),
    y = hex(b)
  if (![x, y].every((c) => /^#[0-9a-f]{6}$/i.test(c))) return t < 0.5 ? a : b
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(lerp(parseInt(x.slice(i, i + 2), 16), parseInt(y.slice(i, i + 2), 16), t))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
