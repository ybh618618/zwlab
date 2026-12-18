import { useState } from 'react'
import { BookOpen, Check, ChevronRight, ChartNoAxesCombined, Lightbulb, RotateCcw, X } from 'lucide-react'
import { hasBottleCap } from '../model/engine'
import { findTextbook, textbooks, type TextbookStep } from '../model/textbook'
import {
  byId,
  commit,
  coolVessel,
  fillToMark,
  get,
  pick,
  pourDialog,
  set,
  setBottleCap,
  useLab,
  show,
  mountApparatus,
  stageHeat,
  toggleLamp,
  startTextbook,
  toast,
} from '../model/store'
import { IconBtn } from './Common'

const labels: Record<TextbookStep['action']['kind'], string> = {
  transfer: '设置转移',
  tool: '选择作用对象',
  link: '启用连接工具',
  mount: '装配器材',
  heat: '布置热源',
  fill: '加水定容',
  cool: '移入冷水槽',
  titrate: '打开滴定面板',
}
function prepare(a: TextbookStep['action']) {
  const { lab } = get()
  if (!byId(lab, a.to) || ('from' in a && !byId(lab, a.from)))
    return toast('本步所需的器材已移除，可以重置实验。')
  if (a.kind === 'link') set({ tool: 'link', source: 0 })
  else {
    set({ tool: 'select', source: 0 })
    if (a.kind === 'mount') mountApparatus(a.from, a.to)
    else if (a.kind === 'heat') {
      if (byId(lab, a.to)?.heatSource !== a.from) stageHeat(a.from, a.to)
      else if (!byId(lab, a.from)?.on) toggleLamp(a.from)
    } else if (a.kind === 'transfer') pourDialog(a.from, a.mode, a.to)
    else if (a.kind === 'tool') {
      pick(a.from)
      show('tool', { target: a.to })
    } else {
      pick(a.to)
      if (a.kind === 'fill') fillToMark(a.to)
      else if (a.kind === 'cool') coolVessel(a.to, a.via)
      else show(a.kind)
    }
  }
}
export function TextbookGuide({ id, index }: { id: string; index: number }) {
  const preset = findTextbook(id)!
  const step = preset.steps[index]
  const capped = useLab((s) => {
    const action = step?.action
    const id = action?.kind === 'transfer' ? action.from : action?.kind === 'fill' ? action.via : 0
    const item = byId(s.lab, id)
    return item?.sealed && hasBottleCap(item) ? item : undefined
  })
  const [collapsed, collapse] = useState(false)
  const [hint, showHint] = useState(false)
  const titration = preset.steps.find((step) => step.action.kind === 'titrate')
  const next = textbooks[textbooks.indexOf(preset) + 1]
  return (
    <section className={`guide textbookGuide floating${step ? '' : ' done'}`} aria-label="课本实验步骤">
      <div className="textbookGuideHead">
        {step ? <BookOpen size={16} /> : <Check size={17} />}
        <b>{step ? `${preset.grade} · 操作步骤` : '实验完成'}</b>
        <span className="stepCount">
          {Math.min(index + 1, preset.steps.length)} / {preset.steps.length}
        </span>
        <button aria-expanded={!collapsed} onClick={() => collapse(!collapsed)}>
          {collapsed ? '展开' : '收起'}
        </button>
        <IconBtn
          label="退出课本实验"
          onClick={() =>
            commit((l) => {
              delete l.textbook
            })
          }
        >
          <X size={15} />
        </IconBtn>
      </div>
      {!collapsed && (
        <>
          <progress aria-label="已完成的步骤" value={index} max={preset.steps.length} />
          {step ? (
            <div className="textbookGuideBody" key={index}>
              <p aria-live="polite">{step.title}</p>
              {capped && <span className="muted capHint">先打开「{capped.name}」的瓶盖。</span>}
              {!hint && <span className="muted">{step.hint}</span>}
              {hint && (
                <span className="muted">
                  {step.hint}
                  {a11yHint(step.action)}
                </span>
              )}
              <div className="stepActions">
                <button
                  className="secondary"
                  onClick={() => (capped ? setBottleCap(capped.id, false) : prepare(step.action))}
                >
                  {capped ? '开瓶盖' : labels[step.action.kind]} <ChevronRight size={14} />
                </button>
                <IconBtn
                  label={hint ? '收起操作提示' : '更多操作提示'}
                  aria-pressed={hint}
                  onClick={() => showHint(!hint)}
                >
                  <Lightbulb size={16} />
                </IconBtn>
                <IconBtn
                  label="重置实验"
                  onClick={() => {
                    showHint(false)
                    startTextbook(id)
                  }}
                >
                  <RotateCcw size={15} />
                </IconBtn>
              </div>
            </div>
          ) : (
            <div className="textbookGuideBody">
              <p aria-live="polite">{preset.result}</p>
              <div className="stepActions">
                <button
                  className="secondary"
                  onClick={() => (next ? startTextbook(next.id) : show('courses'))}
                >
                  {next ? '下一个实验' : '返回实验目录'}
                  <ChevronRight size={14} />
                </button>
                {titration && (
                  <IconBtn label="查看滴定曲线" onClick={() => prepare(titration.action)}>
                    <ChartNoAxesCombined size={16} />
                  </IconBtn>
                )}
                {next && (
                  <button
                    className="icon"
                    title="预制实验目录"
                    aria-label="预制实验目录"
                    onClick={() => show('courses')}
                  >
                    <BookOpen size={15} />
                  </button>
                )}
                <IconBtn
                  label="重置实验"
                  onClick={() => {
                    showHint(false)
                    startTextbook(id)
                  }}
                >
                  <RotateCcw size={15} />
                </IconBtn>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
function a11yHint(action: TextbookStep['action']) {
  if (action.kind === 'transfer') return ' 也可以直接打开转移面板，核对容器和体积后再确认。'
  if (action.kind === 'tool') return ' 不方便拖拽时，可点「选择作用对象」并确认。'
  return ''
}
