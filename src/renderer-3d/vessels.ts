import { LatheGeometry, Vector2 } from 'three'
import { devices } from '../core-sim'

type RY = readonly [radius: number, height: number]
export type Profile = { outer: RY[]; inner: RY[]; x: number; ceramic?: boolean; amber?: boolean }
const profiles: Record<string, Profile> = {}

// Points are measured in bench units, from the base upwards. Connect both walls
// at the lip and close each with a flat/rounded base, not an open one-sided shell.
function glass(
  key: string,
  points: RY[],
  options: { x?: number; wall?: number; ceramic?: boolean; amber?: boolean } = {},
) {
  const wall = options.wall ?? 2.7
  const [r, bottom] = points[0]
  const outer = [[0, bottom], ...points] as RY[]
  const inner: RY[] = [
    [0, bottom + wall + 1],
    [Math.max(0.25, r - wall), bottom + wall + 1],
  ]
  for (const [radius, y] of points.slice(1))
    if (y > bottom + wall + 1) inner.push([Math.max(0.3, radius - wall), y])
  profiles[key] = { ...options, outer, inner, x: options.x ?? 0 }
}
function tube(key: string, r: number, y: number, x = 0) {
  glass(
    key,
    [
      [2, 6],
      [r * 0.54, 8],
      [r * 0.83, 13],
      [r * 0.98, 21],
      [r, 28],
      [r, y - 4],
      [r + 2, y - 2],
      [r + 2, y],
    ],
    { x, wall: r < 15 ? 1.5 : 2.5 },
  )
}
function round(key: string, r: number, neck: number, x = 0, flat = false) {
  const h = devices[key].height
  const shoulder = (h - 16) * 0.56
  glass(
    key,
    [
      [flat ? r * 0.55 : r * 0.12, 8],
      [r * 0.47, 14],
      [r * 0.73, 24],
      [r * 0.94, 45],
      [r, shoulder * 0.54],
      [r * 0.96, shoulder * 0.75],
      [r * 0.78, shoulder],
      [neck * 1.36, shoulder + 16],
      [neck, shoulder + 25],
      [neck, h - 21],
      [neck + 3, h - 17],
      [neck + 3, h - 14],
    ],
    { x },
  )
}
function bottle(key: string, neck: number, lip = 40) {
  const { width, height: h } = devices[key],
    r = width / 2 - 7
  glass(
    key,
    [
      [r - 5, 7],
      [r - 1, 10],
      [r, 16],
      [r, h - lip - 47],
      [r - 2, h - lip - 38],
      [r * 0.82 + neck * 0.18, h - lip - 30],
      [neck + 3, h - lip - 21],
      [neck, h - lip - 17],
      [neck, h - lip - 4],
      [neck + 3, h - lip - 3],
      [neck + 3, h - lip],
    ],
    { amber: key === 'amber' },
  )
}
function conical(key: string, x = 0) {
  glass(
    key,
    [
      [70, 8],
      [79, 12],
      [83, 20],
      [80, 29],
      [30, 141],
      [27, 153],
      [27, 246],
      [31, 249],
      [31, 253],
    ],
    { x },
  )
}
function dish(key: string, bottom: number, top: number, h: number, ceramic = true) {
  glass(
    key,
    [
      [bottom, 6],
      [bottom + (top - bottom) * 0.3, 10],
      [bottom + (top - bottom) * 0.78, h * 0.55],
      [top - 1.8, h - 3],
      [top, h],
    ],
    { ceramic, wall: ceramic ? 4 : 2.1 },
  )
}

glass('beaker', [
  [78, 10],
  [82, 14],
  [84, 22],
  [84, 190],
  [85.5, 193],
  [85, 196],
])
tube('tube', 20, 206)
tube('sideTube', 20, 206, -36)
conical('flask')
conical('suction', -17.5)
round('round', 77, 24)
round('flat', 77, 24, 0, true)
round('distill', 77, 24, -24.5)
round('twoNeck', 74, 23, -6)
round('vol', 67, 14, 0, true)
glass('cylinder', [
  [20, 23],
  [23, 27],
  [23, 256],
  [25, 260],
  [25, 264],
])
bottle('jar', 51, 14)
bottle('wide', 42)
bottle('bottle', 23)
bottle('amber', 23)
bottle('gasWash', 40, 44)
bottle('dripBottle', 23)
glass(
  'water',
  [
    [123, 8],
    [132, 13],
    [136, 22],
    [136, 103],
    [137, 106],
    [137, 108],
  ],
  { wall: 4 },
)
dish('evap', 42, 83, 64)
dish('crucible', 23, 54, 85)
dish('mortar', 45, 84, 68)
dish('glass', 53, 69, 24, false)
glass('sep', [
  [5, 94],
  [13, 100],
  [26, 119],
  [41, 144],
  [51, 168],
  [49, 185],
  [37, 199],
  [17, 211],
  [17, 226],
  [20, 228],
  [20, 231],
])
glass(
  'funnel',
  [
    [6, 101],
    [8, 105],
    [58, 166],
    [62, 172],
    [62, 176],
  ],
  { wall: 2 },
)
glass(
  'long',
  [
    [5, 128],
    [8, 131],
    [40, 194],
    [42, 200],
    [42, 203],
  ],
  { wall: 1.7 },
)
glass(
  'dropper',
  [
    [2.7, 5],
    [3, 11],
    [7, 37],
    [7, 138],
    [8, 143],
  ],
  { wall: 1.1 },
)
glass(
  'pipette',
  [
    [2.5, 6],
    [3.6, 17],
    [6, 53],
    [6, 86],
    [14, 108],
    [14, 164],
    [6, 185],
    [6, 261],
    [7, 268],
  ],
  { wall: 1.2 },
)
for (const k of ['buret', 'rubberBuret'])
  glass(
    k,
    [
      [2.6, 5],
      [4, 20],
      [10, 51],
      [12, 66],
      [12, 313],
      [13, 320],
    ],
    { wall: 1.5 },
  )
glass(
  'syringe',
  [
    [5, 6],
    [5, 32],
    [15, 36],
    [16, 41],
    [16, 159],
    [23, 164],
    [23, 170],
  ],
  { wall: 1.7 },
)

export const vesselProfile = (key: string) => profiles[key]
export const lathe = (points: RY[], segments = 48) =>
  new LatheGeometry(
    points.map(([r, y]) => new Vector2(r, y)),
    segments,
  )
export function wallGeometry(profile: Profile) {
  return lathe([...profile.outer, ...[...profile.inner].reverse()], 48)
}
export function innerRadius(profile: Profile, height: number) {
  const next = profile.inner.findIndex((p, i) => i > 0 && p[1] >= height)
  if (next < 0) return profile.inner.at(-1)![0]
  const [r, bottom] = profile.inner[next - 1],
    [s, top] = profile.inner[next]
  return top === bottom ? s : r + (s - r) * Math.max(0, (height - bottom) / (top - bottom))
}
export function outerRadius(profile: Profile, height: number) {
  const next = profile.outer.findIndex((p, i) => i > 0 && p[1] >= height)
  if (next < 0) return profile.outer.at(-1)![0]
  const [r, bottom] = profile.outer[next - 1],
    [s, top] = profile.outer[next]
  return top === bottom ? s : r + (s - r) * Math.max(0, (height - bottom) / (top - bottom))
}
