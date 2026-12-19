import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  get,
  set,
  show,
  save,
  useLab,
  undo,
  remove,
  pick,
  selected,
  place,
  nudgeSelection,
  replace,
  toast,
  hydrateWorkbenchFromIDB,
} from './model/store'
import { Header } from './components/Common'
import { Desk } from './components/Desk'
import { Supply } from './components/Supply'
import { Inspector } from './components/Inspector'
import { IncidentView } from './components/IncidentView'
import { Dialogs, Notice } from './components/Dialogs'
import { installSound } from './model/audio'
import { startSimulationLoop } from './app-ui/state/simulation'
import { readShareFromLocation } from './app-ui/console/urlShare'
import { initConsole } from './app-ui/console/storage'
import { Onboarding } from './app-ui/panels/Onboarding'
import './style.css'

window.addEventListener('keydown', (e) => {
  const { dialog, presenting, incident } = get(),
    v = selected(),
    ctrl = e.ctrlKey || e.metaKey,
    key = e.key.toLowerCase()
  if (dialog || incident || document.querySelector('.webglGate')) return
  if (e.key === 'Escape') {
    if (presenting) {
      set({ presenting: false })
      return
    }
    pick(0)
    set({ tool: 'select', drawer: '', source: 0, interaction: get().interaction + 1 })
  }
  if (
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLTextAreaElement ||
    e.target instanceof HTMLSelectElement
  )
    return
  if (ctrl && ['z', 's', 'y', 'd'].includes(key)) {
    e.preventDefault()
    if (key === 's') show('files')
    else if (key === 'd') {
      if (v) place(v.key, undefined, undefined, v)
    } else undo(key === 'z' && !e.shiftKey)
  }
  if (v && ['Backspace', 'Delete'].includes(e.key))
    remove(get().selection.length > 1 ? get().selection : v.id)
  if (v && e.key.startsWith('Arrow')) {
    e.preventDefault()
    const dx = key === 'arrowright' ? 5 : key === 'arrowleft' ? -5 : 0
    const dy = key === 'arrowdown' ? 5 : key === 'arrowup' ? -5 : 0
    nudgeSelection(dx, dy)
  }
})
function App() {
  const { drawer, dialog, presenting, incident, theme, cobaltGlass } = useLab()
  const [webgl, report3D] = useState<boolean | null>(null)
  useEffect(() => {
    document.documentElement.dataset.theme = theme === '默认' ? '' : theme
    document.documentElement.dataset.cobalt = String(cobaltGlass)
  }, [theme, cobaltGlass])
  useEffect(() => {
    const stop = startSimulationLoop()
    void initConsole()
    void hydrateWorkbenchFromIDB()
    void readShareFromLocation().then((lab) => {
      if (lab) {
        replace(lab)
        toast('已从分享链接导入实验')
        try {
          history.replaceState(null, '', location.pathname + location.search)
        } catch {
          /* file:// may disallow */
        }
      }
    })
    return () => {
      stop?.()
    }
  }, [])
  return (
    <>
      <div className="benchShell" inert={!!incident || webgl !== true}>
        {!presenting && <Header />}
        <main className={presenting ? 'presentation' : undefined}>
          <Desk report3D={report3D} />
          {!presenting && <Supply />}
          {drawer === 'right' && <Inspector />}
        </main>
        {!presenting && <Onboarding />}
        {drawer && <div className="cover dim drawerCover" onClick={() => set({ drawer: '' })} />}
        <Dialogs />
        {!dialog && <Notice />}
      </div>
      {webgl === true && <IncidentView incident={incident} key={incident?.id} />}
      {webgl !== true && (
        <div className="webglGate" role={webgl === false ? 'alert' : 'status'}>
          <section>
            <h1>{webgl === false ? '此浏览器无法启动 WebGL 2' : '正在加载三维实验台…'}</h1>
            {webgl === false && (
              <>
                <p>
                  请换用最新版 Chrome、Edge、Firefox 或 Safari，并确认已开启硬件加速。三维实验台需要 WebGL 2。
                </p>
                <button className="primary" onClick={() => location.reload()}>
                  重新检测
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </>
  )
}
installSound()
save()
createRoot(document.getElementById('root')!).render(<App />)
