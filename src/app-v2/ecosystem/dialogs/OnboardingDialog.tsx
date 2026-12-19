import { useState } from 'react'
import { Atom, Box, ChevronLeft, ChevronRight, Database, FlaskConical, Gauge, Sparkles } from 'lucide-react'
import { actions, useV2 } from '../../state/store'
import { Modal } from './Modal'

interface OnboardingStep { title: string; body: string; icon: React.ReactNode; tips: string[] }

const STEPS: OnboardingStep[] = [
  {
    title: '欢迎来到知微化学 2.0',
    body: '这是一个面向自由探究的 3D 化学实验台：每一步倾倒、加热、过滤、分液与滴定都由物理化学引擎实时计算，呈现真实的变色、沉淀、气泡与热量变化。',
    icon: <Sparkles size={20} />,
    tips: [
      '中间是可自由旋转缩放的 3D 实验台，右侧是可收起的器材与试剂架。',
      '实验进度自动保存在本机浏览器中，随时支持撤销与重做。',
    ],
  },
  {
    title: '像真实实验一样直接操作',
    body: '从右侧架把器材或试剂瓶直接拖到台面；拖动容器到另一容器上方即可倾倒液体，靠近铁架台或加热源时会自动磁吸就位。',
    icon: <FlaskConical size={20} />,
    tips: [
      '右键点击任意容器，可快速打开/关闭瓶塞、旋开活塞、点燃加热源或清空容器。',
      '如需在未放酒精灯时快速升温，可在“设置”中开启“快捷加热辅助”。',
    ],
  },
  {
    title: '非阻塞实时传感器与微观视图',
    body: '打开“实时传感器”或“微观粒子视图”时，面板会以悬浮小窗停靠在台面一侧，你可以继续操作容器，同步观察 pH/温度/电导率/压强/电压曲线与离子微粒运动。',
    icon: <Gauge size={20} />,
    tips: [
      '传感器支持一键导出 CSV 数据表与 SVG 矢量曲线图。',
      '观察焰色反应时，可开启“蓝色钴玻璃”光学滤光以消除钠黄光干扰。',
    ],
  },
  {
    title: '3D 晶体结构实验室',
    body: '内置氯化钠、氯化铯、金刚石、石墨、干冰、二氧化硅、铜、铁、镁、氟化钙与冰等 11 种经典晶胞模型，帮助你直观理解空间点阵。',
    icon: <Box size={20} />,
    tips: [
      '支持在球棍模型与比例堆积模型间一键切换，并可半透明隐藏外壳。',
      '可高亮中心原子配位数，并播放均摊法原子计数动画。',
    ],
  },
  {
    title: '实验报告、归档与扩展',
    body: '实验结束后，打开“实验报告”即可汇总器材、试剂、反应方程式、现象与传感器数据并导出 Markdown/HTML 或打印；在“控制台”可归档或生成分享链接。',
    icon: <Database size={20} />,
    tips: [
      '打开“插件”可导入自定义试剂与反应规则包，自动校验元素与电荷守恒。',
      '随时可在“帮助”或“设置”中重新查看本引导。',
    ],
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

/** 首次引导：5 步介绍自由实验台直觉操作、传感器、微观与晶体工具、报告与分享。 */
export function OnboardingDialog() {
  const rawStep = useV2((s) => s.onboardingStep)
  const stepIndex = rawStep >= 0 && rawStep < STEPS.length ? rawStep : 0
  const step = STEPS[stepIndex]
  const [finished, setFinished] = useState(false)

  const finish = () => {
    markOnboarded()
    setFinished(true)
    actions.setUi({ onboardingStep: 99, dialog: null })
    actions.toast('引导完成，开始自由探索化学世界吧！', 'success')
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
            开始实验 <ChevronRight size={15} />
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
      icon={<Atom size={18} />}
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
