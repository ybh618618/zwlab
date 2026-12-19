import { BookOpen, CircleHelp, Database, FileText, Gauge, Keyboard, Sparkles } from 'lucide-react'
import { actions } from '../../state/store'
import { Modal } from './Modal'

const SHORTCUTS: Array<[string, string]> = [
  ['Ctrl / ⌘ + Z', '撤销上一步操作'],
  ['Ctrl / ⌘ + Shift + Z', '重做（或 Ctrl + Y）'],
  ['Ctrl / ⌘ + S', '保存当前实验到本机'],
  ['Esc', '关闭弹窗 / 抽屉；无弹窗时取消选中'],
  ['Delete / Backspace', '删除选中的器材'],
  ['双击器材', '打开属性面板（检查器）'],
  ['Shift / Ctrl + 点击', '多选器材，便于批量移动或删除'],
  ['点击空白处', '取消选中'],
]

const STEPS: Array<{ icon: React.ReactNode; title: string; body: string }> = [
  { icon: <Sparkles size={16} />, title: '摆放器材', body: '在左侧“器材”面板点击烧杯、锥形瓶、分液漏斗等器材，即可放到实验台；可拖动调整位置，右键或 Delete 删除。' },
  { icon: <BookOpen size={16} />, title: '添加试剂', body: '选择器材后，在“试剂”面板搜索并点击试剂（支持中文、拼音、化学式；含 44 种有机物与 416 种试剂）。按提示输入体积（mL）、质量（g）或物质的量（mmol）。' },
  { icon: <Gauge size={16} />, title: '观察与测量', body: '右侧“属性”面板查看温度、体积、压强、pH、电导率与各相物种；可开启传感器，在“传感器”弹窗查看实时曲线并导出 CSV/SVG。' },
  { icon: <FileText size={16} />, title: '课程与报告', body: '“课程”中可一键准备演示世界并实时查看任务进度；“报告”自动汇总器材、日志、合规记录、传感器数据，可复制 Markdown/HTML 或打印。' },
  { icon: <Database size={16} />, title: '保存与分享', body: '实验自动保存到 zhiwei.v2.workbench；“控制台”可保存归档、导入导出 JSON、生成分享链接；“插件”可安装声明式扩展包扩展物种与反应规则。' },
]

/** 使用帮助：快捷键、操作步骤与各功能入口。 */
export function HelpDialog() {
  return (
    <Modal name="help" title="使用帮助" subtitle="知微化学 2.0 · 可计算实验台（core-sim 单一权威状态）" icon={<CircleHelp size={18} />} size="lg">
      <div className="v2-helpGrid">
        <section className="v2-card">
          <h3>
            <Keyboard size={15} /> 快捷键
          </h3>
          <ul className="v2-shortcutList">
            {SHORTCUTS.map(([keys, description]) => (
              <li key={keys}>
                <kbd>{keys}</kbd>
                <span>{description}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="v2-card">
          <h3>
            <Sparkles size={15} /> 快速上手
          </h3>
          <ol className="v2-helpSteps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="v2-helpStepNo">{index + 1}</span>
                <div>
                  <strong>
                    {step.icon} {step.title}
                  </strong>
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <section className="v2-card">
        <h3>功能入口</h3>
        <div className="v2-btnRow">
          <button type="button" className="v2-btn" data-v2-action="help-console" onClick={() => actions.setUi({ dialog: 'console' })}>
            <Database size={14} /> 控制台
          </button>
          <button type="button" className="v2-btn" data-v2-action="help-tasks" onClick={() => actions.setUi({ dialog: 'tasks' })}>
            <BookOpen size={14} /> 课程任务
          </button>
          <button type="button" className="v2-btn" data-v2-action="help-sensors" onClick={() => actions.setUi({ dialog: 'sensors' })}>
            <Gauge size={14} /> 传感器
          </button>
          <button type="button" className="v2-btn" data-v2-action="help-report" onClick={() => actions.setUi({ dialog: 'report' })}>
            <FileText size={14} /> 实验报告
          </button>
          <button type="button" className="v2-btn v2-btnPrimary" data-v2-action="help-onboarding" onClick={() => actions.setUi({ dialog: 'onboarding', onboardingStep: 0 })}>
            <Sparkles size={14} /> 新手引导
          </button>
        </div>
        <p className="v2-hint">
          安全提示：闻到刺激性气味、出现有毒气体或容器破裂时，立即打开通风橱/停止加热；实验完成后在“控制台”保存归档，并生成实验报告。
        </p>
      </section>
    </Modal>
  )
}
