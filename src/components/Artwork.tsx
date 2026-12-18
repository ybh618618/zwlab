import { memo, useId } from 'react'
import { devices } from '../model/apparatus'
import { chemicals as db, fmt, round } from '../model/chemistry'
import { fluid, gases, solids, type Vessel } from '../model/engine'
import { plume, suspension, type Effect } from '../model/phenomena'
import { clamp01, lerp } from '../model/transferView'

const path = (d: string, f = 'none', s = 'none', w = 1) =>
  `<path d="${d}" fill="${f}" stroke="${s}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`
const oval = (x: number, y: number, a: number, b: number, f: string, s = 'none', w = 1) =>
  `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${f}" stroke="${s}" stroke-width="${w}"/>`
const rect = (x: number, y: number, w: number, h: number, r: number, f: string, s = 'none', sw = 1) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="${s}" stroke-width="${sw}"/>`
const many = (n: number, fn: (i: number) => string) => Array.from({ length: n }, (_, i) => fn(i)).join('')
const group = (contents: string, attr: string) => `<g ${attr}>${contents}</g>`
const trans = (contents: string, t: string) => group(contents, `transform="${t}"`)
const svgText = (text: string) =>
  text.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!)
const font = (text: string, x: number, y: number, size = 10, c = '#547395', anchor = 'start') =>
  `<text x="${x}" y="${y}" fill="${c}" font-family="Arial,sans-serif" font-weight="bold" font-size="${size}" text-anchor="${anchor}">${svgText(text)}</text>`
const grad = (id: string, str: string, v = false) => {
  const colors = str.split(' ')
  return `<linearGradient id="@${id}" ${v ? 'x2="0" y2="1"' : ''}>${colors
    .map((s, i) => {
      const [c, o, p] = s.split('/')
      return `<stop offset="${p || i / (colors.length - 1)}" stop-color="${c}" stop-opacity="${o || 1}"/>`
    })
    .join('')}</linearGradient>`
}
const u = (name: string) => `url(#@${name})`
const glass = u('glass'),
  edge = '#7594af',
  white = '#fff',
  shine = u('shine'),
  steel = u('steel'),
  wood = u('wood'),
  rubber = u('rubber'),
  china = u('china'),
  blue = u('blue')
const defs =
  grad(
    'glass',
    '#7fa5c5/.67 #d4edff/.65/.033 #ffffff/.8/.068 #cfeafa/.37/.12 #ffffff/.52/.22 #ecf7ff/.27/.45 #cbdef0/.26/.68 #bdd6ed/.6/.86 #ffffff/.85/.925 #aec8e6/.76/.965 #8aabc9/.86',
  ) +
  grad(
    'shine',
    '#8da9c5/.52 #fff/.76/.04 #fff/.02/.1 #fff/.48/.13 #fff/.22/.17 #fff/0/.19 #fff/0/.72 #bddfff/.05/.78 #d8f1ff/.5/.88 #fff/.8/.91 #fff/0/.96 #7b9bbb/.42',
  ) +
  grad('steel', '#46596b #9caebd #f8fafc #d0dce4 #899baa #44566a') +
  grad('rubber', '#293646 #495565 #252f3d #161e27') +
  grad('blue', '#0a58cd #4794ff #3987f0 #164eaa') +
  grad('wood', '#ffda98 #edb16c/.99/.15 #e19b50/.99/.7 #bf7135', true) +
  grad('post', '#bb6b33 #ecac62 #ffce87 #f6b66e #ba642a') +
  grad('china', '#b0c1d0 #fbfdff #edf3f9 #c4d3e1 #aec2d4') +
  grad('fire', '#ff764b #ffc138 #fff197 #409dff', true) +
  grad('amber', '#853e09 #f0ab4f #c56518 #73360c') +
  grad('red', '#9f2635 #ff7973 #f15352 #b22d38') +
  grad('base', '#b7ccdf #fcfeff #d8eafe #f4faff #a2bcd6') +
  grad('shade', '#fff/.23 #fff/0/.33 #1c50b8/.12/.88 #174595/.39', true)
function lip(cx: number, y: number, rx: number, ry: number) {
  return (
    oval(cx, y, rx + 1.4, ry + 2.4, u('base'), edge, 1.4) +
    oval(cx, y - 0.7, rx - 1.2, ry + 0.65, '#d6e6f5aa', white, 1.35) +
    oval(cx, y - 0.25, rx - 2.6, ry - 0.45, glass, '#8aa8c5', 1.25) +
    path(
      `M${cx - rx * 0.88} ${y + ry * 0.53}q${rx * 0.23} ${ry * 0.55} ${rx * 0.43} ${ry * 0.52}`,
      'none',
      white,
      2,
    )
  )
}
function marks(
  x: number,
  y: number,
  n: number,
  step: number,
  every: number,
  amount: number,
  limit: number,
  dir = 1,
  liquidY = 1000,
) {
  return many(n, (i) => {
    const l = i % every === 0 ? 21 : i % 2 === 0 ? 13 : 9,
      dy = y - i * step,
      c = dy > liquidY ? '#ffffff' : '#6482a2'
    return (
      path(`M${x} ${dy}h${l * dir}`, 'none', c, i % every === 0 ? 1.8 : 1.25) +
      (i % every === 0 && (i * amount) / every + amount <= limit
        ? font(
            '' + Math.round((i / every + 1) * amount),
            x + dir * 25,
            dy + 4,
            11.5,
            c,
            dir > 0 ? 'start' : 'end',
          )
        : '')
    )
  })
}
interface Profile {
  outline: string
  cx: number
  mouth: number
  lipY: number
  ry: number
  base: number
  top: number
  radius: (y: number) => number
  ticks?: (y: number) => string
  reflection?: string
  front?: string
  back?: string
  level?: (f: number) => number
}
function profile(key: string, cap: number): Profile {
  if (key === 'beaker')
    return {
      outline: 'M6 15 Q17 20 17 32 L17 189 Q17 207 97 207 Q181 207 181 189 L181 14 Q153 2 64 6 L28 12Z',
      cx: 99,
      mouth: 83,
      lipY: 15,
      ry: 10,
      base: 194,
      top: 33,
      radius: () => 81,
      ticks: (y) =>
        marks(38, 162, 18, 6.5, 5, cap / 5, cap, 1, y) +
        font(`${cap} mL`, 127, 60, 13, '#6886a5', 'middle') +
        path('M108 68h37', 'none', '#849fba', 1.3),
      reflection:
        path('M24 37v145M173 35v145', 'none', '#ffffffdb', 2.6) +
        path('M52 41v54M52 105v8', 'none', '#ffffff8a', 5),
      front:
        path(
          'M4 13 Q19 14 33 8 C67 -1 178 3 183 14 Q188 26 103 28 Q46 29 19 21 Q10 18 4 13Z',
          '#ddeafa7a',
          edge,
          1.6,
        ) +
        path('M9 14L32 11C75 1 177 6 180 14Q174 24 95 25Q42 24 24 20Z', 'none', '#ffffff', 2.2) +
        path('M25 17Q101 32 177 17', 'none', '#90acc7', 1.3) +
        path('M41 21Q62 25 86 25M149 22l16 -2', 'none', white, 2.5) +
        path('M21 189C34 203 160 205 177 189', 'none', '#cceaff', 2.4),
    }
  if (key === 'tube')
    return {
      outline: 'M5 7H45V190C45 221 5 221 5 190Z',
      cx: 25,
      mouth: 22,
      lipY: 7,
      ry: 3.5,
      base: 209,
      top: 22,
      radius: () => 19,
      reflection:
        path('M11 17V186Q11 198 17 201', 'none', '#ffffffac', 3.5) +
        path('M41 16V189', 'none', '#ffffff9e', 1.7),
    }
  if (key === 'flask')
    return {
      outline: 'M62 10H118V96Q118 103 123 114L174 227Q190 260 90 260Q-9 260 6 227L57 114Q62 103 62 96Z',
      cx: 90,
      mouth: 32,
      lipY: 10,
      ry: 6,
      base: 244,
      top: 107,
      radius: (y) => Math.max(27, Math.min(84, 27 + (y - 103) * 0.464)),
      level: (f) => 244 - (137 * (1 - Math.cbrt(1 - f * 0.958))) / 0.65,
      ticks: (y) =>
        many(14, (i) => {
          const dx = 35 + i * 2.88,
            dy = 226 - i * 6.25,
            l = i % 3 === 0 ? 22 : 10,
            c = dy > y ? '#587b9c' : '#708da9'
          return (
            path(`M${dx} ${dy}l${l} 1.5`, 'none', c, i % 3 ? 1.3 : 1.8) +
            (i % 3 ? '' : font('' + Math.round(((i / 3 + 1) * cap) / 5), dx + 26, dy + 6, 11.5, c))
          )
        }) + font(`${cap} mL`, 90, 69, 12, '#6785a5', 'middle'),
      reflection:
        path('M70 25V96Q70 103 65 114L15 229Q9 243 27 246', 'none', '#ffffffc9', 6) +
        path('M111 23V94Q111 106 115 115L164 225Q172 241 156 244', 'none', '#ffffffa8', 4) +
        path('M79 32V87M73 112L53 159', 'none', '#ffffffd9', 3) +
        path('M24 245 Q89 263 155 245', 'none', '#ebf8ff', 3),
    }
  if (key === 'cylinder')
    return {
      outline: 'M23 10H69V249Q46 257 23 249Z',
      cx: 46,
      mouth: 25,
      lipY: 9,
      ry: 5,
      base: 248,
      top: 26,
      radius: () => 22,
      back:
        path('M4 249L23 240H68L87 249V264L68 271H22L4 264Z', u('base'), edge, 1.8) +
        oval(46, 252, 37, 9, glass, edge),
      ticks: (y) => marks(27, 227, 46, 4.45, 5, cap / 10, cap, 1, y),
    }
  if (['wide', 'bottle', 'amber', 'jar'].includes(key)) {
    const w = devices[key].width,
      c = w / 2,
      jar = key === 'jar',
      wide = key === 'wide' || jar,
      neck = wide ? 45 : 23,
      base = devices[key].height - 13,
      top = jar ? 14 : 45
    return {
      outline: `M${c - neck} ${top}h${2 * neck}v20C${c + neck} ${top + 37} ${w - 6} ${top + 25} ${w - 6} ${top + 51}V${base}q0 10 -${c - 6} 10Q6 ${base + 10} 6 ${base}V${top + 51}C6 ${top + 25} ${c - neck} ${top + 37} ${c - neck} ${top + 20}Z`,
      cx: c,
      mouth: neck + 4,
      lipY: top,
      ry: 6,
      base,
      top: top + 44,
      radius: () => c - 7,
      back: jar ? '' : rect(c - neck, 32, neck * 2, 22, 5, steel, edge) + lip(c, 33, neck, 4),
      ticks: jar
        ? undefined
        : () =>
            rect(c - 42, 111, 84, 57, 5, '#fffef2', '#d6bf96') +
            font(`${cap} mL`, c, 145, 14, '#685b43', 'middle'),
    }
  }
  if (['water', 'evap', 'crucible', 'glass'].includes(key)) {
    const w = devices[key].width,
      c = w / 2,
      h = devices[key].height - 4,
      water = key === 'water'
    return {
      outline: water
        ? `M7 14H${w - 7}V${h - 11}Q${w - 6} ${h} ${c} ${h}Q7 ${h} 7 ${h - 11}Z`
        : `M5 12H${w - 5}Q${w * 0.84} ${h} ${c} ${h}Q${w * 0.16} ${h} 5 12Z`,
      cx: c,
      mouth: c - 5,
      lipY: 13,
      ry: 8,
      base: h - 6,
      top: 17,
      radius: () => c - 8,
    }
  }
  if (key === 'sep' || key === 'long' || key === 'funnel') {
    const c = devices[key].width / 2,
      base = key === 'sep' ? 166 : 78,
      rx = c - 4
    return {
      outline:
        key === 'sep'
          ? 'M45 26H79V44C153 74 107 127 71 169H53C18 126 -28 75 45 44Z'
          : `M4 12H${c + rx}L${c + 6} 80H${c - 6}Z`,
      cx: c,
      mouth: key === 'sep' ? 19 : rx,
      lipY: key === 'sep' ? 26 : 10,
      ry: 6,
      base,
      top: key === 'sep' ? 54 : 14,
      radius: (y) => (key === 'sep' ? Math.min(51, 12 + (166 - y) * 0.55) : 7 + ((80 - y) * (rx - 7)) / 70),
      back: rect(c - 6, base - 2, 12, devices[key].height - base - 2, 3, glass, edge, 2),
      ticks: () =>
        key === 'sep'
          ? rect(c - 22, 180, 44, 12, 4, blue, edge) + rect(c - 14, 2, 28, 22, 4, china, edge)
          : '',
    }
  }
  if (['dropper', 'pipette', 'buret', 'rubberBuret'].includes(key)) {
    const h = devices[key].height,
      c = devices[key].width / 2,
      drop = key === 'dropper',
      pip = key === 'pipette',
      base = h - (pip || drop ? 26 : 62),
      rx = drop || pip ? 7 : 12,
      top = drop ? 66 : 8
    return {
      outline: `M${c - rx} ${top}h${rx * 2}V${base}L${c + 2} ${h - 3}h-4L${c - rx} ${base}Z`,
      cx: c,
      mouth: rx + 1,
      lipY: top,
      ry: 3,
      base: h - 5,
      top: top + 4,
      radius: () => rx,
      ticks: () =>
        drop
          ? group(
              rect(6, 2, 30, 64, 15, u('red'), '#a3313c') +
                rect(4, 54, 34, 15, 4, u('red'), '#a3313c') +
                path('M13 15v27', 'none', '#ffffff82', 4),
              'class="glassBulb"',
            )
          : pip
            ? rect(3, 92, 29, 90, 14, glass, edge) + path('M10 52h14', 'none', '#e34c4c', 3)
            : marks(11, 242, 51, 4.4, 5, 1, 0) + rect(1, 273, 40, 14, 3, key === 'buret' ? blue : rubber),
    }
  }
  const vol = key === 'vol',
    dist = key === 'distill',
    c = vol ? 75 : 83,
    b = vol ? 299 : 256,
    n = vol ? 15 : 24,
    neck = vol ? 155 : 103
  return {
    outline: `M${c - n} 15H${c + n}V${neck}C${c + n} ${neck + 19} ${c * 2 - 5} ${b - 135} ${c * 2 - 5} ${b - 70}Q${c * 2 - 5} ${b} ${c} ${b}Q5 ${b} 5 ${b - 70}C5 ${b - 135} ${c - n} ${neck + 19} ${c - n} ${neck}Z`,
    cx: c,
    mouth: n + 4,
    lipY: 14,
    ry: 7,
    base: b - 4,
    top: vol ? 80 : neck,
    radius: (y) => (y < neck ? n : Math.min(c - 6, n + (y - neck) * 1.45)),
    back: dist ? path('M106 56L210 111V129L106 74', glass, edge, 2) : '',
    ticks: () =>
      vol ? path('M60 80H90', 'none', '#f04646', 3) : font(`${cap} mL`, c, 185, 15, '#6585a3', 'middle'),
  }
}
export type GlassView = {
  volume?: number
  color?: string
  tilt?: number
  slosh?: number
  receiving?: boolean
  settling?: boolean
  gasFlow?: number
  heating?: boolean
  stirring?: boolean
  previewVolume?: number
  squeeze?: boolean
}
const glassKey = (key: string) =>
  ({
    sideTube: 'tube',
    twoNeck: 'round',
    suction: 'flask',
    gasWash: 'wide',
    dripBottle: 'bottle',
    mortar: 'evap',
  })[key] || key
export function glassOpening(v: Vessel, outlet = false) {
  const p = profile(glassKey(v.key), v.cap),
    d = devices[v.key]
  if (outlet && ['dropper', 'pipette', 'buret', 'rubberBuret', 'syringe'].includes(v.key))
    return { x: d.width / 2, y: d.height - 4 }
  if (outlet && v.key === 'distill') return { x: 209, y: 121 }
  return { x: p.cx, y: p.lipY, radius: p.mouth }
}
const levelY = (p: Profile, cap: number, vol: number) => {
  const f = cap > 0 ? clamp01(vol / cap) : 0
  return f ? (p.level ? p.level(f) : p.base - (p.base - p.top) * f) : p.base
}
export function glassSurface(v: Vessel, volume = v.vol) {
  const p = profile(glassKey(v.key), v.cap),
    y = levelY(p, v.cap, volume)
  return { x: p.cx, y, radius: p.radius(y), bottom: p.base }
}
function fillGlass(p: Profile, fraction: number, y: number, col: string, tilt: number, slosh: number) {
  const { cx, radius, base, lipY } = p
  const rx = radius(y),
    dy = Math.min(rx * 0.115, 9)
  const rad = (tilt * Math.PI) / 180
  if (Math.abs(tilt) > 1) {
    // Approximate the free surface in the direction of gravity; clip it to the vessel silhouette.
    const cy = (base + lipY) / 2
    const ny = Math.cos(rad),
      nx = Math.sin(rad)
    const extent = (Math.abs(ny) * (base - lipY)) / 2 + Math.abs(nx) * radius(base)
    const offset = extent * lerp(0.95, -0.86, fraction)
    return trans(
      rect(-370, 0, 740, 520, 0, col) +
        rect(-370, 0, 740, 520, 0, u('shade')) +
        path('M-300 0H300', 'none', '#ffffffae', 2),
      `translate(${cx + offset * nx} ${cy + offset * ny}) rotate(${-tilt})`,
    )
  }
  const left = cx - rx,
    right = cx + rx,
    wave = slosh * Math.min(5, dy * 0.7)
  const shape = `M-4 ${y}H${left - 1}Q${cx - rx * 0.49} ${y + dy + wave} ${cx} ${y + dy * 0.52}T${right + 1} ${y}H350V370H-4Z`
  return (
    path(shape, col) +
    path(shape, u('shade')) +
    oval(cx, y, rx, dy, col, '#588bc4aa', 1.25) +
    oval(cx, y - 0.3, rx - 1, dy * 0.87, '#ffffff44', '#ffffff80', 1.05) +
    path(
      `M${left + rx * 0.2} ${y + dy * 0.25}Q${cx - rx * 0.29} ${y + dy + wave} ${right - rx * 0.18} ${y + dy * 0.29}`,
      'none',
      '#ffffffa1',
      1.2,
    )
  )
}
function reactionDetails(
  result: Effect | undefined,
  shape: { cx: number; lipY: number; mouth: number; base: number; radius: (y: number) => number },
  y: number,
  wet: boolean,
  sealed?: boolean,
  clip = '',
) {
  const detail = result?.reaction
  if (!detail) return ''
  const { cx, lipY, mouth, base, radius } = shape
  const inside = (content: string) => (clip ? group(content, clip) : content)
  const lay = (name: string, content: string) => group(content, `data-animation="${name}"`)
  const dust = detail.solidChange
  const spread = Math.max(3, radius(base - 5) * 0.63)
  const solid = dust
    ? inside(
        lay(
          `solid-${dust.style}`,
          many(17, (i) => {
            const px = cx + ((((i * 23) % 43) - 21) / 23) * spread,
              py = base - 3 - (((i * 13) % 9) + (i % 5) * 1.05),
              delay = 85 + (i % 9) * 67,
              r = 1.8 + (i % 4) * 0.63
            return (
              (dust.from
                ? `<circle class="rxSolidFrom ${dust.style}" cx="${px}" cy="${py}" r="${r}" fill="${dust.from}" stroke="#6d7d96" stroke-width=".65" style="--rx-delay:${delay}ms"/>`
                : '') +
              (dust.to
                ? `<circle class="rxSolidTo ${dust.style}" cx="${px}" cy="${py}" r="${r * (dust.style === 'coat' ? 0.79 : 1)}" fill="${dust.to}" stroke="#6d7d96" stroke-width=".65" style="--rx-delay:${delay}ms"/>`
                : '')
            )
          }),
        ),
      )
    : ''
  const uptake = detail.gasUptake
  const absorption = uptake
    ? inside(
        lay(
          'gas-uptake',
          many(12, (i) => {
            const range = Math.min(44, Math.max(12, (y - lipY) * 0.33)),
              cy = Math.max(lipY + 5, y - 5 - range * (0.42 + (i % 7) * 0.13)),
              px = cx + ((((i * 19) % 31) - 15) / 20) * radius(cy)
            return `<ellipse class="rxUptake" cx="${px}" cy="${cy}" rx="${2 + (i % 4)}" ry="${2 + (i % 3)}" fill="${uptake.color || '#d9efff'}" stroke="${uptake.color || '#6291b6'}" stroke-width=".8" style="--rx-rise:${Math.max(0, wet ? y - cy : base - 5 - cy) * 0.85}px;--rx-delay:${i * 55}ms"/>`
          }),
        ),
      )
    : ''
  const released = detail.gasRelease
  const release =
    released && (!wet || released.color)
      ? lay(
          released.color ? 'colored-gas-release' : 'gas-release-schematic',
          many(11, (i) => {
            const cy = sealed ? Math.max(lipY + 18, Math.min(y - 10, (base + lipY) * 0.5)) : lipY,
              px = cx + ((((i * 19) % 29) - 14) / 17) * (sealed ? radius(cy) : mouth),
              height = (sealed ? 12 : 30) + ((i * 11) % 24)
            return `<circle class="rxGasRelease" cx="${px}" cy="${cy}" r="${released.color ? 4 + (i % 5) : 1.8 + (i % 3)}" fill="${released.color || 'none'}" stroke="${released.color || '#4b86b2'}" stroke-width="1.25" style="--rx-rise:${height}px;--rx-drift:${((i % 5) - 2) * 4}px;--rx-delay:${i * 82}ms"/>`
          }),
        )
      : ''
  const power = detail.electrodes
  const electrolysis = power
    ? inside(
        lay(
          'electrolysis',
          ([-1, 1] as const)
            .map((side) => {
              const x = cx + side * Math.max(3, Math.min(mouth * 0.54, radius(y) * 0.42)),
                tip = wet ? y + (base - y) * 0.65 : base - 7,
                gasColor = side < 0 ? power.cathode : power.anode
              return (
                `<g data-electrode="${side < 0 ? 'cathode' : 'anode'}" class="rxElectrode">` +
                path(
                  `M${x} ${lipY + 2}v${Math.max(1, tip - lipY - 2)}`,
                  'none',
                  side < 0 ? '#46627c' : '#945052',
                  2.8,
                ) +
                (side < 0 && power.deposit
                  ? `<path class="rxElectrodeDeposit" d="M${x} ${tip - 8}v8" stroke="${power.deposit}" stroke-width="5.5" stroke-linecap="round"/>`
                  : '') +
                (gasColor
                  ? many(
                      side < 0 && power.ratio === 2 ? 12 : 6,
                      (i) =>
                        `<circle class="rxElectrodeBubble" cx="${x + ((i % 3) - 1) * 2.5}" cy="${tip}" r="${1.7 + (i % 3) * 0.45}" fill="${gasColor}" stroke="#557c9b" stroke-width=".75" style="--rx-rise:${Math.max(5, tip - (wet ? y : lipY + 8))}px;--rx-delay:${90 + i * (side < 0 && power.ratio === 2 ? 110 : 220)}ms"/>`,
                    )
                  : '') +
                '</g>'
              )
            })
            .join(''),
        ),
      )
    : ''
  const heat = detail.heat
    ? lay(
        'reaction-heat',
        many(3, (i) => {
          const px = cx + (i - 1) * Math.min(13, mouth * 0.6)
          return `<path class="rxHeatWave" d="M${px} ${lipY - 4}q-6 -6 0 -12t0 -12" fill="none" stroke="#dc8548" stroke-width="1.8" stroke-linecap="round" style="--rx-delay:${i * 125}ms"/>`
        }),
      )
    : ''
  const light = detail.light
    ? lay(
        'reaction-light',
        `<g class="rxLightRays" stroke="#d6aa30" stroke-width="2" stroke-linecap="round">${many(7, (i) => {
          const angle = Math.PI * (0.12 + i * 0.122)
          const x = Math.cos(angle),
            yy = -Math.sin(angle),
            cy = lipY + 4
          return `<path d="M${cx + 14 * x} ${cy + 14 * yy}l${15 * x} ${15 * yy}"/>`
        })}</g>`,
      )
    : ''
  return [solid, absorption, sealed ? inside(release) : release, electrolysis, heat, light].join('')
}

function renderGlass(
  key: string,
  v?: Vessel,
  effect?: { entry?: Effect; result?: Effect },
  inlineControls = false,
  view?: GlassView,
  overlays = false,
) {
  const p = profile(key, v?.cap || devices[key].cap)
  const { outline, cx, mouth, lipY, ry, base, radius, ticks, reflection, front, back } = p
  const volume = view?.volume ?? v?.vol ?? 0,
    cap = v?.cap || devices[key].cap
  const f = cap > 0 ? clamp01(volume / cap) : 0,
    y = levelY(p, cap, volume),
    rx = radius(y),
    dy = Math.min(rx * 0.115, 9),
    col = view?.color || (v && fluid(v)) || '#addbff',
    solid = v && solids(v)[0],
    gas = v && gases(v).find((s) => db[s].color),
    ceramic = key === 'crucible' || key === 'evap',
    r = radius(base)
  const cloudy = v && !view?.receiving && suspension(v)
  const result = view?.receiving ? undefined : effect?.result
  const liquid =
    f > 1e-6
      ? group(
          fillGlass(p, f, y, col, view?.tilt || 0, view?.slosh || 0),
          `opacity="${col === '#addbff' ? 0.56 : 0.88}" class="liquidBody" data-level="${Math.round(volume * 10000) / 10000}"`,
        )
      : ''
  const previousLiquid =
    result?.previousLiquidColor && f > 1e-6
      ? group(
          fillGlass(p, f, y, result.previousLiquidColor, view?.tilt || 0, view?.slosh || 0),
          'class="reactionPreviousLiquid" data-animation="liquid-color-change"',
        )
      : ''
  const turbidity =
    cloudy && f > 1e-6
      ? group(
          fillGlass(p, f, y, cloudy.color, view?.tilt || 0, view?.slosh || 0) +
            (Math.abs(view?.tilt || 0) > 1
              ? ''
              : many(36, (i) => {
                  const yy = y + (base - y) * (0.11 + ((i * 29) % 43) / 52)
                  const xx = cx + ((((i * 19) % 41) - 20) / 24) * radius(yy)
                  return oval(
                    xx,
                    yy,
                    2 + (i % 5) * 0.54,
                    1.2 + (i % 4) * 0.62,
                    i % 3 ? '#ffffff87' : '#899cac6b',
                  )
                })),
          `opacity="${cloudy.opacity}" class="liquidTurbidity" data-animation="turbidity"`,
        )
      : ''
  const projected = view?.previewVolume == null ? undefined : levelY(p, cap, view.previewVolume)
  const preview =
    projected == null
      ? ''
      : group(
          rect(-2, Math.min(projected, y), 340, Math.abs(projected - y), 0, '#69b3ef54') +
            path(`M-4 ${projected}H340`, 'none', '#3684c6', 1.1),
          'class="liquidPreview" data-animation="level-preview"',
        )
  const load = solid ? v!.mix[solid] : 0
  const deposits = solid
    ? group(
        oval(
          cx,
          base - 3,
          r * Math.min(1, 0.56 + load * 0.03),
          Math.min(r * 0.25, 4 + Math.sqrt(load) * 2.4),
          db[solid].color || '#fdfbf1',
          '#8497ad',
        ) +
          many(Math.min(64, 18 + Math.floor(load * 2)), (i) =>
            oval(
              cx + ((((i * 27) % 53) - 26) * r) / 28,
              base - 3 - ((i * 41) % Math.min(30, 8 + Math.ceil(Math.sqrt(load) * 4))),
              1 + (i % 4),
              1 + (i % 4),
              i % 3 ? db[solid].color || white : '#ffffff8c',
            ),
          ),
        view?.settling ? 'class="settlingDeposit"' : '',
      )
    : ''
  const vapor = plume(v)
  const smoke = vapor
    ? many(
        13,
        (i) =>
          `<ellipse class="mistParticle" cx="${cx + (((i * 37) % 33) - 16) * 0.75}" cy="${lipY - 10 - (i % 5) * 3}" rx="${5 + (i % 7)}" ry="${5 + (i % 6)}" fill="${vapor.color}" opacity="${(0.17 + vapor.intensity * 0.28).toFixed(2)}" style="--drift:${(i % 2 ? 1 : -1) * (7 + (i % 8))}px;animation-delay:-${i * 0.31}s"/>`,
      )
    : ''
  const entry = effect?.entry
  const droplets =
    !view?.receiving && entry && ['drop', 'grains', 'stream'].includes(entry.kind)
      ? many(entry.kind === 'grains' ? 11 : 5, (i) => {
          const origin = lipY + 1,
            end = entry.kind === 'grains' ? base - 3 : y
          return `<circle class="entryParticle ${entry.kind}" cx="${cx + (((i * 29) % 23) - 11) * Math.min(1, mouth / 16)}" cy="${origin}" r="${1.9 + (i % 3) * 0.55}" fill="${entry.color}" style="--delay:${i * 65}ms;--fall:${Math.max(0, end - origin)}px"/>`
        })
      : ''
  const mixing =
    view?.stirring && volume > 0
      ? `<g data-animation="liquid-swirl" class="liquidSwirl">${many(3, (i) =>
          path(
            `M${cx - rx * (0.22 + i * 0.22)} ${y}q${rx * (0.22 + i * 0.22)} ${6 + i * 3} ${rx * (0.44 + i * 0.44)} 0`,
            'none',
            i % 2 ? '#4782c174' : '#ffffffc7',
            1.5,
          ),
        )}</g>`
      : ''
  const bottleLabel =
    v?.stock && ['bottle', 'wide', 'amber'].includes(key)
      ? rect(cx - 43, 108, 86, 63, 7, '#fcfcf3', '#abb9c9') +
        rect(cx - 38, 113, 76, 10, 3, db[v.stock]?.color || (solid ? '#788392' : '#397fbb')) +
        font(db[v.stock] ? fmt(v.stock).slice(0, 13) : '指示剂', cx, 141, 13, '#233f5f', 'middle') +
        font(
          volume ? `${round(volume, 2)} mL` : solid ? `${round(v.mix[solid], 2)} mmol` : '空',
          cx,
          159,
          11,
          '#577599',
          'middle',
        )
      : ''
  const surfaceParticle =
    result?.surfaceParticle && volume > 0
      ? `<g class="surfaceReaction" clip-path="url(#@clip)" data-animation="surface-reaction">
        <ellipse class="surfaceRipple" cx="${cx}" cy="${y}" rx="${rx * 0.72}" ry="${Math.max(2, dy)}" fill="none" stroke="#3784b3" stroke-width="1.5"/>
        <g style="--travel:${rx * 0.62}px" class="surfaceParticle">
          ${oval(cx, y - 3, 5.8, 4.9, result.surfaceParticle, '#667a92')}
          ${oval(cx - 1.4, y - 4.6, 2.1, 1.35, '#fff')}
        </g></g>`
      : ''
  const settling = result?.settlingColor ?? (result?.kind === 'precipitate' ? result.color : undefined)
  const cloud = result?.cloudColor ?? (result?.kind === 'cloud' ? result.color : undefined)
  const flame = result?.flameColor ?? (result?.kind === 'flame' ? result.color : undefined)
  const sparks = result?.sparksColor
  const reaction =
    (flame
      ? `<g class="reactionFlame" data-animation="reaction-flame" fill="${flame}" opacity=".82">${many(7, (i) => `<path d="M${cx - 26 + i * 9} ${lipY + 5}q${-5 + (i % 4)} -20 ${i % 2 ? 5 : -3} -37q16 13 9 37z"/>`)}</g>`
      : '') +
    (settling
      ? `<g clip-path="url(#@clip)" data-animation="settling">${many(26, (i) => {
          const start = volume > 0 ? y + (base - y) * (0.1 + (i % 6) * 0.105) : base - 12
          return `<circle class="settlingParticle" cx="${cx + ((((i * 23) % 31) - 15) / 21) * radius(start)}" cy="${start}" r="${1.1 + (i % 4) * 0.34}" fill="${settling}" stroke="#54779237" stroke-width=".65" style="--fall:${Math.max(0, base - 3 - start)}px;--drift:${(i % 8) - 4}px;--delay:${(i % 10) * 53}ms"/>`
        })}</g>`
      : '') +
    (cloud
      ? many(
          10,
          (i) =>
            `<circle data-animation="reaction-cloud" class="reactionCloud" cx="${cx + (((i * 31) % 35) - 17)}" cy="${lipY - 10}" r="${6 + (i % 6)}" fill="${cloud}" style="--delay:${i * 0.11}s"/>`,
        )
      : '')
  const spray =
    result?.spray && !result.burstStyle
      ? `<g data-animation="acid-spray">${many(12, (i) => {
          const dx = ((i * 31) % 105) - 52
          const rise = 15 + ((i * 17) % 42)
          return `<ellipse class="acidSpray" cx="${cx}" cy="${lipY}" rx="2.1" ry="3.7" fill="#c5efff" stroke="#5c9dc2" stroke-width="1" style="--dx:${dx}px;--dy:-${rise}px;--delay:${i * 39}ms"/>`
        })}</g>`
      : ''
  const sparkTrail = sparks
    ? `<g data-animation="reaction-sparks">${many(13, (i) => {
        const drift = ((i * 23) % 81) - 40
        const rise = 12 + ((i * 17) % 43)
        return `<circle class="reactionSpark" cx="${cx}" cy="${lipY}" r="${1.4 + (i % 4) * 0.45}" fill="${sparks}" style="--dx:${drift}px;--dy:-${rise}px;--delay:${i * 43}ms"/>`
      })}</g>`
    : ''
  const reactionDrops = !!result?.wallDrops
  const condensation =
    y - lipY > 13 && (reactionDrops || (volume > 0 && (v?.temp || 0) >= 66))
      ? group(
          many(13, (i) => {
            // Keep droplets inside tapered glass profiles and above the liquid line.
            const yy = lipY + 9 + (y - lipY - 9) * (((i * 21) % 31) / 35)
            const xx = cx + (i % 2 ? -1 : 1) * radius(yy) * (0.41 + (i % 5) * 0.092)
            return `<ellipse class="${reactionDrops ? 'reactionCondensate' : 'glassCondensate'}" cx="${xx}" cy="${yy}" rx="${1.1 + (i % 3) * 0.42}" ry="${1.9 + (i % 4) * 0.36}" fill="#eafaff" stroke="#8ab2ce" stroke-width=".58" style="--delay:${reactionDrops ? 380 + i * 47 + 'ms' : -i * 0.37 + 's'}"/>`
          }),
          `data-animation="${reactionDrops ? 'reaction-condensate' : 'warm-condensate'}"`,
        )
      : ''
  const flow = view?.gasFlow || 0,
    hot = !!result?.boiling || (!!view?.heating && (v?.temp || 0) >= 94)
  const effervescent =
    !view?.receiving &&
    !result?.reaction?.electrodes &&
    (v?.reading === '气泡' ||
      effect?.result?.bubbles ||
      effect?.result?.kind === 'gas' ||
      (entry?.kind === 'gas' && !entry.continuous))
  const vigorous = !!result?.vigorousBubbles
  const count = flow
    ? Math.round(12 + Math.min(2, flow) * 7)
    : effervescent
      ? vigorous
        ? 38
        : 25
      : hot
        ? 17
        : 0
  const bubbles =
    volume > 0 && count > 0
      ? `<g data-animation="${flow ? 'gas-bubbles' : hot ? 'boiling' : 'reaction-bubbles'}" data-vigor="${vigorous ? 'high' : 'normal'}">${many(
          count,
          (i) => {
            const depth = base - y
            const bottom = result?.surfaceParticle
              ? y + Math.min(22, depth * 0.5)
              : base - 3 - (i % 3) * Math.min(4, depth * 0.2)
            const px = cx + ((((i * 13) % 23) - 11) / (flow ? 28 : 15)) * radius(bottom)
            const speed = flow ? 1.24 - Math.min(2, flow) * 0.16 : hot ? 1.02 : vigorous ? 0.78 : 1.39
            const rise = Math.max(0, bottom - y),
              r = Math.min(
                radius(bottom) * 0.43,
                Math.max(1.7, Math.min(5.3, (base - y) * 0.15)) * (0.52 + (i % 6) * 0.17),
              )
            return `<g class="liquidBubble" style="--rise:${rise}px;--still-rise:${-rise * (0.12 + ((i * 17) % 31) / 39)}px;--current:${((i % 7) - 3) * 2}px;--speed:${speed + (i % 4) * 0.12}s;--delay:-${i * 0.19}s">${oval(px, bottom, r, r, '#d7f7ff91', '#3e769fbf', 1.1)}${oval(px - r * 0.34, bottom - r * 0.37, r * 0.34, r * 0.23, '#fff')}</g>`
          },
        )}</g>`
      : ''
  return (
    `<clipPath id="@clip">${path(outline, '#fff')}</clipPath>` +
    (overlays
      ? ''
      : (back || '') + path(outline, ceramic ? china : key === 'amber' ? u('amber') : glass, edge, 1.65)) +
    group(
      (gas ? rect(0, 0, 300, 340, 0, db[gas].color + '6c') : '') +
        (overlays ? group(liquid, 'opacity="0"') : liquid) +
        previousLiquid +
        preview +
        (overlays ? '' : deposits) +
        (overlays ? group(turbidity, 'opacity="0"') : turbidity) +
        bubbles +
        surfaceParticle +
        droplets +
        mixing +
        condensation +
        (overlays ? '' : rect(cx - radius(base), lipY, 2 * radius(base), base + 20, 0, shine)),
      'clip-path="url(#@clip)"',
    ) +
    (overlays ? '' : reflection || '') +
    reaction +
    reactionDetails(result, p, y, base - y >= 5, v?.sealed, 'clip-path="url(#@clip)"') +
    sparkTrail +
    spray +
    smoke +
    (bottleLabel ||
      (overlays && ['dropper', 'pipette', 'sep', 'buret', 'rubberBuret'].includes(key)
        ? ''
        : ticks?.(y) || '')) +
    (overlays ? '' : front || lip(cx, lipY, mouth, ry)) +
    (overlays
      ? ''
      : ['bottle', 'wide', 'amber'].includes(key)
        ? !inlineControls && (!v || v.sealed)
          ? rect(cx - mouth, lipY - 31, mouth * 2, 29, 6, steel, edge)
          : ''
        : v?.sealed
          ? rect(cx - mouth + 3, lipY - 7, mouth * 2 - 6, 19, 4, rubber)
          : '')
  )
}
function rack(front: boolean) {
  const plank = (y: number) =>
    rect(3, y, 244, 21, 4, wood, '#b9763a', 1.3) +
    path(`M8 ${y + 3}h234`, 'none', '#ffda97', 2) +
    many(6, (i) => path(`M${12 + i * 39} ${y + 7 + (i % 3) * 3}q13 -2 26 0`, 'none', '#9b572429', 1.4)) +
    many(2, (i) => oval(17 + i * 216, y + 11, 2.7, 2.7, '#965622', '#ffcc80'))
  const bench = (y: number) =>
    path(`M3 ${y}l10 -14h224l10 14Z`, '#ffd594', '#c9894e', 1.25) +
    many(3, (i) => oval(57 + i * 68, y - 6, 23, 6.7, '#97562d', '#ffefb8', 1.4))
  if (front) return plank(16) + plank(130)
  return bench(129) + many(2, (i) => rect(10 + i * 214, 21, 16, 110, 3, u('post'), '#b9763a')) + bench(16)
}
function tool(
  key: string,
  on = false,
  v?: Vessel,
  effect?: { entry?: Effect; result?: Effect },
  inline = false,
  view?: GlassView,
): string {
  switch (key) {
    case 'breath':
    case 'smell':
      return (
        oval(52, 54, 45, 45, key === 'smell' ? '#f4edff' : '#e7f6ff', '#bad2ec', 2) +
        path(
          'M56 25Q40 25 39 43Q39 49 31 55L38 60L38 68Q42 77 54 74L58 84M45 47H49M38 64H49',
          'none',
          '#435e88',
          3,
        ) +
        path(
          key === 'smell' ? 'M82 42Q66 35 56 47M78 55Q68 50 58 55' : 'M21 63Q13 58 10 65M27 70Q18 74 15 70',
          'none',
          '#59aae5',
          3,
        )
      )
    case 'syringe': {
      const f = v?.cap ? clamp01((view?.volume ?? v.vol) / v.cap) : 0
      const y = 171 - 92 * f
      return (
        rect(16, 53, 32, 133, 4, glass, edge, 2) +
        rect(19, y + 6, 26, 176 - y, 2, view?.color || (v && fluid(v)) || '#a3d7fa90') +
        rect(28, y - 45, 10, 45, 2, steel) +
        rect(13, y - 52, 40, 8, 4, blue) +
        rect(19, y, 26, 8, 2, rubber) +
        rect(9, 46, 46, 7, 2, china, edge) +
        marks(19, 174, 16, 6.2, 4, (v?.cap || 20) / 5, 0) +
        rect(27, 183, 10, 30, 4, glass, edge, 2)
      )
    }
    case 'glassCap':
      return oval(59, 21, 56, 16, glass, edge, 2) + oval(59, 19, 56, 16, glass, edge, 1)
    case 'capTube':
      return trans(tool('stopper'), 'translate(0 42)') + rect(32, 3, 12, 94, 3, glass, edge, 2)
    case 'matchstick':
      return (
        path('M12 47L84 22', 'none', '#d9b27f', 7) +
        oval(86, 21, 10, 7, '#b44842') +
        (on
          ? `<g class="fire">${path('M86 22Q71 14 87 1Q100 16 86 22Z', '#ffa43c') + oval(86, 17, 4, 6, '#fff9bb')}</g>`
          : '')
      )
    case 'match':
      return (
        trans(tool('splint'), 'translate(0 29) scale(1 .85)') +
        (v?.reading === '木条熄灭'
          ? ''
          : v?.reading === '燃烧更旺' || v?.reading === '火焰更旺'
            ? path('M12 35Q-13 29 12 -16Q43 30 12 35Z', u('fire'))
            : path('M12 35Q-5 29 12 1Q31 30 12 35Z', u('fire')))
      )
    case 'bath':
      return (
        rect(3, 28, 195, 71, 12, china, edge, 2) +
        oval(100, 28, 97, 21, steel, edge) +
        oval(100, 29, 83, 15, '#a4dbff', edge) +
        rect(57, 60, 86, 29, 4, rubber) +
        font(on ? '80 °C' : '25 °C', 100, 81, 19, '#ff9664', 'middle')
      )
    case 'ring':
      return (
        oval(100, 34, 58, 24, 'none', '#3e4a55', 9) +
        rect(2, 30, 43, 9, 4, steel, edge) +
        rect(3, 21, 14, 27, 5, rubber)
      )
    case 'meter':
      return (
        rect(17, 94, 29, 87, 10, china, edge) +
        rect(7, 2, 49, 114, 13, blue, edge) +
        rect(13, 21, 37, 42, 4, '#c8ddc5') +
        font('pH', 32, 47, 15, '#455c51', 'middle') +
        oval(32, 85, 9, 9, china)
      )
    case 'tweezers':
      return (
        path('M5 180L17 14Q20 1 23 14L36 180M19 15V88', 'none', '#7893a3', 7) +
        path('M5 177L17 15M24 15L36 177', 'none', white, 2)
      )
    case 'mortar':
      return (
        trans(renderGlass('evap', v, effect, inline, view), 'translate(0 58)') +
        path('M74 85L150 12', 'none', '#94aaba', 23) +
        path('M74 83L149 11', 'none', '#e3eaf1', 19)
      )
    case 'beam':
      return (
        rect(12, 140, 194, 16, 6, rubber) +
        rect(100, 47, 18, 99, 4, steel) +
        rect(36, 68, 146, 12, 4, steel) +
        rect(82, 8, 54, 41, 9, china, edge) +
        path('M109 16V64', 'none', '#e34931', 3) +
        many(2, (i) =>
          trans(
            rect(45, 43, 10, 48, 3, steel) +
              path('M6 27Q48 80 93 27Z', steel, edge) +
              oval(50, 27, 44, 9, china, edge),
            `translate(${i * 118} 0)`,
          ),
        )
      )
    case 'sideTube':
      return path('M44 29L116 52V65L44 42Z', glass, edge, 2) + renderGlass('tube', v, effect, inline, view)
    case 'twoNeck':
      return (
        path('M116 125L145 36L172 44L142 149Z', glass, edge, 2) +
        lip(158, 40, 17, 5) +
        renderGlass('round', v, effect, inline, view)
      )
    case 'suction':
      return path('M118 64L211 48V62L118 80Z', glass, edge, 2) + renderGlass('flask', v, effect, inline, view)
    case 'gasWash':
      return (
        renderGlass('wide', v, effect, inline, view) +
        path('M52 177V16H12M87 75V15H129', 'none', edge, 10) +
        path('M52 177V16H12M87 75V15H129', 'none', '#e5f5ff', 6)
      )
    case 'dripBottle':
      if (inline && v && !v.sealed) return renderGlass('bottle', v, effect, true, view)
      return (
        renderGlass('bottle', v, effect, inline, view) +
        rect(62, 41, 11, 173, 5, glass, edge, 1.7) +
        rect(52, 2, 31, 44, 15, u('red')) +
        rect(38, 36, 59, 24, 6, rubber)
      )

    case 'lamp':
    case 'burner':
      return (
        (on
          ? `<g class="fire">${path('M65 55C33 43 71 21 69 1C85 25 90 47 65 55Z', u('fire')) + oval(67, 43, 7, 13, '#fffbc1')}</g>`
          : rect(47, 4, 40, 60, 11, glass, edge, 2) + path('M54 12v36', 'none', white, 4)) +
        path(
          'M55 49H79V80C86 101 129 102 130 147Q133 173 67 173Q2 173 4 147C5 107 48 96 55 80Z',
          glass,
          edge,
          2,
        ) +
        path('M11 132Q66 120 123 132L126 148Q126 167 67 168Q8 168 8 148Z', '#a7d6f492', edge) +
        path('M67 49q-5 49 4 71T80 160', 'none', '#9d8569', 6) +
        path('M22 126L44 104M16 136v8', 'none', white, 6) +
        rect(48, 57, 38, 22, 5, china, edge, 2) +
        rect(51, 50, 32, 11, 3, rubber)
      )
    case 'tripod':
      return (
        path('M29 24L8 160M81 30V137M133 24L154 160', 'none', '#4c5c6e', 10) +
        oval(81, 23, 76, 17, 'none', '#414f60', 8)
      )
    case 'stand':
      return (
        rect(4, 303, 182, 20, 6, rubber) +
        rect(30, 3, 11, 302, 4, steel, edge) +
        path('M35 72H135M35 208H76', 'none', '#566473', 9) +
        rect(19, 59, 36, 23, 4, rubber) +
        rect(19, 192, 36, 26, 4, rubber) +
        oval(126, 77, 31, 8, 'none', '#465977', 8) +
        oval(126, 210, 55, 13, 'none', '#465977', 6)
      )
    case 'mesh':
      return (
        path('M4 64L26 6H132L152 64Z', '#bac6d0', '#344454', 3) +
        many(20, (i) =>
          path(`M${5 + i * 7.6} 62L${27 + i * 5.4} 7M${4 + i} ${62 - i * 2.8}H${151 - i}`, 'none', '#6a798a'),
        ) +
        oval(78, 37, 37, 21, '#f3eee6')
      )
    case 'wire':
    case 'hose':
      return (
        path('M9 104V26Q9 7 27 7H139Q151 7 151 21V80', 'none', key === 'hose' ? '#cf832b' : edge, 13) +
        path('M9 104V26Q9 7 27 7H139Q151 7 151 21V80', 'none', key === 'hose' ? '#ffd478' : '#e5f6ff', 8)
      )
    case 'timer':
    case 'clock':
      return (
        rect(49, 3, 21, 35, 7, steel) +
        oval(59, 77, 56, 56, '#fff', '#36465a', 6) +
        many(12, (i) => trans(rect(58, 30, 3, 9, 1, edge), `rotate(${i * 30} 59 77)`)) +
        path('M59 46V77L80 90', 'none', '#f15450', 4)
      )
    case 'ph':
    case 'litmus':
      return (
        rect(2, 13, 120, 65, 4, '#fffbeb', '#d8ad5c', 2) +
        many(10, (i) => rect(7 + i * 11, 20, 10, 15, 0, `hsl(${i * 30},75%,56%)`)) +
        font(key === 'ph' ? 'pH 1 – 14' : 'LITMUS', 63, 55, 16, '#504938', 'middle') +
        trans(rect(33, 64, 89, 13, 2, key === 'ph' ? '#ffd365' : '#9f78ea'), 'rotate(-18 100 25)')
      )
    case 'thermo':
      return (
        rect(6, 3, 18, 214, 9, glass, edge, 2) +
        marks(8, 194, 42, 4.5, 5, 1, 0) +
        rect(13, 98, 5, 123, 2, '#ec4444') +
        oval(15, 219, 11, 13, u('red'))
      )
    case 'tongs':
      return (
        many(2, (i) =>
          trans(
            oval(19, 32, 15, 28, 'none', '#77899d', 7) + path('M22 61L78 164l-14 39', 'none', '#8798a9', 8),
            i ? 'translate(91) scale(-1 1)' : '',
          ),
        ) + oval(45, 108, 6, 6, steel)
      )
    case 'stopper':
      return path('M4 10H72L62 49Q37 55 14 49Z', rubber) + oval(38, 10, 34, 8, '#4d5864')
    case 'clip':
      return rect(4, 9, 125, 13, 4, wood) + rect(4, 30, 125, 13, 4, wood) + rect(59, 5, 22, 42, 4, steel)
    case 'spoon':
    case 'combust': {
      const s = v && solids(v)[0]
      return (
        rect(22, 3, 9, 140, 5, steel) +
        oval(26, 151, 22, key === 'spoon' ? 37 : 15, steel, '#67788c', 1.5) +
        path('M12 145q3 -19 11 -23m9 57q11 -7 11 -22', 'none', '#f4faff', 2) +
        (s
          ? many(14, (i) =>
              oval(
                13 + ((i * 7) % 27),
                137 + ((i * 9) % 29),
                2 + (i % 3),
                2.5,
                db[s].color || '#f9fbff',
                '#617a973f',
              ),
            )
          : '')
      )
    }
    case 'brush':
      return rect(19, 5, 6, 182, 2, steel) + many(21, (i) => rect(2, 90 + 4 * i, 40, 2, 1, edge))
    case 'rod':
      return rect(2, 3, 13, 225, 6, glass, edge, 2) + path('M7 8v212', 'none', '#fff', 2)
    case 'condenser':
      return (
        path('M31 202L9 219M54 66L76 50', 'none', edge, 12) +
        rect(22, 35, 42, 200, 14, glass, edge, 2) +
        rect(35, 4, 15, 263, 6, glass, edge, 2)
      )
    case 'paper':
      if (!v?.folded && !v?.holder)
        return (
          oval(62, 48, 56, 36, '#fdfdfb', '#aeb9c8', 2) + path('M8 48H112M62 15V82', 'none', '#dbe1e8', 1)
        )
      return (
        path('M3 31Q59 -24 119 31L62 94Z', china, edge, 2) +
        path('M6 30Q60 80 118 30L62 94Z', white, edge, 1) +
        path('M22 33L62 89l19 -45M69 54l-7 34', 'none', '#b2bac5', 1) +
        (v && solids(v)[0] ? oval(61, 58, 19, 9, db[solids(v)[0]].color || '#d8ccab', '#9b8c75') : '')
      )
    case 'electro':
      return (
        rect(4, 12, 139, 58, 7, rubber) +
        rect(18, 25, 111, 33, 4, '#acdcde') +
        font('−   DC   +', 75, 47, 18, '#223341', 'middle') +
        many(
          2,
          (i) =>
            rect(35 + i * 62, 70, 16, 80, 2, steel) + rect(30 + i * 62, 59, 26, 22, 4, i ? u('red') : blue),
        )
      )
    case 'balance':
    case 'hotplate':
      return (
        rect(4, 28, 176, 52, 8, china, edge, 2) +
        oval(92, 25, 80, 20, steel, edge) +
        oval(92, 21, 77, 18, on ? '#fd8358' : '#d0dce7', edge) +
        rect(24, 50, 84, 23, 3, '#c5efd9', edge) +
        font(key === 'balance' ? '0.00 g' : '°C', 96, 67, 16, '#3d5860', 'end') +
        rect(121, 52, 18, 17, 3, blue) +
        rect(145, 52, 18, 17, 3, u('red'))
      )
    case 'splint':
      return (
        rect(6, 5, 10, 161, 3, wood) +
        oval(11, 8, 5, 8, v?.reading === '木条熄灭' ? '#625a52' : '#f44') +
        (on ? `<g class="fire">${path('M11 11C-4 8 8-8 12-25Q32 9 11 11Z', u('fire'))}</g>` : '')
      )
    case 'flame':
      return (
        rect(9, 80, 14, 113, 5, blue) + rect(14, 20, 3, 76, 2, steel) + oval(15, 13, 8, 10, 'none', edge, 3)
      )
    case 'wash':
      return (
        path('M67 57V20H120L138 32', 'none', '#85afd0', 11) +
        rect(8, 61, 117, 150, 20, china, edge) +
        rect(36, 39, 60, 24, 6, blue) +
        font('H₂O', 68, 150, 24, '#27589d', 'middle')
      )
    default:
      return ''
  }
}
export const Artwork = memo(function Artwork({
  kind,
  v,
  part,
  effect,
  inlineControls,
  view,
  overlays = false,
}: {
  kind: string
  v?: Vessel
  effect?: { entry?: Effect; result?: Effect; serial?: number }
  inlineControls?: boolean
  part?: 'back' | 'front'
  view?: GlassView
  overlays?: boolean
}) {
  const id = useId().replace(/[^A-Za-z0-9_-]/g, '') + '-',
    d = devices[kind]
  if (!d) return null
  if (kind === 'gasBag') {
    if (overlays) return null
    const contents = v ? gases(v) : []
    const total = v ? contents.reduce((n, s) => n + v.mix[s], 0) : 0.7
    const swell = 0.22 + (0.78 * total) / (total + 0.25)
    const color = contents.map((s) => db[s].color).find(Boolean) || '#8ed5ff'
    return (
      <svg viewBox="0 0 135 104" width="100%" height="100%" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}film`} x2=".2" y2="1">
            <stop stopColor="#f5fcff" stopOpacity=".85" />
            <stop offset=".5" stopColor={color} stopOpacity=".82" />
            <stop offset="1" stopColor="#498bc2" stopOpacity=".75" />
          </linearGradient>
        </defs>
        <g className="bagMembrane" style={{ transform: `scaleY(${swell})` }}>
          <path
            d="M54 14Q20 14 10 43Q0 75 23 91Q67 113 111 91Q135 75 125 43Q115 14 81 14Z"
            fill={`url(#${id}film)`}
            stroke="#4082b3"
            strokeWidth="2.4"
          />
          <path
            d="M17 64Q13 79 30 88Q68 105 105 88Q122 79 118 64"
            fill="none"
            stroke="#417eae"
            strokeOpacity=".42"
            strokeDasharray="2 2"
          />
          {!!total && v && (
            <text x="67" y="71" textAnchor="middle" fill="#236293" fontSize="23" fontWeight="650">
              ∞
            </text>
          )}
          <path
            d="M26 36Q14 50 21 64M30 32L41 27M29 87Q67 98 107 85"
            fill="none"
            stroke="#ffffffc0"
            strokeWidth="4"
          />
        </g>
        {[31, 104].map((x) => (
          <g key={x}>
            <path d={`M${x} 29V10`} stroke="#467297" strokeWidth="8" strokeLinecap="round" />
            <rect
              x={x - 10}
              y="3"
              width="20"
              height="11"
              rx="3"
              fill="#cfe5f7"
              stroke="#467297"
              strokeWidth="2"
            />
          </g>
        ))}
      </svg>
    )
  }
  const overlayGlass = [
    'beaker',
    'tube',
    'flask',
    'cylinder',
    'dropper',
    'round',
    'jar',
    'funnel',
    'evap',
    'water',
    'bottle',
    'wide',
    'amber',
    'vol',
    'buret',
    'rubberBuret',
    'pipette',
    'flat',
    'distill',
    'sep',
    'long',
    'glass',
    'crucible',
    'dripBottle',
    'gasWash',
    'suction',
    'twoNeck',
    'sideTube',
    'mortar',
  ].includes(kind)
  const body = overlays
    ? overlayGlass
      ? kind === 'mortar'
        ? trans(renderGlass('evap', v, effect, true, view, true), 'translate(0 58)')
        : renderGlass(glassKey(kind), v, effect, true, view, true)
      : ['lamp', 'burner', 'match', 'matchstick', 'splint'].includes(kind)
        ? tool(kind, v?.on, v, effect, inlineControls, view)
            .match(/<g class="fire">.*?<\/g>|<path d="M12 35[^>]*\/>/g)
            ?.join('') || ''
        : kind === 'syringe'
          ? marks(19, 174, 16, 6.2, 4, (v?.cap || 20) / 5, 0)
          : kind === 'thermo'
            ? marks(8, 194, 42, 4.5, 5, 1, 0)
            : kind === 'wash'
              ? font('H₂O', 68, 150, 24, '#27589d', 'middle')
              : kind === 'electro'
                ? font('−   DC   +', 75, 47, 18, '#223341', 'middle')
                : kind === 'meter'
                  ? font('pH', 32, 47, 15, '#455c51', 'middle')
                  : kind === 'bath'
                    ? font(v?.on ? '80 °C' : '25 °C', 82, 85, 15, '#324e47', 'middle')
                    : kind === 'balance' || kind === 'hotplate'
                      ? font(kind === 'balance' ? '0.00 g' : '°C', 66, 64, 13, '#3d5860', 'middle')
                      : ''
    : kind === 'rack'
      ? !part
        ? rack(false) + rack(true)
        : rack(part === 'front')
      : tool(kind, v?.on, v, effect, inlineControls, view) ||
        renderGlass(kind, v, effect, inlineControls, view)
  const auxiliaryFire =
    !overlayGlass && !view?.receiving && kind === 'combust' && effect?.result?.flameColor
      ? `<g data-animation="reaction-flame" class="reactionFlame" fill="${effect.result.flameColor}">
        <path d="M${d.width / 2} 151q-25 -4 -6 -22q5 -5 6 -19q27 36 0 41z"/>
      </g>`
      : ''
  const auxiliaryReaction =
    !overlayGlass && !view?.receiving && effect?.result
      ? reactionDetails(
          effect.result,
          {
            cx: d.width / 2,
            lipY: d.height * 0.72,
            base: d.height * 0.84,
            mouth: Math.max(5, d.width * 0.18),
            radius: () => d.width * 0.34,
          },
          d.height * 0.8,
          !!v?.vol,
          v?.sealed,
        )
      : ''
  return (
    <svg
      key={effect?.serial}
      viewBox={`0 0 ${d.width} ${d.height}`}
      width="100%"
      height="100%"
      aria-hidden="true"
      className={view?.squeeze ? 'squeezingGlass' : undefined}
      style={{ overflow: 'visible', display: 'block' }}
      dangerouslySetInnerHTML={{
        __html: `<defs>${defs}</defs>${body}${auxiliaryFire}${auxiliaryReaction}`.replaceAll('@', id),
      }}
    />
  )
})
