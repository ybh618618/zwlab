// Pure-TS periodic table used by core-sim (no DOM/React/Three dependencies).
const symbols = 'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ')
const masses = '1.008 4.003 6.94 9.012 10.81 12.011 14.007 15.999 18.998 20.18 22.99 24.305 26.982 28.085 30.974 32.06 35.45 39.948 39.098 40.078 44.956 47.867 50.942 51.996 54.938 55.845 58.933 58.693 63.546 65.38 69.723 72.63 74.922 78.971 79.904 83.798 85.468 87.62 88.906 91.224 92.906 95.95 98 101.07 102.91 106.42 107.87 112.41 114.82 118.71 121.76 127.6 126.9 131.29 132.91 137.33 138.91 140.12 140.91 144.24 145 150.36 151.96 157.25 158.93 162.5 164.93 167.26 168.93 173.05 174.97 178.49 180.95 183.84 186.21 190.23 192.22 195.08 196.97 200.59 204.38 207.2 208.98 209 210 222 223 226 227 232.04 231.04 238.03 237 244 243 247 247 251 252 257 258 259 266 267 268 269 270 269 278 281 282 285 286 289 290 293 294'.split(' ').map(Number)
export const ATOMIC_MASS: Record<string, number> = Object.fromEntries(symbols.map((s, i) => [s, masses[i]]))
export const ELEMENT_SYMBOLS = symbols

const SUBSCRIPTS: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  'ₙ': '', '⁻': '', '⁺': '', '−': '',
}

function normalizeFormula(formula: string): string {
  return formula.split(':')[0].replace(/[₀-₉ₙ⁻⁺−]/g, (ch) => SUBSCRIPTS[ch] ?? '')
}

/**
 * Recursive formula parser. Supports hydrates (·), leading coefficients, nested ()
 * and [] groups, and unicode subscripts used by display formulas (C₆H₁₀O₅ → C6H10O5).
 */
export function parseFormulaUnits(formula: string): Record<string, number> {
  const clean = normalizeFormula(formula)
  const parseSeq = (s: string, from: number, stop?: string): [Record<string, number>, number] => {
    const out: Record<string, number> = {}
    let i = from
    while (i < s.length) {
      const ch = s[i]
      if (ch === stop) return [out, i + 1]
      if (ch === '(' || ch === '[') {
        const [inner, next] = parseSeq(s, i + 1, ch === '(' ? ')' : ']')
        i = next
        let digits = ''
        while (i < s.length && s[i] >= '0' && s[i] <= '9') digits += s[i++]
        const mult = digits ? Number(digits) : 1
        for (const [el, n] of Object.entries(inner)) out[el] = (out[el] ?? 0) + n * mult
      } else if (ch >= 'A' && ch <= 'Z') {
        let sym = ch
        i++
        if (i < s.length && s[i] >= 'a' && s[i] <= 'z') sym += s[i++]
        let digits = ''
        while (i < s.length && s[i] >= '0' && s[i] <= '9') digits += s[i++]
        out[sym] = (out[sym] ?? 0) + (digits ? Number(digits) : 1)
      } else {
        i++
      }
    }
    return [out, i]
  }
  const out: Record<string, number> = {}
  for (const rawPart of clean.split('·')) {
    const leadMatch = rawPart.match(/^(\d+)/)
    const lead = leadMatch ? Number(leadMatch[1]) : 1
    const body = leadMatch ? rawPart.slice(leadMatch[1].length) : rawPart
    const [units] = parseSeq(body, 0)
    for (const [el, n] of Object.entries(units)) out[el] = (out[el] ?? 0) + n * lead
  }
  return out
}

export function formulaMolarMass(formula: string): number {
  const units = parseFormulaUnits(formula)
  let total = 0
  for (const [el, n] of Object.entries(units)) total += (ATOMIC_MASS[el] ?? 0) * n
  return total
}

/** Format a formula with unicode subscripts while preserving hydrate stoichiometry. */
export function formatFormula(id: string): string {
  const sub = (s: string) => s.replace(/(?<!·\d*)\d/g, (n) => '₀₁₂₃₄₅₆₇₈₉'[+n])
  return sub(id.split(':')[0])
}
const symbol =
  `H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og`.split(
    ' ',
  )
const cn = `氢氦锂铍硼碳氮氧氟氖钠镁铝硅磷硫氯氩钾钙钪钛钒铬锰铁钴镍铜锌镓锗砷硒溴氪铷锶钇锆铌钼锝钌铑钯银镉铟锡锑碲碘氙铯钡镧铈镨钕钷钐铕钆铽镝钬铒铥镱镥铪钽钨铼锇铱铂金汞铊铅铋钋砹氡钫镭锕钍镤铀镎钚镅锔锫锎锿镄钔锘铹𬬻𬭊𬭳𬭛𬭶鿏𫟼𬬭鿔鿭𫓧镆𫟷鿬鿫`
const mass =
  `1.008 4.003 6.94 9.012 10.81 12.011 14.007 15.999 18.998 20.18 22.99 24.305 26.982 28.085 30.974 32.06 35.45 39.948 39.098 40.078 44.956 47.867 50.942 51.996 54.938 55.845 58.933 58.693 63.546 65.38 69.723 72.63 74.922 78.971 79.904 83.798 85.468 87.62 88.906 91.224 92.906 95.95 98 101.07 102.91 106.42 107.87 112.41 114.82 118.71 121.76 127.6 126.9 131.29 132.91 137.33 138.91 140.12 140.91 144.24 145 150.36 151.96 157.25 158.93 162.5 164.93 167.26 168.93 173.05 174.97 178.49 180.95 183.84 186.21 190.23 192.22 195.08 196.97 200.59 204.38 207.2 208.98 209 210 222 223 226 227 232.04 231.04 238.03 237 244 243 247 247 251 252 257 258 259 266 267 268 269 270 269 278 281 282 285 286 289 290 293 294 294`
    .split(' ')
    .map(Number)
export const elements = symbol.map((s, i) => {
  const z = i + 1,
    row = [2, 10, 18, 36, 54, 86, 118].findIndex((e) => e >= z) + 1,
    offset = [0, 2, 10, 18, 36, 54, 86][row - 1],
    j = z - offset,
    inner = row >= 6 && j >= 3 && j <= 17,
    col = inner
      ? j + 1
      : row === 1 && j === 2
        ? 18
        : row < 4 && j > 2
          ? j + 10
          : row > 5 && j > 17
            ? j - 14
            : j,
    kind = inner
      ? row === 6
        ? '镧系'
        : '锕系'
      : col === 18
        ? '稀有气体'
        : col === 17
          ? '卤素'
          : [1, 6, 7, 8, 15, 16, 34].includes(z)
            ? '其他非金属'
            : [5, 14, 32, 33, 51, 52].includes(z)
              ? '类金属'
              : col === 1
                ? '碱金属'
                : col === 2
                  ? '碱土金属'
                  : col <= 12
                    ? '过渡金属'
                    : '其他金属'
  return { s, z, row, col, inner, kind, m: mass[i], name: Array.from(cn)[i] }
})
export function molar(formula: string) {
  function sum(s: string): number {
    return [...s.matchAll(/(?:([A-Z][a-z]?)|\(([^)]+)\))(\d*)/g)].reduce(
      (a, m) => a + (m[1] ? mass[symbol.indexOf(m[1])] : sum(m[2])) * +(m[3] || 1),
      0,
    )
  }
  return formula
    .split(':')[0]
    .split('·')
    .reduce((a, s) => a + sum(s) * +(s.match(/^\d+/)?.[0] || 1), 0)
}