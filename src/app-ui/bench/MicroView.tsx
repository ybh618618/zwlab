import { useMemo, useState } from 'react'
import { CrystalViewer, MicroView as RendererMicroView } from '../../renderer-3d'
import type { CrystalId } from '../../renderer-3d/crystalViewer'
import type { IonKind, MicroIonCount } from '../../renderer-3d/microView'
import { useLab, byId, pick } from '../state'
import { chemicals as db, indicators } from '../../model/chemistry'
import { gases, ids, liquids, solids } from '../../model/engine'

function formula(s: string) {
  return db[s]?.formula || indicators[s] || s
}

const ION_MAP: Record<string, IonKind[]> = {
  AgNO3: ['Ag+', 'NO3-'],
  NaCl: ['Na+', 'Cl-'],
  HCl: ['H+', 'Cl-'],
  'HCl:conc': ['H+', 'Cl-'],
  NaOH: ['Na+', 'OH-'],
  KOH: ['Na+', 'OH-'],
  H2O: ['H2O'],
}

function ionCounts(v: ReturnType<typeof byId>): MicroIonCount[] {
  if (!v) return [{ kind: 'H2O', count: 12 }]
  const counts = new Map<IonKind, number>()
  const add = (kind: IonKind, n: number) => counts.set(kind, (counts.get(kind) || 0) + n)
  for (const s of ids(v)) {
    const keys = ION_MAP[s] || (s === 'H2O' ? ['H2O'] : [])
    for (const k of keys) add(k, Math.max(1, Math.round((v.mix[s] || v.vol * 0.1) / 1)))
  }
  if (v.vol && !liquids(v).length) add('H2O', Math.round(v.vol / 10))
  // Keep within a comfortable particle budget.
  return [...counts.entries()].slice(0, 5).map(([kind, count]) => ({ kind, count: Math.min(30, count) }))
}

function crystalForVessel(v: ReturnType<typeof byId>): CrystalId {
  const s = v ? solids(v)[0] : undefined
  if (!s) return 'NaCl'
  const base = s.split(':')[0].split('·')[0]
  const map: Record<string, CrystalId> = {
    NaCl: 'NaCl',
    CsCl: 'CsCl',
    C: 'graphite',
    CO2: 'dryIce',
    SiO2: 'SiO2',
    Cu: 'Cu',
    Fe: 'Fe',
    Mg: 'Mg',
    CaF2: 'CaF2',
    H2O: 'ice',
  }
  return map[base] || 'NaCl'
}

export function MicroView() {
  const lab = useLab((s) => s.lab)
  const [mode, setMode] = useState<'micro' | 'crystal'>('micro')
  const [crystalOverride, setCrystalOverride] = useState<CrystalId | null>(null)
  const v = byId(lab)
  const items = v ? ids(v) : []
  const solidList = v ? solids(v) : []
  const liquidList = v ? liquids(v) : []
  const gasList = v ? gases(v) : []
  const ions = useMemo(() => ionCounts(v), [v])
  const crystalId = crystalOverride || crystalForVessel(v)
  return (
    <div className="microView">
      <div className="microTabs">
        <button type="button" className={mode === 'micro' ? 'active' : ''} onClick={() => setMode('micro')}>
          微观粒子视图
        </button>
        <button type="button" className={mode === 'crystal' ? 'active' : ''} onClick={() => setMode('crystal')}>
          晶体视图
        </button>
      </div>
      {!v ? (
        <div className="empty">
          <strong>未选中器材</strong>
          先在实验台选择容器，再查看其中的微观粒子或晶体结构。
          <div className="microPicker">
            {lab.items
              .filter((x) => x.cap > 0)
              .slice(0, 8)
              .map((x) => (
                <button key={x.id} type="button" onClick={() => pick(x.id)}>
                  {x.name}
                </button>
              ))}
          </div>
        </div>
      ) : mode === 'micro' ? (
        <>
          <div className="microSummary">
            <b>{v.name}</b> · {v.vol ? `${v.vol.toFixed(1)} mL` : '无液体'} · {v.temp.toFixed(1)} ℃
          </div>
          <RendererMicroView ions={ions} temperatureC={v.temp} height={220} controls seed={v.id * 977} />
          <div className="microStage" aria-label="微观粒子视图">
            {items.length === 0 && <span className="muted">容器为空，加入试剂后显示粒子。</span>}
            {items.flatMap((s) => {
              const phase = db[s]?.phase
              const count = phase === 'aq' || phase === 'l' ? Math.min(14, Math.max(2, Math.round((v.mix[s] || 1) / 0.5))) : 10
              return Array.from({ length: count }, (_, i) => (
                <span
                  key={`${s}-${i}`}
                  className={`particle ${phase || 'aq'}`}
                  style={{
                    left: `${((i * 37 + s.length * 13) % 86) + 7}%`,
                    top: `${phase === 'g' ? ((i * 23) % 32) + 6 : phase === 's' ? 68 + ((i * 11) % 22) : 22 + ((i * 29) % 48)}%`,
                    background: db[s]?.color || '#8cc4f2',
                    animationDelay: `${(i % 7) * 0.13}s`,
                    animationDuration: `${2.2 + (i % 5) * 0.35}s`,
                  }}
                  title={`${db[s]?.name || s} ${formula(s)}`}
                >
                  {formula(s).slice(0, 5)}
                </span>
              ))
            })}
            {v.vol > 0 && (
              <div className="microLiquid" style={{ height: `${Math.min(70, (v.vol / Math.max(1, v.cap)) * 70)}%` }} />
            )}
          </div>
          <div className="microLegend">
            <span>水溶液 {liquidList.length}</span>
            <span>固体 {solidList.length}</span>
            <span>气体 {gasList.length}</span>
            <span>指示剂 {(v as any).indicators?.length || (v.indicator ? 1 : 0)}</span>
          </div>
        </>
      ) : (
        <>
          <div className="microSummary">
            <b>{v.name}</b> · 晶体视图
          </div>
          <div className="crystalChoices" role="group" aria-label="晶体结构选择">
            {solidList.map((s) => {
              const id = crystalForVessel({ ...v, mix: { [s]: v.mix[s] } } as typeof v)
              return (
                <button
                  key={s}
                  type="button"
                  className={crystalId === id ? 'active' : ''}
                  aria-pressed={crystalId === id}
                  onClick={() => setCrystalOverride(id)}
                >
                  {db[s]?.name || s}
                </button>
              )
            })}
          </div>
          <CrystalViewer structure={crystalId} height={300} controls />
          {solidList.length === 0 ? (
            <p className="muted">当前容器没有固体，默认展示氯化钠晶体模型；冷却结晶或蒸发后可查看对应晶体。</p>
          ) : (
            <div className="crystalStage">
              {solidList.map((s) => (
                <div className="crystalCard" key={s}>
                  <div>
                    <strong>{db[s]?.name || s}</strong>
                    <small>
                      {formula(s)} · {v.mix[s].toFixed(2)} mmol
                    </small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
