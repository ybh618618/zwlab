import { current } from 'immer'
import { loadStock, stockContainer } from '../../model/stock'
import { containerIgnition, heldIgnition, isFlameSource, jetContactSample } from '../../model/gasContact'
import { transferDuration } from '../../model/transferView'
import {
  addition,
  liquid,
  stockConcentration,
  combinedReactionEffect,
  liquidTransition,
  visualTransition,
  outletFlame,
  plume,
  type Effect,
} from '../../model/phenomena'
import { evolvedToxic, explosion, remainingToxic, toxicGases } from '../../model/incidents'
import { devices } from '../../model/apparatus'
import { canMount, carriedBy, fittedFilter, heatInPlace, mountPoint } from '../../model/assembly'
import { chemicals as db, condition, fmt, indicators, round, rules, type Trigger } from '../../model/chemistry'
import {
  acceptsGas,
  canFitGasTube,
  isGasTube,
  change,
  solids,
  solidMass,
  solidPiece,
  transferSolidMass,
  clear,
  crystallize,
  canCoolIn,
  dissolve,
  evaporate,
  gases,
  gasTestTarget,
  hasBottleCap,
  fluid,
  ids,
  insert,
  make,
  pH,
  phColor,
  react,
  role,
  transfer,
  valveOpen,
  type GasValve,
  type Transfer,
  type Vessel,
} from '../../model/engine'
import { molar } from '../../model/elements'
import { crystalFor, solubility } from '../../model/solubility'
import { deviceSound, transferSound } from '../../model/audio/scenes'
import { findTextbook } from '../../model/textbook'
import { batchState } from './batch'
import { benchSound, soundReaction } from './audioBus'
import { byId, gasFlowReady } from './queries'
import { get, set, toast, show, record, blank, pick, selected } from './runtime'
import { commit, discard, replace } from './history'
import type { Lab, LabVessel, Stopcock } from './schema'
import type { Tool } from './types'

export function toggleTool(tool: Tool) {
  set({ tool: tool === get().tool ? 'select' : tool, source: 0 })
}
export function dock(tube: Vessel, rack: Vessel, i: number) {
  tube.x = rack.x + (i - 1) * 68
  tube.y = rack.y - 24
  tube.holder = rack.id
  tube.slot = i
  tube.angle = 0
}

export function example() {
  const l = blank(),
    f = make('flask', 1, -278, 106),
    b = make('beaker', 2, -32, 106),
    rack = make('rack', 3, 244, 106)
  insert(f, 'H2O', 100)
  insert(b, 'CuSO4', 100)
  l.items = [f, b, rack]
  ;['FeCl3', 'KMnO4', 'CuCl2'].forEach((k, i) => {
    const v = make('tube', i + 4, 0, 0)
    dock(v, rack, i)
    insert(v, k, [10, 7, 11][i])
    l.items.push(v)
  })
  l.serial = 6
  l.selected = b.id
  record(l, '创建自由实验', 'new')
  record(l, '向锥形瓶中加入 100 mL 蒸馏水', 'add')
  record(l, '向烧杯中加入 100 mL 硫酸铜溶液', 'add')
  return l
}

/** Move selected vessels together with carried holders/apparatus; leaves unrelated holders intact. */
export function shiftSelection(l: Lab, ids: number[], dx: number, dy: number) {
  const moving = new Set(ids)
  for (const v of l.items) {
    if (!moving.has(v.id)) continue
    if (ids.some((id) => id !== v.id && carriedBy(l.items, v, id))) continue
    shiftChildren(l, v, dx, dy)
    delete v.holder
    delete v.slot
    delete v.dropperTarget
    if (v.outletPosition) {
      v.outletPosition.x += dx
      v.outletPosition.y += dy
    }
    if (v.capPosition) {
      v.capPosition.x += dx
      v.capPosition.y += dy
    }
    for (const end of v.hoseEnds || []) {
      end.x += dx
      end.y += dy
    }
    v.x += dx
    v.y += dy
  }
}

export function moveSelection(ids: number[], dx: number, dy: number) {
  if (!ids.length) return
  commit((l) => shiftSelection(l, ids, dx, dy))
}

export const update = (id: number, fn: (v: Vessel, l: Lab) => void) =>
  commit((l) => {
    const v = byId(l, id)
    if (v) fn(v, l)
  })
let effectSeq = 0
export function animate(id: number, entry?: Effect, result?: Effect) {
  const serial = ++effectSeq
  set((s) => ({ effects: { ...s.effects, [id]: { serial, entry, result } } }))
  setTimeout(
    () => {
      const effects = { ...get().effects }
      if (effects[id]?.serial !== serial) return
      delete effects[id]
      set({ effects })
    },
    result?.kind === 'lamp-ignition' ? 1050 : 3200,
  )
}
const timeouts = new Map<number, ReturnType<typeof setTimeout>>()
export function fx(id: number, style: string) {
  set((s) => ({ fx: { ...s.fx, [id]: style } }))
  clearTimeout(timeouts.get(id))
  timeouts.set(
    id,
    setTimeout(
      () => {
        timeouts.delete(id)
        set((s) => ({ fx: { ...s.fx, [id]: '' } }))
      },
      style === '气泡' ? 3400 : style === 'gasFlow' ? 2250 : 1500,
    ),
  )
}
export const size = (v: Vessel) => devices[v.key] || { width: 130, height: 34 }
export function placeReagent(s: string, x?: number, centerY?: number, gasJar = false) {
  if (!Object.hasOwn(db, s) && !Object.hasOwn(indicators, s)) return
  const key = stockContainer(s, gasJar)
  placeItem(key, x, centerY == null ? undefined : centerY + devices[key].height / 2, undefined, (v) =>
    loadStock(v, s),
  )
}
export function place(key: string, x?: number, y?: number, copy?: Vessel) {
  return placeItem(key, x, y, copy)
}
function placeItem(key: string, x?: number, y?: number, copy?: Vessel, stock?: (v: Vessel) => void) {
  const { view, viewport, lab } = get()
  if (lab.items.length >= 150) return toast('已达到器材数量上限')
  commit((l) => {
    const v = make(key, ++l.serial, 0, 0),
      w = size(v).width,
      h = size(v).height
    v.sealed = hasBottleCap(v) && (key !== 'jar' || !!stock)
    if (copy) {
      Object.assign(v, copy, {
        id: l.serial,
        mix: { ...copy.mix },
        gasValves: copy.gasValves ? { ...copy.gasValves } : undefined,
        hoseEnds: copy.hoseEnds
          ? ([{ ...copy.hoseEnds[0] }, { ...copy.hoseEnds[1] }] as Vessel['hoseEnds'])
          : undefined,
        capPosition: undefined,
        outletPosition: copy.outletPosition ? { ...copy.outletPosition } : undefined,
        outletStopper: undefined,
        holder: undefined,
        heatSource: undefined,
        heatReached: undefined,
        dropperTarget: undefined,
        scoopSource: undefined,
        linkedBy: undefined,
        slot: undefined,
        to: undefined,
        stopcock: undefined,
        stopcockTarget: undefined,
        name: copy.name.slice(0, 74) + ' 副本',
      })
      delete (v as any).from
      if (!copy.gasValves) delete (v as any).gasValves
      if (!copy.hoseEnds) delete (v as any).hoseEnds
      if (!copy.capPosition) delete (v as any).capPosition
      if (!copy.outletPosition) delete (v as any).outletPosition
      if (!copy.outletStopper) delete (v as any).outletStopper
      if (!copy.linkedBy) delete (v as any).linkedBy
      if (!copy.to) delete (v as any).to
      const lv = v as LabVessel
      if ((copy as LabVessel).indicators) lv.indicators = [...(copy as LabVessel).indicators!]
      else delete lv.indicators
    }
    stock?.(v)
    const cx = x ?? -view.x,
      cy = (y ?? -view.y + h / 2) - h / 2,
      scale = (viewport?.base || 1) * view.zoom,
      halfW = (viewport?.width ?? 848) / (2 * scale),
      halfH = (viewport?.height ?? 560) / (2 * scale),
      clamp = (n: number, min: number, max: number) =>
        min > max ? (min + max) / 2 : Math.max(min, Math.min(max, n))
    let best = Infinity
    for (let i = -4; i <= 4; i++)
      for (let j = -3; j <= 3; j++) {
        const a = clamp(cx + i * 92, -halfW - view.x + w / 2 + 8, halfW - view.x - w / 2 - 8),
          b = clamp(cy + j * 96, -halfH - view.y + h / 2 + 52 / scale, halfH - view.y - h / 2 - 99 / scale),
          score =
            l.items.filter(
              (item) =>
                Math.abs(item.x - a) < (size(item).width + w) / 2 + 10 &&
                Math.abs(item.y - size(item).height / 2 - b) < (size(item).height + h) / 2 + 14,
            ).length *
              10000 +
            Math.hypot(a - cx, b - cy)
        if (score < best) {
          best = score
          v.x = a
          v.y = b + h / 2
        }
      }
    if (x != null && y != null) Object.assign(v, { x, y })
    l.items.push(v)
    l.selected = v.id
    record(l, `${stock ? '取出试剂：' : copy ? '复制' : '放置'}${v.name}`)
    benchSound(deviceSound(v), v)
  })
  set({ drawer: '', selection: [], tool: 'select', source: 0 })
  if (key === 'label') show('edit')
}
export function setBottleCap(id: number, closed: boolean, position?: { x: number; y: number }) {
  update(id, (v, l) => {
    if (!hasBottleCap(v) || (v.sealed === closed && !position)) return
    if (
      closed &&
      (v.to || l.items.some((item) => item.to === id || item.hoseEnds?.some((e) => e.target === id)))
    )
      throw Error('请先断开导气管再盖瓶盖')
    v.sealed = closed
    v.capPosition = closed ? undefined : position
    l.selected = id
    if (closed) for (const item of l.items) if (item.dropperTarget === id) delete item.dropperTarget
    record(l, `${closed ? '盖上' : '打开'}${v.name}的瓶盖`)
    if (closed || !position || !byId(get().lab, id)?.capPosition)
      benchSound(closed ? 'cap-close' : 'cap-open', v, position)
  })
}
export function remove(id: number | number[]) {
  const removed = new Set(Array.isArray(id) ? id : [id])
  commit((l) => {
    const items = l.items.filter((t) => removed.has(t.id))
    if (!items.length) return
    discard(l, removed)
    l.selected = 0
    record(l, items.length === 1 ? `移除${items[0].name}` : `移除 ${items.length} 件器材`)
    benchSound({ kind: 'detach', intensity: 0.23 }, items[0])
  })
  set({ selection: [] })
}
export function move(id: number, x: number, y: number, over?: Vessel) {
  update(id, (v, l) => {
    const moved = Math.hypot(x - v.x, y - v.y) > 4
    shiftChildren(l, v, x - v.x, y - v.y)
    delete v.holder
    delete v.slot
    delete v.dropperTarget
    if (v.outletPosition) {
      v.outletPosition.x += x - v.x
      v.outletPosition.y += y - v.y
    }
    v.x = x
    v.y = y
    if (v.key === 'tube' && over?.key === 'rack') {
      const i = [0, 1, 2]
        .filter((i) => !l.items.some((t) => t.holder === over.id && t.slot === i))
        .sort((a, b) => Math.abs(x - over.x - (a - 1) * 68) - Math.abs(x - over.x - (b - 1) * 68))[0]
      if (i != null) {
        dock(v, over, i)
        benchSound('wood', v)
        benchSound({ kind: 'glass-light', delay: 0.032, intensity: 0.27 }, v)
        return
      } else toast('试管架已满')
    }
    if (moved) benchSound({ kind: deviceSound(v), intensity: 0.22 }, v)
  })
}
function shiftChildren(l: Lab, v: Vessel, dx: number, dy: number) {
  for (const t of l.items)
    if (t.id !== v.id && carriedBy(l.items, t, v.id)) {
      t.x += dx
      t.y += dy
      if (t.outletPosition) {
        t.outletPosition.x += dx
        t.outletPosition.y += dy
      }
    }
}
export function mountApparatus(id: number, baseId: number) {
  update(id, (v, l) => {
    const base = byId(l, baseId)
    if (!base || !canMount(v, base) || carriedBy(l.items, base, id)) throw Error('这两件器材不能这样装配')
    if (
      ['paper', 'funnel', 'mesh', 'clip'].includes(v.key) &&
      l.items.some((t) => t.id !== id && t.holder === baseId && t.key === v.key)
    )
      throw Error('这个位置已装有同类器材')
    if (v.key === 'paper') v.folded = true
    const p = mountPoint(v, base)
    shiftChildren(l, v, p.x - v.x, p.y - v.y)
    Object.assign(v, p, { holder: baseId, slot: undefined })
    l.selected = id
    record(l, `装配：${v.name} → ${base.name}`)
    benchSound(deviceSound(v), v)
    if (v.key !== 'paper' && deviceSound(base) !== deviceSound(v))
      benchSound({ kind: deviceSound(base), delay: 0.027, intensity: 0.24 }, base)
  })
}
export function foldPaper(id: number) {
  update(id, (v) => {
    if (v.key !== 'paper' || v.folded || v.holder) return
    v.folded = true
    benchSound('paper', v)
  })
}
export function stageHeat(source: number, target: number) {
  update(source, (h, l) => {
    const v = byId(l, target)
    if (!v?.cap || v.key === 'gasBag' || role(h) !== 'heat' || v.sealed)
      throw Error('请选择适合加热且已打开的容器')
    for (const t of l.items)
      if (t.heatSource === source) {
        delete t.heatSource
        delete t.heatReached
      }
    v.heatSource = source
    v.heatReached = false
    h.x = v.x
    h.y = v.y + size(h).height - 10
    l.selected = h.id
    record(l, `将${h.name}放到${v.name}下方`)
    benchSound({ kind: deviceSound(h), intensity: 0.32 }, h)
  })
}
export function activeHeating(l: Lab, v: Vessel) {
  const h = v.heatSource ? byId(l, v.heatSource) : undefined
  if (!h?.on || v.sealed || !heatInPlace(v, h)) return undefined
  const goal = h.key === 'burner' ? 800 : h.key === 'bath' ? 80 : 100
  if (!v.heatReached || v.temp < goal || (v.key === 'evap' && v.vol > 0 && goal >= 100)) return h
}
export function tickHeating() {
  if (get().incident || get().dialog || !get().lab.items.some((v) => activeHeating(get().lab, v))) return
  commit((l) => {
    for (const v of l.items) {
      const h = activeHeating(l, v)
      if (!h) continue
      const goal = h.key === 'burner' ? 800 : h.key === 'bath' ? 80 : 100
      v.temp = Math.min(goal, v.temp + (goal === 800 ? 160 : 25))
      if (v.temp < goal) continue
      if (!v.heatReached) {
        v.heatReached = true
        if (h.key === 'bath') {
          dissolve(v)
          run(l, v)
        } else trigger(v, l, h.key === 'burner' ? '高温' : '加热')
      }
      if (v.key === 'evap' && v.vol && goal >= 100) {
        evaporate(v, Math.min(v.vol, 18))
        if (!v.vol) record(l, `${v.name}：溶剂已蒸干`)
      }
    }
  }, false)
}
function useSpoon(id: number, target: number) {
  update(id, (s, l) => {
    const v = byId(l, target)
    if (!v?.cap || v.sealed || v.key === 'gasBag') throw Error('请先打开试剂瓶或接收容器')
    const loaded = solids(s)
    if (loaded.length) {
      for (const k of loaded) {
        change(v, k, s.mix[k])
        delete s.mix[k]
      }
      delete s.scoopSource
      record(l, `将${s.name}内的固体加入${v.name}`, 'add')
      benchSound(loaded.some(solidPiece) ? 'solid' : 'grains', v)
      run(l, v, '常温', new Set(), { kind: 'grains', color: '#dce7f4' }, 0.17)
    } else {
      const k = !v.vol && solids(v)[0]
      if (!k) throw Error('请将空药匙拖到装有干燥固体的容器')
      if ((s.key === 'spoon') === solidPiece(k))
        throw Error(
          solidPiece(k) ? '请用镊子或坩埚钳夹取块状、片状或条状药品' : '请使用药匙量取粉末或小颗粒药品',
        )
      const amount = Math.min(v.mix[k], 1)
      change(v, k, -amount)
      change(s, k, amount)
      if (s.key === 'spoon') s.scoopSource = v.id
      record(l, `用${s.name}从${v.name}取出固体`)
      benchSound(s.key === 'spoon' ? 'scoop' : 'metal', v)
    }
  })
}
export function adjustableScoop(l: Lab, spoon: Vessel) {
  if (spoon.key !== 'spoon' || !spoon.scoopSource) return
  const source = byId(l, spoon.scoopSource),
    key = solids(spoon)[0]
  if (!source || source.sealed || source.vol || !key) return
  const current = solidMass(spoon),
    unit = molar(key) / 1000
  return { source, key, current, unit, max: current + (source.mix[key] || 0) * unit }
}
export function setScoopMass(id: number, grams: number) {
  if (!Number.isFinite(grams)) return
  update(id, (spoon, l) => {
    const scoop = adjustableScoop(l, spoon)
    if (!scoop) return
    const { source, key, current, unit, max } = scoop
    const delta = (Math.min(max, Math.max(0, grams)) - current) / unit
    if (Math.abs(delta) < 1e-7) return
    change(source, key, -delta)
    change(spoon, key, delta)
    if (!solids(spoon).length) delete spoon.scoopSource
    record(l, `调整${spoon.name}取样量：${round(solidMass(spoon), 4)} g`)
    benchSound({ kind: 'scoop', intensity: 0.25 }, source)
  })
}
export const hoseEnds = (hose: Vessel): NonNullable<Vessel['hoseEnds']> =>
  hose.hoseEnds ?? [
    { x: -size(hose).width * 0.44, y: -22 },
    { x: size(hose).width * 0.44, y: -42 },
  ]
function attachHoseEnd(
  hose: Vessel,
  lab: Lab,
  end: 0 | 1,
  x: number,
  y: number,
  target?: number,
  stopper = false,
) {
  if (!isGasTube(hose)) return
  const dest = target ? byId(lab, target) : undefined
  if (target && (!dest || !canFitGasTube(dest, end))) throw Error('请选择可接管的开口容器')
  const ends = hoseEnds(hose)
  if (dest && dest.id === ends[1 - end].target) throw Error('导气管的两端不能接在同一容器上')
  const previous = ends[end].target
  const oldSource = ends[0].target && byId(lab, ends[0].target)
  if (oldSource && oldSource.linkedBy === hose.id) {
    delete oldSource.to
    delete oldSource.linkedBy
  }
  ends[end] = {
    x: x - hose.x,
    y: y - hose.y,
    ...(dest && { target: dest.id }),
    ...(stopper && (!dest || dest.key !== 'gasBag') && { stopper: true }),
  }
  hose.hoseEnds = ends
  const a = ends[0].target && byId(lab, ends[0].target)
  const b = ends[1].target && byId(lab, ends[1].target)
  if (a && b) {
    ensureGasRoute(lab, a.id, b)
    if (a.to) throw Error('源容器已经连接其他导气管')
    a.to = b.id
    a.linkedBy = hose.id
    record(lab, `${a.name} → ${b.name}，已接好${hose.name}`)
  }
  if (dest || previous) benchSound(dest ? 'couple' : 'detach', hose, { x, y })
  if (a && b && gases(a).length && acceptsGas(b)) sendGas(lab, a, b, new Set([a.id]))
}
export function hasTubeStopper(lab: Pick<Lab, 'items'>, id: number) {
  return lab.items.some(
    (item) =>
      (item.key === 'gasBag' && item.to === id && item.outletStopper) ||
      item.hoseEnds?.some((end) => end.target === id && end.stopper),
  )
}
export function setHoseEnd(id: number, end: 0 | 1, x: number, y: number, target?: number, stopper = false) {
  return update(id, (hose, lab) => attachHoseEnd(hose, lab, end, x, y, target, stopper))
}
/** Attach one end of a new tube without completing the gas route. */
export function startGasTube(from: number) {
  if (get().lab.items.length >= 150) return toast('已达到器材数量上限')
  let id: number | undefined
  const ok = update(from, (v, l) => {
    if (!canFitGasTube(v, 0)) throw Error('请先打开容器再接导气管')
    if (v.to) throw Error('请先断开已有导气管')
    const tube = make('hose', ++l.serial, v.x, v.y - size(v).height)
    l.items.push(tube)
    attachHoseEnd(tube, l, 0, tube.x, tube.y, from)
    id = tube.id
  })
  return ok ? id : undefined
}
function ensureGasRoute(lab: Lab, from: number, to: Vessel) {
  const seen = new Set([from])
  let end: Vessel | undefined = to
  while (end) {
    if (seen.has(end.id)) throw Error('导气管不能首尾相接')
    seen.add(end.id)
    end = end.to ? byId(lab, end.to) : undefined
  }
}
export function unlink(id: number) {
  update(id, (v, l) => {
    if (!v.to) return
    const owner = v.linkedBy && byId(l, v.linkedBy)
    if (owner && owner.hoseEnds) delete owner.hoseEnds[1].target
    delete v.outletStopper
    delete v.linkedBy
    delete v.to
    record(l, `断开${v.name}的导气管`)
    benchSound('detach', v)
  })
}
export function link(from: number, to: number, stopper = false) {
  if (from === to) return false
  const ok = update(from, (v, l) => {
    const b = byId(l, to)
    if (!b || !v.cap || !canFitGasTube(b, 1, v.key === 'gasBag'))
      throw Error('请选择可接管的开口容器或检验器材')
    if (v.sealed) throw Error('请先打开源容器再接导气管')
    if (v.linkedBy || (v.key !== 'gasBag' && v.to)) throw Error('请先拔下已连接的导气管')
    ensureGasRoute(l, from, b)
    if (v.key !== 'gasBag') {
      if (l.items.length >= 150) throw Error('已达到器材数量上限')
      const tube = make('hose', ++l.serial, v.x, v.y - size(v).height)
      l.items.push(tube)
      attachHoseEnd(tube, l, 0, v.x, tube.y, from)
      attachHoseEnd(tube, l, 1, b.x, b.y - size(b).height, to, stopper)
      return
    }
    v.to = to
    delete v.outletPosition
    v.outletStopper = stopper && !!b.cap && b.key !== 'gasBag'
    v.on = false
    record(l, `${v.name} → ${b.name}，已连接导气管${v.outletStopper ? '（带橡胶塞）' : ''}`)
    benchSound('couple', b)
    if (gasFlowReady(l, v)) deliverBagGas(l, v, b)
    else toast('导气管已接好，打开出气阀开始供气')
  })
  if (ok) set({ tool: 'select', source: 0 })
  return ok
}
function sendGas(l: Lab, a: Vessel, b: Vessel, visited: Set<number>, delay = 0) {
  if (!acceptsGas(b) || !b.cap) return false
  const color =
    gases(a)
      .map((s) => db[s].color)
      .find(Boolean) || '#67b9ef'
  const tracked = new Set(remainingToxic(a))
  transfer(a, b, '导气', 0)
  fx(a.id, 'gasFlow')
  record(l, `${a.name} → ${b.name}，沿导气管输送气体`, 'add')
  benchSound({ kind: 'gas-pulse', size: b.vol ? 0.56 : 0, delay }, b)
  run(l, b, '常温', visited, { kind: 'gas', color }, delay + 0.115, tracked)
  return true
}
function deliverBagGas(l: Lab, bag: Vessel, dest: Vessel) {
  const contents = gases(bag),
    total = contents.reduce((n, s) => n + bag.mix[s], 0)
  if (!total) return
  fx(bag.id, 'gasFlow')
  if (gasTestTarget(dest)) {
    // Qualitative classroom demonstration; never infer real combustion or safety from this.
    const major = contents.reduce((best, s) => (bag.mix[s] > bag.mix[best] ? s : best), contents[0])
    const lamp = dest.key === 'lamp' || dest.key === 'burner'
    const fire = lamp
      ? dest.on
      : (dest.key === 'match' && dest.reading !== '木条熄灭') || (dest.key === 'splint' && dest.on)
    let visual: Effect | undefined,
      result = ''
    if (major === 'O2' && (fire || dest.key === 'splint')) {
      result = dest.key === 'splint' ? '木条复燃' : '火焰更旺'
      if (dest.key === 'splint') dest.on = true
      visual = {
        kind: 'inspection',
        visual: lamp ? 'lamp-flare' : dest.key === 'splint' ? 'splint-relight' : 'splint-flare',
        color: '#ffb23e',
      }
    } else if ((major === 'CO2' || major === 'N2') && fire) {
      result = lamp ? '灯焰熄灭' : '木条熄灭'
      dest.on = false
      visual = { kind: 'inspection', visual: lamp ? 'lamp-out' : 'splint-out', color: '#ffb23e' }
    }
    noteGasLeak(bag)
    if (result && dest.reading !== result) {
      dest.reading = result
      record(l, `${bag.name} → ${dest.name}：${result}`)
      if (visual) animate(dest.id, visual)
      benchSound(major === 'O2' ? 'ignite' : 'snuff', dest)
    }
    return
  }
  // Send a small dose of the same mixture without draining the reusable gas source.
  for (const s of contents) change(dest, s, (bag.mix[s] / total) * (bag.gasRate ?? 1))
  run(
    l,
    dest,
    '常温',
    new Set([bag.id]),
    {
      kind: 'gas',
      continuous: true,
      color: contents.map((s) => db[s].color).find(Boolean) || '#67b9ef',
    },
    0,
    new Set(remainingToxic({ ...bag, mix: Object.fromEntries(contents.map((s) => [s, bag.mix[s]])) })),
  )
}
export const canIgniteGas = (bag: Vessel) => !bag.on && !!outletFlame(bag)
export function setOutletPosition(id: number, x: number, y: number, stopper = false) {
  return update(id, (v, l) => {
    if (v.key !== 'gasBag') return
    if (v.to) {
      record(l, `断开${v.name}的导气管`)
      benchSound('detach', v, { x, y })
    } else if (v.on) benchSound('snuff', v, { x, y })
    delete v.to
    v.outletPosition = { x, y }
    v.outletStopper = stopper
    v.on = false
  })
}
export function igniteGas(id: number) {
  const bag = byId(get().lab, id)
  if (!bag || !canIgniteGas(bag)) return false
  return update(id, (bag, lab) => {
    bag.on = true
    record(lab, `${bag.name}：导气管口出现火焰（虚拟演示）`)
    benchSound('jet-start', bag, bag.outletPosition ?? { x: bag.x + 75, y: bag.y - 52 })
  })
}
export function igniteContents(from: number, to: number) {
  const { lab } = get()
  const source = byId(lab, from),
    target = byId(lab, to)
  if (!source || !isFlameSource(source) || !target || from === to) return false
  const rule = containerIgnition(target)
  if (!rule) return false
  return update(to, (v, l) => {
    record(l, `${source.name} → ${v.name}：火焰接触瓶内样品（虚拟演示）`)
    run(l, v, '点燃', new Set(), undefined, 0, undefined, rule.id)
  })
}

export function igniteHeld(from: number, to: number) {
  const { lab } = get(),
    source = byId(lab, from),
    target = byId(lab, to)
  if (!source || !isFlameSource(source) || !target) return false
  const rule = heldIgnition(target)
  if (!rule) return false
  return update(to, (v, l) => {
    const solid = Object.keys(rule.lhs).find((s) => s !== 'O2')!
    change(v, 'O2', (rule.lhs.O2 * v.mix[solid]) / rule.lhs[solid])
    record(l, `${source.name} → ${v.name}：引燃夹持样品（虚拟演示）`)
    run(l, v, '点燃', new Set(), undefined, 0, undefined, rule.id)
  })
}

export function contactGasJet(from: number, to: number) {
  const { lab } = get()
  const bag = byId(lab, from),
    target = byId(lab, to)
  const sample = bag && target && outletFlame(bag) && jetContactSample(bag, target)
  if (!sample) return false
  return update(to, (v, l) => {
    v.mix = sample.mix
    const rule = containerIgnition(v)
    record(l, `${bag!.name} → ${v.name}：管口火焰接触瓶口（虚拟演示）`)
    run(l, v, '点燃', new Set([from]), undefined, 0, undefined, rule?.id)
  })
}

export function toggleMatch(id: number) {
  update(id, (v) => {
    if (v.key !== 'matchstick') return
    v.on = !v.on
    benchSound(v.on ? 'match' : 'snuff', v)
  })
}
export function toggleLamp(id: number) {
  update(id, (lamp, l) => {
    if (role(lamp) !== 'heat') return
    lamp.on = !lamp.on
    delete lamp.reading
    record(l, `${lamp.on ? '点燃' : '熄灭'}${lamp.name}`)
    benchSound(['lamp', 'burner'].includes(lamp.key) ? (lamp.on ? 'ignite' : 'snuff') : 'heater', lamp)
    const bag = l.items.find((v) => v.to === id && gasFlowReady(l, v))
    if (bag) deliverBagGas(l, bag, lamp)
  })
}
export function igniteFromLamp(from: number, to: number) {
  update(to, (dest, l) => {
    const src = byId(l, from)
    if (
      !src?.on ||
      !['lamp', 'burner'].includes(src.key) ||
      !['lamp', 'burner'].includes(dest.key) ||
      dest.on
    )
      return
    dest.on = true
    delete dest.reading
    record(l, `${src.name}引燃${dest.name}（虚拟演示：不规范操作）`)
    animate(dest.id, undefined, { kind: 'lamp-ignition', source: src.id, color: '#ffad3d' })
    benchSound('ignite', dest)
    toast('模拟了不规范的引燃操作，请勿在真实实验中模仿')
  })
}
export function tickGasBags() {
  const { lab, dialog, incident } = get()
  if (incident || dialog || !lab.items.some((bag) => gasFlowReady(lab, bag))) return
  commit((l) => {
    for (const bag of l.items) if (gasFlowReady(l, bag)) deliverBagGas(l, bag, byId(l, bag.to)!)
  }, false)
}
export function setGasValve(id: number, valve: GasValve, open: boolean, rate?: number) {
  update(id, (bag, l) => {
    if (bag.key !== 'gasBag') return
    if (valve === 'outlet' && rate != null) bag.gasRate = Math.min(2, Math.max(0.1, rate))
    if (valveOpen(bag, valve) === open) return
    bag.gasValves = { inlet: valveOpen(bag, 'inlet'), outlet: valveOpen(bag, 'outlet'), [valve]: open }
    record(l, `${bag.name}：${open ? '打开' : '关闭'}${valve === 'inlet' ? '进气阀' : '出气阀'}`)
    l.selected = id
    benchSound({ kind: open ? 'valve-open' : 'valve-close', size: valve === 'inlet' ? 0.21 : 0.74 }, bag)
    if (!open) {
      if (valve === 'outlet') {
        bag.on = false
        fx(id, '')
      }
      return
    }
    if (valve === 'outlet') {
      if (gasFlowReady(l, bag)) deliverBagGas(l, bag, byId(l, bag.to)!)
      else if (!bag.to && gases(bag).length) toast('出气口已打开，可移动导气管口')
      else if (!gases(bag).length) toast('空集气囊需要先通入实验气体')
    } else {
      for (const src of l.items) {
        if (src.to !== id || !gases(src).length) continue
        if (src.key !== 'gasBag') sendGas(l, src, bag, new Set([src.id]))
        else if (valveOpen(src, 'outlet')) deliverBagGas(l, src, bag)
      }
    }
  })
}

export function run(
  l: Lab,
  v: Vessel,
  trigger: Trigger = '常温',
  visited = new Set<number>(),
  entry?: Effect,
  audioOffset = 0,
  incoming = new Set<string>(),
  preferred?: number,
) {
  if (visited.has(v.id)) return
  visited.add(v.id)
  if (role(v) === 'gasBag') {
    if (v.on && !outletFlame(v)) v.on = false
    if (entry) animate(v.id, entry)
    assessGas(l, v, incoming, visited, audioOffset)
    return
  }
  const before = { ...v, mix: { ...v.mix } }
  const list = react(v, trigger, preferred ?? (!l.passed && v.id === 1 ? l.lesson : undefined))
  if (!list.length && trigger !== '常温') toast('当前物质在此条件下暂无匹配反应')
  const result =
    combinedReactionEffect(
      v,
      list.map(({ r }) => r),
      before,
    ) ?? visualTransition(before, v)
  const previousLiquidColor =
    result?.previousLiquidColor || (entry?.kind !== 'stream' && liquidTransition(byId(get().lab, v.id), v))
  if (result || previousLiquidColor || (entry && (!entry.continuous || !get().effects[v.id]?.result)))
    animate(
      v.id,
      entry,
      previousLiquidColor
        ? { ...(result ?? { kind: 'diffuse', color: fluid(v) || '#caedff' }), previousLiquidColor }
        : result,
    )
  soundReaction(result, v, audioOffset)
  for (const { r } of list) {
    record(l, r.note, 'rx', r.id, v.id)
    if (l.lesson === r.id) {
      l.passed = true
      benchSound({ kind: 'finish', delay: audioOffset + 0.39 })
    }
    fx(v.id, Object.keys(r.rhs).some((s) => db[s].phase === 'g') ? '气泡' : '反应')
    toast(r.note)
  }
  noteExplosion(v, result, audioOffset)
  assessGas(l, v, new Set([...incoming, ...evolvedToxic(list.map(({ r }) => r))]), visited, audioOffset)
}

function noteExplosion(v: Vessel, effect: Effect | undefined, delay: number) {
  const incidents = batchState.incidents
  if (!incidents || incidents.explosions.has(v.id)) return
  const burst = explosion(v, effect, delay * 1000)
  if (burst) incidents.explosions.set(v.id, { ...burst, vessel: current(v) })
}
function assessGas(l: Lab, v: Vessel, tracked: Set<string>, visited: Set<number>, delay: number) {
  const dest = v.to && byId(l, v.to)
  const routable = v.key !== 'gasBag' || (tracked.size && valveOpen(v, 'outlet'))
  if (
    routable &&
    dest &&
    gases(v).length &&
    !visited.has(dest.id) &&
    sendGas(l, v, dest, visited, delay + 0.12)
  )
    return
  noteGasLeak(v, tracked)
}
function noteGasLeak(v: Vessel, tracked?: ReadonlySet<string>) {
  for (const gas of remainingToxic(v, tracked)) batchState.incidents?.gases.add(gas)
}

export function dose(id: number, s: string, n: number, c = stockConcentration(s)) {
  if (
    update(id, (v, l) => {
      if (!v.cap || v.sealed || hasTubeStopper(l, id)) throw Error('请先打开容器或拔下带塞导气管')
      const wet = v.vol > 0
      insert(v, s, n, c)
      if (indicators[s]) {
        const lv = v as LabVessel
        lv.indicators = Array.from(new Set([...(lv.indicators || []), s]))
      }
      record(
        l,
        `向${v.name}中加入 ${indicators[s] || `${n} ${['l', 'aq'].includes(db[s].phase) ? 'mL' : 'mmol'} ${db[s].name}`}`,
        'add',
      )
      const e = addition(s)
      const kind =
        e.kind === 'grains'
          ? solidPiece(s)
            ? 'solid'
            : 'grains'
          : e.kind === 'gas'
            ? 'gas-pulse'
            : n >= 8 && !indicators[s]
              ? 'pour'
              : wet
                ? 'drop'
                : 'dry-drop'
      benchSound(
        {
          kind,
          duration: Math.min(0.9, 0.19 + Math.sqrt(n) * 0.063),
          ...(kind === 'gas-pulse' ? { size: wet ? 0.55 : 0 } : {}),
        },
        v,
      )
      toast(plume(v)?.note || l.logs[0].text)
      run(l, v, '常温', new Set(), e, 0.16, new Set(toxicGases([s])))
      l.selected = id
    })
  )
    show(null)
}
export function addDialog(s = '', target = 0) {
  show('add', { reagent: s, target: target || selected()?.id || 0 })
}
export function pourDialog(id: number, mode: Transfer = '倾倒', target = 0) {
  pick(id)
  show('transfer', { mode, target })
}
function playTransfer(sample: Vessel, target: Vessel, mode: Transfer, amount: number, stagedTilt?: number) {
  if (mode === '导气') return
  const serial = ++effectSeq,
    duration = stagedTilt == null ? transferDuration(mode, amount, !sample.vol) : 360
  set({
    pourMotion: {
      sample,
      target,
      to: target.id,
      mode,
      amount,
      duration,
      serial,
      started: performance.now(),
      stagedTilt,
      color:
        mode === '蒸馏'
          ? '#addbff'
          : fluid(sample) || (sample.vol ? '#addbff' : db[solids(sample)[0]]?.color || '#e9dfc8'),
    },
  })
  setTimeout(() => {
    if (get().pourMotion?.serial === serial) set({ pourMotion: null })
  }, duration + 80)
}
export function pour(
  from: number,
  to: number,
  mode: Transfer,
  n: number,
  grams?: number,
  stagedTilt?: number,
) {
  const lab = get().lab,
    sample = byId(lab, from),
    target = byId(lab, to)
  if (
    sample &&
    target &&
    update(from, (v, l) => {
      const b = byId(l, to)
      if (!b) throw Error('请选择接收器')
      if ([v, b].some((item) => role(item) === 'gasBag')) throw Error('请连接气囊的导气管，再打开阀门')
      if (mode !== '导气' && [v, b].some((item) => item.sealed || hasTubeStopper(l, item.id)))
        throw Error('请先打开容器或拔下带塞导气管')
      const funnel = mode === '过滤' && fittedFilter(l.items, b)
      const paper = funnel && l.items.find((t) => t.key === 'paper' && t.holder === funnel.id)
      const filteredFraction = v.vol > 0 ? Math.min(1, n / v.vol) : 0
      if (grams == null) transfer(v, b, mode, n)
      else {
        if (mode !== '倾倒') throw Error('固体须按质量倾倒')
        transferSolidMass(v, b, grams)
      }
      if (n > 0) {
        const lv = v as LabVessel,
          lb = b as LabVessel
        if (lv.indicators?.length) lb.indicators = Array.from(new Set([...(lb.indicators || []), ...lv.indicators]))
        if (lv.vol <= 1e-9) delete lv.indicators
      }
      if (paper && filteredFraction > 0)
        for (const k of solids(v)) {
          const n = v.mix[k] * filteredFraction
          change(v, k, -n)
          change(paper, k, n)
        }
      record(
        l,
        `${v.name} → ${b.name}，${mode}${grams != null ? ` ${round(grams, 3)} g` : n ? ` ${round(n)} mL` : ''}`,
        'add',
      )
      l.selected = b.id
      const audio = transferSound(sample, target, mode, grams ?? n, stagedTilt)
      benchSound(audio.cue, b)
      run(
        l,
        b,
        '常温',
        new Set(),
        {
          kind: mode === '导气' ? 'gas' : !n ? 'grains' : mode === '滴加' ? 'drop' : 'stream',
          color: fluid(b) || '#9cd4fc',
        },
        audio.impact,
        mode === '导气' ? new Set(toxicGases(gases(sample))) : undefined,
      )
    })
  ) {
    show(null)
    if (!get().incident) playTransfer(sample, target, mode, grams ?? n, stagedTilt)
  }
}
export function setStockConcentration(id: number, concentration: number) {
  update(id, (v, l) => {
    if (
      !v.stock ||
      indicators[v.stock] ||
      !liquid(v.stock) ||
      !v.vol ||
      !Number.isFinite(concentration) ||
      concentration < 0 ||
      concentration > 20
    )
      throw Error('请输入 0–20 mol/L 的模拟浓度')
    if (v.stock === 'H2O') throw Error('纯水不可调节浓度')
    let target = concentration
    const crystal = crystalFor(v.stock)
    let precipitated = 0
    if (crystal) {
      const sat = solubility(v.stock, v.temp)
      if (target > sat) {
        precipitated = (target - sat) * v.vol
        target = sat
      }
    }
    const prev = v.mix[v.stock] || 0
    change(v, v.stock, v.vol * target - prev)
    if (precipitated > 1e-9 && crystal) {
      change(v, crystal, precipitated)
      record(
        l,
        `${v.name}：超过饱和溶解度，浓度限制为 ${round(target, 3)} mol/L，析出 ${round(precipitated, 3)} mmol ${db[crystal]?.name || crystal}`,
      )
    } else {
      record(l, `${v.name}：设置模拟浓度 ${round(target, 3)} mol/L`)
    }
  })
}
export function dockDropper(id: number, target: number) {
  update(id, (d, l) => {
    const v = byId(l, target)
    if (!['dropper', 'dripBottle'].includes(d.key) || d.sealed || !v?.cap || v.sealed || v.key === 'gasBag')
      throw Error('请选择开口容器')
    delete d.holder
    d.dropperTarget = target
    d.x = v.x
    d.y = v.y - size(v).height + Math.min(75, size(v).height * 0.5)
    d.angle = 0
    l.selected = id
  })
}
export function squeezeDropper(id: number) {
  const l = get().lab,
    d = byId(l, id),
    v = d?.dropperTarget && byId(l, d.dropperTarget)
  if (!d?.dropperTarget || !v || v.sealed) return toast('先把胶头滴管放到开口容器上')
  if (!d.vol) {
    if (d.key === 'dripBottle') return toast('滴瓶中没有可滴加的液体')
    if (!v.vol) return toast('容器中没有可吸取的液体')
    pour(v.id, d.id, '移取', Math.min(d.cap, v.vol))
  } else {
    const amount = Math.min(0.05, d.vol, v.cap - v.vol)
    if (amount <= 0) return toast('接收容器已满')
    pour(d.id, v.id, '滴加', amount)
    pick(d.id)
  }
}
export function titrateBy(from: number, to: number, amount: number, remember = true) {
  const lab = get().lab,
    source = byId(lab, from),
    target = byId(lab, to)
  let transferred = 0
  const ok = commit((l) => {
    const a = byId(l, from),
      b = byId(l, to)
    if (!a || !b || a.id === b.id || a.sealed || b.sealed) throw Error('请选择不同且已打开的滴定容器')
    const n = Math.min(a.vol, b.cap - b.vol, amount)
    if (!(n > 0) || !Number.isFinite(n)) throw Error('没有可滴加的液体')
    const points =
      l.curve?.from === from && l.curve.to === to
        ? [...l.curve.points]
        : [[0, pH(b) ?? 7] as [number, number]]
    const start = points.at(-1)![0]
    const count = Math.ceil(n / 0.05)
    if (points.length + count > 10000) throw Error('曲线记录已满')
    let before = { ...b, mix: { ...b.mix } }
    const matches = new Set<number>()
    let exploded = false
    for (let i = 1; i <= count; i++) {
      transfer(a, b, '滴加', Math.min(a.vol, b.cap - b.vol, n / count))
      if (i === 1 && !before.vol) before = { ...b, mix: { ...b.mix } }
      const reactions = react(b).map(({ r }) => r)
      for (const r of reactions) matches.add(r.id)
      const effect = combinedReactionEffect(b, reactions)
      noteExplosion(b, effect, 0)
      const toxic = evolvedToxic(reactions)
      if (toxic.length) assessGas(l, b, new Set(toxic), new Set([b.id]), 0)
      if (batchState.incidents?.explosions.size) {
        exploded = true
        break
      }
      transferred = (i * n) / count
      points.push([round(start + transferred, 4), pH(b) ?? 7])
    }
    if (!exploded || l.curve) l.curve = { from, to, points }
    const observed = [...matches].map((id) => rules[id])
    if (!exploded)
      record(
        l,
        `滴定 · 加入 ${round(transferred)} mL，累计 ${round(start + n)} mL，pH ≈ ${pH(b)}`,
        'add',
        observed[0]?.id,
      )
    const effect = combinedReactionEffect(b, observed, before) ?? visualTransition(before, b)
    animate(to, { kind: 'drop', color: fluid(a) || '#9cd4fc' }, effect)
    if (source && target) {
      const audio = transferSound(source, target, '滴加', transferred, undefined, true)
      benchSound(audio.cue, b)
      soundReaction(effect, b, audio.impact)
    }
  }, remember)
  if (ok && !get().incident && source && target && transferred)
    playTransfer(source, target, '滴加', transferred)
  return ok
}
export function trigger(v: Vessel, l: Lab, t: Trigger) {
  if (t === '加热' || t === '高温') v.temp = t === '高温' ? 800 : 100
  if (t === '加热') dissolve(v)
  if (t !== '常温')
    benchSound(t === '通电' ? 'electric' : t === '光照' ? 'light' : t === '点燃' ? 'ignite' : 'heater', v)
  record(l, `对${v.name}施加条件：${t}`)
  run(l, v, t, new Set(), undefined, 0.115)
}
export function stir(id: number) {
  update(id, (v, l) => {
    record(l, `搅拌${v.name}中的物质`)
    benchSound('stir', v)
    fx(id, 'stir')
    dissolve(v)
    run(l, v, '常温', new Set(), undefined, 0.2)
  })
}
export function wash(id: number) {
  update(id, (v, l) => {
    clear(v)
    delete v.scoopSource
    benchSound('rinse', v)
    animate(id)
    fx(id, '')
    delete v.reading
    if (l.curve?.to === id || l.curve?.from === id) delete l.curve
    record(l, `洗净${v.name}`)
  })
}
export function evaporateBy(id: number, n: number) {
  update(id, (v, l) => {
    evaporate(v, n)
    v.temp = 100
    record(l, `${v.name}蒸发 ${round(n)} mL 溶剂`)
    fx(id, '气泡')
    benchSound('steam', v)
  })
}
export function weight(v: Vessel) {
  return round(v.vol + ids(v).reduce((a, s) => a + (v.mix[s] * molar(s)) / 1000, 0), 3)
}
export function applyTool(id: number, target: number) {
  const tool = byId(get().lab, id),
    b = byId(get().lab, target)
  if (!tool || !b || !b.cap) return toast('请先选择容器')
  const r = role(tool)
  pick(id)
  show(null)
  if (r === 'link') {
    set({ tool: 'link', source: target })
    return
  }
  if (r === 'filter' || r === 'distiller') return pourDialog(target, r === 'filter' ? '过滤' : '蒸馏')
  if (
    r === 'spoon' ||
    (tool.key === 'tongs' && (solids(tool).length || (!b.vol && solids(b).some(solidPiece))))
  )
    return useSpoon(id, target)
  if (r === 'heat') return stageHeat(id, target)
  if (['base', 'clamp', 'stand'].includes(r)) return mountApparatus(target, id)
  if (r === 'clean') return wash(target)
  if (r === 'stir') return stir(target)
  if (tool.cap && r === 'pipette' && !tool.vol) return pourDialog(target, '移取', id)
  if (tool.cap) return pourDialog(tool.id, r === 'pipette' ? '滴加' : '倾倒', target)
  update(id, (d, l) => {
    const v = byId(l, target)!,
      ph = pH(v)
    let result = ''
    let visual: Effect | undefined
    const actionEffect = (visual: Effect['visual'], color: string, intensity?: number): Effect => ({
      kind: 'inspection',
      visual,
      color,
      intensity,
    })
    switch (r) {
      case 'electric':
        trigger(v, l, '通电')
        return
      case 'ph':
        result = ph == null ? '无液体' : `pH ≈ ${ph}`
        if (ph != null) visual = actionEffect('strip', phColor(ph))
        break
      case 'litmus':
        result = ph == null ? '无液体' : ph < 5 ? '红色 · 酸性' : ph > 8 ? '蓝色 · 碱性' : '紫色'
        if (ph != null) visual = actionEffect('strip', ph < 5 ? '#ef4453' : ph > 8 ? '#354cf3' : '#9652cc')
        break
      case 'flame':
        result =
          Object.entries({
            Na: '黄色',
            K: '紫色（透过蓝色钴玻璃）',
            Ca: '砖红色',
            Ba: '黄绿色',
            Cu: '绿色',
            Li: '紫红色',
          }).find(([s]) => ids(v).some((k) => k.includes(s)))?.[1] || '不明显'
        visual = actionEffect(
          'flame',
          (
            {
              黄色: '#ffce17',
              紫色: '#be6cff',
              砖红: '#ec5525',
              黄绿: '#bded44',
              绿色: '#30d58b',
              紫红: '#e83770',
            } as Record<string, string>
          )[result.slice(0, 2)] || '#6cbbff',
        )
        benchSound({ kind: 'flame-reaction', intensity: 0.37 }, v)
        break
      case 'temperature':
        result = `${round(v.temp, 1)} ℃`
        visual = actionEffect('thermo', '#f4574f', Math.max(0.1, Math.min(1, (v.temp + 15) / 115)))
        break
      case 'weigh':
        result = `${d.key === 'beam' ? round(weight(v), 1) : weight(v)} g（估算）`
        visual = actionEffect('weigh', '#3282db')
        break
      case 'match':
        result = v.mix.O2 ? '燃烧更旺' : v.mix.CO2 || v.mix.N2 ? '木条熄灭' : '未观察到明显变化'
        if (v.mix.O2 || v.mix.CO2 || v.mix.N2)
          visual = actionEffect(v.mix.O2 ? 'splint-flare' : 'splint-out', '#ffb23e')
        break
      case 'oxygen':
        result = v.mix.O2 ? '木条复燃' : '木条未复燃'
        d.on = !!v.mix.O2
        if (v.mix.O2) {
          visual = actionEffect('splint-relight', '#ffb23e')
          benchSound('ignite', v)
        }
        break
      case 'smell': {
        const pungent =
          ['NH3', 'NH3·H2O', 'SO2', 'Cl2', 'HCl:g', 'H2S'].some((s) => v.mix[s]) ||
          ['mist', 'vapor'].includes(plume(v)?.kind ?? '')
        if (v.sealed || role(v) === 'gasBag') throw Error('请先把气体导入开口容器')
        result = pungent ? '虚拟嗅觉：有明显气味；不要在现实中直接闻' : '虚拟嗅觉：未发现明显气味'
        visual = actionEffect('smell', pungent ? '#e79654' : '#75b5df', pungent ? 1 : 0)
        break
      }
      case 'breath':
        if (v.sealed || role(v) === 'gasBag') throw Error('请选择开口的实验容器')
        insert(v, 'CO2', 0.25)
        record(l, `${d.name} → ${v.name}：模拟吹入呼出气体`, 'add')
        benchSound('breath', v)
        run(l, v, '常温', new Set(), actionEffect('breath', '#74bcef'), 0.21)
        return
      case 'seal':
        v.sealed = !v.sealed
        result = v.sealed ? '已塞紧' : '已拔出'
        break
      default:
        throw Error('请选择适用的器材')
    }
    if (r === 'seal') benchSound(v.sealed ? 'cap-close' : 'cap-open', v)
    else if (r === 'weigh') benchSound('weigh', d)
    else if (r === 'temperature' || (r === 'ph' && d.key === 'meter')) benchSound('readout', d)
    else if (r === 'ph' || r === 'litmus') benchSound('paper', v)
    else if (r === 'match' && v.mix.O2) benchSound('ignite', v)
    else if (r === 'match' && result === '木条熄灭') benchSound('snuff', v)
    d.reading = result
    record(l, `${d.name} · ${v.name}：${result}`)
    if (visual) animate(target, visual)
    if (!visual || r === 'match' || r === 'oxygen') toast(result)
  })
}
export const steps = (id: number) => {
  const r = rules[id]
  return [...Object.keys(r.lhs), ...(r.cat ? [r.cat] : [])]
}
export function loadLesson(id: number, title?: string) {
  const r = rules[id],
    l = blank(title || `${Object.keys(r.lhs).map(fmt).join(' + ')} 的反应`)
  l.lesson = id
  const v = make('beaker', 1, 0, 122)
  l.items = [v]
  l.selected = 1
  l.serial = 1
  if (r.trigger !== '常温')
    l.items.push(
      make(r.trigger === '通电' ? 'electro' : r.trigger === '高温' ? 'burner' : 'lamp', ++l.serial, 258, 122),
    )
  record(l, `进入练习 · ${condition(r)}`, 'new')
  replace(l)
}

export function startTextbook(id: string) {
  const preset = findTextbook(id)
  if (!preset) return
  const lab = blank(preset.title)
  lab.items = preset.setup()
  lab.serial = Math.max(...lab.items.map((v) => v.id))
  lab.selected = lab.items[0]?.id ?? 0
  lab.textbook = { id, step: 0 }
  record(lab, `${preset.grade} · ${preset.goal}`, 'new')
  replace(lab)
}
export function fillToMark(id: number) {
  update(id, (v, l) => {
    if (role(v) !== 'vol' || v.sealed) throw Error('请选择已打开的容量瓶')
    if (v.vol >= v.cap) return
    const amount = v.cap - v.vol
    benchSound(
      { kind: amount > 5 ? 'pour' : v.vol ? 'drop' : 'dry-drop', duration: 0.35, intensity: 0.34 },
      v,
    )
    v.vol = v.cap
    record(l, `定容至 ${v.cap} mL`)
  })
}
export function coolVessel(id: number, bathId?: number) {
  return update(id, (v, l) => {
    const bath = bathId == null ? undefined : byId(l, bathId)
    if (bathId != null && (!bath || !canCoolIn(v, bath))) throw Error('请将热溶液移到有水且温度较低的水槽')
    const temperature = bath?.temp ?? 25
    if (!v.cap || v.temp <= temperature) return
    // Cooling removes the vessel from its active heat source.
    delete v.heatSource
    delete v.heatReached
    v.temp = temperature
    if (bath) benchSound('cool', v)
    const crystals = crystallize(v)
    record(
      l,
      `${v.name}冷却至 ${round(v.temp)} °C${crystals.length ? `，析出${crystals.map((s) => db[s].name).join('、')}` : ''}`,
    )
    if (crystals.length) {
      const color = db[crystals[0]].color || '#faffff'
      animate(v.id, undefined, { kind: 'precipitate', color, settlingColor: color })
      benchSound({ kind: 'crystal', delay: bath ? 0.22 : 0 }, v)
    }
  })
}

/** Stopcock / drop-rate controls for burettes, separatory funnels and long-stem funnels. */
export const stopcockRateMlPerSec: Record<Stopcock, number> = {
  closed: 0,
  'half-drop': 0.05,
  slow: 0.1,
  fast: 0.5,
  stream: 2,
}

export function setVesselStopcock(id: number, state: Stopcock, target?: number) {
  update(id, (v, l) => {
    const lv = v as LabVessel
    if (!STOPCOCK_KEYS.includes(v.key)) throw Error('该器材没有旋塞')
    lv.stopcock = state
    if (target != null) {
      if (target === id || !byId(l, target)) throw Error('请选择有效的接收容器')
      lv.stopcockTarget = target
    }
    if (state === 'closed') delete lv.stopcockTarget
    record(l, `${v.name}：旋塞${STOPCOCK_LABEL[state]}`)
    benchSound({ kind: state === 'closed' ? 'valve-close' : 'valve-open' }, v)
  })
}

export const STOPCOCK_KEYS = ['buret', 'rubberBuret', 'sep', 'long']
export const STOPCOCK_LABEL: Record<Stopcock, string> = {
  closed: '关闭',
  'half-drop': '半滴',
  slow: '慢滴',
  fast: '快滴',
  stream: '连续流',
}

export function stopcockFlow(id: number, dtMs: number) {
  const lab = get().lab
  const v = byId(lab, id) as LabVessel | undefined
  if (!v) return 0
  const state = v.stopcock || 'closed'
  return (stopcockRateMlPerSec[state] * dtMs) / 1000
}

/** Sim loop hook: deliver stopcock flow to the chosen receiver (skipped during incidents). */
export function tickStopcocks(dtMs: number) {
  if (get().incident) return
  const lab = get().lab
  for (const item of lab.items) {
    const v = item as LabVessel
    if (!v.stopcock || v.stopcock === 'closed' || !v.stopcockTarget) continue
    const amount = stopcockFlow(v.id, dtMs)
    if (amount <= 0) continue
    titrateBy(v.id, v.stopcockTarget, amount, false)
    if (get().incident) break
  }
}

/** Toggle the virtual fume hood; it clears an active exposure countdown via the state machine. */
export function setFumeHood(on: boolean) {
  commit((l) => {
    l.fumeHood = on
    record(l, on ? '打开通风橱' : '关闭通风橱')
  })
}
