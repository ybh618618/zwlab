import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { shelfDrop, type ShelfDrop } from './ShelfDrag'
import { Box, FlaskConical, Grip, MousePointerClick, Plus, X, Droplets, Wind, Beaker } from 'lucide-react'
import { clsx } from 'clsx'
import { chemicals as db, indicators } from '../model/chemistry'
import { devices } from '../model/apparatus'
import { place, placeReagent, set, useLab } from '../model/store'
import { ModelThumbnail } from './ModelThumbnail'
import { chemName, Empty, IconBtn, SearchBox } from './Common'
import {
  STAGES,
  chemDisplayStage,
  chemStage,
  firstLetter,
  groupFilters,
  groupTags,
  ionFilters,
  ionTags,
  isLightSensitive,
  isSalt,
  matchesChem,
  matchesDevice,
  solidTool,
  type Stage,
} from '../app-ui/search/lexicon'

export const chemGroups = ['全部', '常用', '酸', '碱', '盐', '固体', '单质', '氧化物', '气体', '指示剂']
export const chemIds = [...Object.keys(db), ...Object.keys(indicators)]

/** Four-dimensional reagent filtering: name/alias/formula/full pinyin/initials + dynamic salt classification. */
export function chemList(cat: string, q: string) {
  return chemIds.filter(
    (k) =>
      matchesChem(k, q) &&
      (cat === '全部' ||
        cat === db[k]?.group ||
        (cat === '指示剂' && indicators[k]) ||
        (cat === '固体' && db[k]?.phase === 's') ||
        (cat === '盐' && isSalt(k))),
  )
}
const shelves = [
  ['反应容器', Beaker],
  ['辅助器材', Box],
  ['固体药品', FlaskConical],
  ['液体药品', Droplets],
  ['气体药品', Wind],
] as const
const reactionVessel = (key: string) =>
  !!devices[key].cap &&
  (!['pipette', 'heat'].includes(devices[key].role) ||
    ['buret', 'rubberBuret', 'wash', 'long'].includes(key)) &&
  key !== 'gasBag'
const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#']

export function Supply() {
  const drawer = useLab((s) => s.drawer),
    [shelf, choose] = useState(0),
    [q, search] = useState(''),
    [stage, setStage] = useState<'全部' | Stage>('全部'),
    [ion, setIon] = useState(''),
    [fg, setFg] = useState(''),
    [letter, setLetter] = useState(''),
    [limit, setLimit] = useState(24),
    [ghost, preview] = useState<ShelfDrop>()
  useEffect(() => setLimit(24), [shelf, q, stage, ion, fg, letter])
  const equip = shelf < 2
  const cancelDrag = useRef<() => void>(undefined)
  useEffect(() => () => cancelDrag.current?.(), [])
  const baseList = useMemo(() => {
    if (equip)
      return Object.keys(devices).filter((k) => reactionVessel(k) === (shelf === 0) && matchesDevice(k, q))
    const query = shelf === 4 ? q.trim().replace(/(集气瓶|气囊)$/, '') : q
    return chemList('全部', query)
      .filter((k) =>
        shelf === 2
          ? db[k]?.phase === 's'
          : shelf === 4
            ? db[k]?.phase === 'g'
            : !['s', 'g'].includes(db[k]?.phase),
      )
      .filter((k) => stage === '全部' || chemStage(k) === stage)
      .filter((k) => !ion || ionTags(k).includes(ion))
      .filter((k) => !fg || groupTags(k).includes(fg))
  }, [equip, shelf, q, stage, ion, fg])
  const list = useMemo(
    () => baseList.filter((k) => !letter || firstLetter(equip ? devices[k].name : chemName(k)) === letter),
    [baseList, letter, equip],
  )
  const shown = list.slice(0, limit)
  const gasForms = q.trim().endsWith('气囊') ? [false] : q.trim().endsWith('集气瓶') ? [true] : [false, true]
  const drag = (e: DragEvent, k: string, gasJar = false) => {
    e.dataTransfer.effectAllowed = 'copy'
    e.dataTransfer.setData('text/plain', (equip ? 'tool/' : gasJar ? 'gasJar/' : 'chem/') + k)
    e.dataTransfer.setData('application/x-zhiwei-shelf', k)
  }
  const touchDrag = (e: PointerEvent<HTMLElement>, key: string, gasJar = false) => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return
    e.stopPropagation()
    cancelDrag.current?.()
    const { pointerId, clientX, clientY } = e,
      kind = equip ? 'tool' : gasJar ? 'gasJar' : 'chem'
    let active = false
    function cleanup() {
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', finish, true)
      window.removeEventListener('pointercancel', finish, true)
      cancelDrag.current = undefined
      preview(undefined)
    }
    function move(event: globalThis.PointerEvent) {
      if (event.pointerId !== pointerId) return
      if (!active && Math.hypot(event.clientX - clientX, event.clientY - clientY) > 7) {
        active = true
        set({ drawer: '' })
      }
      if (active) preview({ kind, key, x: event.clientX, y: event.clientY })
    }
    function finish(event: globalThis.PointerEvent) {
      if (event.pointerId !== pointerId) return
      if (active && event.type === 'pointerup') {
        event.preventDefault()
        window.dispatchEvent(
          new CustomEvent<ShelfDrop>(shelfDrop, {
            detail: { kind, key, x: event.clientX, y: event.clientY },
          }),
        )
      }
      cleanup()
    }
    cancelDrag.current = cleanup
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', finish, true)
    window.addEventListener('pointercancel', finish, true)
  }
  const cycleAlpha = (dir: number) => {
    const idx = ALPHABET.indexOf(letter)
    if (idx === -1) setLetter(ALPHABET[dir > 0 ? 0 : ALPHABET.length - 1])
    else if ((dir > 0 && idx === ALPHABET.length - 1) || (dir < 0 && idx === 0)) setLetter('')
    else setLetter(ALPHABET[idx + dir])
  }
  return (
    <aside className={clsx('supply', drawer === 'left' && 'open')}>
      <div className="tabs shelfTabs" aria-label="器材库分类">
        {shelves.map(([name, Icon], i) => (
          <button
            key={name}
            className={i === shelf ? 'active' : ''}
            aria-pressed={i === shelf}
            onClick={() => {
              choose(i)
              search('')
              setLetter('')
              setIon('')
              setFg('')
              setStage('全部')
            }}
          >
            <Icon size={17} />
            <span>{name}</span>
          </button>
        ))}
        <IconBtn className="closeDrawer" label="收起" onClick={() => set({ drawer: '' })}>
          <X />
        </IconBtn>
      </div>
      <div className="filters">
        <SearchBox
          placeholder={`搜索${shelves[shelf][0]}（名称/俗名/化学式/拼音/首字母）…`}
          value={q}
          onChange={search}
        />
        {!equip && (
          <>
            <div className="filterRow" role="group" aria-label="学段筛选">
              {(['全部', ...STAGES] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={stage === s ? 'active' : ''}
                  aria-pressed={stage === s}
                  onClick={() => setStage(s)}
                >
                  {s === '初中' ? '初中常用' : s}
                </button>
              ))}
            </div>
            <div className="filterRow" role="group" aria-label="离子团与官能团筛选">
              {ionFilters.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={ion === tag ? 'active' : ''}
                  aria-pressed={ion === tag}
                  onClick={() => setIon(ion === tag ? '' : tag)}
                >
                  {tag}
                </button>
              ))}
              {groupFilters.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={fg === tag ? 'active' : ''}
                  aria-pressed={fg === tag}
                  onClick={() => setFg(fg === tag ? '' : tag)}
                >
                  {tag}
                </button>
              ))}
            </div>
          </>
        )}
        <div
          className="alphaWheel"
          role="group"
          aria-label="首字母滚轮"
          tabIndex={0}
          onWheel={(e) => {
            e.preventDefault()
            cycleAlpha(e.deltaY > 0 ? 1 : -1)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') cycleAlpha(1)
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') cycleAlpha(-1)
          }}
        >
          {ALPHABET.map((ch) => (
            <button
              key={ch}
              type="button"
              className={letter === ch ? 'active' : ''}
              aria-pressed={letter === ch}
              onClick={() => setLetter(letter === ch ? '' : ch)}
            >
              {ch}
            </button>
          ))}
        </div>
      </div>
      <div className={clsx('supplyList', equip ? 'devices' : 'reagents', 'scroll')} key={shelf}>
        {equip
          ? shown.map((k) => (
              <button
                key={k}
                draggable
                onDragStart={(e) => drag(e, k)}
                className="card"
                onClick={() => place(k)}
                title={`${devices[k].name} · ${devices[k].help}`}
              >
                <span className="mini">
                  <ModelThumbnail kind={k} />
                </span>
                <span>{devices[k].name}</span>
                <Plus size={14} className="miniAdd" />
                <span className="shelfGrip" title="拖到实验台" onPointerDown={(e) => touchDrag(e, k)}>
                  <Grip size={16} />
                </span>
              </button>
            ))
          : null}
        {!equip
          ? shown.flatMap((k) =>
              (shelf === 4 ? gasForms : [false]).map((gasJar) => {
                const amber = isLightSensitive(k)
                const tool = solidTool(k)
                const stageTag = chemStage(k)
                const badges = chemDisplayStage(k)
                return (
                  <button
                    key={k + gasJar}
                    className="chemRow"
                    data-amber={amber || undefined}
                    data-tool={tool}
                    data-stage={stageTag}
                    draggable
                    onDragStart={(e) => drag(e, k, gasJar)}
                    onClick={() => placeReagent(k, undefined, undefined, gasJar)}
                    title={
                      gasJar
                        ? '取出带玻璃片的集气瓶'
                        : db[k]?.phase === 'g'
                          ? '取出装有气体的气囊'
                          : amber
                            ? `取出棕色试剂瓶（光敏试剂：${chemName(k)}）`
                            : '取出带盖试剂瓶'
                    }
                  >
                    <span className="sample" aria-hidden="true">
                      <ModelThumbnail reagent={k} gasJar={gasJar} />
                    </span>
                    <span className="chemInfo">
                      {chemName(k)}
                      {shelf === 4 && !gasJar ? '气囊' : ''}
                      <small>
                        {db[k]?.formula || '指示剂'}
                        {amber ? ' · 棕色瓶' : ''}
                        {tool ? ` · ${tool}` : ''}
                      </small>
                      <span className="chemBadges" aria-hidden="true">
                        {badges.slice(0, 2).map((b) => (
                          <em key={b}>{b}</em>
                        ))}
                      </span>
                    </span>
                    <span
                      className="shelfGrip"
                      title="拖到实验台"
                      onPointerDown={(e) => touchDrag(e, k, gasJar)}
                    >
                      <Grip size={16} />
                    </span>
                  </button>
                )
              }),
            )
          : null}
        {list.length > shown.length && (
          <button type="button" className="secondary showMore" onClick={() => setLimit(limit + 24)}>
            显示更多（还有 {list.length - shown.length} 项）
          </button>
        )}
        {!list.length && (
          <Empty>
            未找到对应{shelves[shelf][0]}
            {(ion || fg || stage !== '全部' || letter) && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setStage('全部')
                  setIon('')
                  setFg('')
                  setLetter('')
                }}
              >
                清除筛选
              </button>
            )}
          </Empty>
        )}
      </div>
      <div className="supplyFoot">
        <MousePointerClick size={15} />
        {equip ? '点击取出 · 拖动手柄到实验台' : '点击取出试剂瓶 / 集气瓶 / 气囊'}
        <Grip size={15} />
      </div>
      {ghost &&
        createPortal(
          <div className="shelfGhost" aria-hidden="true" style={{ left: ghost.x, top: ghost.y }}>
            {ghost.kind === 'tool' ? (
              <>
                <ModelThumbnail kind={ghost.key} />
                {devices[ghost.key].name}
              </>
            ) : (
              <>
                <ModelThumbnail reagent={ghost.key} gasJar={ghost.kind === 'gasJar'} />
                {chemName(ghost.key)}
              </>
            )}
          </div>,
          document.body,
        )}
    </aside>
  )
}
