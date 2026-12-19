import { X } from 'lucide-react'
import { set, useLab } from '../state'

export const ONBOARDING_STEPS = [
  { title: '取用器材与试剂', body: '从右侧器材库点击或拖动器材与药品到实验台；可搜索中文名、俗名、化学式、全拼或首字母（如 ls → 硫酸）。' },
  { title: '混合与倾倒', body: '把一个容器拖到另一个容器上，按提示上拉滑块控制用量；点击器材右侧的属性面板查看读数、浓度和快捷操作。' },
  { title: '观察现象与连接装置', body: '点燃酒精灯、连接导气管、检测气体。顶部的「微观与晶体」可查看粒子与晶体视图，「传感器记录仪」可绘制多通道曲线。' },
  { title: '保存、分享与报告', body: '「实验控制台」提供文件夹、回收站、搜索与 .nblab.json 导入导出；实验报告可导出 Markdown 与打印友好的 HTML。' },
]

export function Onboarding() {
  const step = useLab((s) => s.onboardingStep)
  const done = useLab((s) => s.onboardingDone)
  if (done || step >= ONBOARDING_STEPS.length) return null
  const current = ONBOARDING_STEPS[step]
  const finish = () => set({ onboardingStep: ONBOARDING_STEPS.length, onboardingDone: true })
  return (
    <div className="onboarding floating" role="dialog" aria-label="新手引导">
      <div className="onboardingHead">
        <b>
          新手引导 {step + 1} / {ONBOARDING_STEPS.length}
        </b>
        <button type="button" className="icon" aria-label="跳过引导" title="跳过引导" onClick={finish}>
          <X size={14} />
        </button>
      </div>
      <strong>{current.title}</strong>
      <p>{current.body}</p>
      <div className="onboardingActions">
        <button type="button" className="linkish" onClick={finish}>
          跳过
        </button>
        <button type="button" className="primary" onClick={() => set({ onboardingStep: step + 1 })}>
          {step === ONBOARDING_STEPS.length - 1 ? '完成' : '下一步'}
        </button>
      </div>
    </div>
  )
}
