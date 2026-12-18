import { it, expect } from 'vitest'
import { chemicals, rules, type Amounts } from '../src/model/chemistry'
function count(side: Amounts) {
  const atoms: Amounts = {}
  function parse(s: string, k: number) {
    for (const m of s.matchAll(/(?:([A-Z][a-z]?)|\(([^)]+)\))(\d*)/g)) {
      const n = k * +(m[3] || 1)
      if (m[1]) atoms[m[1]] = (atoms[m[1]] || 0) + n
      else parse(m[2], n)
    }
  }
  for (const [key, n] of Object.entries(side))
    for (const part of key.split(':')[0].split('·'))
      parse(part.replace(/^\d+/, ''), n * +(part.match(/^\d+/)?.[0] || 1))
  return atoms
}
it('每条规则原子守恒', () => {
  console.log(Object.keys(chemicals).length, '种试剂', rules.length, '条反应')
  for (const r of rules) expect(count(r.lhs), r.eq).toEqual(count(r.rhs))
})
