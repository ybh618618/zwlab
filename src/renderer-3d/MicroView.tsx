import { useEffect, useRef, useState } from 'react'
import {
  mountMicroView,
  type MicroIonCount,
  type MountedMicroView,
  type IonKind,
} from './microView'

export interface MicroViewProps {
  ions?: MicroIonCount[]
  temperatureC?: number
  seed?: number
  running?: boolean
  controls?: boolean
  height?: number
  className?: string
  quickAdd?: IonKind[]
  onStats?: (stats: { ions: number; precipitates: number; precipitation: number; neutralization: number }) => void
}

export function MicroView({
  ions,
  temperatureC,
  seed,
  running = true,
  controls = true,
  height = 260,
  className,
  quickAdd = ['Ag+', 'Cl-', 'H+', 'OH-'],
  onStats,
}: MicroViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<MountedMicroView | null>(null)
  const onStatsRef = useRef(onStats)
  onStatsRef.current = onStats
  const [paused, setPaused] = useState(!running)
  const [stats, setStats] = useState({ ions: 0, precipitates: 0, precipitation: 0, neutralization: 0 })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let view: MountedMicroView
    try {
      view = mountMicroView(container, {
        ions,
        temperatureC,
        seed,
        running,
        onStats: (next) => {
          onStatsRef.current?.(next)
          setStats(next)
        },
      })
    } catch {
      return
    }
    viewRef.current = view
    return () => {
      view.destroy()
      viewRef.current = null
    }
    // Mount once; runtime controls use the imperative handle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setPaused(!running)
    viewRef.current?.setRunning(running)
  }, [running])

  return (
    <div className={className} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div ref={containerRef} style={{ width: '100%', height, minHeight: 140, position: 'relative' }} />
      {controls && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12 }}>
          <button
            type="button"
            onClick={() => {
              const next = !paused
              setPaused(next)
              viewRef.current?.setRunning(!next)
            }}
          >
            {paused ? '继续' : '暂停'}
          </button>
          {quickAdd.map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => {
                viewRef.current?.simulation.addIon(kind)
                viewRef.current?.render()
              }}
            >
              + {kind}
            </button>
          ))}
          <span>
            离子 {stats.ions} · 沉淀 {stats.precipitates} · 中和 {stats.neutralization}
          </span>
        </div>
      )}
    </div>
  )
}
