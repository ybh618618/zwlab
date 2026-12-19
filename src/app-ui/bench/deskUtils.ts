import { MousePointer2, Hand, Cable, PaintBucket, Type } from 'lucide-react'
import { get, set, initialView, size } from '../../model/store'
import type { Tool } from '../../model/store'

export const controls = [
  ['select', '选择', MousePointer2],
  ['pan', '移动', Hand],
  ['link', '连接', Cable],
  ['pour', '倾倒', PaintBucket],
  ['text', '标注', Type],
] as const

export function fit() {
  const {
    lab: { items },
    viewport,
  } = get()
  if (!items.length) return set({ view: initialView })
  const x = Math.min(...items.map((v) => v.x - size(v).width / 2)),
    y = Math.min(...items.map((v) => v.y - size(v).height)),
    w = Math.max(...items.map((v) => v.x + size(v).width / 2)) - x,
    h = Math.max(...items.map((v) => v.y)) - y
  const unitWidth = viewport ? (viewport.width - 48) / viewport.base : 780
  const unitHeight = viewport ? (viewport.height - 155) / viewport.base : 450
  set({
    view: { x: -x - w / 2, y: -y - h / 2, zoom: Math.max(0.2, Math.min(1.8, unitWidth / w, unitHeight / h)) },
  })
}

export function changeZoom(n: number, x = 0, y = 0) {
  const { view: v } = get(),
    zoom = Math.max(0.2, Math.min(2.5, Math.round((v.zoom + n) * 100) / 100))
  set({ view: { x: v.x + x * (1 / zoom - 1 / v.zoom), y: v.y + y * (1 / zoom - 1 / v.zoom), zoom } })
}

export interface Drag {
  id: number
  pointer: number
  startX: number
  startY: number
  x: number
  y: number
  dx: number
  dy: number
  over: number
  group?: number[]
  wick?: boolean
}

export const label: Record<Tool, string> = {
  select: '',
  pan: '拖拽平移实验台',
  text: '点击空白位置放置标注',
  link: '依次选择气源和接收容器',
  pour: '依次选择倒出和接收容器',
}
