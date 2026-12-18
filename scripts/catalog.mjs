// Generate inventories independently of the offline runtime (Node 22.18+).
import { mkdirSync, writeFileSync } from 'node:fs'
import { chemicals, indicators, condition, rules } from '../src/model/chemistry.ts'
import { devices } from '../src/model/apparatus.ts'
mkdirSync('docs', { recursive: true })
function csv(name, headers, rows) {
  const output = [headers, ...rows]
    .map((row) => row.map((value) => '"' + String(value).replaceAll('"', '""') + '"').join(','))
    .join('\r\n')
  writeFileSync('docs/' + name + '.csv', '\ufeff' + output + '\r\n')
}
const names = (side) =>
  Object.keys(side)
    .map((k) => chemicals[k].name)
    .join('、')
csv(
  '反应清单',
  ['序号', '类别', '方程式', '条件', '反应物', '产物', '模拟现象与注释', '额外观察模板'],
  rules.map((r) => [
    r.id + 1,
    r.type,
    r.eq,
    condition(r),
    names(r.lhs),
    names(r.rhs),
    r.note,
    r.observation || '',
  ]),
)
csv(
  '试剂清单',
  ['名称', '化学式', '分组', '模型形态'],
  [
    ...Object.values(chemicals).map((c) => [c.name, c.formula, c.group, c.phase]),
    ...Object.values(indicators).map((name) => [name, '', '指示剂', '溶液']),
  ],
)
csv(
  '器材清单',
  ['名称', '分类', '默认容量（mL）', '功能'],
  Object.values(devices).map((d) => [d.name, d.group, d.cap || '', d.help]),
)
