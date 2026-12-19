import { useEffect, useState } from 'react'
import {
  Atom,
  ChevronLeft,
  CircleHelp,
  Database,
  FileText,
  FlaskConical,
  Gauge,
  Microscope,
  MoreHorizontal,
  Package,
  PanelLeftOpen,
  Redo2,
  Save,
  Settings,
  SlidersHorizontal,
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
  const shelfCollapsed = useV2((s) => s.shelfCollapsed)
  const inspectorOpen = useV2((s) => s.inspectorOpen)
  const sensorsPanelOpen = useV2((s) => s.sensorsPanelOpen)
  const microVesselId = useV2((s) => s.microVesselId)
  const crystalOpen = useV2((s) => s.crystalOpen)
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
        else if (crystalOpen) actions.openCrystal(false)
        else if (microVesselId !== null) actions.openMicro(null)
        else if (sensorsPanelOpen) actions.toggleSensorsPanel(false)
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
      } else if (ctrl && e.key.toLowerCase() === 'a') {
        if (dialog || document.querySelector('.v2-modal-backdrop')) return
        e.preventDefault()
        const allIds = useV2.getState().world.vessels.map((v) => v.id)
        if (allIds.length) {
          actions.select(allIds)
          actions.toast(`已全选 ${allIds.length} 件器材`, 'info')
        }
      } else if (ctrl && e.key.toLowerCase() === 'd') {
        if (dialog || document.querySelector('.v2-modal-backdrop')) return
        const sel = useV2.getState().selection
        if (!sel.length) return
        e.preventDefault()
        const id = sel.at(-1)!
        actions.duplicateVessel(id)
        actions.toast('已复制所选器材', 'success')
      } else if (e.code === 'Space' && !ctrl && !e.altKey) {
        if (target instanceof HTMLButtonElement || target?.getAttribute('role') === 'button') return
        if (dialog || document.querySelector('.v2-modal-backdrop')) return
        e.preventDefault()
        actions.togglePause()
      } else if (!ctrl && !e.altKey && e.key.toLowerCase() === 'r') {
        if (dialog || document.querySelector('.v2-modal-backdrop')) return
        e.preventDefault()
        actions.setUi({ view: { x: 0, y: 0, zoom: 1 } })
        window.dispatchEvent(new CustomEvent('v2-reset-view'))
        actions.toast('已重置 3D 视角', 'info')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog, drawer, selection.length, moreOpen, crystalOpen, microVesselId, sensorsPanelOpen])

  const openDialog = (name: 'console' | 'plugins' | 'report' | 'settings' | 'help') => {
    setMoreOpen(false)
    actions.setUi({ dialog: name, drawer: '' })
  }

  const toggleMicro = () => {
    setMoreOpen(false)
    if (microVesselId !== null) {
      actions.openMicro(null)
      return
    }
    const targetId = selection.at(-1) ?? world.vessels[0]?.id ?? null
    if (targetId === null) {
      actions.toast('请先在实验台上放置容器', 'info')
      return
    }
    actions.openMicro(targetId)
  }

  const toggleCrystal = () => {
    setMoreOpen(false)
    actions.openCrystal()
  }

  const toggleSensors = () => {
    setMoreOpen(false)
    actions.toggleSensorsPanel()
  }

  const toggleInspector = () => {
    setMoreOpen(false)
    if (typeof window !== 'undefined' && window.innerWidth < 760) {
      actions.setUi({ drawer: drawer === 'inspector' ? '' : 'inspector' })
    } else {
      actions.toggleInspector()
    }
  }

  const handleHeaderShelfToggle = () => {
    setMoreOpen(false)
    if (typeof window !== 'undefined' && window.innerWidth < 760) {
      actions.setUi({ drawer: drawer === 'supply' ? '' : 'supply' })
    } else if (shelfCollapsed) {
      actions.toggleShelf()
    }
  }

  return (
    <div
      className="v2-app"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-theme={theme}
      data-dialog={dialog ?? undefined}
      data-sensors={sensorsPanelOpen ? 'open' : 'closed'}
      data-shelf={shelfCollapsed ? 'collapsed' : 'open'}
    >
      <header className="v2-header">
        <div className="v2-brand">
          <span className="v2-logo" aria-hidden="true">
            <FlaskConical size={18} />
          </span>
          <strong className="v2-brandName">知微化学</strong>
        </div>

        <span className="v2-brandSep" aria-hidden="true" />

        <div className="v2-title">
          <span className="v2-titleName" title={world.name}>
            {world.name}
          </span>
          <span className="v2-clock" aria-label="实验计时">
            {formatTime(world.timeMs)}
          </span>
          <span
            className={`v2-saveState ${saved ? 'isSaved' : 'isDirty'}`}
            aria-live="polite"
            title={saved ? '实验已保存到本机' : '有未保存的更改'}
          >
            <i className="v2-saveDot" aria-hidden="true" />
            <span className="v2-saveText">{saved ? '已保存' : '未保存'}</span>
          </span>
        </div>

        <nav className="v2-headerActions" aria-label="应用功能">
          <button
            type="button"
            className="v2-iconBtn v2-mobileOnly"
            aria-label="属性与记录"
            data-v2-action="drawer-inspector"
            onClick={() => actions.setUi({ drawer: drawer === 'inspector' ? '' : 'inspector' })}
          >
            <PanelLeftOpen size={17} />
          </button>

          {shelfCollapsed && (
            <button
              type="button"
              className="v2-btn v2-shelfHeaderBtn v2-desktopTabletOnly"
              data-v2-action="header-toggle-shelf"
              aria-label="展开器材栏"
              aria-expanded={false}
              title="展开右侧器材与试剂栏"
              onClick={handleHeaderShelfToggle}
            >
              <FlaskConical size={15} />
              <span>器材栏</span>
            </button>
          )}

          <button
            type="button"
            className={`v2-btn v2-shelfHeaderBtn v2-mobileOnly ${drawer === 'supply' ? 'isActive' : ''}`}
            data-v2-action="drawer-supply"
            aria-label="器材栏"
            aria-expanded={drawer === 'supply'}
            onClick={() => actions.setUi({ drawer: drawer === 'supply' ? '' : 'supply' })}
          >
            <FlaskConical size={15} />
            <span>器材栏</span>
          </button>

          <button
            type="button"
            className="v2-btn v2-ghost v2-utilBtn"
            aria-label="撤销"
            title="撤销 (Ctrl+Z)"
            disabled={!past.length}
            data-v2-action="undo"
            onClick={() => actions.undo()}
          >
            <Undo2 size={15} />
            <span>撤销</span>
          </button>
          <button
            type="button"
            className="v2-btn v2-ghost v2-utilBtn"
            aria-label="重做"
            title="重做 (Ctrl+Shift+Z)"
            disabled={!future.length}
            data-v2-action="redo"
            onClick={() => actions.redo()}
          >
            <Redo2 size={15} />
            <span>重做</span>
          </button>
          <button
            type="button"
            className="v2-btn v2-ghost v2-utilBtn"
            aria-label="保存实验"
            title="保存 (Ctrl+S)"
            data-v2-action="save"
            onClick={() => {
              actions.markSaved()
              actions.toast('实验已保存到本机', 'success')
            }}
          >
            <Save size={15} />
            <span>保存</span>
          </button>

          <span className="v2-divider v2-hidePhone" aria-hidden="true" />

          <button
            type="button"
            className={`v2-btn v2-ghost ${microVesselId !== null ? 'isActive' : ''}`}
            data-v2-action="open-micro"
            aria-pressed={microVesselId !== null}
            title="实时微观离子视图"
            onClick={toggleMicro}
          >
            <Microscope size={15} />
            <span>微观离子</span>
          </button>
          <button
            type="button"
            className={`v2-btn v2-ghost ${crystalOpen ? 'isActive' : ''}`}
            data-v2-action="open-crystal"
            aria-pressed={crystalOpen}
            title="3D 晶体结构实验室"
            onClick={toggleCrystal}
          >
            <Atom size={15} />
            <span>晶体观察</span>
          </button>
          <button
            type="button"
            className={`v2-btn v2-ghost ${sensorsPanelOpen ? 'isActive' : ''}`}
            data-v2-action="open-sensors"
            aria-pressed={sensorsPanelOpen}
            title="实时传感器曲线面板"
            onClick={toggleSensors}
          >
            <Gauge size={15} />
            <span>传感器</span>
          </button>
          <button
            type="button"
            className={`v2-btn v2-ghost ${inspectorOpen ? 'isActive' : ''}`}
            data-v2-action="toggle-inspector"
            aria-pressed={inspectorOpen}
            title="展开或收起属性面板"
            onClick={toggleInspector}
          >
            <SlidersHorizontal size={15} />
            <span>属性</span>
          </button>

          <span className="v2-divider v2-wideOnly" aria-hidden="true" />

          <button
            type="button"
            className="v2-btn v2-ghost v2-wideOnly"
            data-v2-action="open-console"
            onClick={() => openDialog('console')}
          >
            <Database size={15} />
            <span>控制台</span>
          </button>
          <button
            type="button"
            className="v2-btn v2-ghost v2-wideOnly"
            data-v2-action="open-report"
            onClick={() => openDialog('report')}
          >
            <FileText size={15} />
            <span>报告</span>
          </button>
          <button
            type="button"
            className="v2-btn v2-ghost v2-wideOnly"
            data-v2-action="open-plugins"
            onClick={() => openDialog('plugins')}
          >
            <Package size={15} />
            <span>插件</span>
          </button>

          <button
            type="button"
            className={`v2-btn v2-ghost v2-moreBtn ${moreOpen ? 'isActive' : ''}`}
            aria-label="更多功能"
            aria-expanded={moreOpen}
            data-v2-action="open-more"
            onClick={() => setMoreOpen((v) => !v)}
          >
            <MoreHorizontal size={16} />
            <span>更多</span>
          </button>

          <span className="v2-divider v2-hidePhone" aria-hidden="true" />

          <button
            type="button"
            className="v2-iconBtn"
            aria-label={sound ? '关闭音效' : '开启音效'}
            title={sound ? '关闭音效' : '开启音效'}
            data-v2-action="toggle-sound"
            onClick={() => actions.setUi({ sound: !sound })}
          >
            {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button
            type="button"
            className="v2-iconBtn"
            aria-label="设置"
            title="设置"
            data-v2-action="open-settings"
            onClick={() => openDialog('settings')}
          >
            <Settings size={16} />
          </button>
          <button
            type="button"
            className="v2-iconBtn v2-wideOnly"
            aria-label="使用帮助"
            title="使用帮助"
            data-v2-action="open-help"
            onClick={() => openDialog('help')}
          >
            <CircleHelp size={16} />
          </button>
        </nav>

        {moreOpen && (
          <>
            <div className="v2-moreCover" onClick={() => setMoreOpen(false)} />
            <div className="v2-moreMenu" role="menu" aria-label="更多功能">
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem v2-morePhoneOnly"
                data-v2-action="more-micro"
                onClick={toggleMicro}
              >
                <Microscope size={15} /> 微观离子
              </button>
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem v2-morePhoneOnly"
                data-v2-action="more-crystal"
                onClick={toggleCrystal}
              >
                <Atom size={15} /> 晶体观察
              </button>
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem v2-morePhoneOnly"
                data-v2-action="more-sensors"
                onClick={toggleSensors}
              >
                <Gauge size={15} /> 传感器
              </button>
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem v2-morePhoneOnly"
                data-v2-action="more-inspector"
                onClick={toggleInspector}
              >
                <SlidersHorizontal size={15} /> 属性面板
              </button>
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem"
                data-v2-action="more-console"
                onClick={() => openDialog('console')}
              >
                <Database size={15} /> 控制台
              </button>
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem"
                data-v2-action="more-report"
                onClick={() => openDialog('report')}
              >
                <FileText size={15} /> 实验报告
              </button>
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem"
                data-v2-action="more-plugins"
                onClick={() => openDialog('plugins')}
              >
                <Package size={15} /> 扩展插件
              </button>
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem v2-morePhoneOnly"
                data-v2-action="more-settings"
                onClick={() => openDialog('settings')}
              >
                <Settings size={15} /> 设置
              </button>
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem"
                data-v2-action="more-help"
                onClick={() => openDialog('help')}
              >
                <CircleHelp size={15} /> 使用帮助
              </button>
              <button
                type="button"
                role="menuitem"
                className="v2-moreItem v2-morePhoneOnly"
                data-v2-action="more-sound"
                onClick={() => {
                  setMoreOpen(false)
                  actions.setUi({ sound: !sound })
                }}
              >
                {sound ? <Volume2 size={15} /> : <VolumeX size={15} />} {sound ? '关闭音效' : '开启音效'}
              </button>
            </div>
          </>
        )}
      </header>

      <main
        className="v2-main"
        data-inspector={inspectorOpen ? 'open' : 'closed'}
        data-shelf={shelfCollapsed ? 'collapsed' : 'open'}
      >
        <aside
          className={`v2-side v2-left v2-inspectorDrawer ${inspectorOpen ? 'isDesktopOpen' : ''} ${drawer === 'inspector' ? 'isOpen' : ''}`}
          aria-label="属性与记录"
        >
          <InspectorPanel />
        </aside>

        <section className="v2-benchPane" aria-label="实验台">
          <Bench />
          {shelfCollapsed && (
            <button
              type="button"
              className="v2-shelfExpandTab v2-desktopTabletOnly"
              data-v2-action="toggle-shelf"
              aria-label="展开器材栏"
              aria-expanded={false}
              title="展开右侧器材与试剂栏"
              onClick={() => actions.toggleShelf()}
            >
              <ChevronLeft size={15} aria-hidden="true" />
              <span>展开器材栏</span>
            </button>
          )}
        </section>

        <aside
          className={`v2-side v2-right v2-shelfDock ${shelfCollapsed ? 'isCollapsed' : ''} ${drawer === 'supply' ? 'isOpen' : ''}`}
          aria-label="器材与试剂"
        >
          <div className="v2-shelfContent">
            <SupplyPanel />
          </div>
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