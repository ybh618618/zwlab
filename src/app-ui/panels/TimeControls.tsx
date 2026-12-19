import { Pause, Play, RotateCcw, Camera, Gauge, Bookmark, FastForward } from 'lucide-react'
import { useLab, set, resetExperiment, captureKeyframe, setFumeHood } from '../state'
import { jumpToEquilibrium } from '../state/simulation'
import { captureDeskPng, downloadDataUrl } from '../bench/screenshot'
import { resetBenchView, toggleBenchCamera } from '../bench/benchApi'

const speeds = [0.25, 1, 4, 16]

export function TimeControls() {
  const { paused, timeScale, lab, keyframes, simTimeMs, cobaltGlass } = useLab()
  const seconds = (simTimeMs / 1000).toFixed(1)
  return (
    <div className="timeControls floating" role="group" aria-label="时间流速">
      <button
        type="button"
        className="tc-btn"
        title={paused ? '继续仿真' : '暂停仿真'}
        aria-label={paused ? '继续仿真' : '暂停仿真'}
        onClick={() => set({ paused: !paused })}
      >
        {paused ? <Play size={15} /> : <Pause size={15} />}
      </button>
      {speeds.map((s) => (
        <button
          key={s}
          type="button"
          className={timeScale === s && !paused ? 'active' : ''}
          aria-pressed={timeScale === s && !paused}
          onClick={() => set({ timeScale: s, paused: false })}
        >
          {s}x
        </button>
      ))}
      <button
        type="button"
        title="快进到当前操作平衡"
        onClick={() => {
          jumpToEquilibrium()
        }}
      >
        <FastForward size={14} />
        跳至平衡
      </button>
      <span className="tc-clock" aria-label="仿真经过时间">
        <Gauge size={14} /> 仿真 {seconds} s
      </span>
      <span className="tc-divider" />
      <button
        type="button"
        title="保存当前关键帧"
        onClick={() => captureKeyframe(`快照 ${keyframes.length + 1}`)}
      >
        <Bookmark size={14} />
        记录快照
      </button>
      <button
        type="button"
        title="恢复到实验初始快照"
        onClick={() => resetExperiment()}
      >
        <RotateCcw size={14} />
        重置实验
      </button>
      <button
        type="button"
        aria-pressed={!!lab.fumeHood}
        className={lab.fumeHood ? 'active' : ''}
        title="打开/关闭通风橱（可解除毒气暴露倒计时）"
        onClick={() => setFumeHood(!lab.fumeHood)}
      >
        通风橱
      </button>
      <button
        type="button"
        aria-pressed={cobaltGlass}
        className={cobaltGlass ? 'active' : ''}
        title="蓝色钴玻璃滤镜（钾焰色观察）"
        onClick={() => set({ cobaltGlass: !cobaltGlass })}
      >
        钴玻璃
      </button>
      <button
        type="button"
        title="切换透视 / 正交视角"
        onClick={() => {
          toggleBenchCamera()
        }}
      >
        视角
      </button>
      <button
        type="button"
        title="恢复最佳视角"
        onClick={() => resetBenchView()}
      >
        最佳视角
      </button>
      <button
        type="button"
        title="保存高清 PNG 截图"
        onClick={async () => {
          const shot = await captureDeskPng(lab, 2)
          downloadDataUrl(`${lab.name || '实验台'}-截图.png`, shot.dataUrl)
          set({ thumbnail: shot.dataUrl })
        }}
      >
        <Camera size={14} />
        高清截图
      </button>
    </div>
  )
}
