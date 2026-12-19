import type { EmitterRequest } from './particleSystem'
import type { SolidInput } from './solidRenderer'
import type { LiquidLayerInput } from './vesselMesh'
import type { TubeKind } from './tubeRenderer'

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
  /** Stopcock state for buret/rubberBuret/sep ('closed' | 'half-drop' | 'drop' | 'slow' | 'open' | 'fast' | 'stream'). */
  stopcock?: string
  /** 0 = sharp two-phase interface, 1 = fully emulsified turbid mixture. */
  emulsion?: number
  /** Optional reagent/vessel label rendered as a curved decal on the front outer wall. */
  label?: string
  /** Live numeric readout for electronic balance, ammeter, voltmeter, or meter. */
  reading?: string
  /** True when glass vessel has developed stress/thermal cracks. */
  cracked?: boolean
  /** Timestamp (ms) of a shatter event; triggers 3D flying shard burst + shockwave once per timestamp. */
  shatterAt?: number
  /** True while the vessel contents are actively stirred (glass rod or magnetic stirrer). */
  stirring?: boolean
  /** True when an illumination source (flashlight / UV / room lamp) is active. */
  lightOn?: boolean
  /** True to display a Tyndall scattering beam through a colloid solution. */
  tyndall?: boolean
  /** 0..1 progress of reflective metallic silver mirror coating on the inner vessel wall. */
  silverMirror?: number
  /** True when condenser coolant water is actively flowing. */
  coolant?: boolean
}

export type PipeKind = TubeKind

export type PipePose = {
  id: string
  curve: [number, number, number, number, number, number, number, number]
  rubber?: boolean
  /** Semantic connector kind; 'liquid-drop' renders animated droplets instead of a solid pipe. */
  kind?: PipeKind
  /** Optional color override (hex string). */
  color?: string
  /** For 'liquid-drop' or animated flows, whether liquid/gas is actively passing. */
  active?: boolean
}
