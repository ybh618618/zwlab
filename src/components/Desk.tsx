import { useEffect, useLayoutEffect, useState } from 'react'
import { FlaskConical } from 'lucide-react'
import { clsx } from 'clsx'
import { changeZoom } from '../app-ui/bench/deskUtils'
import { DeskScene } from '../app-ui/bench/DeskScene'
import { useDeskController } from '../app-ui/bench/useDeskController'
import { Guide, Practice } from '../app-ui/bench/Overlays'
import { DeskToolbar, MobileActions, PresentingBanner, ZoomControls } from '../app-ui/bench/Toolbar'
import { TimeControls } from '../app-ui/panels/TimeControls'
import { Bench3D } from './Bench3D'
import { FullscreenShards } from './FullscreenShards'
import { TextbookGuide } from './TextbookGuide'
import { TotemControl } from './IncidentView'
import { VolumeTray } from './VolumeTray'
import { show, useLab } from '../model/store'
import { setBenchApi, setBenchCobaltGlass, setBenchFumeHood } from '../app-ui/bench/benchApi'
import { restartIncidentTimer } from '../app-ui/state'

export function Desk({ report3D }: { report3D: (ready: boolean) => void }) {
  const ctx = useDeskController()
  const {
    root,
    view,
    tool,
    lab,
    drag,
    selection,
    incident,
    viewport,
    presenting,
    background,
    reduced,
    scale,
    marquee,
    down,
    moving,
    end,
    pos,
    dropShelfItem,
    flameContact,
    setDrag,
    setHose,
    previewHoseEnd,
    setMarquee,
    closeVolume,
    volumePreview,
    setVolumePreview,
    pending,
    prep,
    setPrepared,
    modelPoses,
    pipePoses,
    shardPoses,
  } = ctx
  const cobalt = useLab((s) => s.cobaltGlass)
  const easterEgg = useLab((s) => s.easterEgg)
  const fumeHood = useLab((s) => s.lab.fumeHood)
  useEffect(() => {
    setBenchCobaltGlass(cobalt)
    setBenchFumeHood(!!fumeHood)
  }, [cobalt, fumeHood])
  // Defer the fullscreen-shard WebGL context until after the click gesture resolves.
  // Creating a second WebGL context synchronously in the click handler blocks the main thread
  // for 1-3 s on software GL and makes the triggering gesture (and guide clicks) time out.
  const [shardsReady, setShardsReady] = useState(false)
  const incidentKey = incident?.id
  useLayoutEffect(() => {
    if (!shardPoses.length || incidentKey == null) {
      setShardsReady(false)
      return
    }
    // Grant a fresh window before scheduling the shard renderer; this runs in the same commit
    // as the incident so a slow commit can never let the finish timer expire first.
    restartIncidentTimer()
    // 400 ms lets the triggering click gesture finish before the shard renderer's WebGL
    // context/shader setup (seconds on software GL) can occupy the main thread.
    const timer = window.setTimeout(() => {
      restartIncidentTimer()
      setShardsReady(true)
    }, 400)
    return () => window.clearTimeout(timer)
  }, [incidentKey, shardPoses.length])
  // Parent layout effects run after FullscreenShards' own layout effect (which builds its WebGL
  // context), but before pending timers. Restarting here guarantees the burst/shards window is
  // measured from when the first frame is actually visible, not from the click.
  useLayoutEffect(() => {
    if (!shardsReady || incidentKey == null) return
    restartIncidentTimer()
    // First shard frame compiles WebGL shaders and can block for seconds; restart again right
    // after that frame (rAF callbacks run before due timers) so burst/condensate stay visible.
    let second = 0
    const first = requestAnimationFrame(() => {
      restartIncidentTimer()
      second = requestAnimationFrame(() => restartIncidentTimer())
    })
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
    }
  }, [shardsReady, incidentKey])
  return (
    <section
      className={clsx('desk', tool, drag && 'moving')}
      ref={root}
      data-background={background}
      data-motion={reduced ? 'reduced' : 'auto'}
      data-cobalt={cobalt || undefined}
      onContextMenu={(e) => {
        if (!(e.target as Element).closest('.floating')) e.preventDefault()
      }}
      onPointerMove={moving}
      onPointerUp={end}
      onPointerCancel={() => {
        flameContact.current.clear()
        setDrag(null)
        setHose(undefined)
        previewHoseEnd(undefined)
        setMarquee(undefined)
      }}
      onWheel={(e) => {
        if ((e.target as HTMLElement).closest('.floating')) return
        const [x, y] = pos(e.clientX, e.clientY)
        changeZoom(e.deltaY > 0 ? -0.1 : 0.1, (x + view.x) * view.zoom, (y + view.y) * view.zoom)
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-zhiwei-shelf')) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        const [kind, key] = e.dataTransfer.getData('text/plain').split('/')
        if (kind === 'tool' || kind === 'chem' || kind === 'gasJar')
          dropShelfItem({ kind, key, x: e.clientX, y: e.clientY })
      }}
    >
      <div
        className="field"
        style={{
          backgroundPosition: `${view.x * scale}px ${view.y * scale}px`,
          backgroundSize: `${Math.max(10, 22 * view.zoom)}px ${Math.max(10, 22 * view.zoom)}px`,
        }}
        onPointerDown={(e) => down(e)}
      />
      {marquee &&
        (() => {
          const box = root.current!.getBoundingClientRect()
          return (
            <div
              className="marquee"
              style={{
                left: marquee.x - box.left + Math.min(0, marquee.dx),
                top: marquee.y - box.top + Math.min(0, marquee.dy),
                width: Math.abs(marquee.dx),
                height: Math.abs(marquee.dy),
              }}
            />
          )
        })()}
      <DeskScene ctx={ctx} />
      {!lab.items.length && (
        <div className="emptyDesk">
          <FlaskConical size={44} />
          <b>空白实验台</b>
          {presenting ? '退出授课演示后可取用器材和药品' : '从右侧器材库取用器材和药品'}
        </div>
      )}
      <PresentingBanner />
      <span className="deskNote">安全提示：仅供虚拟教学，请勿在现实中模仿</span>
      <button className="reportButton floating" onClick={() => show('records')}>
        实验报告
      </button>
      <button className="titlebar floating" title="修改实验名称" onClick={() => show('labels')}>
        <FlaskConical size={17} />
        <strong>{lab.name}</strong>
      </button>
      <ZoomControls />
      <TimeControls />
      {ctx.progress && <TextbookGuide id={ctx.progress.id} index={ctx.progress.step} key={ctx.progress.id} />}
      {lab.task != null && <Practice id={lab.task} />}
      {lab.lesson != null && <Guide id={lab.lesson} />}
      {pending && pending.mode !== '倾倒' && (
        <VolumeTray action={pending} onPreview={setVolumePreview} close={closeVolume} />
      )}
      {prep && !volumePreview ? (
        <div className="gesturePrep floating">
          {prep.mode}已准备 · 拖动源容器到接收容器
          <button className="icon" aria-label="取消预备操作" onClick={() => setPrepared(undefined)}>
            ×
          </button>
        </div>
      ) : null}
      <Bench3D
        viewport={viewport}
        poses={modelPoses}
        paths={pipePoses}
        settings={{ ...view, scale, background }}
        report={report3D}
        onReady={(api) => {
          setBenchApi(api)
          setBenchCobaltGlass(cobalt)
          setBenchFumeHood(!!fumeHood)
        }}
      />
      {shardsReady && shardPoses.length > 0 && (
        <FullscreenShards key={incidentKey} desk={root} blasts={shardPoses} />
      )}
      {!presenting && easterEgg && <TotemControl />}
      <DeskToolbar clearTube={ctx.clearTube} />
      {selection.length > 1 && (
        <div className="multiStatus floating">
          已选中 {selection.length} 件器材 <button onClick={() => ctx.remove?.(selection)}>移除所选</button>
        </div>
      )}
      {tool !== 'select' && (
        <div className="hint">
          {ctx.source ? '请选择接收容器' : ctx.label[tool]} <button onClick={() => ctx.toggleTool('select')}>退出</button>
        </div>
      )}
      <MobileActions />
    </section>
  )
}
