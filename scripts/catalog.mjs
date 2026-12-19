// Generate inventories independently of the offline runtime, using core-sim as the source of truth.
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  logLevel: 'silent',
  appType: 'custom',
  server: { middlewareMode: true },
})
let core
try {
  core = await server.ssrLoadModule('/src/core-sim/index.ts')
} finally {
  await server.close()
}
const { ALL_SPECIES, APPARATUS_SPECS, RULES_V2, INDICATORS, getSpecies } = core
mkdirSync('docs', { recursive: true })
function csv(name, headers, rows) {
  const output = [headers, ...rows]
    .map((row) => row.map((value) => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(','))
    .join('\r\n')
  writeFileSync('docs/' + name + '.csv', '\ufeff' + output + '\r\n')
}
const speciesName = (id) => getSpecies(id)?.name ?? id
const names = (side) => Object.keys(side).map(speciesName).join('、')
const CATEGORY_LABEL = {
  redox: '氧化还原',
  decomposition: '分解',
  combustion: '燃烧',
  electrolysis: '电解',
  organic: '有机',
  complex: '络合',
  precipitation: '沉淀',
  neutralization: '中和',
}
const condition = (r) => {
  const bits = []
  if (r.requiresIgnition) bits.push('点燃')
  if (r.requiresElectrolysis) bits.push('通电')
  if (r.requiresLight) bits.push('光照')
  if (typeof r.minTempC === 'number' && r.minTempC > 25) bits.push('加热 ≥' + r.minTempC + '℃')
  if (typeof r.maxTempC === 'number') bits.push('≤' + r.maxTempC + '℃')
  if (r.catalyst?.length) bits.push('催化剂 ' + r.catalyst.map(speciesName).join('、'))
  if (r.medium && r.medium !== 'any') bits.push('介质 ' + r.medium)
  return bits.join(' / ') || '常温'
}
const hints = (r) => {
  const h = r.observationHints ?? {}
  return [
    h.coating ? '表面附着/镀层' : '',
    h.flameColor ? '焰色 ' + h.flameColor : '',
    h.explosionRisk ? '风险 ' + h.explosionRisk : '',
  ]
    .filter(Boolean)
    .join('；')
}
csv(
  '反应清单',
  ['序号', '类别', '方程式', '条件', '反应物', '产物', '模拟现象与注释', '额外观察模板'],
  RULES_V2.map((r, index) => [
    index + 1,
    CATEGORY_LABEL[r.category] ?? r.category,
    r.equation ?? names(r.lhs) + ' → ' + names(r.rhs),
    condition(r),
    names(r.lhs),
    names(r.rhs),
    hints(r),
    r.reversible ? '可逆 logK25=' + r.reversible.logK25 : '',
  ]),
)
csv(
  '试剂清单',
  ['名称', '化学式', '分组', '模型形态'],
  [
    ...ALL_SPECIES.map((s) => [s.name, s.formula, s.group ?? '', s.phase]),
    ...Object.values(INDICATORS).map((i) => [i.name, '', '指示剂', '溶液']),
  ],
)
csv(
  '器材清单',
  ['名称', '分类', '默认容量（mL）', '功能'],
  Object.values(APPARATUS_SPECS).map((d) => [d.name, d.group, d.cap || '', d.help]),
)
console.log(
  `catalog: ${RULES_V2.length} reactions, ${ALL_SPECIES.length + Object.keys(INDICATORS).length} reagents, ${Object.keys(APPARATUS_SPECS).length} apparatus`,
)
