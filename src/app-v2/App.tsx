import { useEffect, useState } from 'react'
import {
  BookOpenCheck,
  CircleHelp,
  Database,
  FileText,
  FlaskConical,
  Gauge,
  MoreHorizontal,
  Package,
  PanelLeftOpen,
  PanelRightOpen,
  Redo2,
  Save,
  Settings,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useV2, actions } from './state/store'
import { Bench } from './bench/Bench'
import { SupplyPanel } from './panels/SupplyPanel'
import { InspectorPanel } from './panels/InspectorPanel'
import { GlobalDialogs } from './ecosystem/GlobalDialogs'
import { clearShareHash, readShareFromLocation } from './ecosystem/share'
import { startSimulation } from './state/simulation'
import './app.css'

function formatTime(ms: number) {
  const total = Math.floor(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function App() {
  const world = useV2((s) => s.world)
  const dialog = useV2((s) => s.dialog)
  const drawer = useV2((s) => s.drawer)
  const selection = useV2((s) => s.selection)
  const notice = useV2((s) => s.notice)
  const noticeKind = useV2((s) => s.noticeKind)
  const past = useV2((s) => s.past)
  const future = useV2((s) => s.future)
  const theme = useV2((s) => s.theme)
  const sound = useV2((s) => s.sound)
  const reducedMotion = useV2((s) => s.reducedMotion)
  const saved = useV2((s) => s.saved)
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => {
    const stop = startSimulation()
    const shared = readShareFromLocation()
    if (shared) {
      actions.load(shared)
      clearShareHash()
      actions.toast('已从分享链接载入实验', 'success')
    }
    return () => stop()
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : ''
    document.documentElement.dataset.v2 = 'true'
    return () => {
      delete document.documentElement.dataset.v2
    }
  }, [theme])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      if (e.key === 'Escape') {
        if (moreOpen) setMoreOpen(false)
        else if (dialog) actions.setUi({ dialog: null })
        else if (drawer) actions.setUi({ drawer: '' })
        else if (selection.length) actions.select([])
        return
      }
      if (typing) return
      const ctrl = e.ctrlKey || e.metaKey
      if (ctrl && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) actions.redo()
        else actions.undo()
      } else if (ctrl && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        actions.redo()
      } else if (ctrl && e.key.toLowerCase() === 's') {
        e.preventDefault()
        actions.markSaved()
        actions.toast('实验已保存到本机', 'success')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog, drawer, selection.length, moreOpen])

  const openDialog = (name: 'console' | 'tasks' | 'plugins' | 'sensors' | 'report' | 'settings' | 'help') => {
    setMoreOpen(false)
    actions.setUi({ dialog: name, drawer: '' })
  }

  return (
    <div
      className="v2-app"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-theme={theme}
      data-dialog={dialog ?? undefined}
    >
      <header className="v2-header">
        <div className="v2-brand">
          <span className="v2-logo" aria-hidden="true">
            <FlaskConical size={20} />
          </span>
          <div className="v2-brandText">
            <strong>知微化学</strong>
            <span>2.0 · 可计算实验台</span>
          </div>
        </div>

        <div className="v2-title">
          <span className="v2-titleName" title={world.name}>
            {world.name}
          </span>
          <span className="v2-clock" aria-label="实验计时">
            {formatTime(world.timeMs)}
          </span>
          <span className={`v2-saveState ${saved ? 'isSaved' : 'isDirty'}`} aria-live="polite">
            {saved ? '已保存' : '未保存'}
          </span>
        </div>

        <nav className="v2-headerActions" aria-label="应用功能">
          <button
            type="button"
            className="v2-iconBtn v2-mobileOnly"
            aria-label="器材与试剂"
            data-v2-action="drawer-supply"
            onClick={() => actions.setUi({ drawer: drawer === 'supply' ? '' : 'supply' })}
          >
            <PanelLeftOpen size={18} />
          </button>
          <button
            type="button"
            className="v2-iconBtn v2-mobileOnly"
            aria-label="属性与记录"
            data-v2-action="drawer-inspector"
            onClick={() => actions.setUi({ drawer: drawer === 'inspector' ? '' : 'inspector' })}
          >
            <PanelRightOpen size={18} />
          </button>
          <button
            type="button"
            className="v2-iconBtn"
            aria-label="撤销"
            title="撤销 (Ctrl+Z)"
            disabled={!past.length}
            data-v2-action="undo"
            onClick={() => actions.undo()}
          >
            <Undo2 size={17} />
          </button>
          <button
            type="button"
            className="v2-iconBtn"
            aria-label="重做"
            title="重做 (Ctrl+Shift+Z)"
            disabled={!future.length}
            data-v2-action="redo"
            onClick={() => actions.redo()}
          >
            <Redo2 size={17} />
          </button>
          <button
            type="button"
            className="v2-iconBtn"
            aria-label="保存实验"
            title="保存 (Ctrl+S)"
            data-v2-action="save"
            onClick={() => {
              actions.markSaved()
              actions.toast('实验已保存到本机', 'success')
            }}
          >
            <Save size={17} />
          </button>
          <span className="v2-divider" aria-hidden="true" />
          <button type="button" className="v2-btn v2-ghost" data-v2-action="open-console" onClick={() => openDialog('console')}>
            <Database size={16} />
            <span>控制台</span>
          </button>
          <button type="button" className="v2-btn v2-ghost" data-v2-action="open-tasks" onClick={() => openDialog('tasks')}>
            <BookOpenCheck size={16} />
            <span>课程</span>
          </button>
          <button type="button" className="v2-btn v2-ghost" data-v2-action="open-sensors" onClick={() => openDialog('sensors')}>
            <Gauge size={16} />
            <span>传感器</span>
          </button>
          <button type="button" className="v2-btn v2-ghost" data-v2-action="open-report" onClick={() => openDialog('report')}>
            <FileText size={16} />
            <span>报告</span>
          </button>
          <button type="button" className="v2-btn v2-ghost" data-v2-action="open-plugins" onClick={() => openDialog('plugins')}>
            <Package size={16} />
            <span>插件</span>
          </button>
          <span className="v2-divider" aria-hidden="true" />
          <button
            type="button"
            className="v2-iconBtn"
            aria-label={sound ? '关闭音效' : '开启音效'}
            data-v2-action="toggle-sound"
            onClick={() => actions.setUi({ sound: !sound })}
          >
            {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          <button
            type="button"
            className="v2-iconBtn"
            aria-label="设置"
            data-v2-action="open-settings"
            onClick={() => openDialog('settings')}
          >
            <Settings size={17} />
          </button>
          <button
            type="button"
            className="v2-iconBtn v2-mobileOnly"
            aria-label="更多功能"
            aria-expanded={moreOpen}
            data-v2-action="open-more"
            onClick={() => setMoreOpen((v) => !v)}
          >
            <MoreHorizontal size={18} />
          </button>
          <button
            type="button"
            className="v2-iconBtn v2-desktopOnly"
            aria-label="使用帮助"
            data-v2-action="open-help"
            onClick={() => openDialog('help')}
          >
            <CircleHelp size={17} />
          </button>
        </nav>
        {moreOpen && (
          <>
            <div className="v2-moreCover" onClick={() => setMoreOpen(false)} />
            <div className="v2-moreMenu" role="menu" aria-label="更多功能">
              <button type="button" role="menuitem" className="v2-moreItem" data-v2-action="more-sensors" onClick={() => openDialog('sensors')}>
                <Gauge size={16} /> 传感器
              </button>
              <button type="button" role="menuitem" className="v2-moreItem" data-v2-action="more-report" onClick={() => openDialog('report')}>
                <FileText size={16} /> 报告
              </button>
              <button type="button" role="menuitem" className="v2-moreItem" data-v2-action="more-plugins" onClick={() => openDialog('plugins')}>
                <Package size={16} /> 插件
              </button>
              <button type="button" role="menuitem" className="v2-moreItem" data-v2-action="more-settings" onClick={() => openDialog('settings')}>
                <Settings size={16} /> 设置
              </button>
              <button type="button" role="menuitem" className="v2-moreItem" data-v2-action="more-help" onClick={() => openDialog('help')}>
                <CircleHelp size={16} /> 使用帮助
              </button>
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem"
                data-v2-action="more-sound"
                onClick={() => {
                  setMoreOpen(false)
                  actions.setUi({ sound: !sound })
                }}
              >
                {sound ? <Volume2 size={16} /> : <VolumeX size={16} />} {sound ? '关闭音效' : '开启音效'}
              </button>
            </div>
          </>
        )}
      </header>

      <main className="v2-main">
        <aside className={`v2-side v2-left ${drawer === 'supply' ? 'isOpen' : ''}`} aria-label="器材与试剂">
          <SupplyPanel />
        </aside>
        <section className="v2-benchPane" aria-label="实验台">
          <Bench />
        </section>
        <aside className={`v2-side v2-right ${drawer === 'inspector' ? 'isOpen' : ''}`} aria-label="属性与记录">
          <InspectorPanel />
        </aside>
        {drawer && <div className="v2-drawerCover" onClick={() => actions.setUi({ drawer: '' })} />}
      </main>

      <GlobalDialogs />

      {notice && (
        <div className={`v2-notice is-${noticeKind}`} role="status" aria-live="polite">
          {notice}
        </div>
      )}
    </div>
  )
}