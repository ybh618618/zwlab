import { useState } from 'react'
import { Copy, Download, FileText, Printer, RefreshCw } from 'lucide-react'
import { useV2 } from '../../state/store'
import { Modal } from './Modal'
import { buildExperimentReport, reportFileName, reportSummary, type ExperimentReport } from '../report'
import { activeV2Task, evaluateV2Task } from '../tasks'
import { copyText, downloadTextFile, formatDateTime, printHTML } from '../dom'
import { loadV2Extras } from '../settings'

interface ReportSnapshot {
  report: ExperimentReport
}

/** Capture the current store world/logs/events into an immutable report snapshot. */
function makeSnapshot(): ReportSnapshot {
  const state = useV2.getState()
  const { world, logs, events, past } = state
  const extras = loadV2Extras()
  const task = activeV2Task(world)
  const evaluation = task ? evaluateV2Task(task, world, { logs: logs.map((entry) => ({ text: entry.text })), events, states: [...past, world] }) : null
  const report = buildExperimentReport({
    world,
    logs: logs.map((entry) => ({ atMs: entry.atMs, text: entry.text, severity: entry.severity })),
    events,
    task: task && evaluation ? { id: task.id, title: task.title, passed: evaluation.passed, pending: evaluation.pending.map((item) => item.description) } : null,
    equationSymbols: extras.equationSymbols,
    scientificNotation: extras.scientificNotation,
  })
  return { report }
}

/** 实验报告：预览 + 打印 + 复制/下载 Markdown 与 HTML。 */
export function ReportDialog() {
  const [snapshot, setSnapshot] = useState<ReportSnapshot>(() => makeSnapshot())
  const [status, setStatus] = useState('')
  const report = snapshot.report

  const refresh = () => {
    setSnapshot(makeSnapshot())
    setStatus('已刷新报告快照为当前实验状态。')
  }

  const handleCopy = async (format: 'md' | 'html') => {
    const ok = await copyText(format === 'md' ? report.markdown : report.html)
    setStatus(ok ? `已复制 ${format === 'md' ? 'Markdown' : 'HTML'} 到剪贴板。` : '复制失败，请展开下方 Markdown 源码手动选择复制。')
  }

  const handleDownload = (format: 'md' | 'html') => {
    const text = format === 'md' ? report.markdown : report.html
    const filename = reportFileName(report, format)
    const downloaded = downloadTextFile(filename, text, format === 'md' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8')
    setStatus(downloaded ? `已下载：${filename}` : '下载不可用，请使用“复制”按钮保存内容。')
  }

  const handlePrint = () => {
    const ok = printHTML(report.html, report.title)
    setStatus(ok ? '已打开打印预览（若未弹出，请检查浏览器弹窗拦截）。' : '当前环境不支持打印预览。')
  }

  return (
    <Modal
      name="report"
      title="实验报告"
      subtitle="内容来自当前 WorldState、操作日志、合规记录、传感器数据与课程任务评估"
      icon={<FileText size={18} />}
      size="lg"
    >
      <div className="v2-reportToolbar">
        <button type="button" className="v2-btn v2-btnSmall" data-v2-action="report-refresh" aria-label="刷新报告" onClick={refresh}>
          <RefreshCw size={14} /> 刷新报告
        </button>
        <button type="button" className="v2-btn v2-btnSmall" data-v2-action="report-copy-md" aria-label="复制 Markdown" onClick={() => { void handleCopy('md') }}>
          <Copy size={14} /> 复制 Markdown
        </button>
        <button type="button" className="v2-btn v2-btnSmall" data-v2-action="report-copy-html" aria-label="复制 HTML" onClick={() => { void handleCopy('html') }}>
          <Copy size={14} /> 复制 HTML
        </button>
        <button type="button" className="v2-btn v2-btnSmall" data-v2-action="report-download-md" aria-label="下载 Markdown" onClick={() => handleDownload('md')}>
          <Download size={14} /> 下载 MD
        </button>
        <button type="button" className="v2-btn v2-btnSmall" data-v2-action="report-download-html" aria-label="下载 HTML" onClick={() => handleDownload('html')}>
          <Download size={14} /> 下载 HTML
        </button>
        <button type="button" className="v2-btn v2-btnSmall v2-btnPrimary" data-v2-action="report-print" aria-label="打印报告" onClick={handlePrint}>
          <Printer size={14} /> 打印
        </button>
      </div>
      {status ? (
        <p className="v2-statusText" role="status" data-v2-role="report-status">
          {status}
        </p>
      ) : null}
      <div className="v2-reportPreview" data-v2-role="report-preview">
        <div className="v2-reportDoc">
          <h3>{report.title}</h3>
          <p className="v2-reportMeta">
            {report.worldName} · 生成于 {formatDateTime(report.generatedAt)} · {reportSummary(report)}
          </p>
          {report.sections.map((section, index) => (
            <section key={section.heading} className="v2-reportSection">
              <h4>
                {index + 1}. {section.heading}
              </h4>
              {section.lines.length ? (
                <ul>
                  {section.lines.map((line, lineIndex) => (
                    <li key={lineIndex}>{line}</li>
                  ))}
                </ul>
              ) : null}
              {section.table ? (
                <div className="v2-tableWrap">
                  <table>
                    <thead>
                      <tr>
                        {section.table.columns.map((column, columnIndex) => (
                          <th key={columnIndex}>{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.length === 0 ? (
                        <tr>
                          <td colSpan={section.table.columns.length}>（无数据）</td>
                        </tr>
                      ) : (
                        section.table.rows.map((row, rowIndex) => (
                          <tr key={rowIndex}>
                            {row.map((cell, cellIndex) => (
                              <td key={cellIndex}>{cell}</td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ))}
        </div>
      </div>
      <details className="v2-details" data-v2-role="report-markdown-details">
        <summary>查看 Markdown 源码</summary>
        <pre className="v2-codePreview" data-v2-role="report-markdown">
          {report.markdown}
        </pre>
      </details>
      <p className="v2-hint">提示：报告基于打开或点击“刷新报告”时的实验状态快照生成；继续操作实验后请刷新再复制/打印。</p>
    </Modal>
  )
}
