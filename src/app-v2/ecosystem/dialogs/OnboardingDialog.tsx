import { useState } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, Database, FlaskConical, Gauge, Sparkles } from 'lucide-react'
import { actions, useV2 } from '../../state/store'
import { Modal } from './Modal'

interface OnboardingStep { title: string; body: string; icon: React.ReactNode; tips: string[] }

const STEPS: OnboardingStep[] = [
  {
    title: '欢迎来到知微化学 2.0',
    body: '这是一个可计算的化学实验台：每一步操作都通过 core-sim 的真实物理化学求解器推进，实验现象来自反应规则、平衡、动力学与相平衡计算。',
    icon: <Sparkles size={20} />,
    tips: ['左侧选器材与试剂，中间是 3D 实验台，右侧是属性、日志与操作面板。', '所有实验状态保存在 WorldState 中，自动保存到本机，可随时撤销/重做。'],
  },
  {
    title: '摆放器材与添加试剂',
    body: '在左侧“器材”面板点击烧杯、锥形瓶、漏斗、分液漏斗等放到台面；再在“试剂”面板搜索并点击试剂（支持中文、拼音、化学式），输入体积、质量或物质的量后确认添加。',
    icon: <FlaskConical size={20} />,
    tips: ['固体按克（g）称量，液体按毫升（mL）与浓度加入，气体按毫摩尔（mmol）加入。', '点击台面上的器材可选中，右侧“属性”面板提供加热、密封、过滤、分液、传感器等操作。'],
  },
  {
    title: '观察现象与记录数据',
    body: '添加试剂或加热后，留意日志中的气泡、沉淀、变色、温度变化与合规提醒；打开“传感器”弹窗可为容器接入温度、pH、压强、电导率、电压传感器，实时绘制曲线并导出 CSV/SVG。',
    icon: <Gauge size={20} />,
    tips: ['沉淀、气体、分层等现象会同时出现在日志与事件统计中。', '违规操作会记入合规记录并扣分，报告会汇总这些信息。'],
  },
  {
    title: '课程任务与实验报告',
    body: '打开“课程”查看任务列表与实时进度，点击“一键准备”载入演示世界；“报告”会把器材、日志、合规、传感器和任务完成情况汇总为 Markdown/HTML，可复制、下载或打印。',
    icon: <BookOpen size={20} />,
    tips: ['任务验收基于 core-sim 语义规则，不绑定具体容器编号，删除重建同款容器仍可判定通过。'],
  },
  {
    title: '保存、分享与扩展',
    body: '实验自动保存；在“控制台”可以把当前实验存入本机归档、导入/导出 JSON、生成分享链接；“插件”支持安装 `.nblab-pack.json` 扩展包，新增物种与反应规则会立即参与模拟。',
    icon: <Database size={20} />,
    tips: ['分享链接使用 URL hash（#v2=…）携带实验场景，打开链接会自动载入。', '随时可在“帮助”或“设置”中重新查看本引导。'],
  },
]

const ONBOARDED_KEY = 'zhiwei.v2.onboarded'

function markOnboarded(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(ONBOARDED_KEY, '1')
  } catch {
    /* ignored */
  }
}

/** 首次引导：5 步介绍器材、试剂、观察、任务与保存分享。 */
export function OnboardingDialog() {
  const rawStep = useV2((s) => s.onboardingStep)
  const stepIndex = rawStep >= 0 && rawStep < STEPS.length ? rawStep : 0
  const step = STEPS[stepIndex]
  const [finished, setFinished] = useState(false)

  const finish = () => {
    markOnboarded()
    setFinished(true)
    actions.setUi({ onboardingStep: 99, dialog: null })
    actions.toast('引导完成，开始你的第一个实验吧！', 'success')
  }
  const skip = () => {
    markOnboarded()
    setFinished(true)
    actions.setUi({ onboardingStep: 99, dialog: null })
    actions.toast('已跳过新手引导，可随时在帮助中重新查看', 'info')
  }
  const prev = () => {
    if (stepIndex > 0) actions.setUi({ onboardingStep: stepIndex - 1 })
  }
  const next = () => {
    if (stepIndex >= STEPS.length - 1) finish()
    else actions.setUi({ onboardingStep: stepIndex + 1 })
  }

  const footer = (
    <div className="v2-onboardingActions">
      <button type="button" className="v2-btn" data-v2-action="onboarding-skip" aria-label="跳过引导" onClick={skip}>
        跳过引导
      </button>
      <div className="v2-onboardingNav">
        <button type="button" className="v2-btn" data-v2-action="onboarding-prev" aria-label="上一步" disabled={stepIndex === 0} onClick={prev}>
          <ChevronLeft size={15} /> 上一步
        </button>
        {stepIndex >= STEPS.length - 1 ? (
          <button type="button" className="v2-btn v2-btnPrimary" data-v2-action="onboarding-finish" aria-label="完成引导" onClick={finish}>
            完成引导 <ChevronRight size={15} />
          </button>
        ) : (
          <button type="button" className="v2-btn v2-btnPrimary" data-v2-action="onboarding-next" aria-label="下一步" onClick={next}>
            下一步 <ChevronRight size={15} />
          </button>
        )}
      </div>
    </div>
  )

  return (
    <Modal
      name="onboarding"
      title="新手引导"
      subtitle={`第 ${stepIndex + 1} / ${STEPS.length} 步${finished ? ' · 已完成' : ''}`}
      icon={<Sparkles size={18} />}
      size="md"
      footer={footer}
    >
      <div className="v2-onboardingBody" data-v2-role="onboarding-step" data-step={stepIndex}>
        <div className="v2-onboardingIcon" aria-hidden="true">
          {step.icon}
        </div>
        <h3>{step.title}</h3>
        <p className="v2-onboardingText">{step.body}</p>
        <ul className="v2-onboardingTips">
          {step.tips.map((tip, index) => (
            <li key={index}>{tip}</li>
          ))}
        </ul>
        <div className="v2-onboardingDots" role="tablist" aria-label="引导步骤">
          {STEPS.map((item, index) => (
            <button
              key={item.title}
              type="button"
              role="tab"
              aria-selected={index === stepIndex}
              aria-label={`第 ${index + 1} 步：${item.title}`}
              className={index === stepIndex ? 'isActive' : ''}
              onClick={() => actions.setUi({ onboardingStep: index })}
            />
          ))}
        </div>
      </div>
    </Modal>
  )
}
