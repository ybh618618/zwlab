import { useEffect, useRef, useState } from 'react'
import {
  ION_SPECS,
  mountMicroView,
  type IonKind,
  type MicroIonCount,
  type MicroSolidInput,
  type MicroViewStats,
  type MountedMicroView,
} from './microView'

export interface MicroViewProps {
  ions?: MicroIonCount[]
  /** Live vessel species concentrations (id -> mmol). When provided, overrides static `ions`. */
  species?: Record<string, number>
  /** Live vessel solid precipitates. */
  solids?: MicroSolidInput[]
  /** Live vessel headspace gases (id -> mmol). */
  gasMmol?: Record<string, number>
  /** Live vessel pH used to visualize H+ / OH- dominance. */
  ph?: number
  temperatureC?: number
  seed?: number
  running?: boolean
  controls?: boolean
  /** Display color-coded legend for active ions & gas molecules. */
  showLegend?: boolean
  height?: number
  className?: string
  quickAdd?: IonKind[]
  onStats?: (stats: MicroViewStats) => void
}

export function MicroView({
  ions,
  species,
  solids,
  gasMmol,
  ph,
  temperatureC,
  seed,
  running = true,
  controls = true,
  showLegend = true,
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
  const [stats, setStats] = useState<MicroViewStats>({
    ions: 0,
    precipitates: 0,
    precipitation: 0,
    neutralization: 0,
    presentKinds: [],
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let view: MountedMicroView
    const hasVessel = species !== undefined || solids !== undefined || gasMmol !== undefined || ph !== undefined
    try {
      view = mountMicroView(container, {
        ions,
        temperatureC,
        seed,
        running,
        vessel: hasVessel ? { species, solids, gasMmol, ph, temperatureC } : undefined,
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
    // Mount once; live updates flow through syncVessel/setTemperature/setRunning.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setPaused(!running)
    viewRef.current?.setRunning(running)
  }, [running])

  useEffect(() => {
    if (temperatureC !== undefined) viewRef.current?.setTemperature(temperatureC)
  }, [temperatureC])

  const vesselKey =
    species !== undefined || solids !== undefined || gasMmol !== undefined || ph !== undefined
      ? JSON.stringify({ species, solids, gasMmol, ph: ph != null ? Math.round(ph * 10) : null })
      : null
  useEffect(() => {
    if (!vesselKey || !viewRef.current) return
    viewRef.current.syncVessel({ species, solids, gasMmol, ph, temperatureC })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vesselKey])

  return (
    <div className={className} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div ref={containerRef} style={{ width: '100%', height, minHeight: 140, position: 'relative' }} />
      {showLegend && stats.presentKinds.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 11, opacity: 0.9 }}>
          {stats.presentKinds.map((kind) => {
            const spec = ION_SPECS[kind]
            if (!spec) return null
            return (
              <span key={kind} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: spec.color,
                    border: '1px solid rgba(15,23,42,0.2)',
                    display: 'inline-block',
                  }}
                />
                {spec.label}
              </span>
            )
          })}
        </div>
      )}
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
              + {ION_SPECS[kind]?.label ?? kind}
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
