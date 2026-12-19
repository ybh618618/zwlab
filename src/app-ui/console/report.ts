import { chemicals as db, round, rules } from '../../model/chemistry'
import { liquids, pH, ids } from '../../model/engine'
import { formatEquation, massFractionPercent, molarityOf, formatNumber } from '../domain/units'
import { vesselPressureKPa } from '../state/sensors'
import type { Lab } from '../state/schema'
import type { EquationSymbol } from '../state/types'
import { escapeXml } from './thumbnail'

export type ReportOptions = {
  lab: Lab
  initial?: Lab | null
  thumbnail?: string
  generatedAt?: string
  author?: string
  equationSymbol?: EquationSymbol
  scientificNotation?: boolean
  complianceScore?: number
  complianceIssues?: string[]
  studentConclusion?: string
  elapsedMs?: number
}

export type SafetyAssessment = { score: number; maxScore: number; grade: string; issues: string[] }

/** Heuristic classroom compliance grade derived from the log trail (not a real safety audit). */
export function assessLabCompliance(lab: Lab): SafetyAssessment {
  const issues: string[] = []
  let penalty = 0
  for (const log of lab.logs) {
    const text = log.text
    if (/爆炸|中毒死亡|模拟事故/.test(text) && log.type === 'incident') {
      penalty += 35
      issues.push(text)
    } else if (/毒气泄漏/.test(text)) {
      penalty += 15
      issues.push(text)
    } else if (/不规范操作/.test(text)) {
      penalty += 10
      issues.push(text)
    }
  }
  const score = Math.max(0, 100 - Math.min(100, penalty))
  const grade = score >= 90 ? '优秀' : score >= 75 ? '良好' : score >= 60 ? '合格' : '需改进'
  return { score, maxScore: 100, grade, issues }
}

function contentsText(lab: Lab, vesselId: number, symbol: EquationSymbol) {
  const v = lab.items.find((item) => item.id === vesselId)
  if (!v) return '—'
  const parts: string[] = []
  for (const s of ids(v)) {
    const c = db[s]
    if (!c) continue
    const phase = c.phase === 's' ? '固' : c.phase === 'g' ? '气' : c.phase === 'aq' ? '水溶液' : '液'
    if (['aq', 'l'].includes(c.phase) && v.vol > 0) {
      parts.push(
        `${c.name}（${phase}）${formatNumber(molarityOf(v, s), false)} mol/L · ${massFractionPercent(v, s)} wt%`,
      )
    } else parts.push(`${c.name}（${phase}）${formatNumber(v.mix[s], false)} mmol`)
  }
  if (v.vol > 0 && !liquids(v).length) parts.push(`水 ${round(v.vol)} mL`)
  for (const ind of (v as any).indicators || (v.indicator ? [v.indicator] : [])) parts.push(`指示剂 ${ind}`)
  const metrics = [`${round(v.vol)} mL`, `${round(v.temp, 1)} ℃`, `pH ≈ ${pH(v) ?? '—'}`]
  const p = vesselPressureKPa(v)
  if (p != null) metrics.push(`${p} kPa`)
  void symbol
  return parts.join('；') + (parts.length ? `｜${metrics.join(' · ')}` : metrics.join(' · '))
}

export function initialStateFor(_lab: Lab, initial?: Lab | null): Lab | null {
  return initial || null
}

function curveSvg(lab: Lab, width = 520, height = 210) {
  const points = lab.curve?.points || []
  if (!points.length) return ''
  const maxX = Math.max(1, ...points.map(([x]) => x))
  const coords = points
    .map(([x, y]) => `${(28 + (x / maxX) * (width - 42)).toFixed(1)},${(height - 24 - (y / 14) * (height - 40)).toFixed(1)}`)
    .join(' ')
  return (
    `<svg class="report-curve" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="100%" height="100%" fill="#fff"/>` +
    `<line x1="28" y1="${height - 24}" x2="${width - 8}" y2="${height - 24}" stroke="#9db3cc"/>` +
    `<line x1="28" y1="12" x2="28" y2="${height - 24}" stroke="#9db3cc"/>` +
    `<polyline points="${coords}" fill="none" stroke="#2b6ee8" stroke-width="2.5"/>` +
    `<text x="${width / 2}" y="${height - 6}" font-size="11" text-anchor="middle" fill="#456">加入体积 / mL</text>` +
    `<text x="10" y="14" font-size="11" fill="#456">pH</text>` +
    `</svg>`
  )
}

export function buildMarkdownReport(opts: ReportOptions): string {
  const { lab, initial, thumbnail, author, equationSymbol = '→' } = opts
  const generatedAt = opts.generatedAt || new Date().toLocaleString()
  const assessment = assessLabCompliance(lab)
  const complianceScore = opts.complianceScore ?? assessment.score
  const conclusion = opts.studentConclusion ?? lab.notes ?? ''
  const lines: string[] = []
  lines.push(`# ${lab.name} · 知微化学实验报告`, '')
  lines.push('## 一、基本信息', '')
  lines.push(`- 实验名称：${lab.name}`)
  lines.push(`- 生成时间：${generatedAt}`)
  if (author) lines.push(`- 实验人：${author}`)
  lines.push(`- 器材数量：${lab.items.length} 件`)
  lines.push(`- 仿真经过时间：${((opts.elapsedMs ?? lab.timeMs ?? 0) / 1000).toFixed(1)} s`)
  lines.push('')
  lines.push('## 二、台面截图', '')
  if (thumbnail) lines.push(`![台面截图](${thumbnail})`, '')
  else lines.push('（未附台面截图）', '')
  lines.push('## 三、初态与终态', '')
  lines.push('| 器材 | 初态内容物 | 终态内容物 |')
  lines.push('| --- | --- | --- |')
  const initialItems = initial?.items || []
  for (const v of lab.items) {
    const before = initialItems.find((item) => item.id === v.id)
    const beforeText = before ? contentsText(initial!, before.id, equationSymbol) : '—'
    lines.push(`| ${v.name} (#${v.id}) | ${beforeText.replace(/\|/g, '/')} | ${contentsText(lab, v.id, equationSymbol).replace(/\|/g, '/')} |`)
  }
  lines.push('')
  lines.push('## 四、过程曲线', '')
  if (lab.curve?.points?.length) {
    lines.push('| 加入体积 / mL | pH |', '| --- | --- |')
    for (const [x, y] of lab.curve.points.filter((_, i) => i === 0 || i === lab.curve!.points.length - 1 || i % Math.max(1, Math.floor(lab.curve!.points.length / 20)) === 0))
      lines.push(`| ${round(x, 2)} | ${round(y, 2)} |`)
  } else lines.push('本次实验未记录滴定曲线。')
  lines.push('')
  lines.push('## 五、方程式与现象时间轴', '')
  const timeline = [...lab.logs].reverse()
  if (!timeline.length) lines.push('暂无操作记录。')
  for (const log of timeline) {
    const eq = log.rule != null && rules[log.rule] ? `　${formatEquation(rules[log.rule].eq, equationSymbol)}` : ''
    lines.push(`- ${log.time}　${log.text}${eq}`)
  }
  lines.push('')
  lines.push('## 六、规范评分', '')
  lines.push(`- 得分：${complianceScore} / 100（${assessment.grade}）`)
  const issues = opts.complianceIssues ?? assessment.issues
  if (issues.length) for (const issue of issues.slice(0, 8)) lines.push(`- 扣分项：${issue}`)
  else lines.push('- 未记录明显不规范操作')
  lines.push('')
  lines.push('## 七、学生结论', '')
  lines.push(conclusion || '（未填写）')
  lines.push('')
  lines.push('> 本报告来自虚拟实验，模拟数据不用于实际实验。')
  return lines.join('\n')
}

export function buildPrintableHtmlReport(opts: ReportOptions): string {
  const { lab, initial, thumbnail, author, equationSymbol = '→' } = opts
  const generatedAt = opts.generatedAt || new Date().toLocaleString()
  const assessment = assessLabCompliance(lab)
  const complianceScore = opts.complianceScore ?? assessment.score
  const conclusion = opts.studentConclusion ?? lab.notes ?? ''
  const initialItems = initial?.items || []
  const rows = lab.items
    .map((v) => {
      const before = initialItems.find((item) => item.id === v.id)
      return `<tr><td>${escapeXml(v.name)} (#${v.id})</td><td>${escapeXml(before ? contentsText(initial!, before.id, equationSymbol) : '—')}</td><td>${escapeXml(contentsText(lab, v.id, equationSymbol))}</td></tr>`
    })
    .join('')
  const timeline = [...lab.logs]
    .reverse()
    .map((log) => {
      const eq = log.rule != null && rules[log.rule] ? ` <code>${escapeXml(formatEquation(rules[log.rule].eq, equationSymbol))}</code>` : ''
      return `<li><time>${escapeXml(log.time)}</time> ${escapeXml(log.text)}${eq}</li>`
    })
    .join('')
  const issues = opts.complianceIssues ?? assessment.issues
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${escapeXml(lab.name)} · 实验报告</title>
<style>
  body { font-family: -apple-system, "Microsoft YaHei", sans-serif; color: #1f344e; margin: 28px auto; max-width: 860px; line-height: 1.6; }
  h1 { border-bottom: 2px solid #2b6ee8; padding-bottom: 8px; }
  h2 { margin-top: 24px; color: #23466e; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border: 1px solid #c9d7e8; padding: 6px 8px; vertical-align: top; text-align: left; }
  th { background: #eef5fd; }
  img { max-width: 100%; border: 1px solid #c9d7e8; border-radius: 8px; }
  .meta { color: #526a85; font-size: 13px; }
  .score { font-size: 18px; font-weight: 700; }
  @media print { body { margin: 0; } h1, h2 { break-after: avoid; } tr, li { break-inside: avoid; } }
</style>
</head>
<body>
<h1>${escapeXml(lab.name)} · 知微化学实验报告</h1>
<p class="meta">生成时间：${escapeXml(generatedAt)}${author ? `　实验人：${escapeXml(author)}` : ''}　器材数量：${lab.items.length} 件　仿真经过时间：${((opts.elapsedMs ?? lab.timeMs ?? 0) / 1000).toFixed(1)} s</p>
<h2>一、台面截图</h2>
${thumbnail ? `<img src="${escapeXml(thumbnail)}" alt="台面截图" />` : '<p class="meta">未附台面截图</p>'}
<h2>二、初态与终态</h2>
<table><thead><tr><th>器材</th><th>初态内容物</th><th>终态内容物</th></tr></thead><tbody>${rows}</tbody></table>
<h2>三、过程曲线</h2>
${curveSvg(lab) || '<p class="meta">本次实验未记录滴定曲线。</p>'}
<h2>四、方程式与现象时间轴</h2>
<ul>${timeline || '<li>暂无操作记录</li>'}</ul>
<h2>五、规范评分</h2>
<p class="score">${complianceScore} / 100（${assessment.grade}）</p>
${issues.length ? `<ul>${issues.slice(0, 8).map((issue) => `<li>扣分项：${escapeXml(issue)}</li>`).join('')}</ul>` : '<p>未记录明显不规范操作</p>'}
<h2>六、学生结论</h2>
<p>${escapeXml(conclusion || '（未填写）')}</p>
<hr />
<p class="meta">本报告来自虚拟实验，模拟数据不用于实际实验。</p>
</body>
</html>`
}

export function downloadTextFile(name: string, body: string, mime = 'text/plain;charset=utf-8') {
  if (typeof document === 'undefined') return false
  const url = URL.createObjectURL(new Blob([body], { type: mime }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return true
}

export function openPrintableReport(opts: ReportOptions) {
  if (typeof window === 'undefined') return
  const html = buildPrintableHtmlReport(opts)
  const win = window.open('', '_blank')
  if (!win) {
    downloadTextFile(`${opts.lab.name}-report.html`, html, 'text/html;charset=utf-8')
    return
  }
  win.document.write(html)
  win.document.close()
  win.focus()
  setTimeout(() => {
    try {
      win.print()
    } catch {
      /* ignore */
    }
  }, 250)
}
