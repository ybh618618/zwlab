import { canMount, fittedFilter } from './assembly'
import { canCoolIn, empty, gases, role, solids, solidPiece, type Transfer, type Vessel } from './engine'
import { currentStep } from './textbook'
import {
  applyTool,
  hasTubeStopper,
  canIgniteGas,
  igniteGas,
  coolVessel,
  dockDropper,
  igniteFromLamp,
  link,
  mountApparatus,
  pick,
  pour,
  stageHeat,
  titrateBy,
  toast,
  type Lab,
} from './store'

export type Prepared = { from: number; mode: '过滤' | '蒸馏' | '连接' }
export type VolumeGesture = {
  kind: 'volume'
  from: number
  to: number
  mode: Transfer | '滴定'
  target?: number
  unit?: 'g'
}
export type Drop =
  | VolumeGesture
  | { kind: 'transfer'; from: number; to: number; mode: Transfer; via?: number }
  | {
      kind: 'link' | 'tool' | 'mount' | 'heat' | 'ignite' | 'igniteGas' | 'cool' | 'dockDropper'
      from: number
      to: number
    }
  | { kind: 'prepare'; prep: Prepared }
  | { kind: 'unavailable'; message: string }

export function planDrop(lab: Lab, a: Vessel, b: Vessel, prepared?: Prepared): Drop | undefined {
  if (a.id === b.id) return
  const action = currentStep(lab)?.action,
    src = role(a),
    dest = role(b)
  const from = a.id,
    to = b.id
  const lamp = (v: Vessel) => ['lamp', 'burner'].includes(v.key)
  if (lamp(a) && lamp(b) && a.on !== b.on)
    return { kind: 'ignite', from: a.on ? from : to, to: a.on ? to : from }
  const [heat, bag] = lamp(a) ? [a, b] : [b, a]
  if (lamp(heat) && bag.key === 'gasBag')
    return heat.on && canIgniteGas(bag) ? { kind: 'igniteGas', from: heat.id, to: bag.id } : undefined
  if (a.key === 'tongs' && (solids(a).length || (!b.vol && solids(b).some(solidPiece))) && b.cap)
    return { kind: 'tool', from, to }
  if (canMount(a, b)) return { kind: 'mount', from, to }
  if (canMount(b, a) && ['stand', 'base', 'clamp'].includes(src)) return { kind: 'mount', from: to, to: from }
  if (src === 'heat' && b.cap && b.key !== 'gasBag') return { kind: 'heat', from, to }
  if (dest === 'heat' && a.cap && a.key !== 'gasBag') return { kind: 'heat', from: to, to: from }
  if (((a.cap && a.vol) || src === 'heat') && ['paper', 'funnel'].includes(b.key) && b.holder) {
    const f = b.key === 'paper' ? lab.items.find((v) => v.id === b.holder) : b
    const receiver = f?.holder && lab.items.find((v) => v.id === f.holder)
    if (receiver && receiver.id !== a.id && fittedFilter(lab.items, receiver))
      return planDrop(lab, a, receiver, prepared)
  }
  const matches = action && 'from' in action && action.from === from && action.to === to
  if (canCoolIn(a, b)) return { kind: 'cool', from, to }
  if (action?.kind === 'cool' && a.id === action.to && b.id === action.via)
    return { kind: 'unavailable', message: '冷水槽需有水且温度低于样品' }
  if ((matches && action.kind === 'link') || (prepared?.from === from && prepared.mode === '连接' && b.cap))
    return { kind: 'link', from, to }
  if (b.cap && !a.cap && ['filter', 'distiller', 'link'].includes(src))
    return {
      kind: 'prepare',
      prep: { from: to, mode: src === 'filter' ? '过滤' : src === 'distiller' ? '蒸馏' : '连接' },
    }
  if (matches && action.kind === 'tool') return { kind: 'tool', from, to }
  if (b.cap && !a.cap && !['label', 'rack', 'timer'].includes(src)) return { kind: 'tool', from, to }
  if (!a.cap || !b.cap) return
  if (src === 'gasBag')
    return {
      kind: 'unavailable',
      message: a.to === to ? '用出气阀开启或停止供气' : '点击气囊的导管管口，朝向容器伸长导管',
    }
  if (dest === 'gasBag') return { kind: 'link', from, to }
  if (a.sealed || b.sealed || hasTubeStopper(lab, from) || hasTubeStopper(lab, to))
    return { kind: 'unavailable', message: '容器已密闭，请先开盖或拔塞' }
  if (a.vol && ['buret', 'rubberBuret'].includes(a.key)) return { kind: 'volume', from, to, mode: '滴定' }
  const filling = action?.kind === 'fill' && action.via === from && action.to === to && a.vol > 0
  const guidedPour = matches && action.kind === 'transfer' && action.mode === '倾倒' ? action : undefined
  if (
    ['dropper', 'dripBottle'].includes(a.key) &&
    !(action?.kind === 'transfer' && (action.amount != null || matches))
  )
    return { kind: 'dockDropper', from, to }
  if (src === 'pipette' && !a.vol && !gases(a).length && b.vol) {
    const target =
      action?.kind === 'transfer' && action.from === to && action.to === from ? action.amount : undefined
    return { kind: 'volume', from: to, to: from, mode: '移取', target }
  }
  if (empty(a)) return
  if (a.vol && fittedFilter(lab.items, b)) return { kind: 'transfer', from, to, mode: '过滤' }
  if (matches && action.kind === 'transfer' && !guidedPour) {
    if (action.mode === '过滤')
      return { kind: 'unavailable', message: '先把滤纸装入漏斗，再把漏斗放到接收容器上' }
    if (action.amount != null) return { kind: 'volume', from, to, mode: action.mode, target: action.amount }
    return { kind: 'transfer', from, to, mode: action.mode, via: action.via }
  }
  if (!guidedPour && !filling) {
    if (prepared?.from === from && prepared.mode !== '连接')
      return { kind: 'volume', from, to, mode: prepared.mode }
    if (src === 'pipette' && a.vol) return { kind: 'volume', from, to, mode: '滴加' }
  }
  if (!a.vol && gases(a).length) return { kind: 'link', from, to }
  if (a.vol && b.vol >= b.cap) return { kind: 'unavailable', message: '接收容器已满' }
  return {
    kind: 'volume',
    from,
    to,
    mode: '倾倒',
    unit: a.vol ? undefined : 'g',
    target: filling ? b.cap - b.vol : guidedPour?.amount,
  }
}

export function executeDrop(command: Exclude<Drop, { kind: 'volume' | 'prepare' }>, lab: Lab) {
  if (command.kind === 'unavailable') return toast(command.message)
  const a = lab.items.find((v) => v.id === command.from),
    b = lab.items.find((v) => v.id === command.to)
  if (!a || !b) return
  switch (command.kind) {
    case 'transfer': {
      const max = Math.max(0, Math.min(a.vol, b.cap - b.vol))
      if (a.vol && max <= 0) return toast('接收容器已满')
      if (command.via && !lab.items.some((v) => v.id === command.via))
        return toast('缺少本步器材，可从器材库取出后使用')
      pour(a.id, b.id, command.mode, command.mode === '导气' ? 0 : max)
      break
    }
    case 'link':
      link(a.id, b.id)
      break
    case 'tool':
      applyTool(a.id, b.id)
      break
    case 'mount':
      mountApparatus(a.id, b.id)
      break
    case 'dockDropper':
      dockDropper(a.id, b.id)
      break
    case 'heat':
      stageHeat(a.id, b.id)
      break
    case 'ignite':
      igniteFromLamp(a.id, b.id)
      break
    case 'igniteGas':
      igniteGas(b.id)
      break
    case 'cool':
      pick(a.id)
      coolVessel(a.id, b.id)
      break
  }
}

export function applyVolume(command: VolumeGesture, amount: number, stagedTilt?: number) {
  if (amount <= 0) return
  if (command.mode === '滴定') titrateBy(command.from, command.to, amount)
  else if (command.unit === 'g') pour(command.from, command.to, command.mode, 0, amount, stagedTilt)
  else pour(command.from, command.to, command.mode, amount, undefined, stagedTilt)
}
