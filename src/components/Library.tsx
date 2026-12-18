import { referencePractices, startTask } from '../model/practicals'
import { grades, textbooks, type Grade } from '../model/textbook'
import { useState } from 'react'
import { ArrowRight, BookOpen, FlaskConical, Play, Search } from 'lucide-react'
import { chemicals as db, condition, fmt, rules } from '../model/chemistry'
import { elements } from '../model/elements'
import { loadLesson, show, startTextbook, useLab } from '../model/store'
import { Empty, SearchBox } from './Common'
import { BlastObservations } from './BlastObservations'
export function Courses() {
  const [q, search] = useState(''),
    [grade, choose] = useState<Grade | '全部'>('全部')
  const query = q.trim().toLowerCase()
  const list = textbooks.filter(
    (p) =>
      (grade === '全部' || p.grade === grade) &&
      `${p.grade} ${p.topic} ${p.title} ${p.goal}`.toLowerCase().includes(query),
  )
  const referenceList = grade === '全部' ? referencePractices.filter((p) => p.name.includes(q.trim())) : []
  return (
    <>
      <div className="bar presetBar">
        <div className="chips" aria-label="按年级筛选">
          {(['全部', ...grades] as const).map((g) => (
            <button
              className={grade === g ? 'active' : ''}
              aria-pressed={grade === g}
              key={g}
              onClick={() => choose(g)}
            >
              {g}
            </button>
          ))}
        </div>
        <SearchBox value={q} onChange={search} placeholder="搜索实验或知识点" />
      </div>
      <p className="muted">
        {list.length} 个课本实验 · 器材和试剂已摆上实验台，实验由你亲手操作。切换实验可撤销。
      </p>
      {referenceList.length > 0 && (
        <>
          <h3 className="refPracticeTitle">操作对照练习</h3>
          <div className="courseGrid referencePractices">
            {referenceList.map((p) => (
              <button className="course" key={p.id} onClick={() => startTask(p.id)}>
                <span>
                  <FlaskConical size={16} />
                  自由实验 · 基础操作
                </span>
                <b>{p.name}</b>
                <p>{p.note}</p>
                <strong>
                  开始操作 <ArrowRight size={16} />
                </strong>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="courseGrid">
        {list.map((p) => (
          <button className="course" key={p.id} onClick={() => startTextbook(p.id)}>
            <span>
              <BookOpen size={16} />
              {p.grade} · {p.topic}
            </span>
            <b>{p.title}</b>
            <p>{p.goal}</p>
            <strong>
              开始实验 <ArrowRight size={16} />
            </strong>
          </button>
        ))}
      </div>
      {!list.length && !referenceList.length && <Empty>未找到符合条件的实验</Empty>}
    </>
  )
}
export function Library() {
  const initial = useLab((s) => s.libraryQuery),
    [q, search] = useState(initial),
    [cat, choose] = useState('全部'),
    [limit, more] = useState(40),
    [observing, observe] = useState(false)
  const list = rules.filter(
    (r) =>
      (cat === '全部' || cat === r.type) &&
      (
        r.eq +
        r.note +
        (r.observation === 'gas-flash' || r.observation === 'surface-splash' ? '虚拟爆炸 爆鸣' : '') +
        condition(r) +
        [...Object.keys(r.lhs), ...Object.keys(r.rhs)].map((s) => s + db[s].name).join(' ')
      )
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  return (
    <>
      <div className="chips libraryViews" aria-label="方程式库视图">
        <button
          className={!observing ? 'active' : ''}
          aria-pressed={!observing}
          onClick={() => observe(false)}
        >
          反应条目
        </button>
        <button className={observing ? 'active' : ''} aria-pressed={observing} onClick={() => observe(true)}>
          爆发现象对照
        </button>
      </div>
      {observing ? (
        <BlastObservations />
      ) : (
        <>
          <div className="bar">
            <SearchBox value={q} onChange={search} placeholder="名称、化学式或现象" />
            <span className="muted">{list.length} 条反应</span>
          </div>
          <div className="chips">
            {['全部', ...new Set(rules.map((r) => r.type))].map((k) => (
              <button key={k} className={k === cat ? 'active' : ''} onClick={() => choose(k)}>
                {k}
              </button>
            ))}
          </div>
          <div className="eqList">
            {list.slice(0, limit).map((r) => (
              <div key={r.id}>
                <div>
                  <small>
                    {r.type}　·　{condition(r)}
                  </small>
                  <b>{r.eq}</b>
                  <p>{r.note}</p>
                </div>
                <button className="secondary" onClick={() => loadLesson(r.id)}>
                  <Play size={15} />
                  实验
                </button>
              </div>
            ))}
            {limit < list.length && (
              <button className="secondary wide" onClick={() => more(limit + 60)}>
                加载更多
              </button>
            )}
            {!list.length && <Empty>暂无匹配反应</Empty>}
          </div>
        </>
      )}
    </>
  )
}
const colors: Record<string, string> = {
  碱金属: '#ffdcd6',
  碱土金属: '#ffe8bc',
  过渡金属: '#dbe9ff',
  镧系: '#fce0ed',
  锕系: '#e9defc',
  类金属: '#cbf3ed',
  其他金属: '#e3e6ed',
  卤素: '#fff4ae',
  其他非金属: '#d6f5da',
  稀有气体: '#d6efff',
}
export function Elements() {
  const [el, select] = useState(elements[28])
  const linked = Object.keys(db).filter((k) =>
    k
      .split(':')[0]
      .match(/[A-Z][a-z]?/g)
      ?.includes(el.s),
  )
  return (
    <>
      <div className="ptable scroll">
        <div>
          {elements.map((e) => (
            <button
              key={e.z}
              style={{ gridColumn: e.col, gridRow: e.inner ? e.row + 3 : e.row, background: colors[e.kind] }}
              title={`${e.name} · ${e.m}`}
              className={el.z === e.z ? 'active' : ''}
              onClick={() => select(e)}
            >
              <small>{e.z}</small>
              <strong>{e.s}</strong>
              {e.name}
            </button>
          ))}
          <span className="ptTitle">
            元素周期表<small>选择元素查看属性与相关物质</small>
          </span>
        </div>
      </div>
      <div className="legend">
        {Object.keys(colors).map((k) => (
          <span key={k}>
            <i style={{ background: colors[k] }} />
            {k}
          </span>
        ))}
      </div>
      <div className="elementDetail">
        <div style={{ background: colors[el.kind] }}>{el.s}</div>
        <div>
          <h3>
            {el.name}　·　{el.kind}
          </h3>
          <p>
            原子序数 {el.z}　相对原子质量 / 质量数 {el.m}　第 {el.row} 周期{' '}
            {el.inner ? '' : `第 ${el.col} 族`}
          </p>
        </div>
        <button className="secondary" onClick={() => show('library', { libraryQuery: el.name })}>
          <Search />
          相关反应
        </button>
      </div>
      <div className="chips">
        {linked.slice(0, 22).map((k) => (
          <button key={k} title={db[k].name} onClick={() => show('add', { reagent: k, target: 0 })}>
            <FlaskConical size={14} />
            {fmt(k)}
          </button>
        ))}
      </div>
    </>
  )
}
