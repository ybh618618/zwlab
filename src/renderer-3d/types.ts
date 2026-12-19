import type { EmitterRequest } from './particleSystem'
import type { SolidInput } from './solidRenderer'
import type { LiquidLayerInput } from './vesselMesh'

/**
 * Structured vessel state consumed by the renderer. Built from core-sim WorldState
 * by app-v2 (never from the removed v1 runtime/model).
 */
export type RendererVessel = {
  id: number
  key: string
  cap: number
  vol: number
  temp: number
  sealed: boolean
  on: boolean
  folded: boolean
  holder?: number
  /** Tint inherited from the stock reagent in the vessel, if any. */
  stockColor?: string
  /** Headspace gases: species id -> mmol. */
  gasMmol: Record<string, number>
}

export type ModelPose = {
  vessel: RendererVessel
  left: number
  top: number
  scale: number
  angle: number
  volume?: number
  color?: string
  z?: number
  track?: 'lamp' | 'blast'
  layers?: LiquidLayerInput[]
  solids?: SolidInput[]
  settlingProgress?: number
  turbidity?: number
  emitters?: EmitterRequest[]
  fumeHood?: boolean
}

export type PipePose = {
  id: string
  curve: [number, number, number, number, number, number, number, number]
  rubber?: boolean
}
