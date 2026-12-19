import { useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import {
  Search,
  X,
  FlaskConical,
  BookOpen,
  Grid3X3,
  Atom,
  CircleHelp,
  FolderOpen,
  CloudCheck,
  CloudOff,
  Settings,
  Plus,
  Save,
  Menu,
  Volume2,
  VolumeX,
  NotebookPen,
  Trash2,
  Presentation,
  Microscope,
  FolderKanban,
  Activity,
  Puzzle,
  ListChecks,
} from 'lucide-react'
import { useSound, switchSound } from '../model/audio'
import { clsx } from 'clsx'
import svg from '../logo.svg?raw'
const logo = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
import { chemicals as db, indicators } from '../model/chemistry'
import { blank, example, replace, set, show, useLab, type Dialog } from '../model/store'
export function IconBtn({
  label,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button {...rest} className={clsx('icon', className)} title={label} aria-label={label}>
      {children}
    </button>
  )
}
export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (s: string) => void
  placeholder: string
}) {
  return (
    <div className="search">
      <Search size={17} />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      {value && (
        <button aria-label="清除搜索" onClick={() => onChange('')}>
          <X size={15} />
        </button>
      )}
    </div>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <FlaskConical size={32} strokeWidth={1.45} />
      {children}
    </div>
  )
}
export function ChemDot({ s }: { s: string }) {
  const c = db[s]
  return (
    <span
      className={clsx('dot', c?.phase)}
      style={{
        background: c?.color || (indicators[s] ? '#a375e9' : c?.phase === 's' ? '#dddfe7' : '#b9e1ff'),
      }}
    />
  )
}
export function matches(id: string, q: string) {
  return `${id} ${db[id]?.formula || ''} ${db[id]?.name || indicators[id]}`
    .toLowerCase()
    .includes(q.trim().toLowerCase())
}
export function chemName(s: string) {
  return db[s]?.name || indicators[s] || '蒸馏水'
}
const nav = [
  ['实验工作台', FlaskConical, null],
  ['方程式库', Atom, 'library'],
  ['元素周期表', Grid3X3, 'elements'],
  ['微观与晶体', Microscope, 'micro'],
  ['实验控制台', FolderKanban, 'console'],
  ['传感器记录仪', Activity, 'sensors'],
] as const
export function Header() {
  const audible = useSound((s) => s.enabled)
  const saved = useLab((s) => s.saved),
    [menu, toggle] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const close = () => {
    toggle(false)
    trigger.current?.focus()
  }
  useEffect(() => {
    if (!menu) return
    first.current?.focus()
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [menu])
  const open = (d: Dialog) => {
    if (menu) close()
    show(d, { libraryQuery: '' })
  }
  return (
    <header>
      <button
        ref={trigger}
        className="icon hamburger"
        title="主菜单"
        aria-label="主菜单"
        aria-expanded={menu}
        aria-controls="mainMenu"
        onClick={() => toggle(!menu)}
      >
        <Menu />
      </button>
      {menu && (
        <>
          <div className="cover" onClick={close} />
          <div className="mainMenu floating" id="mainMenu" aria-label="实验工作台菜单">
            <button ref={first} className="featured" onClick={() => open('courses')}>
              <BookOpen />
              预制实验
            </button>
            <button
              onClick={() => {
                close()
                replace(blank('未命名'))
              }}
            >
              <Plus />
              新建空白实验
            </button>
            <button
              onClick={() => {
                close()
                set({ presenting: true, drawer: '', tool: 'select', source: 0 })
              }}
            >
              <Presentation />
              授课演示
            </button>
            <button onClick={() => open('labels')}>
              <NotebookPen />
              重命名实验
            </button>
            <button onClick={() => open('files')}>
              <FolderOpen />
              我的实验
            </button>
            <button onClick={() => open('console')}>
              <FolderKanban />
              实验控制台
            </button>
            <hr />
            {nav.slice(1).map(([name, Icon, d]) => (
              <button key={name} onClick={() => open(d)}>
                <Icon />
                {name}
              </button>
            ))}
            <button onClick={() => open('plugins')}>
              <Puzzle />
              插件管理
            </button>
            <button onClick={() => open('assessment')}>
              <ListChecks />
              考评评分单
            </button>
            <hr />
            <button
              onClick={() => {
                close()
                replace(example())
              }}
            >
              <FlaskConical />
              恢复示例实验
            </button>
            <button onClick={() => open('clear')}>
              <Trash2 />
              清空实验台
            </button>
          </div>
        </>
      )}
      <div className="brand">
        <img src={logo} width="37" alt="" />
        知微化学
      </div>
      <i className="line" />
      <nav>
        {nav.map(([name, Icon, d]) => (
          <button key={name} className={!d ? 'active' : ''} onClick={() => open(d)}>
            <Icon size={18} />
            {name}
          </button>
        ))}
      </nav>
      <div className="headlinks">
        <IconBtn label="设置" onClick={() => open('settings')}>
          <Settings size={20} />
        </IconBtn>
        <span className="saved">
          {saved ? <CloudCheck size={18} /> : <CloudOff size={18} />}
          {saved ? '已自动保存' : '未保存'}
        </span>
        <IconBtn
          label={audible ? '关闭音效' : '开启音效'}
          aria-pressed={audible}
          className="soundToggle"
          onClick={switchSound}
        >
          {audible ? <Volume2 size={20} /> : <VolumeX size={20} />}
        </IconBtn>
        <IconBtn label="使用帮助" onClick={() => open('help')}>
          <CircleHelp size={20} />
        </IconBtn>
        <i className="line" />
        <button className="plain folders" onClick={() => open('files')}>
          <FolderOpen size={18} />
          我的实验
        </button>
        <button className="primary" onClick={() => open('files')}>
          <Save size={17} />
          <span>保存实验</span>
        </button>
      </div>
    </header>
  )
}
export function AddButton({ onClick, label = '添加试剂' }: { onClick: () => void; label?: string }) {
  return (
    <button className="primary" onClick={onClick}>
      <Plus size={17} />
      {label}
    </button>
  )
}
