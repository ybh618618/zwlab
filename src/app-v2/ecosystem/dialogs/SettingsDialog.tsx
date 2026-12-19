import { useState } from 'react'
import { RotateCcw, Settings } from 'lucide-react'
import type { V2Background as StoreBackground } from '../../contracts'
import { actions, useV2 } from '../../state/store'
import { Modal } from './Modal'
import { loadV2Extras, resetV2Extras, saveV2Extras, type V2Extras } from '../settings'

const BENCH_BACKGROUNDS: Array<{ id: StoreBackground; label: string; swatch: string }> = [
  { id: '默认', label: '默认', swatch: 'default' },
  { id: '白色', label: '白色', swatch: 'white' },
  { id: '浅灰', label: '浅灰', swatch: 'gray' },
  { id: '深色', label: '深色', swatch: 'dark' },
]

/** 设置：主题 / 3D 台面背景 / 实验辅助 / 观察模式 / 方程式 / 钴玻璃 / 音频 / 动效 / 报告格式。 */
export function SettingsDialog() {
  const theme = useV2((s) => s.theme)
  const background = useV2((s) => s.background)
  const reducedMotion = useV2((s) => s.reducedMotion)
  const builtInHeat = useV2((s) => s.builtInHeat)
  const observationMode = useV2((s) => s.observationMode)
  const showEquations = useV2((s) => s.showEquations)
  const cobaltGlass = useV2((s) => s.cobaltGlass)
  const sound = useV2((s) => s.sound)
  const soundVolume = useV2((s) => s.soundVolume)
  const continuousSound = useV2((s) => s.continuousSound)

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
    actions.setUi({
      theme: 'light',
      background: '默认',
      reducedMotion: false,
      builtInHeat: false,
      observationMode: false,
      showEquations: true,
      cobaltGlass: false,
      sound: true,
      soundVolume: 0.85,
      continuousSound: true,
    })
    setStatus('已恢复全部默认设置。')
  }

  const volumePct = Math.round(Math.max(0, Math.min(1, soundVolume)) * 100)

  return (
    <Modal
      name="settings"
      title="设置"
      subtitle="偏好设置自动保存在本机浏览器中，并实时同步到 3D 实验台"
      icon={<Settings size={18} />}
      size="md"
    >
      <div className="v2-settingList">
        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>界面主题</strong>
            <span>浅色适合教室投影，深色适合暗光环境。</span>
          </div>
          <div className="v2-segmented" role="group" aria-label="界面主题">
            <button
              type="button"
              className={theme === 'light' ? 'isActive' : ''}
              aria-pressed={theme === 'light'}
              data-v2-action="setting-theme-light"
              onClick={() => {
                actions.setUi({ theme: 'light' })
                setStatus('界面主题：浅色')
              }}
            >
              浅色
            </button>
            <button
              type="button"
              className={theme === 'dark' ? 'isActive' : ''}
              aria-pressed={theme === 'dark'}
              data-v2-action="setting-theme-dark"
              onClick={() => {
                actions.setUi({ theme: 'dark' })
                setStatus('界面主题：深色')
              }}
            >
              深色
            </button>
          </div>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>3D 台面背景</strong>
            <span>切换实验台三维场景的背景色调。</span>
          </div>
          <div className="v2-bgPicker" role="group" aria-label="3D 台面背景">
            {BENCH_BACKGROUNDS.map((bg) => (
              <button
                key={bg.id}
                type="button"
                className={background === bg.id ? 'isActive' : ''}
                aria-pressed={background === bg.id}
                data-v2-action={`setting-bg-${bg.swatch}`}
                onClick={() => {
                  actions.setBackground(bg.id)
                  setStatus(`3D 台面背景：${bg.label}`)
                }}
              >
                <i aria-hidden="true" data-bench-bg={bg.swatch} />
                {bg.label}
              </button>
            ))}
          </div>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>快捷加热辅助（免放酒精灯直接加热）</strong>
            <span>关闭时需按真实实验流程在容器下方放置酒精灯或加热设备（默认关闭）。</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={builtInHeat}
            aria-label="快捷加热辅助"
            data-v2-action="setting-built-in-heat"
            className={`v2-switch ${builtInHeat ? 'isOn' : ''}`}
            onClick={() => {
              const next = !builtInHeat
              actions.setUi({ builtInHeat: next })
              setStatus(next ? '已开启快捷加热辅助' : '已关闭快捷加热辅助（需使用酒精灯或加热设备）')
            }}
          >
            <span />
          </button>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>真实观察模式（隐藏未测量的 pH/温度/质量）</strong>
            <span>开启后，仅显示已使用探头、天平或指示剂实际测得的数据。</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={observationMode}
            aria-label="真实观察模式"
            data-v2-action="setting-observation-mode"
            className={`v2-switch ${observationMode ? 'isOn' : ''}`}
            onClick={() => {
              actions.toggleObservationMode()
              setStatus(!observationMode ? '已开启真实观察模式' : '已关闭真实观察模式')
            }}
          >
            <span />
          </button>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>台面悬浮化学方程式</strong>
            <span>在正在发生反应的容器旁实时显示配平后的化学方程式。</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showEquations}
            aria-label="台面悬浮化学方程式"
            data-v2-action="setting-show-equations"
            className={`v2-switch ${showEquations ? 'isOn' : ''}`}
            onClick={() => {
              actions.toggleEquations()
              setStatus(!showEquations ? '已显示台面悬浮化学方程式' : '已隐藏台面悬浮化学方程式')
            }}
          >
            <span />
          </button>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>蓝色钴玻璃</strong>
            <span>观察钾的焰色反应时，在 3D 光学渲染中滤去黄光干扰。</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cobaltGlass}
            aria-label="蓝色钴玻璃"
            data-v2-action="setting-cobalt"
            className={`v2-switch ${cobaltGlass ? 'isOn' : ''}`}
            onClick={() => {
              actions.toggleCobaltGlass()
              setStatus(!cobaltGlass ? '已开启蓝色钴玻璃滤光' : '已关闭蓝色钴玻璃滤光')
            }}
          >
            <span />
          </button>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>实验音效</strong>
            <span>倾倒、玻璃碰撞、点火与实验现象的拟真提示音。</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={sound}
            aria-label="实验音效"
            data-v2-action="setting-sound"
            className={`v2-switch ${sound ? 'isOn' : ''}`}
            onClick={() => {
              actions.setUi({ sound: !sound })
              setStatus(!sound ? '已开启实验音效' : '已关闭实验音效')
            }}
          >
            <span />
          </button>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>主音量</strong>
            <span>调节所有实验音效与环境音的整体音量。</span>
          </div>
          <div className="v2-rangeField">
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={volumePct}
              disabled={!sound}
              aria-label="主音量"
              data-v2-action="setting-volume"
              onChange={(event) => {
                const nextPct = Number(event.target.value)
                actions.setSoundVolume(nextPct / 100)
                setStatus(`主音量：${nextPct}%`)
              }}
            />
            <output data-v2-role="setting-volume-value">{volumePct}%</output>
          </div>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>连续环境音</strong>
            <span>播放酒精灯燃烧、溶液沸腾气泡与通风橱运行的持续环境声。</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={continuousSound}
            aria-label="连续环境音"
            disabled={!sound}
            data-v2-action="setting-continuous-sound"
            className={`v2-switch ${continuousSound ? 'isOn' : ''}`}
            onClick={() => {
              const next = !continuousSound
              actions.setContinuousSound(next)
              setStatus(next ? '已开启连续环境音' : '已关闭连续环境音')
            }}
          >
            <span />
          </button>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>减少动效</strong>
            <span>减弱页面过渡动画，降低长时间演示时的视觉疲劳。</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={reducedMotion}
            aria-label="减少动效"
            data-v2-action="setting-reduced-motion"
            className={`v2-switch ${reducedMotion ? 'isOn' : ''}`}
            onClick={() => {
              actions.setUi({ reducedMotion: !reducedMotion })
              setStatus(!reducedMotion ? '已开启减少动效' : '已关闭减少动效')
            }}
          >
            <span />
          </button>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>方程符号</strong>
            <span>报告与记录中的化学方程式风格：Unicode（→、₂）或 ASCII（-&gt;、2）。</span>
          </div>
          <div className="v2-segmented" role="group" aria-label="方程符号">
            <button
              type="button"
              className={extras.equationSymbols === 'unicode' ? 'isActive' : ''}
              aria-pressed={extras.equationSymbols === 'unicode'}
              data-v2-action="setting-eq-unicode"
              onClick={() => updateExtras({ equationSymbols: 'unicode' }, '方程符号：Unicode（→、₂）')}
            >
              Unicode
            </button>
            <button
              type="button"
              className={extras.equationSymbols === 'ascii' ? 'isActive' : ''}
              aria-pressed={extras.equationSymbols === 'ascii'}
              data-v2-action="setting-eq-ascii"
              onClick={() => updateExtras({ equationSymbols: 'ascii' }, '方程符号：ASCII（->、2）')}
            >
              ASCII
            </button>
          </div>
        </div>

        <div className="v2-settingRow">
          <div className="v2-settingLabel">
            <strong>科学计数法</strong>
            <span>报告中极小的物质的量与传感器数值自动切换为科学计数法。</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={extras.scientificNotation}
            aria-label="科学计数法"
            data-v2-action="setting-sci"
            className={`v2-switch ${extras.scientificNotation ? 'isOn' : ''}`}
            onClick={() =>
              updateExtras(
                { scientificNotation: !extras.scientificNotation },
                !extras.scientificNotation ? '已开启科学计数法' : '已关闭科学计数法',
              )
            }
          >
            <span />
          </button>
        </div>
      </div>

      <div className="v2-settingFoot">
        <button
          type="button"
          className="v2-btn"
          data-v2-action="setting-onboarding"
          aria-label="重新查看新手引导"
          onClick={() => actions.setUi({ dialog: 'onboarding', onboardingStep: 0 })}
        >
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
