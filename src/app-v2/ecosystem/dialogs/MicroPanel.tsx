import { useEffect, useMemo, useState } from 'react'
import { Atom, Minimize2, Maximize2, X } from 'lucide-react'
import { computePH, type WorldVessel } from '../../../core-sim'
import { MicroView } from '../../../renderer-3d/MicroView'
import { actions, useV2 } from '../../state/store'

function mergeSpecies(vessel: WorldVessel): Record<string, number> {
  const merged: Record<string, number> = {}
  const aq = vessel.chem.aqueous?.species
  if (aq) {
    for (const [id, mmol] of Object.entries(aq)) {
      if (mmol > 1e-9) merged[id] = (merged[id] ?? 0) + mmol
    }
  }
  const org = vessel.chem.organic?.species
  if (org) {
    for (const [id, mmol] of Object.entries(org)) {
      if (mmol > 1e-9) merged[id] = (merged[id] ?? 0) + mmol
    }
  }
  return merged
}

/** 非阻塞悬浮微观粒子视图：实时映射当前容器的离子、沉淀与气体分子。 */
export function MicroPanel() {
  const world = useV2((s) => s.world)
  const microVesselId = useV2((s) => s.microVesselId)
  const dialog = useV2((s) => s.dialog)
  const [minimized, setMinimized] = useState(false)

  const vessels = world.vessels
  const activeId = microVesselId ?? vessels[0]?.id ?? 0
  const vessel = vessels.find((v) => v.id === activeId) ?? vessels[0]

  useEffect(() => {
    if (microVesselId !== null && vessel && vessel.id !== microVesselId) {
      actions.openMicro(vessel.id)
    }
  }, [microVesselId, vessel])

  const close = () => {
    actions.setUi({
      microVesselId: null,
      ...(dialog === 'micro' ? { dialog: null } : {}),
    })
  }

  const species = useMemo(() => (vessel ? mergeSpecies(vessel) : {}), [vessel])
  const ph = useMemo(() => (vessel ? computePH(vessel) : null), [vessel])
  const solids = vessel?.chem.solids ?? []
  const gasMmol = vessel?.chem.gasMmol ?? {}
  const temperatureC = vessel?.chem.temperatureC ?? 25

  const hasAnyParticles =
    Object.keys(species).length > 0 ||
    solids.length > 0 ||
    Object.keys(gasMmol).length > 0

  return (
    <aside
      className={`v2-floatPanel v2-microPanel ${minimized ? 'isMinimized' : ''}`}
      aria-label="微观粒子视图"
      data-v2-panel="micro"
    >
      <header className="v2-floatHead">
        <div className="v2-floatTitle">
          <span className="v2-floatIcon" aria-hidden="true">
            <Atom size={15} />
          </span>
          <div>
            <strong>微观粒子视图</strong>
            {vessel ? (
              <span className="v2-floatSub">
                {temperatureC.toFixed(1)} °C · pH {ph !== null ? ph.toFixed(2) : '—'}
              </span>
            ) : null}
          </div>
        </div>
        <div className="v2-floatActions">
          <button
            type="button"
            className="v2-floatIconBtn"
            aria-label={minimized ? '展开微观视图' : '收起微观视图'}
            onClick={() => setMinimized((v) => !v)}
          >
            {minimized ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
          </button>
          <button
            type="button"
            className="v2-floatIconBtn"
            aria-label="关闭微观视图"
            data-v2-action="micro-close"
            onClick={close}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {!minimized && (
        <div className="v2-floatBody">
          <div className="v2-floatToolbar">
            <select
              className="v2-input v2-inputSm"
              aria-label="选择观察容器"
              data-v2-role="micro-vessel"
              value={vessel?.id ?? 0}
              onChange={(event) => actions.openMicro(Number(event.target.value))}
              disabled={!vessels.length}
            >
              {vessels.length === 0 ? <option value={0}>（暂无容器）</option> : null}
              {vessels.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} #{item.id}
                </option>
              ))}
            </select>
            {vessel ? (
              <span className="v2-chip">
                {hasAnyParticles ? '实时同步' : '空容器'}
              </span>
            ) : null}
          </div>

          {vessel ? (
            <div className="v2-microCanvasWrap" data-v2-role="micro-canvas">
              <MicroView
                key={vessel.id}
                species={species}
                solids={solids}
                gasMmol={gasMmol}
                ph={ph ?? 7}
                temperatureC={temperatureC}
                showLegend={true}
                controls={true}
                height={220}
              />
            </div>
          ) : (
            <div className="v2-empty">
              实验台暂无容器。请先从右侧器材架拖出烧杯或锥形瓶，即可实时观察其中的离子、沉淀与气体分子。
            </div>
          )}
        </div>
      )}
    </aside>
  )
}
