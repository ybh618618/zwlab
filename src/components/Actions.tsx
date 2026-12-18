import { stockConcentration } from '../model/phenomena'
import { useState } from 'react'
import { ArrowRight, Plus, TriangleAlert } from 'lucide-react'
import { chemicals as db, indicators, round, rules, type Trigger } from '../model/chemistry'
import {
  applyTool,
  byId,
  dose,
  evaporateBy,
  get,
  place,
  pour,
  show,
  trigger,
  update,
  useLab,
} from '../model/store'
import { chemList, chemGroups } from './Supply'
import { chemName, ChemDot, Empty, SearchBox } from './Common'
import { findMatchingRule, gases, solidMass, type Transfer, type Vessel } from '../model/engine'
import { Contents } from './Inspector'
import { molar } from '../model/elements'
export function VesselSelect({
  value,
  setValue,
  skip = 0,
  title = '目标容器',
}: {
  value: number
  setValue: (id: number) => void
  skip?: number
  title?: string
}) {
  const items = useLab((s) => s.lab.items).filter((v) => v.cap && v.id !== skip)
  return (
    <label>
      {title}
      <select value={value} onChange={(e) => setValue(+e.target.value)}>
        <option value={0} disabled>
          选择容器
        </option>
        {items.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name} #{v.id}　{round(v.vol)} / {v.cap} mL
          </option>
        ))}
      </select>
    </label>
  )
}
function Num({
  title,
  value,
  setValue,
  unit,
  min = 0.001,
  max = 10000,
}: {
  title: string
  value: string
  setValue: (s: string) => void
  unit: string
  min?: number
  max?: number
}) {
  return (
    <label>
      {title}
      <span className="number">
        <input
          type="number"
          step="any"
          required
          value={value}
          min={min}
          max={max}
          onChange={(e) => setValue(e.target.value)}
        />
        <span>{unit}</span>
      </span>
    </label>
  )
}
export function Submit({ label = '确定', disabled = false }: { label?: string; disabled?: boolean }) {
  return (
    <div className="footer">
      <button className="secondary" type="button" onClick={() => show(null)}>
        取消
      </button>
      <button className="primary" type="submit" disabled={disabled}>
        {label}
      </button>
    </div>
  )
}
export function AddForm() {
  const { lab, target, reagent } = useLab(),
    available = lab.items.filter((v) => v.cap)
  const [q, search] = useState(''),
    [cat, filter] = useState('全部'),
    [s, choose] = useState(reagent || 'NaOH'),
    [targetId, to] = useState(available.find((v) => v.id === target)?.id || available[0]?.id || 0),
    [n, amount] = useState<string | null>(null),
    [c, conc] = useState(String(stockConcentration(reagent)))
  const v = byId(lab, targetId),
    chem = db[s],
    liquid = chem && ['aq', 'l'].includes(chem.phase),
    max = v && liquid ? round(v.cap - v.vol, 4) : 1000,
    indicator = indicators[s],
    presets = liquid ? [1, 5, 10, 20, 50, 100] : [0.1, 0.5, 1, 2, 5, 10],
    val = n ?? String(liquid ? Math.min(max, 10) : 1),
    list = chemList(cat, q)
  function select(k: string) {
    choose(k)
    amount(null)
    conc(String(stockConcentration(k)))
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (v) dose(v.id, s, +val, +c)
      }}
    >
      <div className="twoPane">
        <div>
          <SearchBox value={q} onChange={search} placeholder="搜索名称或化学式…" />
          <div className="chips">
            {chemGroups.map((k) => (
              <button key={k} type="button" className={cat === k ? 'active' : ''} onClick={() => filter(k)}>
                {k}
              </button>
            ))}
          </div>
          <div className="scroll chemselect">
            {list.map((k) => (
              <button type="button" key={k} className={s === k ? 'active' : ''} onClick={() => select(k)}>
                <ChemDot s={k} />
                {chemName(k)}
                <small>{db[k]?.formula}</small>
              </button>
            ))}
            {!list.length && <Empty>没有匹配的试剂</Empty>}
          </div>
        </div>
        <div className="form">
          <div className="chosen">
            <ChemDot s={s} />
            <div>
              <b>{chemName(s)}</b>
              <p>{chem ? `${chem.formula} · ${round(molar(s), 3)} g/mol` : '酸碱指示剂'}</p>
            </div>
          </div>
          <VesselSelect value={targetId} setValue={to} />
          {!v ? (
            <button
              className="secondary"
              type="button"
              onClick={() => {
                place('beaker')
                to(get().lab.selected)
              }}
            >
              <Plus />
              添加烧杯
            </button>
          ) : (
            <>
              {s.endsWith(':conc') && (
                <p className="warn">浓酸请佩戴护具；稀释时将酸缓慢加入水中并搅拌，严禁将水倒入浓酸。</p>
              )}
              {indicator ? (
                <p className="tip">加入少量指示剂，替换之前的指示剂。</p>
              ) : (
                <>
                  <Num
                    title={liquid ? '加入体积' : '物质的量'}
                    unit={liquid ? 'mL' : 'mmol'}
                    value={val}
                    setValue={amount}
                    max={max}
                  />
                  <div className="chips">
                    {presets.map((a) => (
                      <button
                        type="button"
                        key={a}
                        disabled={a > max}
                        className={+val === a ? 'active' : ''}
                        onClick={() => amount(String(a))}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                  {liquid && s !== 'H2O' ? (
                    <Num title="浓度" unit="mol/L" value={c} setValue={conc} max={20} />
                  ) : (
                    !liquid && <p className="muted">约 {round((+val * molar(s)) / 1000, 4)} g</p>
                  )}
                </>
              )}
              {v.sealed && (
                <p className="warn">
                  <TriangleAlert />
                  请先拔出塞子
                </p>
              )}
            </>
          )}
        </div>
      </div>
      <Submit label="确认添加" disabled={!v || v.sealed || (!indicator && +val <= 0)} />
    </form>
  )
}
export function ActionForm({ v }: { v: Vessel }) {
  const { lab, dialog, mode, target } = useLab(),
    others = lab.items.filter((t) => t.cap && t.id !== v.id),
    [other, to] = useState(target || others[0]?.id || 0),
    [m, method] = useState<Transfer>(mode),
    [n, amount] = useState<string | null>(null),
    [t, choose] = useState<Trigger>('加热')
  const b = byId(lab, other),
    evap = dialog === 'evap',
    suck = dialog === 'setup',
    pouring = dialog === 'transfer' || suck || evap,
    solid = dialog === 'transfer' && m === '倾倒' && !v.vol && solidMass(v) > 0,
    unit = solid ? 'g' : 'mL',
    max = solid
      ? solidMass(v)
      : evap
        ? v.vol
        : suck
          ? Math.min(v.cap - v.vol, b?.vol || 0)
          : Math.min(v.vol, b ? b.cap - b.vol : 0),
    val = n ?? String(solid ? Math.min(0.1, max) : m === '滴加' ? Math.min(0.05, max) : max)
  const numeric = evap || suck || m !== '导气'
  const needsTarget = dialog !== 'trigger' && !evap
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (dialog === 'tool') applyTool(v.id, other)
        else if (evap) {
          evaporateBy(v.id, +val)
          show(null)
        } else if (dialog === 'trigger') {
          update(v.id, (a, l) => trigger(a, l, t))
          show(null)
        } else if (suck) pour(other, v.id, '移取', +val)
        else if (solid) pour(v.id, other, '倾倒', 0, +val)
        else pour(v.id, other, m, m === '导气' ? 0 : +val)
      }}
    >
      <div className="form">
        <h3>
          {v.name} {v.cap > 0 && `#${v.id}`}
        </h3>
        {dialog === 'transfer' && (
          <div className="chips">
            {(['倾倒', '滴加', '移取', '过滤', '蒸馏', '导气'] as Transfer[]).map((k) => (
              <button
                type="button"
                className={m === k ? 'active' : ''}
                key={k}
                onClick={() => {
                  method(k)
                  amount(null)
                }}
              >
                {k}
              </button>
            ))}
          </div>
        )}
        {needsTarget && (
          <VesselSelect
            value={other}
            skip={v.id}
            setValue={(id) => {
              to(id)
              amount(null)
            }}
            title={suck ? '吸取来源' : '目标容器'}
          />
        )}
        {needsTarget && !others.length && (
          <button
            className="secondary"
            type="button"
            onClick={() => {
              place('beaker')
              to(get().lab.selected)
              useLab.setState((s) => ({ lab: { ...s.lab, selected: v.id } }))
            }}
          >
            <Plus />
            新建烧杯
          </button>
        )}
        {pouring && (
          <>
            {(evap || suck || m !== '导气') && max > 0 && (
              <>
                <Num
                  title={`转移${solid ? '质量' : '体积'} · 上限 ${round(max, 4)} ${unit}`}
                  value={val}
                  setValue={amount}
                  unit={unit}
                  max={max}
                />
                <input
                  type="range"
                  min="0"
                  max={max}
                  step="any"
                  value={+val}
                  onChange={(e) => amount(String(round(+e.target.value, 4)))}
                />
              </>
            )}
            <div className="tip">
              {suck
                ? '只移取液体，固体留在原容器内。'
                : evap
                  ? '蒸发指定体积的溶剂。超过模拟溶解度时部分盐将析晶。'
                  : {
                      倾倒: solid ? '输入要倒出的质量，剩余固体留在原瓶中。' : '按体积比例转移液体和固体。',
                      移取: '转移上清液。',
                      滴加: '默认每滴 0.05 mL，支持输入指定体积。',
                      过滤: '采用配套滤纸，截留不溶物。',
                      蒸馏: '将指定体积的水蒸发并冷凝到目标容器。',
                      导气: '将已有气体转移至目标容器。',
                    }[m]}
            </div>
            <Contents v={suck && b ? b : v} />
          </>
        )}
        {dialog === 'trigger' && (
          <>
            <div className="chips">
              {(['加热', '高温', '点燃', '通电', '光照', '工业条件', '常温'] as Trigger[]).map((k) => (
                <button key={k} type="button" className={t === k ? 'active' : ''} onClick={() => choose(k)}>
                  {k}
                </button>
              ))}
            </div>
            <p className="tip">
              {findMatchingRule(v, t, rules)?.eq || '当前没有匹配此条件的反应，仍可施加条件。'}
            </p>
            <Contents v={v} />
          </>
        )}
        {b && needsTarget && (
          <div className="muted flex">
            {suck ? b.name : v.name}
            <ArrowRight size={15} />
            {suck ? v.name : b.name}
          </div>
        )}
      </div>
      <Submit
        disabled={
          (needsTarget && !b) || (pouring && (numeric ? !(+val > 0 && +val <= max) : !gases(v).length))
        }
        label={dialog === 'trigger' ? t : evap ? '蒸发' : suck ? '吸取' : dialog === 'tool' ? '使用器材' : m}
      />
    </form>
  )
}
