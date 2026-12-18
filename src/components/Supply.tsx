import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { shelfDrop, type ShelfDrop } from './ShelfDrag'
import { Box, FlaskConical, Grip, MousePointerClick, Plus, X, Droplets, Wind, Beaker } from 'lucide-react'
import { clsx } from 'clsx'
import { chemicals as db, indicators } from '../model/chemistry'
import { devices } from '../model/apparatus'
import { place, placeReagent, set, useLab } from '../model/store'
import { ModelThumbnail } from './ModelThumbnail'
import { chemName, Empty, IconBtn, matches, SearchBox } from './Common'
export const chemGroups = ['全部', '常用', '酸', '碱', '盐', '固体', '单质', '氧化物', '气体', '指示剂']
export const chemIds = [...Object.keys(db), ...Object.keys(indicators)]
export function chemList(cat: string, q: string) {
  return chemIds.filter(
    (k) =>
      matches(k, q) &&
      (cat === '全部' ||
        cat === db[k]?.group ||
        (cat === '指示剂' && indicators[k]) ||
        (cat === '固体' && db[k]?.phase === 's') ||
        (cat === '盐' && ['NaCl', 'CuSO4', 'FeCl3', 'AgNO3', 'Na2CO3', 'KMnO4', 'NaHCO3'].includes(k))),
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

export function Supply() {
  const drawer = useLab((s) => s.drawer),
    [shelf, choose] = useState(0),
    [q, search] = useState(''),
    [ghost, preview] = useState<ShelfDrop>()
  const equip = shelf < 2
  const cancelDrag = useRef<() => void>(undefined)
  useEffect(() => () => cancelDrag.current?.(), [])
  const list = equip
    ? Object.keys(devices).filter(
        (k) =>
          reactionVessel(k) === (shelf === 0) &&
          (devices[k].name + k).toLowerCase().includes(q.toLowerCase().trim()),
      )
    : chemList('全部', shelf === 4 ? q.trim().replace(/(集气瓶|气囊)$/, '') : q).filter((k) =>
        shelf === 2
          ? db[k]?.phase === 's'
          : shelf === 4
            ? db[k]?.phase === 'g'
            : !['s', 'g'].includes(db[k]?.phase),
      )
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
          placeholder={`搜索${shelves[shelf][0]}${equip ? '' : '或化学式'}…`}
          value={q}
          onChange={search}
        />
      </div>
      <div className={clsx('supplyList', equip ? 'devices' : 'reagents', 'scroll')} key={shelf}>
        {equip
          ? list.map((k) => (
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
          ? list.flatMap((k) =>
              (shelf === 4 ? gasForms : [false]).map((gasJar) => (
                <button
                  key={k + gasJar}
                  className="chemRow"
                  draggable
                  onDragStart={(e) => drag(e, k, gasJar)}
                  onClick={() => placeReagent(k, undefined, undefined, gasJar)}
                  title={
                    gasJar
                      ? '取出带玻璃片的集气瓶'
                      : db[k]?.phase === 'g'
                        ? '取出装有气体的气囊'
                        : '取出带盖试剂瓶'
                  }
                >
                  <span className="sample" aria-hidden="true">
                    <ModelThumbnail reagent={k} gasJar={gasJar} />
                  </span>
                  <span>
                    {chemName(k)}
                    {shelf === 4 && !gasJar ? '气囊' : ''}
                    <small>{db[k]?.formula || '指示剂'}</small>
                  </span>
                  <span
                    className="shelfGrip"
                    title="拖到实验台"
                    onPointerDown={(e) => touchDrag(e, k, gasJar)}
                  >
                    <Grip size={16} />
                  </span>
                </button>
              )),
            )
          : null}
        {!list.length && <Empty>未找到对应{shelves[shelf][0]}</Empty>}
      </div>
      <div className="supplyFoot">
        <MousePointerClick size={15} />
        {equip ? '点击取出 · 拖动手柄到实验台' : '取出带盖试剂瓶或集气囊'}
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
