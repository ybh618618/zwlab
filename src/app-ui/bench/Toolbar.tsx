import { Maximize, Undo2, Redo2, Trash2, Minus, Plus, Scan, Box, SlidersHorizontal, X } from 'lucide-react'
import { clsx } from 'clsx'
import { set, show, toggleTool, undo, useLab } from '../../model/store'
import { IconBtn } from '../../components/Common'
import { controls, fit, changeZoom } from './deskUtils'

export function DeskToolbar({ clearTube }: { clearTube?: () => void }) {
  const tool = useLab((s) => s.tool),
    past = useLab((s) => s.past),
    future = useLab((s) => s.future)
  return (
    <div className="tools floating">
      {controls.map(([k, name, Icon]) => (
        <button
          key={k}
          className={tool === k ? 'active' : ''}
          onClick={() => {
            clearTube?.()
            toggleTool(k)
          }}
        >
          <Icon fill={tool === k && k === 'select' ? 'currentColor' : 'none'} />
          {name}
        </button>
      ))}
      <i className="line" />
      <button disabled={!past.length} onClick={() => undo()}>
        <Undo2 />
        撤销
      </button>
      <button disabled={!future.length} onClick={() => undo(false)}>
        <Redo2 />
        重做
      </button>
      <i className="line" />
      <button className="danger" onClick={() => show('clear')}>
        <Trash2 />
        清空
      </button>
    </div>
  )
}

export function ZoomControls() {
  const zoom = Math.round(useLab((s) => s.view.zoom) * 100)
  return (
    <div className="zoom floating">
      <IconBtn label="缩小" onClick={() => changeZoom(-0.1)}>
        <Minus />
      </IconBtn>
      <button
        title="重置视图"
        onClick={() => set({ view: { x: 0, y: 0, zoom: 1 } })}
      >
        {zoom}%
      </button>
      <IconBtn label="放大" onClick={() => changeZoom(0.1)}>
        <Plus />
      </IconBtn>
      <i className="line" />
      <IconBtn label="适应画布" onClick={fit}>
        <Scan />
      </IconBtn>
    </div>
  )
}

export function MobileActions() {
  return (
    <div className="mobileActions">
      <button className="floating" onClick={() => set({ drawer: 'left' })}>
        <Box />
        器材与试剂
      </button>
      <button className="floating" onClick={fit}>
        <Maximize />
      </button>
      <button className="floating" onClick={() => set({ drawer: 'right' })}>
        <SlidersHorizontal />
        属性与记录
      </button>
    </div>
  )
}

export function PresentingBanner() {
  const presenting = useLab((s) => s.presenting)
  if (!presenting) return null
  return (
    <button className="exitPresentation floating" onClick={() => set({ presenting: false })}>
      <X size={16} />
      退出授课演示
    </button>
  )
}

export { clsx }
