import { plume } from '../model/phenomena'
import { useEffect, useState } from 'react'
import {
  SlidersHorizontal,
  History,
  Maximize2,
  Pencil,
  Flame,
  Droplets,
  Plus,
  PaintBucket,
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
  Settings2,
  Trash2,
} from 'lucide-react'
import { clsx } from 'clsx'
import { devices } from '../model/apparatus'
import { molar } from '../model/elements'
import { liquid } from '../model/phenomena'
import { chemicals as db, indicators, round, rules } from '../model/chemistry'
import { valveOpen, hasBottleCap, empty, ids, liquids, pH, phColor, role, type Vessel } from '../model/engine'
import {
  get,
  byId,
  move,
  unlink,
  setGasValve,
  toggleLamp,
  setBottleCap,
  setStockConcentration,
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
export function Logs() {
  const logs = useLab((s) => s.lab.logs)
  return logs.length ? (
    <ol className="logs">
      {logs.map(({ text, rule, time, type }, i) => (
        <li key={i} className={type}>
          <time>{time}</time>
          <div>
            {text}
            {rule != null && rules[rule] && <b>{rules[rule].eq}</b>}
          </div>
        </li>
      ))}
    </ol>
  ) : (
    <Empty>暂无操作记录</Empty>
  )
}
export function Contents({ v }: { v: Vessel }) {
  const contents = ids(v).concat(v.vol && !liquids(v).length ? ['H2O'] : [], v.indicator ? [v.indicator] : [])
  return (
    <div className="contents">
      {!contents.length ? (
        <p className="muted">容器为空，请添加试剂</p>
      ) : (
        contents.map((s) => {
          const c = db[s],
            single = v.vol && (c?.phase === 'aq' || c?.phase === 'l') && liquids(v).length <= 1
          return (
            <div className="row" key={s}>
              <ChemDot s={s} />
              <div>
                {chemName(s)}
                <small>
                  {c?.formula || '指示剂'}
                  {v.vol > 0 && v.mix[s] && single ? ` · ${round(v.mix[s] / v.vol, 3)} mol/L` : ''}
                </small>
              </div>
              <span>
                {indicators[s] ? '已加入' : single ? `${round(v.vol)} mL` : `${round(v.mix[s], 3)} mmol`}
              </span>
            </div>
          )
        })
      )}
    </div>
  )
}
function Clock({ v }: { v: Vessel }) {
  const [time, tick] = useState(Date.now())
  useEffect(() => {
    if (v.on) {
      const timer = setInterval(() => tick(Date.now()), 100)
      return () => clearInterval(timer)
    }
  }, [v.on])
  const elapsed = () => (v.on ? Math.max(0, time - (v.elapsed || 0)) : v.elapsed || 0)
  return (
    <>
      <h2>{(elapsed() / 1000).toFixed(1)} s</h2>
      <div className="actionGrid">
        <button
          onClick={() =>
            update(v.id, (t) => {
              t.elapsed = Date.now() - elapsed()
              t.on = !t.on
              tick(Date.now())
            })
          }
        >
          {v.on ? <Pause /> : <Play />}
          {v.on ? '暂停' : '开始'}
        </button>
        <button
          onClick={() =>
            update(v.id, (t) => {
              t.elapsed = 0
              t.on = false
            })
          }
        >
          <RotateCcw />
          复位
        </button>
      </div>
    </>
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
  const [unit, setUnit] = useState('mol/L')
  const lab = useLab((s) => s.lab)
  const scoop = adjustableScoop(lab, v)
  const stock = v.stock && !indicators[v.stock] && liquid(v.stock) && v.stock !== 'H2O' ? v.stock : undefined
  const factor = stock && unit === '%' ? molar(stock) / 10 : 1
  const concentration = stock && v.vol ? ((v.mix[stock] || 0) / v.vol) * factor : 0
  return (
    <details className="objectSettings" open>
      <summary>设置</summary>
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
        {stock && !!v.vol && (
          <>
            <label>
              浓度显示
              <select value={unit} onChange={(e) => setUnit(e.currentTarget.value)}>
                <option>mol/L</option>
                <option value="%">质量分数（模拟估算）</option>
              </select>
            </label>
            <label>
              溶液浓度（{unit}）
              <input
                type="number"
                min={0}
                max={unit === '%' ? 100 : 25}
                step="any"
                key={`${unit}-${concentration}`}
                defaultValue={round(concentration, 3)}
                onBlur={(e) => {
                  const n = e.currentTarget.valueAsNumber
                  if (Number.isFinite(n) && n !== round(concentration, 3))
                    setStockConcentration(v.id, n / factor)
                }}
              />
            </label>
          </>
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
      <DeviceSettings key={v.id} v={v} />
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
        </>
      ) : v.cap > 0 ? (
        <>
          {hasBottleCap(v) && (
            <button className="secondary wide" onClick={() => setBottleCap(v.id, !v.sealed)}>
              {v.sealed ? '打开瓶盖' : '盖上瓶盖'}
            </button>
          )}
          <div className="measures">
            <div>
              <span>
                <Droplets size={15} />
                液体体积
              </span>
              <strong>{round(v.vol)}</strong> mL
            </div>
            <div>
              <span>
                <Thermometer size={16} />
                温度
              </span>
              <strong>{round(v.temp, 1)}</strong> °C
            </div>
          </div>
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
              onClick={() => pourDialog(v.id, r === 'pipette' ? '滴加' : '倾倒')}
              disabled={v.sealed || empty(v)}
            >
              <PaintBucket />
              {r === 'pipette' ? '滴加' : '倾倒'}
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
              加热
            </button>
            <button disabled={empty(v)} onClick={() => wash(v.id)}>
              <Eraser />
              洗净
            </button>
          </div>
          {(expanded || r === 'pipette' || r === 'vol' || r === 'evap' || r === 'distill') && (
            <div className="actionGrid extra">
              <button onClick={() => show('trigger')}>
                <Settings2 />
                条件
              </button>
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
              {r === 'pipette' && (
                <button onClick={() => show('setup')}>
                  <ArrowDownToLine />
                  吸取
                </button>
              )}
            </div>
          )}
          {v.to && (
            <button className="secondary wide" onClick={() => unlink(v.id)}>
              <Unlink />
              断开与{byId(get().lab, v.to)?.name}的连接
            </button>
          )}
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
