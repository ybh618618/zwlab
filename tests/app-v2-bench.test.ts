import { describe, expect, it } from 'vitest'
import { applyCommand, createVessel, createWorld, getApparatus, type WorldState } from '../src/core-sim'
import {
  BENCH_X_MAX,
  BENCH_Y_MIN,
  DEFAULT_VIEW,
  EDGE_KIND_OPTIONS,
  INDICATOR_OPTIONS,
  QUICK_APPARATUS_KEYS,
  SENSOR_OPTIONS,
  ZOOM_MAX,
  ZOOM_MIN,
  autoConnectVessels,
  benchActionState,
  benchBaseScale,
  clamp,
  computeSnapTarget,
  defaultView,
  deleteTargets,
  dragVesselPosition,
  edgeKindLabel,
  edgeLabel,
  effectiveView,
  findPourTarget,
  findToolTarget,
  formatClock,
  formatMl,
  freeSpotFor,
  isAdditivePointer,
  placementBounds,
  isEditableTarget,
  makeEdgeId,
  panViewByPixels,
  portChipLayout,
  portLabel,
  portShortLabel,
  preferredEdgeKind,
  previewMoveWorld,
  primarySelection,
  pruneSelection,
  quickApparatusList,
  screenToBench,
  selectedVessels,
  sensorLabel,
  snapBenchCoord,
  suggestConnection,
  toggleSelection,
  vesselGasTotalMmol,
  vesselHasLiquid,
  vesselLiquidVolume,
  vesselPortsFor,
  worldFromClientPoint,
  zoomViewAt,
} from '../src/app-v2/bench/model'

function worldWith(...keys: Array<[string, number, number?, number?]>): WorldState {
  let world = createWorld('测试台')
  for (const [key, id, x = 0, y = 60] of keys) {
    world = applyCommand(world, { type: 'add-vessel', vessel: createVessel(key, id, x, y) }).state
  }
  return world
}

function run(world: WorldState, command: Parameters<typeof applyCommand>[1]): WorldState {
  return applyCommand(world, command).state
}

const vessel = (world: WorldState, id: number) => world.vessels.find((v) => v.id === id)!

describe('bench geometry helpers', () => {
  it('base scale stays positive and fits both desktop and phone panes', () => {
    const desktop = benchBaseScale(660, 660)
    const phone = benchBaseScale(374, 760)
    expect(desktop).toBeGreaterThan(0.6)
    expect(desktop).toBeLessThanOrEqual(1.25)
    expect(phone).toBeGreaterThan(0.5)
    expect(phone).toBeLessThanOrEqual(1.25)
    expect(benchBaseScale(0, 0)).toBe(1)
    // Small panes shrink rather than overflow.
    expect(benchBaseScale(300, 400)).toBeLessThan(benchBaseScale(660, 660))
  })

  it('effectiveView multiplies ui zoom by the design base scale', () => {
    const eff = effectiveView({ x: -20, y: 10, zoom: 1.5 }, 0.8)
    expect(eff.x).toBe(-20)
    expect(eff.y).toBe(10)
    expect(eff.zoom).toBeCloseTo(1.2, 6)
    const eff2 = effectiveView({ x: 0, y: 0, zoom: 1 }, 1)
    expect(eff2.zoom).toBe(1)
  })

  it('wheel zoom keeps the world point under the cursor fixed', () => {
    const view = { x: 12, y: -8, zoom: 1 }
    const base = 0.8
    const offX = 140
    const offY = -90
    const before = screenToBench(offX, offY, view, base * view.zoom)
    const zoomed = zoomViewAt(view, view.zoom * 1.5, offX, offY, base)
    expect(zoomed.zoom).toBeCloseTo(1.5, 5)
    const after = screenToBench(offX, offY, zoomed, base * zoomed.zoom)
    expect(after.x).toBeCloseTo(before.x, 4)
    expect(after.y).toBeCloseTo(before.y, 4)
    // Out-of-range zoom is clamped.
    expect(zoomViewAt(view, 99, 0, 0, base).zoom).toBe(ZOOM_MAX)
    expect(zoomViewAt(view, 0.001, 0, 0, base).zoom).toBe(ZOOM_MIN)
  })

  it('panning moves rendered content by the pointer delta', () => {
    const view = { x: -30, y: 15, zoom: 1.2 }
    const base = 0.75
    const eff = base * view.zoom
    const panned = panViewByPixels(view, 60, -30, eff)
    expect((0 + panned.x) * eff - (0 + view.x) * eff).toBeCloseTo(60, 4)
    expect((100 + panned.y) * eff - (100 + view.y) * eff).toBeCloseTo(-30, 4)
    expect(panned.zoom).toBe(view.zoom)
  })

  it('drag positions convert pixels to bench units, snap and clamp', () => {
    expect(dragVesselPosition({ x: 0, y: 100 }, 100, -50, 0.5)).toEqual({ x: 200, y: BENCH_Y_MIN })
    expect(dragVesselPosition({ x: 0, y: 100 }, 7, 0, 1).x).toBe(5)
    expect(dragVesselPosition({ x: 0, y: 100 }, 4000, 0, 0.5).x).toBe(BENCH_X_MAX)
    expect(dragVesselPosition({ x: 0, y: 100 }, 0, -4000, 1).y).toBe(BENCH_Y_MIN)
    expect(dragVesselPosition({ x: 0, y: 100 }, 10, 0, 1, 0).x).toBe(10)
    expect(snapBenchCoord(12.4)).toBe(10)
    expect(snapBenchCoord(12.6, 5)).toBe(15)
  })

  it('drag preview only moves the dragged vessel and leaves the source world intact', () => {
    const world = worldWith(['beaker', 1, -60, 80], ['flask', 2, 120, 70])
    const preview = previewMoveWorld(world, 1, 30, 110)
    expect(vessel(preview, 1).x).toBe(30)
    expect(vessel(preview, 1).y).toBe(110)
    expect(vessel(preview, 2).x).toBe(120)
    expect(vessel(world, 1).x).toBe(-60)
  })

  it('quick-add free spots never overlap existing vessels on desktop or phone', () => {
    const desktop = { width: 640, height: 640 }
    const phone = { width: 390, height: 780 }
    for (const viewport of [desktop, phone]) {
      const base = benchBaseScale(viewport.width, viewport.height)
      const view = { x: 0, y: 0, zoom: 1 }
      const bounds = placementBounds(viewport, view, base * view.zoom)
      expect(bounds).not.toBeNull()
      const keys = ['beaker', 'flask', 'jar', 'beaker']
      let world = createWorld('放置测试')
      const placed: Array<{ key: string; x: number; y: number; w: number; h: number }> = []
      for (const [i, key] of keys.entries()) {
        const spot = freeSpotFor(world, key, bounds!)
        expect(spot.x - getApparatus(key)!.width / 2).toBeGreaterThanOrEqual(bounds!.minX - 5)
        expect(spot.x + getApparatus(key)!.width / 2).toBeLessThanOrEqual(bounds!.maxX + 5)
        expect(spot.y).toBeLessThanOrEqual(bounds!.maxY + 5)
        const next = { key, x: spot.x, y: spot.y, w: getApparatus(key)!.width, h: getApparatus(key)!.height }
        for (const other of placed) {
          const overlapX = next.x - next.w / 2 < other.x + other.w / 2 && next.x + next.w / 2 > other.x - other.w / 2
          const overlapY = next.y - next.h < other.y && next.y > other.y - other.h
          expect(overlapX && overlapY, `${key} overlaps ${other.key} on ${viewport.width}px`).toBe(false)
        }
        placed.push(next)
        world = applyCommand(world, { type: 'add-vessel', vessel: createVessel(key, i + 1, spot.x, spot.y) }).state
      }
      // Every placed vessel is visible inside the viewport horizontally.
      for (const v of placed) {
        const left = viewport.width / 2 + v.x * base
        expect(left - (v.w * base) / 2).toBeGreaterThanOrEqual(-2)
        expect(left + (v.w * base) / 2).toBeLessThanOrEqual(viewport.width + 2)
      }
    }
  })

  it('placement bounds shrink or vanish for tiny viewports', () => {
    expect(placementBounds({ width: 0, height: 0 }, DEFAULT_VIEW, 1)).toBeNull()
    const tiny = placementBounds({ width: 90, height: 120 }, DEFAULT_VIEW, 0.5)
    expect(tiny).not.toBeNull()
    expect(tiny!.maxX).toBeGreaterThan(tiny!.minX)
  })

  it('port chip layout sits in a centred row above the vessel box', () => {
    const box = { left: 20, top: 100, width: 180, height: 210 }
    const two = portChipLayout(box, ['mouth', 'probe'])
    expect(two).toHaveLength(2)
    expect(two[0].y).toBe(100 - 210 - 16)
    expect(two[0].x + two[1].x).toBeCloseTo(40, 5)
    expect(two[0].x).toBeLessThan(two[1].x)
    const single = portChipLayout(box, ['mouth'])
    expect(single[0].x).toBe(20)
    expect(portChipLayout(box, [])).toEqual([])
    // Spacing is bounded so chips never overlap on narrow tubes.
    const narrow = portChipLayout({ left: 0, top: 100, width: 50, height: 216 }, ['mouth', 'probe', 'sidearm'])
    expect(narrow[1].x - narrow[0].x).toBeGreaterThanOrEqual(24)
  })
})

describe('selection helpers', () => {
  it('plain click replaces selection; Shift/Ctrl toggles membership', () => {
    expect(toggleSelection([1, 2], 3, false)).toEqual([3])
    expect(toggleSelection([1, 2], 2, true)).toEqual([1])
    expect(toggleSelection([1, 2], 3, true)).toEqual([1, 2, 3])
    expect(isAdditivePointer({ shiftKey: true })).toBe(true)
    expect(isAdditivePointer({ ctrlKey: true })).toBe(true)
    expect(isAdditivePointer({ metaKey: true })).toBe(true)
    expect(isAdditivePointer({})).toBe(false)
  })

  it('selection is pruned to live vessels and keeps click order', () => {
    const world = worldWith(['beaker', 1], ['flask', 2])
    expect(pruneSelection([2, 9, 1], world.vessels)).toEqual([2, 1])
    expect(selectedVessels(world, [2, 1]).map((v) => v.id)).toEqual([2, 1])
    expect(primarySelection(world, [2, 1])?.id).toBe(1)
    expect(primarySelection(world, [])).toBeUndefined()
  })

  it('right-click on a multi-selection deletes the whole group, otherwise just the clicked vessel', () => {
    expect(deleteTargets([1, 2, 3], 2)).toEqual([1, 2, 3])
    expect(deleteTargets([1, 2, 3], 5)).toEqual([5])
    expect(deleteTargets([1], 1)).toEqual([1])
    expect(deleteTargets([], 4)).toEqual([4])
  })

  it('ignores keyboard shortcuts originating from editable controls', () => {
    expect(isEditableTarget({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true)
    expect(isEditableTarget({ tagName: 'textarea' } as unknown as EventTarget)).toBe(true)
    expect(isEditableTarget({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true)
    expect(isEditableTarget({ tagName: 'DIV' } as unknown as EventTarget)).toBe(false)
    expect(isEditableTarget(null)).toBe(false)
  })
})

describe('vessel summaries and action gating', () => {
  it('formats clock and volume compactly', () => {
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(75_000)).toBe('01:15')
    expect(formatMl(0)).toBe('0.000 mL')
    expect(formatMl(12.34)).toBe('12.3 mL')
    expect(formatMl(180)).toBe('180 mL')
    expect(defaultView()).toEqual(DEFAULT_VIEW)
    expect(clamp(5, 0, 3)).toBe(3)
  })

  it('reports vessel liquid and gas aggregates', () => {
    let world = worldWith(['beaker', 1])
    const beaker = vessel(world, 1)
    expect(vesselLiquidVolume(beaker)).toBe(0)
    expect(vesselHasLiquid(beaker)).toBe(false)
    expect(vesselGasTotalMmol(beaker)).toBe(0)
    world = run(world, { type: 'add-species', vesselId: 1, speciesId: 'H2O', mmol: 1800 })
    expect(vesselLiquidVolume(vessel(world, 1))).toBeGreaterThan(20)
    expect(vesselHasLiquid(vessel(world, 1))).toBe(true)
  })

  it('gates heat/seal/clear/weigh and multi-vessel operations from vessel capability', () => {
    let world = worldWith(['beaker', 1], ['jar', 2], ['sep', 3], ['flask', 4])
    const idle = benchActionState(world, [])
    expect(idle.target).toBeUndefined()
    expect(idle.canHeat).toBe(false)
    expect(idle.canSeal).toBe(false)
    expect(idle.canFilter).toBe(false)
    expect(idle.canConnect).toBe(true)

    const beaker = benchActionState(world, [1])
    expect(beaker.target?.id).toBe(1)
    expect(beaker.canHeat).toBe(true)
    expect(beaker.canSeal).toBe(false)
    expect(beaker.canWeigh).toBe(true)
    expect(beaker.canShake).toBe(false)
    expect(beaker.canDrain).toBe(false)
    expect(beaker.heating).toBe(false)
    expect(beaker.sealed).toBe(false)
    expect(beaker.canFilter).toBe(false)

    // Real sealable containers (flask / reagent bottle) allow sealing.
    expect(benchActionState(world, [4]).canSeal).toBe(true)
    expect(benchActionState(worldWith(['bottle', 10]), [10]).canSeal).toBe(true)

    // Heat source vessels can be toggled directly; jar is not heatable.
    const jar = benchActionState(world, [2])
    expect(jar.canHeat).toBe(false)
    const lampWorld = worldWith(['lamp', 9])
    expect(benchActionState(lampWorld, [9]).canHeat).toBe(true)
    expect(benchActionState(lampWorld, [9]).heating).toBe(false)

    // Sep funnel: shake always, drain only when it holds liquid.
    const sep = benchActionState(world, [3])
    expect(sep.canShake).toBe(true)
    expect(sep.canDrain).toBe(false)
    world = run(world, { type: 'add-species', vesselId: 3, speciesId: 'H2O', mmol: 1800 })
    const sepWet = benchActionState(world, [3])
    expect(sepWet.canDrain).toBe(true)
    expect(sepWet.canPour).toBe(true)

    // Two selected vessels enable filter/distill; target is the last selected.
    const two = benchActionState(world, [4, 1])
    expect(two.target?.id).toBe(1)
    expect(two.targetCount).toBe(2)
    expect(two.canFilter).toBe(true)
    expect(two.canDistill).toBe(true)

    // Contextual actions.
    const vol = benchActionState(worldWith(['vol', 5]), [5])
    expect(vol.canFillToMark).toBe(true)
    const mortar = benchActionState(worldWith(['mortar', 6]), [6])
    expect(mortar.canGrind).toBe(false)
    const funnel = benchActionState(worldWith(['funnel', 7]), [7])
    expect(funnel.canPrepareFilter).toBe(true)
  })

  it('reflects heating, sealing and probe state from WorldState', () => {
    let world = worldWith(['beaker', 1])
    world = run(world, { type: 'toggle-heat', vesselId: 1, active: true, powerW: 300, targetC: 100, hasMesh: true })
    expect(benchActionState(world, [1]).heating).toBe(true)
    world = run(world, { type: 'seal-vessel', vesselId: 1, sealed: true })
    expect(benchActionState(world, [1]).sealed).toBe(true)
    world = run(world, { type: 'set-sensor', vesselId: 1, kind: 'ph', active: true })
    expect(benchActionState(world, [1]).probeActive).toBe('ph')
    world = run(world, { type: 'set-sensor', vesselId: 1, kind: 'ph', active: false })
    expect(benchActionState(world, [1]).probeActive).toBeUndefined()
    expect(benchActionState(world, [1]).edges).toEqual([])
  })
})

describe('ports, connections and labels', () => {
  it('labels ports, short labels, sensors, indicators and edge kinds', () => {
    expect(portLabel('mouth', 'opening')).toBe('瓶口')
    expect(portLabel('gas-in-long', 'gas-in-long')).toBe('长管进气')
    expect(portLabel('gas-out-short', 'gas-out-short')).toBe('短管出气')
    expect(portLabel('unknown-port', 'opening')).toBe('瓶口')
    expect(portLabel('mystery')).toBe('mystery')
    expect(portShortLabel('mouth')).toBe('口')
    expect(portShortLabel('sidearm')).toBe('支')
    expect(edgeKindLabel('gas-tube')).toBe('导气管')
    expect(edgeKindLabel('coolant-hose')).toBe('冷却水软管')
    expect(sensorLabel('ph')).toBe('pH')
    expect(sensorLabel('unknown')).toBe('unknown')
    expect(SENSOR_OPTIONS.map((s) => s.id)).toEqual(['temperature', 'ph', 'pressure', 'conductivity', 'voltage'])
    expect(INDICATOR_OPTIONS.map((i) => i.id)).toEqual(['phenol', 'litmus', 'methyl', 'universal'])
    expect(EDGE_KIND_OPTIONS).toContain('mount')
    expect(EDGE_KIND_OPTIONS).toContain('wire')
  })

  it('falls back to core-sim port templates when the graph has no ports yet', () => {
    const world = worldWith(['flask', 1])
    const bare: WorldState = { ...world, graph: { ports: {}, edges: [] } }
    const ports = vesselPortsFor(bare, vessel(world, 1))
    expect(ports.length).toBeGreaterThan(0)
    expect(ports.some((p) => p.id === 'mouth')).toBe(true)
    // Synced graph ports are preferred.
    const synced = vesselPortsFor(world, vessel(world, 1))
    expect(synced.map((p) => p.id)).toEqual(ports.map((p) => p.id))
  })

  it('quick-add catalogue only lists real core-sim apparatus', () => {
    const list = quickApparatusList()
    expect(list.length).toBeGreaterThan(10)
    for (const item of list) {
      expect(getApparatus(item.key)).toBeDefined()
      expect(item.name).toBe(getApparatus(item.key)!.name)
    }
    expect(QUICK_APPARATUS_KEYS).toContain('beaker')
    expect(QUICK_APPARATUS_KEYS).toContain('jar')
    expect(QUICK_APPARATUS_KEYS).toContain('gasWash')
    // Every static key must resolve to an apparatus spec.
    for (const key of QUICK_APPARATUS_KEYS) expect(getApparatus(key), key).toBeDefined()
  })

  it('prefers chemistry-aware edge kinds for port pairs', () => {
    const flask = vessel(worldWith(['flask', 1]), 1)
    const jar = vessel(worldWith(['jar', 2]), 2)
    const gasWash = vessel(worldWith(['gasWash', 3]), 3)
    const funnel = vessel(worldWith(['funnel', 4]), 4)
    const condenser = vessel(worldWith(['condenser', 5]), 5)
    const electro = vessel(worldWith(['electro', 6]), 6)
    const sep = vessel(worldWith(['sep', 7]), 7)
    const long = vessel(worldWith(['long', 8]), 8)
    const paper = vessel(worldWith(['paper', 9]), 9)
    const mouth = { id: 'mouth', kind: 'opening' as const }
    expect(preferredEdgeKind(flask, mouth, jar, mouth)).toBe('gas-tube')
    expect(preferredEdgeKind(flask, mouth, gasWash, { id: 'gas-in-long', kind: 'gas-in-long' })).toBe('gas-tube')
    expect(preferredEdgeKind(funnel, { id: 'stem', kind: 'opening' }, { key: 'beaker' } as never, mouth)).toBe('mount')
    expect(preferredEdgeKind(paper, { id: 'center', kind: 'clamp-socket' }, funnel, mouth)).toBe('mount')
    expect(preferredEdgeKind(condenser, { id: 'coolant-out', kind: 'coolant-out' }, { key: 'beaker' } as never, mouth)).toBe('coolant-hose')
    expect(preferredEdgeKind(electro, { id: 'anode', kind: 'probe-slot' }, { key: 'beaker' } as never, mouth)).toBe('wire')
    expect(preferredEdgeKind(sep, { id: 'stem', kind: 'opening' }, { key: 'beaker' } as never, mouth)).toBe('liquid-drop')
    expect(preferredEdgeKind(long, mouth, { key: 'flask' } as never, mouth)).toBe('liquid-drop')
  })

  it('suggests a valid gas-tube from flask to gas jar (gas collection flow)', () => {
    let world = worldWith(['flask', 1, -80, 80], ['jar', 2, 120, 80])
    const res = suggestConnection(world, { vesselId: 1, portId: 'mouth' }, { vesselId: 2, portId: 'mouth' })
    expect(res.edge).toBeDefined()
    expect(res.kind).toBe('gas-tube')
    expect(res.edge!.from).toEqual({ vesselId: 1, portId: 'mouth' })
    expect(res.edge!.to).toEqual({ vesselId: 2, portId: 'mouth' })
    // The suggested edge is accepted by core-sim and shows up in the graph.
    world = run(world, { type: 'connect-port', edge: res.edge! })
    expect(world.graph.edges).toHaveLength(1)
    expect(edgeLabel(world, world.graph.edges[0])).toBe('锥形瓶·瓶口 → 集气瓶·瓶口')
    expect(benchActionState(world, [1]).edges).toHaveLength(1)
    // Duplicate connection is rejected by core-sim.
    expect(() => run(world, { type: 'connect-port', edge: { ...res.edge!, id: 'dup' } })).toThrow()
  })

  it('auto-connects flask to gas-wash bottle with long-in/short-out ports', () => {
    let world = worldWith(['flask', 1, -100, 80], ['gasWash', 2, 60, 80], ['jar', 3, 220, 80])
    const first = autoConnectVessels(world, 1, 2)
    expect(first.kind).toBe('gas-tube')
    expect(first.edge!.to).toEqual({ vesselId: 2, portId: 'gas-in-long' })
    world = run(world, { type: 'connect-port', edge: first.edge! })
    const second = autoConnectVessels(world, 2, 3)
    expect(second.kind).toBe('gas-tube')
    expect(second.edge!.from).toEqual({ vesselId: 2, portId: 'gas-out-short' })
    expect(second.edge!.to.vesselId).toBe(3)
    world = run(world, { type: 'connect-port', edge: second.edge! })
    expect(world.graph.edges).toHaveLength(2)
    // Wrong direction is rejected explicitly.
    const wrong = suggestConnection(world, { vesselId: 2, portId: 'mouth' }, { vesselId: 3, portId: 'mouth' }, 'gas-tube')
    expect(wrong.edge).toBeUndefined()
    expect(wrong.reason).toContain('短管')
    // Auto mode would still allow pouring liquid out of the wash bottle; gas mode refuses it.
    expect(suggestConnection(world, { vesselId: 2, portId: 'mouth' }, { vesselId: 3, portId: 'mouth' }).kind).toBe('liquid-drop')
  })

  it('auto-connects funnel/paper mount and condenser coolant hoses', () => {
    const world = worldWith(['funnel', 1, -80, 120], ['paper', 2, -80, 80], ['beaker', 3, 60, 120], ['condenser', 4, 220, 100])
    const paperToFunnel = autoConnectVessels(world, 2, 1)
    expect(paperToFunnel.kind).toBe('mount')
    const funnelToBeaker = autoConnectVessels(world, 1, 3)
    expect(funnelToBeaker.kind).toBe('mount')
    const coolant = autoConnectVessels(world, 4, 3)
    expect(coolant.kind).toBe('coolant-hose')
    expect(coolant.edge!.from.portId).toBe('coolant-out')
    // A receiver with no compatible relationship reports a reason instead of throwing.
    const bad = suggestConnection(world, { vesselId: 3, portId: 'mouth' }, { vesselId: 3, portId: 'mouth' })
    expect(bad.edge).toBeUndefined()
    expect(bad.reason).toBe('不能将容器连接到自身')
  })

  it('auto-connects electrolysis wires and long-neck funnel liquid drops', () => {
    const electroWorld = worldWith(['electro', 1, -60, 100], ['beaker', 2, 80, 100])
    const wire = autoConnectVessels(electroWorld, 1, 2)
    expect(wire.kind).toBe('wire')
    expect(wire.edge!.from.vesselId).toBe(1)
    expect(wire.edge!.to.vesselId).toBe(2)

    const longWorld = worldWith(['long', 1, -80, 80], ['flask', 2, 80, 80])
    const drop = autoConnectVessels(longWorld, 1, 2)
    expect(drop.kind).toBe('liquid-drop')
    expect(drop.edge!.submerged).toBe(true)
  })

  it('keeps edge ids unique per kind and endpoint pair', () => {
    const from = { vesselId: 1, portId: 'mouth' }
    const to = { vesselId: 2, portId: 'mouth' }
    const a = makeEdgeId(from, to, 'gas-tube')
    const b = makeEdgeId(from, to, 'mount')
    expect(a).not.toBe(b)
    expect(a).toContain('gas-tube')
    expect(makeEdgeId(from, to, 'gas-tube', [a])).not.toBe(a)
    expect(makeEdgeId(from, to, 'gas-tube', [a, `${a}-2`])).toBe(`${a}-3`)
  })
})

describe('NB direct manipulation helpers', () => {
  it('worldFromClientPoint maps viewport coordinates into clamped snapped bench coords', () => {
    const rect = { left: 100, top: 50, width: 800, height: 600 }
    const eff = { x: 0, y: 0, zoom: 1 }
    // Center of rect maps to (0, 0), clamped vertically to BENCH_Y_MIN
    const center = worldFromClientPoint(500, 350, rect, eff)
    expect(center.x).toBe(0)
    expect(center.y).toBe(BENCH_Y_MIN)
    // Interior point inside bounds maps cleanly and snaps to 5px grid
    const inside = worldFromClientPoint(552, 431, rect, eff)
    expect(inside.x).toBe(50)
    expect(inside.y).toBe(80)
    expect(inside.x % 5).toBe(0)
    expect(inside.y % 5).toBe(0)
    // Far right/top clamps cleanly to bench bounds
    const far = worldFromClientPoint(9999, -9999, rect, eff)
    expect(far.x).toBe(BENCH_X_MAX)
    expect(far.y).toBe(BENCH_Y_MIN)
  })

  it('computeSnapTarget snaps vessels onto supports, filter paper into funnel, and heat beneath vessels', () => {
    const w1 = worldWith(['tripod', 1, 0, 120], ['beaker', 2, 200, 120])
    const onTripod = computeSnapTarget(w1, { id: 2, key: 'beaker' }, 8, 55)
    expect(onTripod).not.toBeNull()
    expect(onTripod!.targetId).toBe(1)
    expect(onTripod!.edgeKind).toBe('mount')
    expect(onTripod!.x).toBe(0)
    expect(onTripod!.y).toBeLessThan(120)

    const w2 = worldWith(['funnel', 1, -40, 90])
    const paperSnap = computeSnapTarget(w2, { id: -1, key: 'paper' }, -35, 35)
    expect(paperSnap).not.toBeNull()
    expect(paperSnap!.targetId).toBe(1)
    expect(paperSnap!.edgeKind).toBe('mount')

    const w3 = worldWith(['beaker', 1, 60, 40])
    const lampUnder = computeSnapTarget(w3, { id: -1, key: 'lamp' }, 64, 120)
    expect(lampUnder).not.toBeNull()
    expect(lampUnder!.targetId).toBe(1)
    expect(lampUnder!.edgeKind).toBe('mount')

    const farAway = computeSnapTarget(w1, { id: 2, key: 'beaker' }, 320, 120)
    expect(farAway).toBeNull()
  })

  it('findPourTarget detects open receiving vessels and ignores sealed/empty/tool sources', () => {
    let world = worldWith(['beaker', 1, -120, 100], ['flask', 2, 60, 100], ['bottle', 3, 200, 100])
    world = run(world, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 80 })
    world = run(world, { type: 'seal-vessel', vesselId: 3, sealed: true })

    const src = vessel(world, 1)
    const empty = vessel(world, 2)
    // Pouring liquid beaker over open flask detects target
    const hit = findPourTarget(world, src, 65, 25)
    expect(hit?.target.id).toBe(2)
    // Sealed bottle cannot receive pours
    expect(findPourTarget(world, src, 200, 25)).toBeNull()
    // Empty source cannot pour
    expect(findPourTarget(world, empty, -120, 25)).toBeNull()

    // Solid powder source (mortar with NaCl:s) is also pourable
    world = run(world, { type: 'add-vessel', vessel: createVessel('mortar', 4, -220, 100) })
    world = run(world, { type: 'add-species', vesselId: 4, speciesId: 'NaCl:s', mmol: 10 })
    const solidHit = findPourTarget(world, vessel(world, 4), 60, 25)
    expect(solidHit?.target.id).toBe(2)
  })

  it('findToolTarget matches lab tools onto compatible vessels and skips cobaltGlass', () => {
    let world = worldWith(
      ['beaker', 1, 0, 100],
      ['lamp', 2, 140, 100],
      ['matchstick', 3, -100, 100],
      ['rod', 4, -180, 100],
      ['ph', 5, -240, 100],
      ['cobaltGlass', 6, -300, 100],
    )
    world = run(world, { type: 'add-species', vesselId: 1, speciesId: 'H2O', volumeMl: 50 })

    // Matchstick ignites alcohol lamp
    const ignite = findToolTarget(world, vessel(world, 3), 142, 60)
    expect(ignite?.target.id).toBe(2)
    expect(ignite?.label).toBeTruthy()

    // Glass rod stirs liquid beaker
    const stirHit = findToolTarget(world, vessel(world, 4), 4, 40)
    expect(stirHit?.target.id).toBe(1)

    // pH probe attaches to liquid beaker
    const phHit = findToolTarget(world, vessel(world, 5), 0, 50)
    expect(phHit?.target.id).toBe(1)

    // cobaltGlass is click-to-toggle, never drag-drop tool target
    expect(findToolTarget(world, vessel(world, 6), 0, 50)).toBeNull()
  })

  it('starter acid-base titration kit edges and reagents are valid in core-sim', () => {
    let world = worldWith(
      ['stand', 1, -45, 210],
      ['buretClamp', 2, -10, 5],
      ['buret', 3, 20, 20],
      ['flask', 4, 20, 210],
    )
    world = run(world, {
      type: 'connect-port',
      edge: { id: 'edge-mount-1-2', kind: 'mount', sealed: false, from: { vesselId: 1, portId: 'rod' }, to: { vesselId: 2, portId: 'arm' } },
    })
    world = run(world, {
      type: 'connect-port',
      edge: { id: 'edge-mount-2-3', kind: 'mount', sealed: false, from: { vesselId: 2, portId: 'grip' }, to: { vesselId: 3, portId: 'mouth' } },
    })
    world = run(world, { type: 'add-species', vesselId: 3, speciesId: 'H2O', volumeMl: 25 })
    world = run(world, { type: 'add-species', vesselId: 3, speciesId: 'HCl', mmol: 2.5 })
    world = run(world, { type: 'add-species', vesselId: 4, speciesId: 'H2O', volumeMl: 20 })
    world = run(world, { type: 'add-species', vesselId: 4, speciesId: 'NaOH', mmol: 2 })
    world = run(world, { type: 'add-indicator', vesselId: 4, indicator: 'phenol', mmol: 0.02 })
    world = run(world, {
      type: 'connect-port',
      edge: { id: 'edge-liquid-drop-3-4', kind: 'liquid-drop', sealed: false, from: { vesselId: 3, portId: 'tip' }, to: { vesselId: 4, portId: 'mouth' } },
    })
    expect(world.graph.edges).toHaveLength(3)
    expect(vesselLiquidVolume(vessel(world, 3))).toBeCloseTo(25, 1)
    expect(vesselLiquidVolume(vessel(world, 4))).toBeCloseTo(20, 1)
  })
})

