import { Atom, Box, CircleHelp, Database, FileText, Gauge, Keyboard, Sparkles } from 'lucide-react'
import { actions, useV2 } from '../../state/store'
import { Modal } from './Modal'

const SHORTCUTS: Array<[string, string]> = [
  ['从右侧架拖出', '直接将器材或试剂瓶拖拽到实验台面放置'],
  ['拖拽容器倾倒', '把容器拖到另一容器上方倾斜，松手或悬停即可精准倾倒'],
  ['右键点击器材', '打开快捷操作菜单（开/关塞、旋开活塞、加热、微观视图等）'],
  ['鼠标拖拽空白 / 滚轮', '3D 自由环绕视角与缩放，近距离观察液面与沉淀'],
  ['Shift / Ctrl + 点击', '多选器材，便于批量移动或删除'],
  ['Ctrl / ⌘ + Z / Y', '撤销 / 重做上一步操作（也支持 Ctrl + Shift + Z）'],
  ['Ctrl / ⌘ + S', '保存当前实验到本机'],
  ['Esc / Delete', 'Esc 关闭弹窗或取消选中；Delete 删除选中器材'],
]

const STEPS: Array<{ icon: React.ReactNode; title: string; body: string }> = [
  {
    icon: <Sparkles size={16} />,
    title: '右侧器材架自由取用',
    body: '从右侧 NB 风格器材/试剂架直接把烧杯、锥形瓶、分液漏斗、滴定管或试剂瓶拖到台面；拖动器材靠近铁架台、导管端口或加热源时会自动磁吸对接。',
  },
  {
    icon: <Atom size={16} />,
    title: '拟真倾倒与活塞控制',
    body: '将装有液体的容器拖至目标容器上方即可倾倒转移；右键点击分液漏斗或滴定管可旋开/关闭活塞，实时控制滴加速率与分相放液。',
  },
  {
    icon: <Gauge size={16} />,
    title: '实时传感器与非阻塞曲线',
    body: '打开“实时传感器”浮窗后不会遮挡操作台，可边旋开活塞、加热或倾倒，边观察温度、pH、压强、电导率与电压的实时曲线，并导出 CSV/SVG。',
  },
  {
    icon: <Box size={16} />,
    title: '微观粒子与 3D 晶体实验室',
    body: '右键容器选择“微观粒子视图”即可同步观察溶液中的离子、沉淀与气体分子运动；打开“3D 晶体结构”可浏览 11 种经典晶胞、切换比例堆积、高亮配位数并播放均摊法动画。',
  },
  {
    icon: <FileText size={16} />,
    title: '实验报告与归档分享',
    body: '实验自动保存在本机浏览器。“报告”可汇总器材、试剂、反应方程式、现象、合规记录与传感器数据，支持复制 Markdown/HTML 或打印；“控制台”支持归档、导入导出 JSON 与分享链接。',
  },
]

/** 使用帮助：直觉操作指南、快捷键与核心工具入口。 */
export function HelpDialog() {
  return (
    <Modal name="help" title="使用帮助" subtitle="知微化学 2.0 · 3D 自由探究化学实验台" icon={<CircleHelp size={18} />} size="lg">
      <div className="v2-helpGrid">
        <section className="v2-card">
          <h3>
            <Keyboard size={15} /> 操作与快捷键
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
            <Sparkles size={15} /> 自由探究指南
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
          <button
            type="button"
            className="v2-btn"
            data-v2-action="help-sensors"
            onClick={() => actions.setUi({ sensorsPanelOpen: true, dialog: null })}
          >
            <Gauge size={14} /> 实时传感器
          </button>
          <button
            type="button"
            className="v2-btn"
            data-v2-action="help-micro"
            onClick={() => {
              const s = useV2.getState()
              const id = s.selection.at(-1) ?? s.world.vessels[0]?.id ?? null
              actions.setUi({ microVesselId: id, dialog: id !== null ? null : 'micro' })
            }}
          >
            <Atom size={14} /> 微观粒子视图
          </button>
          <button
            type="button"
            className="v2-btn"
            data-v2-action="help-crystal"
            onClick={() => actions.setUi({ crystalOpen: true, dialog: null })}
          >
            <Box size={14} /> 3D 晶体结构
          </button>
          <button type="button" className="v2-btn" data-v2-action="help-console" onClick={() => actions.setUi({ dialog: 'console' })}>
            <Database size={14} /> 控制台
          </button>
          <button type="button" className="v2-btn" data-v2-action="help-report" onClick={() => actions.setUi({ dialog: 'report' })}>
            <FileText size={14} /> 实验报告
          </button>
          <button type="button" className="v2-btn v2-btnPrimary" data-v2-action="help-onboarding" onClick={() => actions.setUi({ dialog: 'onboarding', onboardingStep: 0 })}>
            <Sparkles size={14} /> 新手引导
          </button>
        </div>
        <p className="v2-hint">
          安全提示：出现刺激性气味、有毒气体或容器破裂预警时，请立即打开通风橱或停止加热；完成后可随时在“控制台”归档实验并生成实验报告。
        </p>
      </section>
    </Modal>
  )
}
