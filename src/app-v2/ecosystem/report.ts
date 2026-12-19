import { computePH, getSpecies, type SimEvent, type WorldState } from '../../core-sim'
import { formatClock, formatDateTime, safeFileName } from './dom'
import { formatEquation, formatNumber, type V2EquationSymbols } from './settings'
import { collectSensorChannels, formatSensorValue, sensorKindSpec } from './sensors'

export interface ReportLogEntry { atMs?: number; text: string; severity?: string }

export interface ReportTaskInfo {
  id?: string
  title: string
  passed: boolean
  pending: string[]
}

export interface ReportInput {
  world: WorldState
  logs?: ReadonlyArray<ReportLogEntry>
  events?: readonly SimEvent[]
  task?: ReportTaskInfo | null
  generatedAt?: number
  equationSymbols?: V2EquationSymbols
  scientificNotation?: boolean
}

export interface ReportTable { columns: string[]; rows: string[][] }

export interface ReportSection {
  heading: string
  lines: string[]
  table?: ReportTable
}

export interface ExperimentReport {
  title: string
  worldName: string
  generatedAt: number
  markdown: string
  html: string
  sections: ReportSection[]
  stats: { vessels: number; species: number; logs: number; events: number; compliance: number; sensorChannels: number; sensorSamples: number }
}

const EVENT_LABEL: Record<string, string> = {
  precipitation: '沉淀生成',
  dissolution: '溶解',
  'gas-evolve': '气泡/气体生成',
  'gas-flow': '气体流动',
  'phase-boil': '沸腾',
  'phase-split': '分层',
  extraction: '萃取',
  'reaction-progress': '反应进行',
  explosion: '爆炸',
  'vessel-crack': '容器破裂',
  'glass-crack': '玻璃破裂',
  spill: '洒出',
  'suck-back-alert': '倒吸风险',
  'compliance-violation': '违规操作',
}

const SEVERITY_TEXT: Record<string, string> = { info: '提示', warning: '警告', danger: '严重' }

export function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char)
}

function speciesText(id: string): string {
  const spec = getSpecies(id)
  return spec ? `${spec.name}（${spec.formula}）` : id
}

function formatMmol(mmol: number, scientific: boolean): string {
  if (!Number.isFinite(mmol)) return '—'
  if (scientific && mmol !== 0 && (Math.abs(mmol) < 0.001 || Math.abs(mmol) >= 100000)) return `${formatNumber(mmol, true)} mmol`
  const digits = Math.abs(mmol) >= 100 ? 1 : Math.abs(mmol) >= 1 ? 2 : 4
  return `${formatNumber(mmol, false, digits)} mmol`
}

function phaseSpecies(species: Record<string, number>, scientific: boolean, limit = 8): string {
  const entries = Object.entries(species).filter(([, mmol]) => mmol > 1e-9)
  if (!entries.length) return '—'
  const shown = entries.slice(0, limit).map(([id, mmol]) => `${speciesText(id)} ${formatMmol(mmol, scientific)}`)
  if (entries.length > limit) shown.push(`等 ${entries.length} 种`)
  return shown.join('、')
}

function vesselStatus(vessel: WorldState['vessels'][number]): string {
  const parts: string[] = [vessel.sealed ? '密封' : '敞口']
  if (vessel.heat?.active) parts.push('加热中')
  if (vessel.probe?.active) parts.push(`已接${sensorKindSpec(vessel.probe.kind).label}传感器`)
  if (vessel.legacy?.cracked === true) parts.push('已破损')
  return parts.join(' · ')
}

function vesselRows(world: WorldState, scientific: boolean): string[][] {
  return world.vessels.map((vessel) => {
    const chem = vessel.chem
    const ph = computePH(vessel)
    const thermal = [`${formatNumber(chem.temperatureC, scientific, 1)} °C`, `${formatNumber(chem.pressureKPa > 0 ? chem.pressureKPa : 101.3, scientific, 1)} kPa`, ph !== null ? `pH ${formatNumber(ph, false, 2)}` : 'pH —'].join(' / ')
    const liquid: string[] = []
    if (chem.aqueous && chem.aqueous.volumeMl > 1e-9) liquid.push(`水相 ${formatNumber(chem.aqueous.volumeMl, false, 1)} mL：${phaseSpecies(chem.aqueous.species, scientific)}`)
    if (chem.organic && chem.organic.volumeMl > 1e-9) liquid.push(`有机相 ${formatNumber(chem.organic.volumeMl, false, 1)} mL：${phaseSpecies(chem.organic.species, scientific)}`)
    const solids = chem.solids.length ? chem.solids.map((solid) => `${speciesText(solid.speciesId)} ${formatMmol(solid.mmol, scientific)}`).join('、') : '—'
    const gases = Object.keys(chem.gasMmol).length ? phaseSpecies(chem.gasMmol, scientific) : '—'
    return [
      `#${vessel.id}`,
      `${vessel.name}（${vessel.key}）`,
      vesselStatus(vessel),
      thermal,
      liquid.length ? liquid.join('；') : '—',
      solids,
      gases,
    ]
  })
}

function collectEquations(logs: ReadonlyArray<ReportLogEntry>, events: readonly SimEvent[], symbols: V2EquationSymbols): string[] {
  const found = new Set<string>()
  const consider = (text: string | undefined) => {
    if (!text) return
    if (!text.includes('→') && !text.includes('⇌') && !text.includes('->') && !text.includes('<=>')) return
    found.add(formatEquation(text.trim(), symbols))
    if (found.size >= 8) return
  }
  for (const log of logs) consider(log.text)
  for (const event of events) consider(event.message)
  return [...found].slice(0, 8)
}

function eventSummary(events: readonly SimEvent[]): string[] {
  const counts = new Map<string, number>()
  for (const event of events) {
    if (!EVENT_LABEL[event.type]) continue
    counts.set(event.type, (counts.get(event.type) ?? 0) + 1)
  }
  if (!counts.size) return []
  return [...counts.entries()].map(([type, count]) => `${EVENT_LABEL[type]} ×${count}`)
}

function markdownTable(table: ReportTable): string {
  const cell = (value: string) => value.replace(/\|/g, '\\|').replace(/\n/g, ' ') || ' '
  const header = `| ${table.columns.map(cell).join(' | ')} |`
  const divider = `| ${table.columns.map(() => '---').join(' | ')} |`
  const rows = table.rows.map((row) => `| ${row.map(cell).join(' | ')} |`)
  return [header, divider, ...rows].join('\n')
}

function renderMarkdown(title: string, world: WorldState, generatedAt: number, sections: ReportSection[]): string {
  const lines: string[] = [`# ${title}`, '', `> 实验名称：${world.name}　｜　生成时间：${formatDateTime(generatedAt)}　｜　实验时长：${formatClock(world.timeMs)}`, '']
  sections.forEach((section, index) => {
    lines.push(`## ${index + 1}. ${section.heading}`, '')
    for (const line of section.lines) lines.push(`- ${line}`)
    if (section.table) {
      lines.push('', markdownTable(section.table), '')
    } else {
      lines.push('')
    }
  })
  return lines.join('\n').trimEnd() + '\n'
}

function renderHTML(title: string, world: WorldState, generatedAt: number, sections: ReportSection[]): string {
  const style = [
    'body{font-family:"Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif;color:#1c2b3a;margin:0;padding:28px 34px;line-height:1.65;background:#fff}',
    'h1{font-size:22px;margin:0 0 6px;color:#0f3f66}',
    '.meta{font-size:12px;color:#5b6f85;margin-bottom:18px;border-bottom:1px solid #d9e4ef;padding-bottom:12px}',
    'h2{font-size:15px;margin:20px 0 8px;color:#0f5fa8;border-left:3px solid #2b93e8;padding-left:8px}',
    'ul{margin:4px 0 10px;padding-left:20px}',
    'li{font-size:13px;margin:2px 0}',
    'table{border-collapse:collapse;width:100%;font-size:12px;margin:6px 0 12px}',
    'th,td{border:1px solid #c9d8e6;padding:5px 7px;text-align:left;vertical-align:top}',
    'th{background:#eef5fc;color:#0f3f66}',
    '@media print{body{padding:10mm}}',
  ].join('\n')
  const body: string[] = [`<h1>${escapeHtml(title)}</h1>`, `<div class="meta">实验名称：${escapeHtml(world.name)} ｜ 生成时间：${escapeHtml(formatDateTime(generatedAt))} ｜ 实验时长：${escapeHtml(formatClock(world.timeMs))}</div>`]
  sections.forEach((section, index) => {
    body.push(`<h2>${index + 1}. ${escapeHtml(section.heading)}</h2>`)
    if (section.lines.length) body.push(`<ul>${section.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`)
    if (section.table) {
      const head = `<tr>${section.table.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('')}</tr>`
      const rows = section.table.rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')
      body.push(`<table><thead>${head}</thead><tbody>${rows}</tbody></table>`)
    }
  })
  return `<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>${escapeHtml(title)}</title>\n<style>\n${style}\n</style>\n</head>\n<body>\n${body.join('\n')}\n</body>\n</html>\n`
}

/** Build a complete experiment report (markdown + printable HTML) from the authoritative world state. */
export function buildExperimentReport(input: ReportInput): ExperimentReport {
  const { world } = input
  const generatedAt = input.generatedAt ?? Date.now()
  const symbols = input.equationSymbols ?? 'unicode'
  const scientific = input.scientificNotation === true
  const logs = input.logs ?? []
  const events = input.events ?? []
  const title = '知微化学 2.0 · 实验报告'
  const worldName = world.name || '未命名实验'

  const vesselTable: ReportTable = {
    columns: ['编号', '器材', '状态', '温度 / 压强 / pH', '液相与物种', '固相', '气相'],
    rows: vesselRows(world, scientific),
  }

  const speciesCount = world.vessels.reduce((sum, vessel) => {
    const chem = vessel.chem
    const ids = new Set<string>([
      ...Object.keys(chem.aqueous?.species ?? {}),
      ...Object.keys(chem.organic?.species ?? {}),
      ...Object.keys(chem.gasMmol),
      ...chem.solids.map((solid) => solid.speciesId),
    ])
    ids.forEach((id) => {
      if ((chem.aqueous?.species[id] ?? 0) > 1e-9 || (chem.organic?.species[id] ?? 0) > 1e-9 || (chem.gasMmol[id] ?? 0) > 1e-9 || chem.solids.some((solid) => solid.speciesId === id && solid.mmol > 1e-9)) sum += 1
    })
    return sum
  }, 0)

  const sections: ReportSection[] = []

  const purpose: string[] = [`实验名称：${worldName}`, `实验时长：${formatClock(world.timeMs)}（模拟时间），时间倍率 ×${world.timeScale}`]
  if (input.task) {
    purpose.push(`课程任务：${input.task.title}（${input.task.passed ? '已通过' : '未通过'}）`)
    if (!input.task.passed && input.task.pending.length) purpose.push(`待完成条件：${input.task.pending.join('；')}`)
  } else {
    purpose.push('实验类型：自由探究实验（未设置课程任务）')
  }
  if (world.notes?.trim()) purpose.push(`实验备注：${world.notes.trim()}`)
  sections.push({ heading: '实验目的与任务', lines: purpose })

  sections.push({
    heading: '实验器材与试剂',
    lines: world.vessels.length ? [`共使用 ${world.vessels.length} 件器材、${speciesCount} 种物种。`] : ['当前实验台没有器材。'],
    ...(world.vessels.length ? { table: vesselTable } : {}),
  })

  const procedure: string[] = []
  if (logs.length) {
    procedure.push(`操作记录（${logs.length} 条，按时间顺序）：`)
    const ordered = [...logs].sort((a, b) => (a.atMs ?? 0) - (b.atMs ?? 0))
    for (const entry of ordered) {
      const stamp = typeof entry.atMs === 'number' ? `[${formatClock(entry.atMs)}] ` : ''
      const severity = entry.severity && entry.severity !== 'info' ? `（${SEVERITY_TEXT[entry.severity] ?? entry.severity}）` : ''
      procedure.push(`${stamp}${formatEquation(entry.text, symbols)}${severity}`)
    }
  } else {
    procedure.push('尚无操作日志记录。')
  }
  const summary = eventSummary(events)
  if (summary.length) procedure.push(`现象事件统计：${summary.join('、')}。`)
  const equations = collectEquations(logs, events, symbols)
  if (equations.length) procedure.push(`涉及的反应方程式：${equations.join('；')}`)
  sections.push({ heading: '实验步骤与现象记录', lines: procedure })

  const compliance = world.compliance ?? []
  const penalty = compliance.reduce((sum, record) => sum + (record.penalty || 0), 0)
  const complianceLines = compliance.length
    ? [`共记录 ${compliance.length} 条合规与安全事件，累计扣分 ${formatNumber(penalty, false, 0)} 分。`]
    : ['未记录到违规操作，实验过程符合安全规范。']
  const complianceTable: ReportTable | undefined = compliance.length
    ? {
        columns: ['时间', '等级', '项目', '说明', '扣分'],
        rows: compliance.map((record) => [formatClock(record.atMs), SEVERITY_TEXT[record.severity] ?? record.severity, record.title, record.detail, String(record.penalty)]),
      }
    : undefined
  sections.push({ heading: '合规与安全记录', lines: complianceLines, ...(complianceTable ? { table: complianceTable } : {}) })

  const channels = collectSensorChannels(world)
  const sampleTotal = channels.reduce((sum, channel) => sum + channel.count, 0)
  const sensorLines = channels.length
    ? channels.map((channel) => {
        const spec = sensorKindSpec(channel.kind)
        const range = channel.min !== undefined && channel.max !== undefined ? `，范围 ${formatSensorValue(channel.kind, channel.min, scientific)} ~ ${formatSensorValue(channel.kind, channel.max, scientific)}` : ''
        const latest = channel.latest !== undefined ? `，末值 ${formatSensorValue(channel.kind, channel.latest, scientific)}` : ''
        return `${channel.label}：${channel.count} 个采样点${latest}${range}（${spec.unit || '无量纲'}）`
      })
    : ['未记录传感器数据（可在“传感器”弹窗中开启采样后重新生成报告）。']
  sections.push({ heading: '传感器数据', lines: sensorLines })

  const taskLines: string[] = []
  if (input.task) {
    taskLines.push(`课程任务：${input.task.title}`)
    taskLines.push(input.task.passed ? '完成状态：已通过全部验收条件。' : `完成状态：未通过（尚有 ${input.task.pending.length} 项待完成）。`)
    for (const item of input.task.pending) taskLines.push(`待完成：${item}`)
  } else {
    taskLines.push('本实验为自由探究，未设置课程任务。')
  }
  sections.push({ heading: '任务完成情况', lines: taskLines })

  const conclusion: string[] = []
  conclusion.push(`本实验共使用 ${world.vessels.length} 件器材，记录 ${logs.length} 条操作、${events.length} 条现象事件、${sampleTotal} 个传感器采样点。`)
  if (input.task) conclusion.push(input.task.passed ? `课程任务“${input.task.title}”已达成。` : `课程任务“${input.task.title}”尚未全部达成，请根据待完成条件继续探究。`)
  if (compliance.length) conclusion.push(`实验过程中出现 ${compliance.length} 条安全提示，需在下次实验中注意规范操作。`)
  if (world.notes?.trim()) conclusion.push(`实验者备注：${world.notes.trim()}`)
  conclusion.push('（请结合实验现象补充结论、误差分析与改进建议。）')
  sections.push({ heading: '实验结论与反思', lines: conclusion })

  const stats = {
    vessels: world.vessels.length,
    species: speciesCount,
    logs: logs.length,
    events: events.length,
    compliance: compliance.length,
    sensorChannels: channels.length,
    sensorSamples: sampleTotal,
  }
  return {
    title,
    worldName,
    generatedAt,
    sections,
    stats,
    markdown: renderMarkdown(title, world, generatedAt, sections),
    html: renderHTML(title, world, generatedAt, sections),
  }
}

export function reportToMarkdown(report: ExperimentReport): string {
  return report.markdown
}

export function reportToHTML(report: ExperimentReport): string {
  return report.html
}

export function reportFileName(report: ExperimentReport, ext: 'md' | 'html'): string {
  return `${safeFileName(report.worldName, 'zhiwei-report')}-实验报告.${ext}`
}

/** Compact one-line summary used in the report dialog header. */
export function reportSummary(report: ExperimentReport): string {
  const { stats } = report
  return `${stats.vessels} 件器材 · ${stats.logs} 条日志 · ${stats.events} 条事件 · ${stats.compliance} 条合规记录 · ${stats.sensorChannels} 个传感器通道`
}
