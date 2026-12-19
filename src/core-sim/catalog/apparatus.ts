import { devices, type Device } from './apparatusDevices'
import type { ApparatusPort, PortKind } from '../types'

export type ApparatusCategory =
  | 'container'
  | 'heating'
  | 'measuring'
  | 'transfer'
  | 'support'
  | 'separation'
  | 'testing'
  | 'connection'
  | 'gas'
  | 'auxiliary'

export type ApparatusMaterial = 'glass' | 'metal' | 'ceramic' | 'rubber' | 'plastic' | 'wood' | 'electronic'

export interface HeatSourceSpec {
  powerW: number
  minPowerW?: number
  maxC: number
  adjustable: boolean
  /** Direct open flame requires a mesh under flat-bottomed glassware. */
  openFlame: boolean
}

export interface ApparatusSpec extends Device {
  category: ApparatusCategory
  material: ApparatusMaterial
  tareMassG: number
  /** Port templates; connectedEdgeIds always empty in the template. */
  ports: ApparatusPort[]
  heatSource?: HeatSourceSpec
  /** Can be filled like a vessel (has meaningful capMl). */
  vessel: boolean
  sealable: boolean
  /** Can be held by a clip / ring / buretClamp / stand. */
  clampable: boolean
  glass: boolean
  amber?: boolean
  /** Flat-bottomed glassware that must use a wire gauze over an open flame. */
  needsMesh: boolean
  /** Supports another vessel (stand, tripod, ring, mesh, bath). */
  supports: boolean
  /** Metal/glass apparatus that can be heated over a flame. */
  heatable: boolean
}

const p = (id: string, kind: PortKind, x = 0, y = 0.5, z = 0, nx = 0, ny = 1, nz = 0): ApparatusPort => ({
  id,
  kind,
  localPos: [x, y, z],
  normal: [nx, ny, nz],
  connectedEdgeIds: [],
})

type Extra = Partial<Omit<ApparatusSpec, keyof Device | 'ports' | 'category' | 'tareMassG'>>

interface Meta {
  category: ApparatusCategory
  tareMassG: number
  ports: ApparatusPort[] | ((key: string) => ApparatusPort[])
  material?: ApparatusMaterial
  role?: string
  vessel?: boolean
  sealable?: boolean
  clampable?: boolean
  glass?: boolean
  needsMesh?: boolean
  supports?: boolean
  heatable?: boolean
  amber?: boolean
  heatSource?: HeatSourceSpec
  extra?: Extra
}

const openMouth = [p('mouth', 'opening')]
const probeMouth = [p('mouth', 'opening'), p('probe', 'probe-slot', 0, 0.3, 0.55, 0, 0, 1)]
const sealedMouth = [p('mouth', 'opening'), p('stopper', 'stopper-hole')]
const sideTubePorts = [p('mouth', 'opening'), p('sidearm', 'sidearm', 0.4, 0.35, 0, 1, 0, 0), p('probe', 'probe-slot', 0, 0.3, 0.55, 0, 0, 1)]
const condenserPorts = [
  p('vapor-in', 'opening', 0.2, 0.5, 0, 1, 0, 0),
  p('vapor-out', 'opening', -0.2, -0.5, 0, -1, 0, 0),
  p('coolant-in', 'coolant-in', 0, -0.35, 0.2, 0, 0, 1),
  p('coolant-out', 'coolant-out', 0, 0.35, 0.2, 0, 0, 1),
]
const supportPorts = [p('rod', 'clamp-socket', 0, 0.9, 0, 0, 1, 0), p('base', 'base-support', 0, -0.9, 0, 0, -1, 0)]

const META: Record<string, Meta> = {
  beaker: { category: 'container', tareMassG: 95, ports: probeMouth, material: 'glass', glass: true, vessel: true, sealable: false, clampable: true, needsMesh: true, heatable: true },
  tube: { category: 'container', tareMassG: 12, ports: probeMouth, material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, needsMesh: false, heatable: true },
  flask: { category: 'container', tareMassG: 110, ports: probeMouth, material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, needsMesh: true, heatable: true },
  cylinder: { category: 'measuring', tareMassG: 45, ports: probeMouth, material: 'glass', glass: true, vessel: true, sealable: false, clampable: true, needsMesh: false, heatable: false },
  lamp: { category: 'heating', tareMassG: 180, ports: [p('top', 'base-support')], material: 'glass', heatSource: { powerW: 300, maxC: 800, adjustable: false, openFlame: true } },
  dropper: { category: 'transfer', tareMassG: 10, ports: [p('mouth', 'opening'), p('tip', 'opening', 0, -0.5, 0, 0, -1, 0)], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true },
  round: { category: 'container', tareMassG: 120, ports: probeMouth, material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, heatable: true },
  rack: { category: 'support', tareMassG: 300, ports: [], material: 'wood', supports: true },
  rod: { category: 'auxiliary', tareMassG: 12, ports: [], material: 'glass', glass: true, clampable: true },
  jar: { category: 'gas', tareMassG: 140, ports: sealedMouth, material: 'glass', glass: true, vessel: true, sealable: true, clampable: true },
  funnel: { category: 'separation', tareMassG: 45, ports: [p('mouth', 'opening'), p('stem', 'opening', 0, -0.5, 0, 0, -1, 0)], material: 'glass', glass: true, clampable: true },
  evap: { category: 'container', tareMassG: 60, ports: openMouth, material: 'ceramic', vessel: true, sealable: false, clampable: true, heatable: true },
  stand: { category: 'support', tareMassG: 1500, ports: supportPorts, material: 'metal', supports: true },
  wire: { category: 'connection', tareMassG: 4, ports: [p('end0', 'opening'), p('end1', 'opening')], material: 'glass', glass: true },
  water: { category: 'container', tareMassG: 500, ports: openMouth, material: 'glass', glass: true, vessel: true, sealable: false },
  balance: { category: 'measuring', tareMassG: 800, ports: [], material: 'electronic' },
  thermo: { category: 'measuring', tareMassG: 8, ports: [p('tip', 'probe-slot', 0, -0.5, 0, 0, -1, 0)], material: 'glass', glass: true, clampable: true },
  ph: { category: 'testing', tareMassG: 1, ports: [], material: 'plastic' },
  spoon: { category: 'transfer', tareMassG: 5, ports: [p('bowl', 'opening')], material: 'metal' },
  bottle: { category: 'container', tareMassG: 130, ports: sealedMouth, material: 'glass', glass: true, vessel: true, sealable: true, clampable: true },
  wide: { category: 'container', tareMassG: 140, ports: sealedMouth, material: 'glass', glass: true, vessel: true, sealable: true, clampable: true },
  amber: { category: 'container', tareMassG: 135, ports: sealedMouth, material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, amber: true },
  vol: { category: 'measuring', tareMassG: 65, ports: probeMouth, material: 'glass', glass: true, vessel: true, sealable: true, clampable: true },
  buret: { category: 'measuring', tareMassG: 40, ports: [p('mouth', 'opening'), p('tip', 'opening', 0, -0.5, 0, 0, -1, 0)], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, role: 'acid-buret' },
  rubberBuret: { category: 'measuring', tareMassG: 40, ports: [p('mouth', 'opening'), p('tip', 'opening', 0, -0.5, 0, 0, -1, 0)], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, role: 'base-buret' },
  pipette: { category: 'measuring', tareMassG: 12, ports: [p('mouth', 'opening'), p('tip', 'opening', 0, -0.5, 0, 0, -1, 0)], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, role: 'pipette' },
  wash: { category: 'transfer', tareMassG: 60, ports: [p('mouth', 'opening'), p('spout', 'opening', 0.4, 0.3, 0, 1, 0, 0)], material: 'plastic', vessel: true, sealable: true, role: 'wash-bottle' },
  flat: { category: 'container', tareMassG: 115, ports: probeMouth, material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, needsMesh: true, heatable: true },
  distill: { category: 'separation', tareMassG: 150, ports: [p('mouth', 'stopper-hole'), p('sidearm', 'sidearm', 0.4, 0.35, 0, 1, 0, 0), p('probe', 'probe-slot', 0, 0.3, 0.55, 0, 0, 1)], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, needsMesh: true, heatable: true, role: 'distill-flask' },
  sep: { category: 'separation', tareMassG: 110, ports: [p('mouth', 'stopper-hole'), p('stem', 'opening', 0, -0.5, 0, 0, -1, 0), p('probe', 'probe-slot')], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, role: 'separatory-funnel' },
  long: { category: 'transfer', tareMassG: 30, ports: [p('mouth', 'opening'), p('stem', 'opening', 0, -0.5, 0, 0, -1, 0)], material: 'glass', glass: true, clampable: true, role: 'addition-funnel' },
  condenser: { category: 'separation', tareMassG: 80, ports: condenserPorts, material: 'glass', glass: true, clampable: true, role: 'condenser' },
  paper: { category: 'separation', tareMassG: 1, ports: [p('center', 'clamp-socket')], material: 'paper' as unknown as ApparatusMaterial, role: 'filter-paper' },
  glass: { category: 'connection', tareMassG: 30, ports: [p('mouth', 'opening')], material: 'glass', glass: true, sealable: true, role: 'glass-plate' },
  crucible: { category: 'container', tareMassG: 20, ports: openMouth, material: 'ceramic', vessel: true, sealable: false, clampable: true, heatable: true, role: 'crucible' },
  tripod: { category: 'support', tareMassG: 250, ports: [p('top', 'base-support')], material: 'metal', supports: true },
  mesh: { category: 'support', tareMassG: 25, ports: [p('top', 'base-support')], material: 'metal', supports: true, role: 'wire-gauze' },
  burner: { category: 'heating', tareMassG: 220, ports: [p('top', 'base-support')], material: 'metal', heatSource: { powerW: 900, maxC: 900, adjustable: false, openFlame: true } },
  hotplate: { category: 'heating', tareMassG: 1800, ports: [p('top', 'base-support')], material: 'electronic', heatSource: { powerW: 450, minPowerW: 80, maxC: 350, adjustable: true, openFlame: false } },
  tongs: { category: 'support', tareMassG: 30, ports: [p('grip', 'clamp-socket')], material: 'metal', role: 'clamp' },
  clip: { category: 'support', tareMassG: 12, ports: [p('grip', 'clamp-socket'), p('arm', 'clamp-socket')], material: 'metal', role: 'clamp' },
  stopper: { category: 'connection', tareMassG: 8, ports: [p('hole', 'stopper-hole')], material: 'rubber', role: 'seal' },
  hose: { category: 'connection', tareMassG: 15, ports: [p('end0', 'opening'), p('end1', 'opening')], material: 'rubber', role: 'link' },
  electro: { category: 'connection', tareMassG: 200, ports: [p('anode', 'probe-slot', 0.2, 0, 0, 1, 0, 0), p('cathode', 'probe-slot', -0.2, 0, 0, -1, 0, 0)], material: 'electronic', role: 'electric' },
  splint: { category: 'testing', tareMassG: 1, ports: [], material: 'wood', role: 'oxygen' },
  litmus: { category: 'testing', tareMassG: 2, ports: [], material: 'paper' as unknown as ApparatusMaterial, role: 'litmus' },
  flame: { category: 'testing', tareMassG: 5, ports: [], material: 'metal', role: 'flame' },
  brush: { category: 'auxiliary', tareMassG: 8, ports: [], material: 'plastic', role: 'clean' },
  clock: { category: 'measuring', tareMassG: 80, ports: [], material: 'electronic', role: 'timer' },
  combust: { category: 'container', tareMassG: 12, ports: [p('mouth', 'opening')], material: 'metal', vessel: true, sealable: false, heatable: true },
  dripBottle: { category: 'transfer', tareMassG: 100, ports: [p('mouth', 'opening'), p('dropper', 'opening')], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, role: 'dropper-bottle' },
  gasWash: { category: 'gas', tareMassG: 140, ports: [p('mouth', 'stopper-hole'), p('gas-in-long', 'gas-in-long', -0.2, 0.5, 0, 0, 1, 0), p('gas-out-short', 'gas-out-short', 0.2, 0.5, 0, 0, 1, 0)], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, role: 'gas-wash' },
  suction: { category: 'separation', tareMassG: 150, ports: [p('mouth', 'opening'), p('sidearm', 'sidearm', 0.4, 0.2, 0, 1, 0, 0)], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true },
  twoNeck: { category: 'container', tareMassG: 140, ports: [p('neck-a', 'stopper-hole', -0.2, 0.5, 0), p('neck-b', 'stopper-hole', 0.2, 0.5, 0)], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, heatable: true },
  sideTube: { category: 'gas', tareMassG: 25, ports: sideTubePorts, material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, heatable: true },
  beam: { category: 'measuring', tareMassG: 1200, ports: [], material: 'metal', role: 'weigh' },
  mortar: { category: 'auxiliary', tareMassG: 350, ports: [p('bowl', 'opening')], material: 'ceramic', vessel: true, sealable: false, role: 'grind' },
  tweezers: { category: 'transfer', tareMassG: 10, ports: [], material: 'metal', role: 'spoon' },
  meter: { category: 'testing', tareMassG: 150, ports: [p('probe', 'probe-slot')], material: 'electronic', role: 'ph' },
  ring: { category: 'support', tareMassG: 80, ports: supportPorts, material: 'metal', supports: true },
  bath: { category: 'heating', tareMassG: 400, ports: openMouth, material: 'metal', vessel: true, sealable: false, clampable: true, supports: true, heatSource: { powerW: 300, minPowerW: 60, maxC: 100, adjustable: true, openFlame: false } },
  matchstick: { category: 'auxiliary', tareMassG: 2, ports: [], material: 'wood', role: 'igniter' },
  match: { category: 'testing', tareMassG: 1, ports: [], material: 'wood', role: 'match' },
  capTube: { category: 'connection', tareMassG: 10, ports: [p('hole-long', 'stopper-hole'), p('hole-short', 'stopper-hole')], material: 'rubber', role: 'two-hole-stopper' },
  glassCap: { category: 'connection', tareMassG: 25, ports: [p('cover', 'opening')], material: 'glass', role: 'seal' },
  syringe: { category: 'transfer', tareMassG: 15, ports: [p('tip', 'opening', 0, -0.5, 0, 0, -1, 0), p('plunger', 'opening', 0, 0.5, 0, 0, 1, 0)], material: 'plastic', vessel: true, sealable: true, clampable: true, role: 'syringe' },
  gasBag: { category: 'gas', tareMassG: 40, ports: [p('inlet', 'gas-in-long', -0.3, 0.4, 0, -1, 0, 0), p('outlet', 'gas-out-short', 0.3, 0.4, 0, 1, 0, 0), p('probe', 'probe-slot')], material: 'rubber', vessel: true, sealable: true, role: 'gas-bag' },
  smell: { category: 'testing', tareMassG: 0, ports: [], material: 'plastic', role: 'smell' },
  breath: { category: 'testing', tareMassG: 0, ports: [], material: 'plastic', role: 'breath' },
  buretClamp: { category: 'support', tareMassG: 70, ports: [p('grip', 'clamp-socket'), p('arm', 'clamp-socket')], material: 'metal', role: 'clamp' },
  kipp: { category: 'gas', tareMassG: 900, ports: [p('mouth', 'opening'), p('sidearm', 'sidearm', 0.4, 0.15, 0, 1, 0, 0), p('probe', 'probe-slot', 0, 0.3, 0.55, 0, 0, 1)], material: 'glass', glass: true, vessel: true, sealable: true, clampable: false, role: 'gas' },
  ammeter: { category: 'measuring', tareMassG: 220, ports: [p('pos', 'probe-slot', 0.25, 0, 0, 1, 0, 0), p('neg', 'probe-slot', -0.25, 0, 0, -1, 0, 0)], material: 'electronic', role: 'ammeter' },
  voltmeter: { category: 'measuring', tareMassG: 220, ports: [p('pos', 'probe-slot', 0.25, 0, 0, 1, 0, 0), p('neg', 'probe-slot', -0.25, 0, 0, -1, 0, 0)], material: 'electronic', role: 'voltmeter' },
  saltBridge: { category: 'connection', tareMassG: 35, ports: [p('end0', 'probe-slot', -0.45, -0.35, 0, 0, -1, 0), p('end1', 'probe-slot', 0.45, -0.35, 0, 0, -1, 0)], material: 'glass', glass: true, role: 'saltBridge' },
  buchner: { category: 'separation', tareMassG: 140, ports: [p('mouth', 'opening'), p('stem', 'opening', 0, -0.5, 0, 0, -1, 0)], material: 'ceramic', clampable: true, role: 'filter' },
  uTube: { category: 'gas', tareMassG: 65, ports: [p('gas-in-long', 'gas-in-long', -0.35, 0.45, 0, 0, 1, 0), p('gas-out-short', 'gas-out-short', 0.35, 0.45, 0, 0, 1, 0)], material: 'glass', glass: true, vessel: true, sealable: true, clampable: true, role: 'gas-dry' },
  cobaltGlass: { category: 'testing', tareMassG: 25, ports: [], material: 'glass', glass: true, role: 'flame' },
}

// Fallback accessory metadata kept for completeness.
const BURET_CLAMP: Meta = { category: 'support', tareMassG: 70, ports: [p('grip', 'clamp-socket'), p('arm', 'clamp-socket')], material: 'metal', role: 'clamp' }

function buildSpec(key: string, device: Device, meta: Meta): ApparatusSpec {
  const role = meta.role ?? device.role
  const vessel = meta.vessel ?? device.cap > 0
  const spec: ApparatusSpec = {
    ...device,
    name: device.name,
    role,
    category: meta.category,
    material: meta.material ?? 'glass',
    tareMassG: meta.tareMassG,
    ports: typeof meta.ports === 'function' ? meta.ports(key) : meta.ports,
    heatSource: meta.heatSource,
    vessel,
    sealable: meta.sealable ?? false,
    clampable: meta.clampable ?? false,
    glass: meta.glass ?? false,
    amber: meta.amber ?? false,
    needsMesh: meta.needsMesh ?? false,
    supports: meta.supports ?? false,
    heatable: meta.heatable ?? false,
    ...meta.extra,
  }
  return spec
}

export const APPARATUS_SPECS: Record<string, ApparatusSpec> = {}
for (const [key, device] of Object.entries(devices)) {
  const meta = META[key]
  if (!meta) {
    // Keep unknown legacy apparatus usable as a bare vessel.
    APPARATUS_SPECS[key] = buildSpec(key, device, { category: 'container', tareMassG: 60, ports: openMouth, vessel: device.cap > 0, sealable: device.cap > 0 })
    continue
  }
  APPARATUS_SPECS[key] = buildSpec(key, device, meta)
}
// Fixed catalogue additions that may not yet exist in the legacy 69 entries.
for (const [key, name] of [['buretClamp', '滴定管夹']] as const) {
  if (!APPARATUS_SPECS[key]) {
    const device: Device = { name, group: '辅助', width: 120, height: 50, cap: 0, role: 'clamp', help: '固定酸式或碱式滴定管。' }
    APPARATUS_SPECS[key] = buildSpec(key, device, BURET_CLAMP)
  }
}

export function portTemplates(key: string): ApparatusPort[] {
  const spec = APPARATUS_SPECS[key]
  if (!spec) return []
  return spec.ports.map((port) => ({ ...port, localPos: [...port.localPos] as [number, number, number], normal: [...port.normal] as [number, number, number], connectedEdgeIds: [] }))
}

export function getApparatus(key: string): ApparatusSpec | undefined {
  return APPARATUS_SPECS[key]
}

export const CONTAINER_KEYS = Object.keys(APPARATUS_SPECS).filter((key) => APPARATUS_SPECS[key].vessel)
export const HEAT_SOURCE_KEYS = Object.keys(APPARATUS_SPECS).filter((key) => !!APPARATUS_SPECS[key].heatSource)
export const SUPPORT_KEYS = Object.keys(APPARATUS_SPECS).filter((key) => APPARATUS_SPECS[key].supports)

export function isContainerKey(key: string): boolean {
  return !!APPARATUS_SPECS[key]?.vessel
}

export function isHeatSourceKey(key: string): boolean {
  return !!APPARATUS_SPECS[key]?.heatSource
}

export function tareMassOf(key: string): number {
  return APPARATUS_SPECS[key]?.tareMassG ?? 0
}
