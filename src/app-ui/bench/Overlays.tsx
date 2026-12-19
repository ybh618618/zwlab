import { useState } from 'react'
import { BookOpen, Check, ChevronRight, X, Pipette, SlidersHorizontal, RotateCw, Copy, Trash2 } from 'lucide-react'
import { clsx } from 'clsx'
import {
  addDialog,
  byId,
  commit,
  dose,
  pick,
  place,
  remove,
  set,
  show,
  steps,
  trigger,
  update,
  useLab,
} from '../../model/store'
import { chemicals as db, condition, fmt, rules } from '../../model/chemistry'
import { practicals, startTask } from '../../model/practicals'
import { checkPassed } from '../../model/taskRules'
import type { Vessel } from '../../model/engine'
import { IconBtn } from '../../components/Common'

export function Quick({ v }: { v: Vessel }) {
  return (
    <div className="quick floating" onPointerDown={(e) => e.stopPropagation()}>
      {v.cap > 0 && v.key !== 'gasBag' && !v.sealed && (
        <IconBtn label="添加试剂" onClick={() => addDialog()}>
          <Pipette />
        </IconBtn>
      )}
      <IconBtn label="器材设置" onClick={() => set({ drawer: 'right' })}>
        <SlidersHorizontal />
      </IconBtn>
      <IconBtn
        label="定点旋转 45°"
        onClick={() =>
          update(v.id, (t) => {
            t.angle = (t.angle + 45) % 360
          })
        }
      >
        <RotateCw />
      </IconBtn>
      <IconBtn label="复制器材" onClick={() => place(v.key, undefined, undefined, v)}>
        <Copy />
      </IconBtn>
      <i className="line" />
      <IconBtn label="移除器材" className="danger" onClick={() => remove(v.id)}>
        <Trash2 />
      </IconBtn>
    </div>
  )
}

export function Guide({ id }: { id: number }) {
  const l = useLab((s) => s.lab),
    r = rules[id],
    v = byId(l, 1),
    [collapse, hide] = useState(false)
  if (!v) return null
  const list = steps(id),
    missing = list.find((s) => (s === 'H2O' ? !v.vol : !v.mix[s]))
  function next() {
    if (missing) {
      const a = db[missing],
        n = r.lhs[missing] || 1
      dose(1, missing, missing === 'H2O' ? 30 : a.phase === 'aq' || a.phase === 'l' ? n * 5 : n, 0.2)
    } else
      commit((d) => {
        trigger(byId(d, 1)!, d, r.trigger)
      })
  }
  return (
    <div className={clsx('guide floating', l.passed && 'done')}>
      <div>
        <BookOpen size={16} />
        <b>{l.passed ? '实验完成' : '实验引导'}</b>
        <button onClick={() => hide(!collapse)}>{collapse ? '展开' : '收起'}</button>
        <IconBtn
          label="退出课程"
          onClick={() =>
            commit((d) => {
              delete d.lesson
              delete d.passed
            })
          }
        >
          <X size={15} />
        </IconBtn>
      </div>
      {!collapse && (
        <>
          <p>{r.eq}</p>
          {l.passed ? (
            <span>
              <Check size={16} />
              {r.note}
            </span>
          ) : (
            <button className="primary" onClick={next}>
              {missing ? `加入${db[missing].name} ${fmt(missing)}` : `施加条件 · ${condition(r)}`}
              <ChevronRight size={16} />
            </button>
          )}
        </>
      )}
    </div>
  )
}

export function Practice({ id }: { id: number }) {
  const lab = useLab((s) => s.lab),
    task = practicals[id],
    [mini, collapse] = useState(false)
  if (!task) return null
  const done = checkPassed(task, lab)
  return (
    <div className="guide floating practice">
      <div>
        <BookOpen size={16} />
        <b>{done ? '实践完成' : '综合实践'}</b>
        <button onClick={() => collapse(!mini)}>{mini ? '展开' : '收起'}</button>
        <IconBtn
          label="退出实践"
          onClick={() =>
            commit((l) => {
              delete l.task
            })
          }
        >
          <X size={15} />
        </IconBtn>
      </div>
      {!mini && (
        <>
          <p>{task.goal}</p>
          {done ? (
            <span>
              <Check size={16} />
              已达成实验目标
            </span>
          ) : id === 0 && byId(lab, 1) ? (
            <button
              className="primary"
              onClick={() => {
                pick(1)
                show('titrate')
              }}
            >
              打开滴定面板
            </button>
          ) : null}
          <button className="restart" onClick={() => startTask(id)}>
            重置实践
          </button>
        </>
      )}
    </div>
  )
}
