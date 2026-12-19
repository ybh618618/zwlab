import { useEffect, useRef, useState } from 'react'
import {
  CRYSTAL_IDS,
  mountCrystalViewer,
  type CrystalId,
  type CrystalVisualStyle,
  type MountedCrystalViewer,
  type SharingAnimationState,
} from './crystalViewer'

export interface CrystalViewerProps {
  structure?: CrystalId
  style?: CrystalVisualStyle
  translucent?: boolean
  highlight?: number | null
  sharing?: boolean
  stepDurationMs?: number
  controls?: boolean
  height?: number
  className?: string
  onSharing?: (state: SharingAnimationState) => void
}

export function CrystalViewer({
  structure = 'NaCl',
  style = 'ball-stick',
  translucent = false,
  highlight = null,
  sharing = false,
  stepDurationMs = 900,
  controls = true,
  height = 320,
  className,
  onSharing,
}: CrystalViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<MountedCrystalViewer | null>(null)
  const onSharingRef = useRef(onSharing)
  onSharingRef.current = onSharing
  const [current, setCurrent] = useState<CrystalId>(structure)
  const [currentStyle, setCurrentStyle] = useState<CrystalVisualStyle>(style)
  const [translucentState, setTranslucentState] = useState(translucent)
  const [sharingLabel, setSharingLabel] = useState('')

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let viewer: MountedCrystalViewer
    try {
      viewer = mountCrystalViewer(container, {
        structure,
        style,
        translucent,
        stepDurationMs,
        onSharing: (state) => {
          onSharingRef.current?.(state)
          if (state.current) {
            setSharingLabel(
              state.current.label +
                ' ×' +
                state.current.share.toLocaleString() +
                (state.done ? ' · 完成' : ''),
            )
          }
        },
      })
    } catch {
      return
    }
    viewerRef.current = viewer
    setCurrent(structure)
    setCurrentStyle(style)
    setTranslucentState(translucent)
    if (sharing) viewer.startSharing()
    return () => {
      viewer.destroy()
      viewerRef.current = null
    }
    // The viewer is mounted once; prop changes are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setCurrent(structure)
    viewerRef.current?.setStructure(structure)
  }, [structure])
  useEffect(() => {
    setCurrentStyle(style)
    viewerRef.current?.setStyle(style)
  }, [style])
  useEffect(() => {
    setTranslucentState(translucent)
    viewerRef.current?.setTranslucent(translucent)
  }, [translucent])
  useEffect(() => {
    viewerRef.current?.setHighlight(highlight)
  }, [highlight])
  useEffect(() => {
    if (sharing) viewerRef.current?.startSharing()
    else viewerRef.current?.stopSharing()
  }, [sharing])

  const pickStructure = (id: CrystalId) => {
    setCurrent(id)
    viewerRef.current?.setStructure(id)
  }
  const pickStyle = (next: CrystalVisualStyle) => {
    setCurrentStyle(next)
    viewerRef.current?.setStyle(next)
  }
  const toggleTranslucent = () => {
    const next = !translucentState
    setTranslucentState(next)
    viewerRef.current?.setTranslucent(next)
  }

  return (
    <div className={className} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div ref={containerRef} style={{ width: '100%', height, minHeight: 160, position: 'relative' }} />
      {controls && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12 }}>
          <select
            aria-label="晶体结构"
            value={current}
            onChange={(e) => pickStructure(e.target.value as CrystalId)}
          >
            {CRYSTAL_IDS.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => pickStyle(currentStyle === 'ball-stick' ? 'space-filling' : 'ball-stick')}>
            {currentStyle === 'ball-stick' ? '球棍模型' : '比例堆积'}
          </button>
          <button type="button" onClick={toggleTranslucent}>
            {translucentState ? '显示完整结构' : '半透明隐藏结构'}
          </button>
          <button type="button" onClick={() => viewerRef.current?.startSharing()}>
            均摊法动画
          </button>
          <button type="button" onClick={() => viewerRef.current?.setHighlight(current === 'NaCl' ? 18 : 0)}>
            配位数高亮
          </button>
          <button type="button" onClick={() => viewerRef.current?.resetView()}>
            回正
          </button>
          {sharingLabel && <span>{sharingLabel}</span>}
        </div>
      )}
    </div>
  )
}
