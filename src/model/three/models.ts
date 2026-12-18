import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { devices } from '../apparatus'
import { lathe, vesselProfile, wallGeometry } from './vessels'

export type Part =
  | 'glass'
  | 'amber'
  | 'ceramic'
  | 'steel'
  | 'iron'
  | 'rubber'
  | 'wood'
  | 'blue'
  | 'red'
  | 'paper'
  | 'lcd'
  | 'water'
  | 'hose'
export type ToolGeometry = Map<Part, T.BufferGeometry>

type P = [number, number, number?]
const circle = (r: number, x: number, y: number, dz = 0): P[] =>
  Array.from({ length: 25 }, (_, i) => [
    x + Math.cos((i * Math.PI) / 12) * r,
    y,
    dz + Math.sin((i * Math.PI) / 12) * r,
  ])
export function buildModel(key: string): ToolGeometry {
  const { width: w, height: h } = devices[key]
  const map = new Map<Part, T.BufferGeometry[]>()
  const add = (part: Part, g: T.BufferGeometry) => {
    const list = map.get(part) || []
    list.push(g)
    map.set(part, list)
  }
  const pos = ([x, y, z = 0]: P) => new T.Vector3(x - w / 2, h - y, z)
  const at = (g: T.BufferGeometry, p: P) => {
    const { x, y, z } = pos(p)
    return g.translate(x, y, z)
  }
  const box = (part: Part, x: number, y: number, sx: number, sy: number, sz: number, z = 0) =>
    add(part, at(new T.BoxGeometry(sx, sy, sz), [x, y, z]))
  const cyl = (part: Part, x: number, y: number, r: number, height: number, z = 0, b = r) =>
    add(part, at(new T.CylinderGeometry(r, b, height, 24), [x, y, z]))
  const ball = (part: Part, x: number, y: number, rx: number, ry: number, rz: number, z = 0) =>
    add(part, at(new T.SphereGeometry(1, 20, 12).scale(rx, ry, rz), [x, y, z]))
  const bar = (part: Part, from: P, to: P, r: number, rb = r) => {
    const a = pos(from),
      b = pos(to),
      axis = b.clone().sub(a)
    const rot = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.clone().normalize())
    const matrix = new T.Matrix4().compose(a.clone().lerp(b, 0.5), rot, new T.Vector3(1, 1, 1))
    add(part, new T.CylinderGeometry(rb, r, axis.length(), 12).applyMatrix4(matrix))
  }
  const pipe = (part: Part, points: P[], r: number, closed = false) => {
    // Closed sections are rings; open tubes get true internal faces and end rims.
    const vertices = points.map(pos)
    if (closed && vertices[0].distanceToSquared(vertices.at(-1)!) < 1e-10) vertices.pop()
    const curve = new T.CatmullRomCurve3(vertices, closed, 'centripetal')
    const length = Math.min(42, Math.max(12, points.length * 5))
    if (!closed && part === 'glass') {
      const { normals, binormals } = curve.computeFrenetFrames(length, false)
      const points: number[] = [],
        indices: number[] = [],
        sides = 10,
        stride = sides + 1
      for (const radius of [r, r * 0.7])
        for (let i = 0; i <= length; i++) {
          const c = curve.getPointAt(i / length),
            n = normals[i],
            b = binormals[i]
          for (let j = 0; j <= sides; j++) {
            const a = (j * 2 * Math.PI) / sides,
              u = radius * Math.cos(a),
              v = radius * Math.sin(a)
            points.push(c.x + n.x * u + b.x * v, c.y + n.y * u + b.y * v, c.z + n.z * u + b.z * v)
          }
        }
      const wall = (length + 1) * stride
      const quad = (a: number, b: number, c: number, d: number, reverse = false) =>
        indices.push(...(reverse ? [a, d, c, a, c, b] : [a, b, c, a, c, d]))
      for (let i = 0; i < length; i++)
        for (let j = 0; j < sides; j++) {
          const a = i * stride + j,
            b = a + stride
          quad(a, a + 1, b + 1, b)
          quad(a + wall, a + wall + 1, b + wall + 1, b + wall, true)
        }
      for (let j = 0; j < sides; j++) {
        quad(j, j + wall, j + wall + 1, j + 1)
        const a = length * stride + j
        quad(a, a + wall, a + wall + 1, a + 1, true)
      }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2))
      g.setIndex(indices)
      g.computeVertexNormals()
      add(part, g)
    } else add(part, new T.TubeGeometry(curve, length, r, 10, closed))
  }
  const ring = (part: Part, r: number, x: number, y: number, thickness: number, z = 0) =>
    pipe(part, circle(r, x, y, z), thickness, true)
  const tray = (part: Part, x: number, y: number, r: number, d: number) => {
    add(
      part,
      lathe(
        [
          [0, 0],
          [r * 0.64, 0],
          [r * 0.87, d * 0.27],
          [r, d],
          [r - 2.5, d],
          [r * 0.69, 2],
          [0, 2],
        ],
        26,
      ).translate(x - w / 2, h - y, 0),
    )
  }
  const capProfile = vesselProfile(key)
  if (capProfile)
    add(
      capProfile.ceramic ? 'ceramic' : capProfile.amber ? 'amber' : 'glass',
      wallGeometry(capProfile).translate(capProfile.x, 0, 0),
    )
  const c = w / 2
  switch (key) {
    case 'beaker': {
      // Pouring lip has thickness and a curved outside edge.
      const lip = [
        [18, 16, -11],
        [7, 16, 1],
        [18, 17, 12],
      ] as P[]
      pipe('glass', lip, 2.1)
      break
    }
    case 'cylinder':
      cyl('glass', c, h - 14, 38, 12)
      break
    case 'sideTube':
      pipe(
        'glass',
        [
          [42, 34],
          [69, 41],
          [115, 58],
        ],
        5.4,
      )
      break
    case 'distill':
      pipe(
        'glass',
        [
          [107, 63],
          [154, 85],
          [210, 120],
        ],
        7,
      )
      break
    case 'suction':
      pipe(
        'glass',
        [
          [117, 74],
          [157, 68],
          [209, 53],
        ],
        6.2,
      )
      break
    case 'twoNeck':
      pipe(
        'glass',
        [
          [117, 140],
          [139, 91],
          [155, 42],
        ],
        14,
      )
      break
    case 'gasWash':
      pipe(
        'glass',
        [
          [50, 174],
          [50, 53],
          [47, 21],
          [33, 16],
          [12, 16],
        ],
        4.8,
      )
      pipe(
        'glass',
        [
          [94, 84],
          [94, 45],
          [96, 21],
          [106, 16],
          [128, 16],
        ],
        4.8,
      )
      break
    case 'dropper':
      break // Rubber bulbs and bottle caps can change at runtime.
    case 'sep':
      pipe(
        'glass',
        [
          [c, 161],
          [c, 208],
          [c, 246],
        ],
        4.5,
      )
      bar('blue', [c - 21, 188], [c + 21, 188], 5.5)
      cyl('ceramic', c, 15, 15, 21)
      break
    case 'long':
    case 'funnel':
      pipe(
        'glass',
        [
          [c, h - (key === 'long' ? 139 : 103)],
          [c, h - 45],
          [c, h - 5],
        ],
        5,
      )
      break
    case 'buret':
    case 'rubberBuret':
      bar(key === 'buret' ? 'blue' : 'rubber', [2, 277], [w - 2, 277], 4.5)
      break
    case 'mortar':
      bar('ceramic', [70, 89, 6], [151, 12, 26], 12, 8.5)
      ball('ceramic', 70, 89, 12, 12, 12, 6)
      break
    case 'rack': {
      for (const x of [15, 235]) box('wood', x, 77, 16, 125, 67)
      box('wood', c, 143, 240, 15, 68)
      // Front/back rails leave open slots, rather than painting holes onto a box.
      for (const z of [-31, 31]) box('wood', c, 26, 236, 13, 10, z)
      for (const x of [22, 90, 158, 226]) box('wood', x, 26, 10, 13, 61)
      break
    }
    case 'stand':
      box('iron', 95, 313, 182, 18, 86)
      bar('steel', [35, 308], [35, 9], 5.5)
      for (const [y, r] of [
        [75, 28],
        [205, 49],
      ]) {
        box('rubber', 35, y, 27, 21, 28)
        bar('iron', [35, y], [128 - r, y], 4.5)
        ring('steel', r, 128, y, 3.7)
      }
      break
    case 'tripod':
      ring('iron', 67, c, 24, 4.8)
      for (const a of [Math.PI * 0.17, Math.PI * 0.83, Math.PI * 1.5])
        bar(
          'iron',
          [c + Math.cos(a) * 61, 28, Math.sin(a) * 61],
          [c + Math.cos(a) * 77, 156, Math.sin(a) * 77],
          4.4,
        )
      break
    case 'mesh': {
      const y = 37,
        r = 71
      for (let i = -r; i <= r; i += 12) {
        bar('steel', [c + i, y, -r], [c + i, y, r], 0.9)
        bar('steel', [c - r, y, i], [c + r, y, i], 0.9)
      }
      cyl('ceramic', c, y - 1.8, 32, 4)
      break
    }
    case 'ring':
      ring('iron', 52, 103, 36, 4.6)
      bar('steel', [8, 36], [55, 36], 4.6)
      box('rubber', 9, 35, 13, 25, 17)
      break
    case 'bath':
    case 'balance':
    case 'hotplate': {
      const bath = key === 'bath',
        r = w * 0.41
      box('ceramic', c, h - 31, w - 16, 49, r * 1.78)
      box('rubber', c, h - 7, w - 22, 9, r * 1.76)
      cyl('steel', c, 30, r, 10)
      cyl(bath ? 'water' : 'iron', c, 25, r - 4, 3)
      box('lcd', c - 26, h - 27, 70, 21, 4, r * 0.92)
      for (const [i, part] of (['blue', 'red'] as const).entries())
        box(part, c + 31 + 22 * i, h - 27, 13, 13, 6, r * 0.94)
      break
    }
    case 'beam':
      box('iron', c, 146, 195, 14, 41)
      bar('steel', [c, 145], [c, 37], 6)
      bar('steel', [37, 73], [180, 73], 5)
      for (const x of [50, 168]) {
        bar('steel', [x, 72], [x, 40], 4)
        tray('steel', x, 44, 42, 14)
      }
      box('ceramic', c, 27, 52, 38, 15)
      bar('red', [c, 16, 9], [c, 45, 9], 1.8)
      break
    case 'lamp':
    case 'burner': {
      if (key === 'lamp') {
        add(
          'glass',
          lathe([
            [0, 6],
            [36, 6],
            [57, 11],
            [62, 20],
            [61, 35],
            [51, 51],
            [24, 78],
            [17, 94],
            [17, 110],
            [12, 110],
            [12, 90],
            [20, 76],
            [48, 49],
            [57, 32],
            [56, 20],
            [49, 13],
            [0, 12],
          ]),
        )
        cyl('water', c, h - 25, 50, 21)
        cyl('ceramic', c, 70, 19, 18)
        cyl('rubber', c, 57, 15, 9)
      } else {
        cyl('iron', c, h - 16, 59, 22)
        cyl('steel', c, h - 64, 20, 78)
        cyl('iron', c, 73, 16, 52)
        cyl('steel', c, 48, 20, 12)
        bar('steel', [c, h - 50], [w - 9, h - 50], 7)
        cyl('blue', w - 13, h - 50, 10, 16)
      }
      break
    }
    case 'electro':
      box('iron', c, 41, w - 12, 55, 37)
      box('lcd', c, 39, w - 34, 28, 3, 20)
      for (const [x, p] of [
        [43, 'blue'],
        [105, 'red'],
      ] as const) {
        cyl(p, x, 76, 12, 20)
        bar('steel', [x, 80], [x, 147], 5)
      }
      break
    case 'ph':
    case 'litmus':
      box('paper', c, 46, 119, 62, 12)
      box(key === 'ph' ? 'wood' : 'blue', 73, 73, 90, 9, 4, 10)
      break
    case 'meter':
      box('blue', c, 57, 45, 100, 21)
      box('lcd', c, 43, 33, 35, 3, 12)
      cyl('ceramic', c, 137, 13, 77)
      cyl('steel', c, 171, 8, 16)
      ball('ceramic', c, 83, 8, 8, 3, 12)
      break
    case 'thermo':
      bar('glass', [c, 8], [c, 220], 8)
      bar('red', [c, 97, 0], [c, 222, 0], 2.2)
      ball('red', c, 220, 7, 10, 7)
      break
    case 'timer':
    case 'clock': {
      const face = (part: Part, r: number, depth: number, z: number) =>
        add(part, at(new T.CylinderGeometry(r, r, depth, 32).rotateX(Math.PI / 2), [c, 77, z]))
      face('iron', 55, 20, 0)
      face('paper', 49, 3, 10)
      box('steel', c, 14, 20, 19, 16)
      bar('red', [c, 47, 13], [c, 77, 13], 1.7)
      bar('red', [c, 77, 13], [c + 19, 90, 13], 1.7)
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6
        bar(
          'iron',
          [c + Math.sin(a) * 42, 77 + Math.cos(a) * 42, 12],
          [c + Math.sin(a) * 47, 77 + Math.cos(a) * 47, 12],
          1.2,
        )
      }
      break
    }
    case 'tongs':
      for (const x of [20, 71]) {
        const loop = Array.from({ length: 20 }, (_, i): P => [
          x + Math.cos((i * Math.PI) / 10) * 13,
          33 + Math.sin((i * Math.PI) / 10) * 26,
        ])
        pipe('steel', loop, 3.5, true)
        bar('steel', [x, 58], [w - x, 163], 3.4)
        bar('steel', [w - x, 163], [(w - x) * 0.6 + c * 0.4, 203], 3.4, 2.7)
      }
      ball('iron', c, 106, 6, 6, 5)
      break
    case 'tweezers':
      for (const x of [6, 34]) bar('steel', [20, 10], [x, 177], 4.1, 1.8)
      break
    case 'clip':
      for (const y of [14, 37]) box('wood', c, y, 124, 12, 16)
      box('steel', 68, 26, 17, 37, 19)
      break
    case 'spoon':
    case 'combust':
      bar('steel', [c, 7], [c, 139], 3.7)
      add(
        'steel',
        lathe(
          [
            [0, 0],
            [10, 0],
            [20, 5],
            [22, 9],
            [21, 9],
            [15, 4],
            [0, 2],
          ],
          24,
        )
          .rotateX(0.86)
          .translate(0, h - 152, 0),
      )
      break
    case 'brush':
      bar('steel', [c, 5], [c, 186], 2.6)
      for (let i = 0; i < 16; i++) {
        const a = i * 2.39
        bar(
          'iron',
          [c - 19 * Math.cos(a), 92 + i * 5, -19 * Math.sin(a)],
          [c + 19 * Math.cos(a), 92 + i * 5, 19 * Math.sin(a)],
          1.2,
        )
      }
      break
    case 'rod':
      bar('glass', [c, 5], [c, h - 5], 6.2)
      break
    case 'condenser':
      pipe(
        'glass',
        [
          [c, 34],
          [c, 134],
          [c, 235],
        ],
        19,
      )
      pipe(
        'glass',
        [
          [c, 5],
          [c, 130],
          [c, 266],
        ],
        6,
      )
      pipe(
        'glass',
        [
          [c + 7, 64],
          [c + 22, 60],
          [w - 5, 48],
        ],
        5,
      )
      pipe(
        'glass',
        [
          [c - 7, 196],
          [c - 22, 204],
          [5, 219],
        ],
        5,
      )
      break
    case 'paper':
      cyl('paper', c, 48, 53, 1.5)
      break
    case 'stopper':
    case 'capTube': {
      cyl('rubber', c, h - 24, 31, 34, 0, 24)
      if (key === 'capTube')
        pipe(
          'glass',
          [
            [c, 3],
            [c, 48],
            [c, 90],
          ],
          5,
        )
      break
    }
    case 'glassCap':
      cyl('glass', c, 21, 55, 3.4)
      break
    case 'wire':
    case 'hose':
      pipe(
        key === 'wire' ? 'glass' : 'hose',
        [
          [9, h - 7],
          [9, 29],
          [24, 12],
          [w - 33, 12],
          [w - 17, 24],
          [w - 17, h - 17],
        ],
        5,
      )
      break
    case 'matchstick':
      bar('wood', [12, 47], [82, 23], 3.1)
      ball('red', 85, 21, 8, 6.5, 6)
      break
    case 'match':
    case 'splint':
      bar('wood', [c, 12], [c, h - 8], 3.8)
      ball('iron', c, 12, 4.2, 7, 4.2)
      break
    case 'flame':
      bar('blue', [c, 82], [c, h - 6], 6.5)
      bar('steel', [c, 23], [c, 87], 1.9)
      pipe(
        'steel',
        Array.from({ length: 14 }, (_, i): P => [
          c + Math.sin((i * Math.PI) / 7) * 6,
          14 + Math.cos((i * Math.PI) / 7) * 9,
        ]),
        1.6,
        true,
      )
      break
    case 'wash':
      add(
        'ceramic',
        lathe([
          [0, 7],
          [42, 7],
          [55, 15],
          [57, 29],
          [57, 121],
          [52, 135],
          [29, 154],
          [28, 169],
          [0, 169],
        ]).translate(-5, 0, 0),
      )
      cyl('blue', c - 5, 54, 28, 18)
      pipe(
        'blue',
        [
          [c - 5, 54],
          [c - 5, 22],
          [c + 16, 18],
          [w - 12, 21],
          [w - 4, 32],
        ],
        4.7,
      )
      break
    case 'gasBag':
      for (const x of [31, 104]) {
        cyl('blue', x, 20, 4, 27)
        box('blue', x, 10, 18, 11, 13)
      }
      break
    case 'smell':
    case 'breath':
      ball(key === 'smell' ? 'paper' : 'ceramic', c, 54, 48, 47, 8)
      pipe(
        'iron',
        [
          [c + 11, 25, 9],
          [c - 6, 27, 9],
          [c - 12, 46, 9],
          [c - 21, 56, 9],
          [c - 12, 63, 9],
          [c - 10, 72, 9],
          [c + 7, 76, 9],
          [c + 12, 85, 9],
        ],
        1.7,
      )
      pipe(
        'blue',
        [
          [c + 8, 51, 9],
          [c + 18, 44, 9],
          [c + 32, 45, 9],
        ],
        1.4,
      )
      pipe(
        'blue',
        [
          [c + 7, 61, 9],
          [c + 18, 55, 9],
          [c + 30, 55, 9],
        ],
        1.4,
      )
      break
  }
  return new Map(
    [...map].map(([part, pieces]) => {
      if (pieces.length === 1) return [part, pieces[0]]
      const g = mergeGeometries(pieces)!
      for (const p of pieces) p.dispose()
      return [part, g]
    }),
  )
}
