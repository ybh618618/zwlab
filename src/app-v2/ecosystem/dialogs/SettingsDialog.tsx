import { useState } from 'react'
import { RotateCcw, Settings } from 'lucide-react'
import { actions, useV2 } from '../../state/store'
import { Modal } from './Modal'
import {
  BACKGROUND_LABELS,
  EXPLOSION_MAX_MS,
  EXPLOSION_MIN_MS,
  loadV2Extras,
  resetV2Extras,
  saveV2Extras,
  type V2Background,
  type V2Extras,
} from '../settings'

const BACKGROUNDS = Object.keys(BACKGROUND_LABELS) as V2Background[]

/** 设置：主题 / 动效 / 音效 / 背景 / 爆炸时长 / 方程符号 / 科学计数法 / 钴玻璃 / 引导。 */
export function SettingsDialog() {
  const theme = useV2((s) => s.theme)
  const reducedMotion = useV2((s) => s.reducedMotion)
  const sound = useV2((s) => s.sound)
  const [extras, setExtras] = useState<V2Extras>(() => loadV2Extras())
  const [status, setStatus] = useState('')

  const updateExtras = (patch: Partial<V2Extras>, note: string) => {
    const next = saveV2Extras(patch)
    setExtras(next)
    setStatus(note)
  }

  const handleReset = () => {
    const next = resetV2Extras()
    setExtras(next)
    actions.setUi({ theme: 'light', reducedMotion: false, sound: true })
    setStatus('已恢复默认设置（浅色主题、开启动效与音效）。')
  }

  return (
    <Modal name="settings" title="设置" subtitle="显示与交互偏好会保存在本机 zhiwei.v2.settings；主题/动效/音效同步到应用状态" icon={<Settings size={18} />} size="md">
      <div className="v2-settingList">
        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>主题</strong>
            <span>浅色适合教室投影，深色适合暗光环境。</span>
          </div>
          <div className="v2-segmented" role="group" aria-label="主题">
            <button type="button" className={theme === 'light' ? 'isActive' : ''} aria-pressed={theme === 'light'} data-v2-action="setting-theme-light" onClick={() => { actions.setUi({ theme: 'light' }); setStatus('主题：浅色') }}>浅色</button>
            <button type="button" className={theme === 'dark' ? 'isActive' : ''} aria-pressed={theme === 'dark'} data-v2-action="setting-theme-dark" onClick={() => { actions.setUi({ theme: 'dark' }); setStatus('主题：深色') }}>深色</button>
          </div>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>减少动效</strong>
            <span>关闭或减弱气泡、火焰、爆炸等动画效果。</span>
          </div>
          <button type="button" role="switch" aria-checked={reducedMotion} aria-label="减少动效" data-v2-action="setting-reduced-motion" className={`v2-switch ${reducedMotion ? 'isOn' : ''}`} onClick={() => { actions.setUi({ reducedMotion: !reducedMotion }); setStatus(!reducedMotion ? '已开启减少动效' : '已关闭减少动效') }}>
            <span />
          </button>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>音效</strong>
            <span>操作反馈与实验现象的提示音。</span>
          </div>
          <button type="button" role="switch" aria-checked={sound} aria-label="音效" data-v2-action="setting-sound" className={`v2-switch ${sound ? 'isOn' : ''}`} onClick={() => { actions.setUi({ sound: !sound }); setStatus(!sound ? '已开启音效' : '已关闭音效') }}>
            <span />
          </button>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>台面背景</strong>
            <span>调整实验台区域的背景风格。</span>
          </div>
          <div className="v2-bgPicker" role="group" aria-label="台面背景">
            {BACKGROUNDS.map((background) => (
              <button
                key={background}
                type="button"
                className={extras.background === background ? 'isActive' : ''}
                aria-pressed={extras.background === background}
                data-v2-action={`setting-bg-${background}`}
                onClick={() => updateExtras({ background }, `台面背景：${BACKGROUND_LABELS[background]}`)}
              >
                <i aria-hidden="true" data-bg={background} />
                {BACKGROUND_LABELS[background]}
              </button>
            ))}
          </div>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>爆炸动效时长</strong>
            <span>危险操作或爆炸事件的视觉反馈持续时长（毫秒）。</span>
          </div>
          <div className="v2-rangeField">
            <input
              type="range"
              min={EXPLOSION_MIN_MS}
              max={EXPLOSION_MAX_MS}
              step={50}
              value={extras.explosionDurationMs}
              aria-label="爆炸动效时长"
              data-v2-action="setting-explosion"
              onChange={(event) => updateExtras({ explosionDurationMs: Number(event.target.value) }, `爆炸动效时长：${event.target.value} ms`)}
            />
            <output data-v2-role="setting-explosion-value">{extras.explosionDurationMs} ms</output>
          </div>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>方程符号</strong>
            <span>报告与日志中的方程式显示风格：Unicode（→、₂）或 ASCII（-&gt;、2）。</span>
          </div>
          <div className="v2-segmented" role="group" aria-label="方程符号">
            <button type="button" className={extras.equationSymbols === 'unicode' ? 'isActive' : ''} aria-pressed={extras.equationSymbols === 'unicode'} data-v2-action="setting-eq-unicode" onClick={() => updateExtras({ equationSymbols: 'unicode' }, '方程符号：Unicode（→、₂）')}>Unicode</button>
            <button type="button" className={extras.equationSymbols === 'ascii' ? 'isActive' : ''} aria-pressed={extras.equationSymbols === 'ascii'} data-v2-action="setting-eq-ascii" onClick={() => updateExtras({ equationSymbols: 'ascii' }, '方程符号：ASCII（->、2）')}>ASCII</button>
          </div>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>科学计数法</strong>
            <span>报告中极小的物质的量与传感器读数使用科学计数法。</span>
          </div>
          <button type="button" role="switch" aria-checked={extras.scientificNotation} aria-label="科学计数法" data-v2-action="setting-sci" className={`v2-switch ${extras.scientificNotation ? 'isOn' : ''}`} onClick={() => updateExtras({ scientificNotation: !extras.scientificNotation }, !extras.scientificNotation ? '已开启科学计数法' : '已关闭科学计数法')}>
            <span />
          </button>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>钴玻璃</strong>
            <span>观察钾的焰色反应时，用蓝色钴玻璃滤去黄光干扰。</span>
          </div>
          <button type="button" role="switch" aria-checked={extras.cobaltGlass} aria-label="钴玻璃" data-v2-action="setting-cobalt" className={`v2-switch ${extras.cobaltGlass ? 'isOn' : ''}`} onClick={() => updateExtras({ cobaltGlass: !extras.cobaltGlass }, !extras.cobaltGlass ? '已开启钴玻璃滤光' : '已关闭钴玻璃滤光')}>
            <span />
          </button>
        </div>
      </div>

      <div className="v2-settingFoot">
        <button type="button" className="v2-btn" data-v2-action="setting-onboarding" aria-label="重新查看新手引导" onClick={() => actions.setUi({ dialog: 'onboarding', onboardingStep: 0 })}>
          重新查看新手引导
        </button>
        <button type="button" className="v2-btn" data-v2-action="setting-reset" aria-label="恢复默认设置" onClick={handleReset}>
          <RotateCcw size={14} /> 恢复默认
        </button>
      </div>
      {status ? (
        <p className="v2-statusText" role="status" data-v2-role="settings-status">
          {status}
        </p>
      ) : null}
    </Modal>
  )
}
