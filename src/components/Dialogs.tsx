import { blastDuration, blastDurationStep, maxBlastDuration, minBlastDuration } from '../model/incidents'
import { Titration } from './Titration'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Download, Upload, Trash2, X, Save, Plus, NotebookPen, ArrowRight, Play } from 'lucide-react'
import {
  byId,
  blank,
  commit,
  get,
  record,
  replace,
  show,
  set,
  toast,
  update,
  useLab,
  type Lab,
} from '../model/store'
import { chemicals, rules } from '../model/chemistry'
import { devices } from '../model/apparatus'
import { ActionForm, AddForm, Submit } from './Actions'
import { IconBtn } from './Common'
import { Courses, Elements, Library } from './Library'
import { Logs } from './Inspector'
import {
  cancelSound,
  playSound,
  setSoundVolume,
  switchContinuous,
  switchSound,
  useSound,
} from '../model/audio'
import type { Sound } from '../model/audio/patches'
import { Console } from '../app-ui/console/Console'
import { PluginsPanel } from '../app-ui/console/Plugins'
import { SensorPlot } from '../app-ui/bench/SensorPlot'
import { MicroView } from '../app-ui/bench/MicroView'
import { CurriculumBar } from '../app-ui/panels/Curriculum'
import { Assessment } from '../app-ui/panels/Assessment'
import { parseImportText, parseLegacyFiles } from '../app-ui/console/storage'
import {
  buildMarkdownReport,
  downloadTextFile,
  openPrintableReport,
} from '../app-ui/console/report'
const titles = {
  titrate: '酸碱滴定 · pH 曲线',
  add: '添加试剂',
  transfer: '转移物质',
  setup: '吸取液体',
  evap: '蒸发溶剂',
  trigger: '反应条件',
  tool: '使用器材',
  edit: '编辑器材',
  labels: '重命名实验',
  new: '新建实验',
  clear: '清空实验台',
  files: '我的实验',
  library: '方程式库',
  elements: '元素周期表',
  courses: '预制实验 · 中学课本',
  help: '使用帮助',
  settings: '通用设置',
  records: '实验记录',
  example: '恢复示例',
  notes: '实验笔记',
  console: '实验控制台',
  micro: '微观与晶体',
  plugins: '插件管理',
  assessment: '考评评分单',
  sensors: '传感器记录仪',
} as const
function download(name: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
const filesKey = 'zhiwei.files.1'
/** Safe per-entry validation: one corrupt save never wipes the rest of the list. */
function getFiles(): Lab[] {
  return parseLegacyFiles().valid
}
function Files() {
  const l = useLab((s) => s.lab),
    [name, rename] = useState(l.name),
    [files, setFiles] = useState(getFiles),
    input = useRef<HTMLInputElement>(null)
  function sync(list: Lab[]) {
    try {
      localStorage.setItem(filesKey, JSON.stringify(list))
      setFiles(list)
      toast('已更新本地存档')
      return true
    } catch {
      toast('无法写入本地存储，请导出 JSON')
      return false
    }
  }
  return (
    <div className="form">
      <label>
        存档名称
        <input value={name} maxLength={60} onChange={(e) => rename(e.target.value)} />
      </label>
      <button
        className="primary"
        disabled={!name.trim()}
        onClick={() => {
          if (sync([{ ...l, name: name.trim() }, ...files]))
            commit((d) => {
              d.name = name.trim()
            })
        }}
      >
        <Save />
        另存到本机
      </button>
      <div className="actionGrid">
        <button
          onClick={() =>
            download((name || l.name) + '.json', JSON.stringify({ ...l, name: name || l.name }, null, 2))
          }
        >
          <Download />
          导出 JSON
        </button>
        <button onClick={() => input.current?.click()}>
          <Upload />
          导入 JSON
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".json"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0]
          if (!file) return
          try {
            if (file.size > 2e6) throw Error()
            const result = parseImportText(await file.text())
            if (!result.labs.length) throw Error(result.errors[0])
            replace(result.labs[0])
            toast('实验导入成功')
          } catch {
            toast('不是有效的实验文件，或文件超过 2 MB')
          }
          if (input.current) input.current.value = ''
        }}
      />
      <button className="secondary" onClick={() => show('records')}>
        <NotebookPen />
        笔记和报告
      </button>
      <button className="secondary" onClick={() => show('console')}>
        打开实验控制台（文件夹 / 回收站 / 搜索）
      </button>
      <div className="capline">
        <b>本机存档 · {files.length}</b>
        <button onClick={() => show('new')}>
          <Plus size={15} />
          新建实验
        </button>
      </div>
      {files.map((f, i) => (
        <div className="file" key={i}>
          <button onClick={() => replace(f)}>
            {f.name}
            <small>{f.items.length} 件器材</small>
            <ArrowRight size={15} />
          </button>
          <IconBtn
            className="danger"
            label="删除此存档"
            onClick={() => {
              if (confirm('删除本机存档？')) sync(files.filter((_, j) => i !== j))
            }}
          >
            <Trash2 size={16} />
          </IconBtn>
        </div>
      ))}
      <p className="muted">当前工作台自动保存在此浏览器。跨设备使用或清理缓存前，请先导出 JSON 文件。</p>
    </div>
  )
}
function Edit() {
  const { lab, dialog } = get(),
    v = byId(lab),
    [name, rename] = useState(dialog === 'edit' ? v?.name || '' : dialog === 'new' ? '未命名实验' : lab.name),
    [cap, change] = useState(v?.cap || 0)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        if (dialog === 'edit' && v) {
          update(v.id, (t) => {
            t.name = name.trim()
            t.cap = cap
          })
        } else if (dialog === 'new') {
          const l = blank(name.trim())
          record(l, '新建实验', 'new')
          replace(l)
        } else
          commit((l) => {
            l.name = name.trim()
          })
        show(null)
      }}
    >
      <div className="form">
        <label>
          {dialog === 'edit' ? '显示文字' : '实验名称'}
          <input required autoFocus maxLength={40} value={name} onChange={(e) => rename(e.target.value)} />
        </label>
        {dialog === 'edit' && v && v.cap > 0 && (
          <label>
            量程 (mL)
            <input
              type="number"
              required
              min={Math.max(v.vol, 0.01)}
              max={5000}
              step="any"
              value={cap}
              onChange={(e) => change(+e.target.value)}
            />
          </label>
        )}
      </div>
      <Submit disabled={!name.trim()} />
    </form>
  )
}
function Records() {
  const l = useLab((s) => s.lab),
    initial = useLab((s) => s.initialSnapshot),
    thumbnail = useLab((s) => s.thumbnail),
    [notes, edit] = useState(l.notes || '')
  const reportOptions = {
    lab: { ...l, notes },
    initial,
    thumbnail,
    studentConclusion: notes,
  }
  return (
    <>
      <div className="form">
        <label>
          实验笔记
          <textarea
            maxLength={10000}
            placeholder="目的、现象、结论…"
            value={notes}
            onChange={(e) => edit(e.target.value)}
            onBlur={() =>
              commit((d) => {
                d.notes = notes
              })
            }
          />
        </label>
        <div className="actionGrid">
          <button
            onClick={() => {
              commit((d) => {
                d.notes = notes
              })
              toast('笔记已保存')
            }}
          >
            <Save />
            保存笔记
          </button>
          <button
            onClick={() =>
              downloadTextFile(
                l.name + '.md',
                buildMarkdownReport(reportOptions),
                'text/markdown;charset=utf-8',
              )
            }
          >
            <Download />
            导出实验报告
          </button>
          <button onClick={() => openPrintableReport(reportOptions)}>
            <Download />
            打印 / 导出 HTML 报告
          </button>
        </div>
      </div>
      <Logs />
    </>
  )
}
const samples: [Sound, string][] = [
  ['glass-light', '试管 · 轻玻璃'],
  ['metal', '铁架台 · 金属'],
  ['paper', '滤纸 · 纸张'],
  ['dry-drop', '液滴落入空杯'],
  ['drop', '液滴落入水中'],
  ['pour', '连续倒液'],
  ['grains', '颗粒落下'],
  ['filter', '过滤与滴沥'],
  ['ignite', '酒精灯点燃'],
  ['effervescence', '细小气泡'],
  ['rapid-bubbles', '快速冒泡'],
  ['flash', '瞬间爆鸣'],
  ['pressure', '气压突释'],
  ['crystal', '结晶反馈'],
]
function Settings() {
  const {
      background,
      theme,
      motion,
      explosionDuration,
      equationSymbol,
      scientificNotation,
      cobaltGlass,
      easterEgg,
    } = useLab(),
    { enabled, volume, continuous } = useSound(),
    [sample, setSample] = useState<Sound>('glass-light')
  useEffect(() => () => cancelSound('audition'), [])
  return (
    <div className="form">
      <label>
        界面主题
        <select value={theme} onChange={(e) => set({ theme: e.currentTarget.value as any })}>
          {['默认', '白色', '灰色', '深色'].map((color) => (
            <option key={color}>{color}</option>
          ))}
        </select>
      </label>
      <label>
        背景颜色
        <select value={background} onChange={(e) => set({ background: e.currentTarget.value as any })}>
          {['默认', '白色', '浅灰'].map((color) => (
            <option key={color}>{color}</option>
          ))}
        </select>
      </label>
      <label>
        方程式连接符
        <select
          value={equationSymbol}
          onChange={(e) => set({ equationSymbol: e.currentTarget.value as any })}
        >
          <option value="=">等号（=）</option>
          <option value="→">箭头（→）</option>
          <option value="⇌">可逆（⇌）</option>
        </select>
      </label>
      <div className="settingsChecks">
        <label>
          <input
            type="checkbox"
            checked={scientificNotation}
            onChange={(e) => set({ scientificNotation: e.currentTarget.checked })}
          />
          科学计数法显示数值
        </label>
        <label>
          <input
            type="checkbox"
            checked={cobaltGlass}
            onChange={(e) => set({ cobaltGlass: e.currentTarget.checked })}
          />
          蓝色钴玻璃滤镜
        </label>
        <label>
          <input
            type="checkbox"
            checked={easterEgg}
            onChange={(e) => set({ easterEgg: e.currentTarget.checked })}
          />
          趣味彩蛋（不死图腾，默认关闭）
        </label>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            set({ onboardingDone: false, onboardingStep: 0 })
            show(null)
          }}
        >
          重新显示 4 步新手引导
        </button>
      </div>
      <label>
        仿真动效
        <select
          value={motion}
          onChange={(e) => set({ motion: e.currentTarget.value === 'reduced' ? 'reduced' : 'auto' })}
        >
          <option value="auto">标准（遵循系统减少动效设置）</option>
          <option value="reduced">减少动效（保留读数和操作反馈）</option>
        </select>
      </label>
      <div className="explosionSetting">
        <label>
          <span className="soundVolume">
            爆炸动画时长 <b aria-hidden="true">{(explosionDuration / 1000).toFixed(2)} 秒</b>
          </span>
          <input
            type="range"
            min={minBlastDuration}
            max={maxBlastDuration}
            step={blastDurationStep}
            value={explosionDuration}
            aria-label="爆炸动画时长"
            aria-valuetext={`${(explosionDuration / 1000).toFixed(2)} 秒`}
            aria-describedby="explosion-settings-help"
            onChange={(e) => set({ explosionDuration: e.currentTarget.valueAsNumber })}
          />
        </label>
        <p className="muted" id="explosion-settings-help">
          调整碎片飞散的时间，不改变反应条件；减少动效时仍只显示静态碎片。
        </p>
        <button
          type="button"
          className="secondary"
          disabled={explosionDuration === blastDuration}
          onClick={() => set({ explosionDuration: blastDuration })}
        >
          恢复默认爆炸时长
        </button>
      </div>
      <fieldset className="soundSettings" aria-describedby="sound-settings-help">
        <legend>实验音效</legend>
        <label>
          <span className="soundVolume">
            音效音量 <b aria-hidden="true">{volume}%</b>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={volume}
            aria-label="音效音量"
            aria-valuetext={`${volume}%`}
            onChange={(e) => setSoundVolume(e.currentTarget.valueAsNumber)}
          />
        </label>
        <div className="soundButtons">
          <button type="button" className="secondary" aria-pressed={enabled} onClick={switchSound}>
            {enabled ? '关闭音效' : '开启音效'}
          </button>
          <button type="button" className="secondary" aria-pressed={continuous} onClick={switchContinuous}>
            持续场景声：{continuous ? '开' : '关'}
          </button>
        </div>
        <div className="soundAudition">
          <label>
            试听场景
            <select
              value={sample}
              onChange={(e) => {
                cancelSound('audition')
                setSample(e.currentTarget.value as Sound)
              }}
            >
              {samples.map(([kind, name]) => (
                <option key={kind} value={kind}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="secondary"
            disabled={!enabled || !volume}
            onClick={() => playSound({ kind: sample, group: 'audition', intensity: 0.67 })}
          >
            <Play size={16} /> 试听音效
          </button>
        </div>
        <small id="sound-settings-help" className="muted">
          持续声随供气、火焰或加热启停；关闭持续声仍保留操作和反应反馈。所有声音均为离线模拟。
        </small>
      </fieldset>
    </div>
  )
}
function Help() {
  return (
    <div className="help">
      <h3>知微化学 · 无机化学实验室</h3>
      <p>
        {Object.keys(devices).length} 种器材 · {Object.keys(chemicals).length} 种物质与形态 · {rules.length}{' '}
        条反应规则
      </p>
      {[
        [
          '01　使用实验台',
          '从右侧选择反应容器、辅助器材或药品，点击取出或拖到台面。点击器材后，拖动旋转手柄可自由旋转，菜单可复制、移除或打开设置。滚轮或双指缩放，拖动空白区域平移。课本实验仍在「主菜单 → 预制实验」。',
        ],
        [
          '02　观察第一次反应',
          '从主菜单恢复示例实验后，选择烧杯 → 添加试剂 → 氢氧化钠溶液 → 确认，观察蓝色沉淀。点击实验记录可查看方程式，填写笔记并导出报告。',
        ],
        [
          '03　组装与分离',
          '拖动装有试剂的容器到另一容器上进行转移；量取体积时，滑动用量条并松手。拖动工具到目标上即可使用。接好发生瓶后打开左侧进气阀收集气体。点击气囊或独立导管的管口，点开口容器确定方向，上拉滑块伸长，松手自动接管。可选加橡胶塞；在自由管口可以用台面上的酒精灯触发支持气体的彩色火焰，不需木条。闻气味和哈气仅限屏幕模拟。',
        ],
        [
          '04　实验条件',
          '默认常温反应。点击加热可切换点燃、通电、光照等；查阅方程式库可进入逐步引导。快捷操作的“更多”中提供过滤、蒸馏、密闭、冷却。',
        ],
        [
          '05　快捷键',
          'Ctrl / ⌘ + Z 撤销，Shift + Ctrl / ⌘ + Z 重做，Ctrl / ⌘ + S 保存实验，Delete 移除，Esc 退出操作。',
        ],
        [
          '模型范围',
          '本应用是教学模拟，不是实际实验操作指南。溶液按完全反应和有限规则近似，暂不求解离子平衡、反应速率、全部物质溶解度、气压和完整热力学。pH、温度、颜色与气体滞留为示意；开放容器保留气体供检验。个别工业过程只展示正向简式。没有匹配规则不代表不反应。请勿据此在现实中操作。',
        ],
      ].map(([name, p]) => (
        <section key={name}>
          <b>{name}</b>
          <p>{p}</p>
        </section>
      ))}
    </div>
  )
}
export function Dialogs() {
  const { dialog: d, lab } = useLab(),
    v = byId(lab),
    ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (d) {
      const el = ref.current
      el?.showModal()
      return () => el?.close()
    }
  }, [d])
  if (!d) return null
  let body: ReactNode
  switch (d) {
    case 'edit':
    case 'labels':
    case 'new':
      body = <Edit />
      break
    case 'clear':
      body = (
        <>
          <p>移除实验台上的所有器材和记录？此操作可撤销。</p>
          <div className="footer">
            <button className="secondary" onClick={() => show(null)}>
              取消
            </button>
            <button
              className="primary"
              onClick={() => {
                commit((d) => {
                  d.items = []
                  d.serial = 0
                  d.selected = 0
                  d.logs = []
                  delete d.textbook
                  delete d.lesson
                  delete d.task
                  delete d.curve
                  delete d.passed
                })
                show(null)
                set({
                  interaction: get().interaction + 1,
                  selection: [],
                  fx: {},
                  effects: {},
                  pourMotion: null,
                })
              }}
            >
              确认清空
            </button>
          </div>
        </>
      )
      break
    case 'titrate':
      body = <Titration />
      break
    case 'add':
      body = <AddForm />
      break
    case 'files':
      body = <Files />
      break
    case 'library':
      body = <Library />
      break
    case 'courses':
      body = (
        <>
          <CurriculumBar />
          <Courses />
        </>
      )
      break
    case 'elements':
      body = <Elements />
      break
    case 'console':
      body = <Console />
      break
    case 'micro':
      body = <MicroView />
      break
    case 'plugins':
      body = <PluginsPanel />
      break
    case 'assessment':
      body = <Assessment />
      break
    case 'sensors':
      body = <SensorPlot />
      break
    case 'records':
      body = <Records />
      break
    case 'settings':
      body = <Settings />
      break
    case 'help':
      body = <Help />
      break
    default:
      body = v && <ActionForm v={v} />
  }
  return (
    <dialog
      className={d}
      ref={ref}
      key={d}
      aria-label={titles[d]}
      onCancel={(e) => {
        e.preventDefault()
        show(null)
      }}
      onClick={(e) => {
        if (e.target === ref.current) show(null)
      }}
    >
      <div>
        <div className="dialogTitle">
          {titles[d]}
          <IconBtn label="关闭" onClick={() => show(null)}>
            <X size={20} />
          </IconBtn>
        </div>
        <div className="dialogBody scroll">{body}</div>
      </div>
      <Notice />
    </dialog>
  )
}
export function Notice() {
  const msg = useLab((s) => s.notice)
  return msg ? (
    <div role="status" className="toast" key={msg}>
      {msg}
    </div>
  ) : null
}
