import { useState } from 'react'
import { plume } from '../model/phenomena'
import {
  SlidersHorizontal,
  History,
  Maximize2,
  Pencil,
  Flame,
  Droplets,
  Plus,
  Thermometer,
  RefreshCw,
  Eraser,
  ChevronRight,
  ChevronDown,
  Unlink,
  Play,
  Pause,
  RotateCcw,
  X,
  PackageOpen,
  NotebookPen,
  ArrowDownToLine,
  Trash2,
  Gauge,
  FlaskConical,
} from 'lucide-react'
import { clsx } from 'clsx'
import { devices } from '../model/apparatus'
import { chemicals as db, indicators, round, rules } from '../model/chemistry'
import { valveOpen, hasBottleCap, empty, liquids, pH, phColor, role, solids, gases, type Vessel } from '../model/engine'
import {
  get,
  byId,
  move,
  unlink,
  setGasValve,
  toggleLamp,
  setBottleCap,
  setStockConcentration,
  setVesselStopcock,
  adjustableScoop,
  setScoopMass,
  set,
  show,
  update,
  record,
  remove,
  useLab,
  addDialog,
  coolVessel,
  fillToMark,
  pick,
  pourDialog,
  wash,
  stir,
} from '../model/store'
import { Artwork } from './Artwork'
import { ChemDot, IconBtn, Empty, chemName } from './Common'
import { MeniscusLoupe } from '../app-ui/bench/MeniscusLoupe'
import { isStopcockVessel, STOPCOCK_UI, stopcockOf } from '../app-ui/gestures/stopcock'
import { formatEquation, formatNumber, massFractionPercent, molarityOf } from '../app-ui/domain/units'
import { vesselPressureKPa } from '../app-ui/state/sensors'
import { isLightSensitive } from '../app-ui/search/lexicon'
import type { LabVessel } from '../app-ui/state/schema'

export function Logs() {
  const logs = useLab((s) => s.lab.logs)
  const symbol = useLab((s) => s.equationSymbol)
  return logs.length ? (
    <ol className="logs">
      {logs.map(({ text, rule, time, type }, i) => (
        <li key={i} className={type}>
          <time>{time}</time>
          <div>
            {text}
            {rule != null && rules[rule] && <b>{formatEquation(rules[rule].eq, symbol)}</b>}
          </div>
        </li>
      ))}
    </ol>
  ) : (
    <Empty>暂无操作记录</Empty>
  )
}

/** Phase-separated contents with molarity and density-corrected mass fraction (wt%). */
export function Contents({ v }: { v: Vessel }) {
  const scientific = useLab((s) => s.scientificNotation)
  const [editing, setEditing] = useState<string | null>(null)
  const aqueous = liquids(v)
  const solidList = solids(v)
  const gasList = gases(v)
  const indicatorList = Array.from(
    new Set([...(v as LabVessel).indicators || [], ...(v.indicator ? [v.indicator] : [])]),
  )
  const hasWater = v.vol > 0 && aqueous.length === 0
  return (
    <div className="contents phased">
      {!aqueous.length && !hasWater && !solidList.length && !gasList.length && !indicatorList.length && (
        <p className="muted">容器为空，请添加试剂</p>
      )}
      {(aqueous.length > 0 || hasWater) && (
        <div className="phaseGroup" data-phase="liquid">
          <h5>液相</h5>
          {aqueous.map((s) => {
            const c = db[s]
            const molarity = molarityOf(v, s)
            const wt = massFractionPercent(v, s)
            const editable = v.stock === s && s !== 'H2O'
            return (
              <div className="row" key={s}>
                <ChemDot s={s} />
                <div>
                  {chemName(s)}
                  <small>
                    {c?.formula || '指示剂'} · {formatNumber(molarity, scientific)} mol/L · {round(wt, 2)} wt%
                    {editable && <span className="editHint">（双击浓度修改）</span>}
                  </small>
                </div>
                {editing === s && editable ? (
                  <input
                    className="concEditor"
                    type="number"
                    min={0}
                    max={20}
                    step="any"
                    defaultValue={round(molarity, 3)}
                    autoFocus
                    aria-label="溶液浓度 mol/L"
                    onBlur={(e) => {
                      const n = e.currentTarget.valueAsNumber
                      if (Number.isFinite(n)) {
                        try {
                          setStockConcentration(v.id, n)
                        } catch (error) {
                          alert(error instanceof Error ? error.message : '浓度无效')
                        }
                      }
                      setEditing(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                      if (e.key === 'Escape') setEditing(null)
                    }}
                  />
                ) : (
                  <span
                    className={editable ? 'editableValue' : undefined}
                    title={editable ? '双击修改浓度（0–20 mol/L）' : undefined}
                    onDoubleClick={() => editable && setEditing(s)}
                  >
                    {formatNumber(v.mix[s] || 0, scientific)} mmol
                  </span>
                )}
              </div>
            )
          })}
          {hasWater && (
            <div className="row" key="water">
              <ChemDot s="H2O" />
              <div>
                蒸馏水
                <small>H₂O · {round(v.vol)} mL</small>
              </div>
              <span>溶剂</span>
            </div>
          )}
        </div>
      )}
      {solidList.length > 0 && (
        <div className="phaseGroup" data-phase="solid">
          <h5>固相</h5>
          {solidList.map((s) => (
            <div className="row" key={s}>
              <ChemDot s={s} />
              <div>
                {chemName(s)}
                <small>{db[s]?.formula || s} · 固体</small>
              </div>
              <span>{round(v.mix[s], 3)} mmol</span>
            </div>
          ))}
        </div>
      )}
      {gasList.length > 0 && (
        <div className="phaseGroup" data-phase="gas">
          <h5>气相</h5>
          {gasList.map((s) => (
            <div className="row" key={s}>
              <ChemDot s={s} />
              <div>
                {chemName(s)}
                <small>{db[s]?.formula || s} · 气体</small>
              </div>
              <span>{round(v.mix[s], 3)} mmol</span>
            </div>
          ))}
        </div>
      )}
      {indicatorList.length > 0 && (
        <div className="phaseGroup" data-phase="indicator">
          <h5>指示剂</h5>
          {indicatorList.map((s) => (
            <div className="row" key={s}>
              <ChemDot s={s} />
              <div>
                {chemName(s)}
                <small>{indicators[s] || s} · 已加入</small>
              </div>
              <span>显示剂</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function GaugeBar({ v }: { v: Vessel }) {
  const scientific = useLab((s) => s.scientificNotation)
  const pressure = vesselPressureKPa(v)
  const ph = pH(v)
  return (
    <div className="gaugeBar" role="group" aria-label="实时仪表">
      <div>
        <Droplets size={14} />
        <span>体积</span>
        <strong>{formatNumber(v.vol, scientific)}</strong>
        <small>mL</small>
      </div>
      <div>
        <Thermometer size={14} />
        <span>温度</span>
        <strong>{formatNumber(v.temp, scientific)}</strong>
        <small>℃</small>
      </div>
      <div>
        <FlaskConical size={14} />
        <span>pH</span>
        <strong style={{ color: ph == null ? '#93a4bb' : phColor(ph) }}>{ph?.toFixed(1) ?? '—'}</strong>
      </div>
      <div>
        <Gauge size={14} />
        <span>压强</span>
        <strong>{pressure != null ? formatNumber(pressure, scientific) : '—'}</strong>
        <small>kPa</small>
      </div>
    </div>
  )
}

function Clock({ v }: { v: Vessel }) {
  const elapsed = Math.max(0, (v as LabVessel).elapsed || 0)
  return (
    <div className="stopwatch">
      <h2 aria-label="秒表相对时长">{(elapsed / 1000).toFixed(1)} s</h2>
      <div className="actionGrid">
        <button
          type="button"
          onClick={() =>
            update(v.id, (t) => {
              if (role(t) !== 'timer') return
              t.on = !t.on
            })
          }
        >
          {v.on ? <Pause /> : <Play />}
          {v.on ? '暂停' : '开始'}
        </button>
        <button
          type="button"
          onClick={() =>
            update(v.id, (t) => {
              if (role(t) !== 'timer') return
              ;(t as LabVessel).elapsed = 0
              t.on = false
            })
          }
        >
          <RotateCcw />
          复位
        </button>
      </div>
    </div>
  )
}

function StopcockControl({ v }: { v: Vessel }) {
  const items = useLab((s) => s.lab.items)
  const current = stopcockOf(v)
  const target = (v as LabVessel).stopcockTarget || 0
  const candidates = items.filter((item) => item.id !== v.id && item.cap > 0 && item.key !== 'gasBag')
  return (
    <div className="stopcockControl">
      <div className="capline">
        <b>旋塞控流</b>
        <span className="muted">{STOPCOCK_UI.find((s) => s.state === current)?.hint}</span>
      </div>
      <label className="stopcockTarget">
        接收容器
        <select
          aria-label="旋塞滴定接收容器"
          value={target}
          onChange={(e) => {
            const id = Number(e.currentTarget.value)
            if (id) setVesselStopcock(v.id, current, id)
          }}
        >
          <option value={0}>请选择</option>
          {candidates.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div className="actionGrid stopcockStates" role="group" aria-label="旋塞状态">
        {STOPCOCK_UI.map((item) => (
          <button
            key={item.state}
            type="button"
            aria-pressed={current === item.state}
            className={current === item.state ? 'active' : ''}
            onClick={() => {
              if (item.state !== 'closed' && !target) {
                alert('请先选择旋塞滴定的接收容器')
                return
              }
              setVesselStopcock(v.id, item.state, target || undefined)
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}

const verbs: Record<string, string> = {
  heat: '选择加热对象',
  electric: '选择电解对象',
  filter: '过滤混合液',
  distiller: '蒸馏溶液',
  link: '连接容器',
  stir: '选择搅拌对象',
  weigh: '称量样品',
  temperature: '读取温度',
  seal: '塞紧 / 打开',
  spoon: '添加固体药品',
}

function DeviceSettings({ v }: { v: Vessel }) {
  const lab = useLab((s) => s.lab)
  const scoop = adjustableScoop(lab, v)
  return (
    <details className="objectSettings">
      <summary>外观与标注</summary>
      <div className="form">
        {(['topLabel', 'bottomLabel'] as const).map((side, index) => (
          <label key={side}>
            {index ? '下标签' : '上标签'}
            <input
              key={`${v.id}-${side}-${v[side]}`}
              defaultValue={v[side] || ''}
              maxLength={80}
              onBlur={(e) => {
                const text = e.currentTarget.value.trim()
                if (text !== (v[side] || ''))
                  update(v.id, (t) => {
                    t[side] = text || undefined
                  })
              }}
            />
          </label>
        ))}
        <label>
          方向 / 角度
          <input
            type="number"
            min={0}
            max={360}
            defaultValue={v.angle}
            key={v.angle}
            onBlur={(e) => {
              const n = e.currentTarget.valueAsNumber
              if (Number.isFinite(n) && n !== v.angle)
                update(v.id, (t) => {
                  t.angle = ((n % 360) + 360) % 360
                })
            }}
          />
        </label>
        {v.cap > 0 && (
          <div className="settingsChecks">
            <label>
              <input
                type="checkbox"
                checked={!!v.showParameters}
                onChange={(e) => {
                  const checked = e.currentTarget.checked
                  update(v.id, (t) => {
                    t.showParameters = checked
                  })
                }}
              />
              显示器材参数
            </label>
            <label>
              <input
                type="checkbox"
                checked={!!v.showEquation}
                onChange={(e) => {
                  const checked = e.currentTarget.checked
                  update(v.id, (t) => {
                    t.showEquation = checked
                  })
                }}
              />
              显示化学方程式
            </label>
          </div>
        )}
        {scoop && (
          <label>
            药匙用量（g）
            <input
              type="number"
              min={0}
              max={scoop.max}
              step={0.01}
              key={scoop.current}
              defaultValue={round(scoop.current, 4)}
              onBlur={(e) => {
                const n = e.currentTarget.valueAsNumber
                if (Number.isFinite(n) && n !== round(scoop.current, 4)) setScoopMass(v.id, n)
              }}
            />
          </label>
        )}
        {v.stock && (
          <p className="muted">
            试剂瓶：{chemName(v.stock)}
            {isLightSensitive(v.stock) ? '（光敏 · 棕色瓶）' : ''}
          </p>
        )}
      </div>
    </details>
  )
}

function DeviceInfo({ v }: { v: Vessel }) {
  const r = role(v),
    items = useLab((s) => s.lab.items),
    ph = pH(v),
    [expanded, more] = useState(false)
  const lab = useLab((s) => s.lab)
  const scoop = adjustableScoop(lab, v)
  const isLong = v.key === 'long'
  const pipette = r === 'pipette' && !isLong
  const measuring = ['cylinder', 'buret', 'rubberBuret', 'vol', 'pipette'].includes(v.key)
  const detach = () => move(v.id, v.x - 110, v.y)
  return (
    <div className="details">
      <div className="profile">
        <div className="thumb">{r === 'label' ? <NotebookPen /> : <Artwork kind={v.key} v={v} />}</div>
        <div>
          <h3>
            {v.name}
            <IconBtn label="编辑器材" onClick={() => show('edit')}>
              <Pencil size={14} />
            </IconBtn>
          </h3>
          <p>
            {r === 'gasBag' ? '可持续供气' : v.cap ? `${v.cap} mL` : '辅助器材'}
            <span className="sep" />
            {devices[v.key]?.group || '文字'}
            {v.sealed ? ' · 已密闭' : ''}
          </p>
        </div>
      </div>
      {scoop && (
        <div className="scoopBubble" role="status" aria-label="药匙克数气泡">
          {v.name}：{scoop.current.toFixed(3)} g / {scoop.key}
        </div>
      )}
      {v.holder && (
        <button className="secondary wide" onClick={detach}>
          <Unlink />
          取下器材
        </button>
      )}
      {r === 'gasBag' ? (
        <>
          <p className="helptext">{devices[v.key].help}</p>
          <Contents v={v} />
          <div className="actionGrid">
            {(['inlet', 'outlet'] as const).map((side) => (
              <button
                key={side}
                aria-pressed={valveOpen(v, side)}
                onClick={() => setGasValve(v.id, side, !valveOpen(v, side))}
              >
                {valveOpen(v, side) ? '关闭' : '打开'}
                {side === 'inlet' ? '进气阀' : '出气阀'}
              </button>
            ))}
          </div>
          {v.to && (
            <div className="actionGrid">
              <button
                onClick={() =>
                  update(v.id, (t) => {
                    delete t.to
                  })
                }
              >
                <Unlink />
                断开导气管
              </button>
            </div>
          )}
          <DeviceSettings key={v.id} v={v} />
        </>
      ) : v.cap > 0 ? (
        <>
          {hasBottleCap(v) && (
            <button className="secondary wide" onClick={() => setBottleCap(v.id, !v.sealed)}>
              {v.sealed ? '打开瓶盖' : '盖上瓶盖'}
            </button>
          )}
          <GaugeBar v={v} />
          <div className="ph">
            <div>
              <span>pH 值</span>
              <b style={{ color: ph == null ? '#93a4bb' : phColor(ph) }}>{ph?.toFixed(1) ?? '—'}</b>
            </div>
            <div className="rainbow">
              {ph != null && <i style={{ left: `${(ph / 14) * 100}%`, background: phColor(ph) }} />}
            </div>
            <div className="phNum">
              <span>0</span>
              <span>7</span>
              <span>14</span>
            </div>
          </div>
          <div className="capline">
            <b>容器内物质</b>
            <button onClick={() => addDialog()}>
              <Plus size={15} />
              添加试剂
            </button>
          </div>
          <Contents v={v} />
          {plume(v) && <p className="observation">{plume(v)?.note}</p>}
          <div className="capline">
            <b>快捷操作</b>
            <button
              onClick={(e) => {
                more(!expanded)
                const el = e.currentTarget.closest('.inner')
                if (!expanded && el)
                  requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }))
              }}
            >
              更多
              <ChevronDown size={14} />
            </button>
          </div>
          <div className="actionGrid">
            <button
              onClick={() => pourDialog(v.id, pipette ? '滴加' : '倾倒')}
              disabled={v.sealed || empty(v)}
            >
              <Droplets />
              {pipette ? '滴加' : '倾倒'}
            </button>
            <button
              onClick={() => {
                stir(v.id)
                if (v.key === 'mortar')
                  update(v.id, (t, l) => {
                    t.reading = '已研磨'
                    record(l, '固体研磨成粉末')
                  })
              }}
              disabled={empty(v)}
            >
              <RefreshCw />
              {v.key === 'mortar' ? '研磨' : '搅拌'}
            </button>
            <button onClick={() => show('trigger')}>
              <Flame />
              反应条件
            </button>
            <button disabled={empty(v)} onClick={() => wash(v.id)}>
              <Eraser />
              洗净
            </button>
          </div>
          {(expanded || pipette || r === 'vol' || r === 'evap' || r === 'distill') && (
            <div className="actionGrid extra">
              <button onClick={() => show('titrate')}>滴定曲线</button>
              <button onClick={() => show('evap')}>蒸发</button>
              <button onClick={() => pourDialog(v.id, '过滤')}>过滤</button>
              <button onClick={() => pourDialog(v.id, '蒸馏')}>蒸馏</button>
              {!hasBottleCap(v) && (
                <button
                  onClick={() =>
                    update(v.id, (t) => {
                      t.sealed = !t.sealed
                    })
                  }
                >
                  {v.sealed ? '拔塞' : '密闭'}
                </button>
              )}
              <button onClick={() => coolVessel(v.id)}>冷却</button>
              {r === 'vol' && <button onClick={() => fillToMark(v.id)}>定容</button>}
              {pipette && (
                <button onClick={() => show('setup')}>
                  <ArrowDownToLine />
                  吸取
                </button>
              )}
            </div>
          )}
          {isStopcockVessel(v) && <StopcockControl v={v} />}
          {measuring && !isLong && <MeniscusLoupe v={v} />}
          {v.to && (
            <button className="secondary wide" onClick={() => unlink(v.id)}>
              <Unlink />
              断开与{byId(get().lab, v.to)?.name}的连接
            </button>
          )}
          <DeviceSettings key={v.id} v={v} />
        </>
      ) : (
        <>
          <p className="helptext">{devices[v.key]?.help}</p>
          {v.reading && <div className="tip">{v.reading}</div>}
          {r === 'timer' ? (
            <Clock v={v} />
          ) : r === 'rack' ? (
            <>
              {[0, 1, 2].map((i) => {
                const tube = items.find((b) => b.holder === v.id && b.slot === i)
                return (
                  <button key={i} className="listlink" disabled={!tube} onClick={() => tube && pick(tube.id)}>
                    {i + 1} 号位 · {tube?.name || '空'}
                    <ChevronRight />
                  </button>
                )
              })}
            </>
          ) : r === 'label' ? (
            <button className="primary wide" onClick={() => show('edit')}>
              编辑标注
            </button>
          ) : (
            <>
              <button className="primary wide" onClick={() => show('tool')}>
                {verbs[r] || '选择作用对象'}
              </button>
              {r === 'heat' && (
                <button
                  className="secondary wide"
                  onClick={() =>
                    ['lamp', 'burner'].includes(v.key)
                      ? toggleLamp(v.id)
                      : update(v.id, (t) => {
                          t.on = !t.on
                        })
                  }
                >
                  <Flame />
                  {v.on ? '熄灭' : '开启热源'}
                </button>
              )}
            </>
          )}
          <DeviceSettings key={v.id} v={v} />
          <button className="secondary wide danger" onClick={() => remove(v.id)}>
            <Trash2 />
            移除
          </button>
        </>
      )}
    </div>
  )
}

export function Inspector() {
  const v = useLab((s) => byId(s.lab)),
    drawer = useLab((s) => s.drawer)
  return (
    <aside className={clsx('inspector', drawer === 'right' && 'open')}>
      <div className="paneltitle">
        <SlidersHorizontal />
        器材属性
        <IconBtn label="收起属性" className="closeDrawer" onClick={() => set({ drawer: '' })}>
          <X />
        </IconBtn>
      </div>
      <div className="scroll inner" key={v?.id}>
        {v ? (
          <DeviceInfo key={v.id} v={v} />
        ) : (
          <div className="empty">
            <PackageOpen size={36} />
            <strong>未选中器材</strong>选择实验台上的器材查看属性
          </div>
        )}
      </div>
      <div className="logpane">
        <div className="paneltitle">
          <History />
          实验记录
          <IconBtn label="展开实验记录" onClick={() => show('records')}>
            <Maximize2 size={16} />
          </IconBtn>
        </div>
        <div className="scroll">
          <Logs />
        </div>
      </div>
    </aside>
  )
}
