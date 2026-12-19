import type { Vessel } from '../../model/engine'
import type { LabVessel, Stopcock } from '../state/schema'
export const STOPCOCK_STATES = ['closed', 'half-drop', 'slow', 'fast', 'stream'] as const
export const STOPCOCK_UI: { state: Stopcock; label: string; hint: string }[] = [
  { state: 'closed', label: '关闭', hint: '停止放液' },
  { state: 'half-drop', label: '半滴', hint: '约 0.05 mL/s' },
  { state: 'slow', label: '慢滴', hint: '约 0.1 mL/s' },
  { state: 'fast', label: '快滴', hint: '约 0.5 mL/s' },
  { state: 'stream', label: '连续流', hint: '约 2 mL/s' },
]
export const stopcockOf = (v: Vessel): Stopcock => (v as LabVessel).stopcock || 'closed'
export const stopcockRate = (state: Stopcock) =>
  ({ closed: 0, 'half-drop': 0.05, slow: 0.1, fast: 0.5, stream: 2 })[state]
export const isStopcockVessel = (v: Pick<Vessel, 'key'>) =>
  ['buret', 'rubberBuret', 'sep', 'long'].includes(v.key)
