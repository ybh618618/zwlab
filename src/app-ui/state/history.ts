import { produce } from 'immer'
import type { Cue } from '../../model/audio/mixer'
import { clearSoundScene, playSound } from '../../model/audio'
import { findTextbook } from '../../model/textbook'
import { advanceSteps } from '../../model/taskRules'
import { acceptsGas, gases } from '../../model/engine'
import {
  canVentGas,
  incidentGasNames,
  poisoningDelay,
  remainingToxic,
  totemDuration,
  toxicGases,
  type Explosion,
  type GasExposure,
  type Incident,
  type Totem,
} from '../../model/incidents'
import { batchState } from './batch'
import { benchSound } from './audioBus'
import { cloneLab, gasFlowReady, byId } from './queries'
import { initialView, get, set, record, toast } from './runtime'
import type { Lab } from './schema'
import type { UI } from './types'

let incidentSeq = 0
let incidentTimer: ReturnType<typeof setTimeout> | undefined
let exposureTimer: ReturnType<typeof setTimeout> | undefined

export function reducedMotion(motion: UI['motion']) {
  return motion === 'reduced' || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

function incidentUpdate(incident: Incident, totem: Totem): Partial<UI> {
  return {
    incident,
    totem: incident.protected ? 'spent' : totem,
    interaction: get().interaction + 1,
    selection: [],
    source: 0,
    dialog: null,
    drawer: '',
    notice: '',
    pourMotion: null,
  }
}

function settleExposure() {
  const { exposure, incident, lab, past, motion, totem, explosionDuration } = get()
  if (!exposure || incident || Date.now() < exposure.deadline) return
  const poisoning: Incident = {
    id: ++incidentSeq,
    explosions: [],
    gases: exposure.gases,
    reduced: reducedMotion(motion),
    duration: explosionDuration,
    phase: 'playing',
    protected: totem === 'equipped',
  }
  const next = produce(lab, (draft) => {
    record(
      draft,
      `模拟事故：毒气泄漏已满 2 分钟（${incidentGasNames(poisoning.gases)}）。${poisoning.protected ? '不死图腾已消耗。' : '实验者中毒死亡。'}`,
      'incident',
    )
  })
  set({
    lab: next,
    past: [...past.slice(-59), lab],
    future: [],
    exposure: null,
    ...incidentUpdate(poisoning, totem),
  })
  scheduleIncident(poisoning)
}

export function scheduleExposure(exposure: GasExposure) {
  clearTimeout(exposureTimer)
  exposureTimer = setTimeout(settleExposure, Math.max(0, exposure.deadline - Date.now()))
}

export function cancelExposure() {
  clearTimeout(exposureTimer)
  exposureTimer = undefined
  if (get().exposure) set({ exposure: null })
}

export function getExposureRemainingMs() {
  const exposure = get().exposure
  return exposure ? Math.max(0, exposure.deadline - Date.now()) : 0
}

export function equipTotem() {
  if (!get().incident && get().totem === 'available') set({ totem: 'equipped' })
}
export function returnToBench() {
  if (get().incident?.phase === 'dead') {
    set({ incident: null })
    settleExposure()
  }
}

function finishIncident(incident: Incident) {
  if (get().incident?.id !== incident.id) return
  const effects = { ...get().effects },
    fx = { ...get().fx }
  for (const { vessel } of incident.explosions) {
    delete effects[vessel.id]
    delete fx[vessel.id]
  }
  set({ effects, fx, incident: { ...incident, phase: incident.protected ? 'protected' : 'dead' } })
  if (incident.protected) {
    playSound({ kind: 'finish' })
    incidentTimer = setTimeout(
      () => {
        if (get().incident?.id === incident.id) {
          set({ incident: null })
          settleExposure()
        }
      },
      incident.reduced ? 850 : totemDuration,
    )
  }
}

export function scheduleIncident(incident: Incident) {
  clearTimeout(incidentTimer)
  if (!incident.explosions.length) {
    finishIncident(incident)
  } else {
    const delay = Math.max(...incident.explosions.map((e) => e.delay))
    incidentTimer = setTimeout(() => finishIncident(incident), incident.reduced ? 550 : delay + incident.duration)
  }
}

/**
 * Restart the playing window once the fullscreen-shard renderer is actually mounted.
 * Creating its WebGL context can block the main thread for 1-3 s on software GL; without this
 * the finish timer would fire immediately after the block, hiding burst/condensate effects too soon.
 */
export function restartIncidentTimer() {
  const incident = get().incident
  if (!incident || incident.phase !== 'playing' || !incident.explosions.length) return
  clearTimeout(incidentTimer)
  const delay = Math.max(...incident.explosions.map((e) => e.delay))
  incidentTimer = setTimeout(() => finishIncident(incident), incident.reduced ? 550 : delay + incident.duration)
}

export function discard(l: Lab, removed: Set<number>) {
  l.items = l.items.filter((t) => !removed.has(t.id))
  if (l.curve && (removed.has(l.curve.to) || removed.has(l.curve.from))) delete l.curve
  for (const t of l.items) {
    if (t.holder && removed.has(t.holder)) {
      delete t.holder
      delete t.slot
    }
    if (t.to && removed.has(t.to)) delete t.outletStopper
    if ((t.to && removed.has(t.to)) || (t.linkedBy && removed.has(t.linkedBy))) {
      delete t.to
      delete t.linkedBy
    }
    for (const e of t.hoseEnds || [])
      if (e.target && removed.has(e.target)) {
        delete e.target
        delete e.stopper
      }
    if (t.dropperTarget && removed.has(t.dropperTarget)) delete t.dropperTarget
    if (t.scoopSource && removed.has(t.scoopSource)) delete t.scoopSource
    if (t.heatSource && removed.has(t.heatSource)) {
      delete t.heatSource
      delete t.heatReached
    }
    if (t.stopcockTarget && removed.has(t.stopcockTarget)) delete t.stopcockTarget
  }
  if (removed.has(l.selected)) l.selected = 0
}

function gasExposed(l: Pick<Lab, 'items'>, v: Lab['items'][number]) {
  if ((l as { fumeHood?: boolean }).fumeHood) return false
  if (!canVentGas(v)) return false
  if (v.key === 'gasBag') return !gasFlowReady(l, v)
  const dest = v.to ? l.items.find((item) => item.id === v.to) : undefined
  return !(dest?.cap && acceptsGas(dest))
}

export function noteGasLeak(v: Lab['items'][number], tracked?: ReadonlySet<string>) {
  for (const gas of remainingToxic(v, tracked)) batchState.incidents?.gases.add(gas)
}

export function commit(fn: (l: Lab) => Lab | void, remember = true) {
  const { lab, past, incident, motion, totem, explosionDuration, exposure } = get()
  if (incident) return false
  const previousBatch = batchState.audio,
    previousIncidents = batchState.incidents
  const batch: Cue[] = [],
    incidents: { explosions: Map<number, Explosion>; gases: Set<string> } = {
      explosions: new Map<number, Explosion>(),
      gases: new Set<string>(),
    }
  batchState.audio = batch
  batchState.incidents = incidents
  let outcome: Incident | undefined
  let nextExposure: GasExposure | undefined
  let rescued = false
  try {
    const next = produce(lab, (draft) => {
      const replacement = fn(draft)
      if (replacement) return replacement
      const explosions = [...incidents.explosions.values()]
      if (explosions.length) {
        outcome = {
          id: ++incidentSeq,
          explosions,
          gases: [],
          reduced: reducedMotion(motion),
          duration: explosionDuration,
          phase: 'playing',
          protected: totem === 'equipped',
        }
        const shattered = new Set(explosions.filter((e) => e.shatters).map((e) => e.vessel.id))
        if (shattered.size) {
          for (const { vessel } of explosions)
            if (shattered.has(vessel.id))
              for (const gas of toxicGases(gases(vessel))) incidents.gases.add(gas)
          discard(draft, shattered)
        }
        record(
          draft,
          `模拟事故：爆炸（${explosions.map((e) => e.vessel.name).join('、')}）。${outcome.protected ? '不死图腾已消耗。' : '实验者死亡。'}`,
          'incident',
        )
      }
      // Changing containment can release gas even when no new reaction runs.
      for (const v of draft.items) {
        if (!gases(v).length) continue
        const old = byId(lab, v.id)
        if (!old || (gasExposed(draft, v) && !gasExposed(lab, old))) noteGasLeak(v)
      }
      const newlyLeaked = [...incidents.gases].filter((gas) => !exposure?.gases.includes(gas))
      if (newlyLeaked.length) {
        nextExposure = {
          deadline: exposure?.deadline ?? Date.now() + poisoningDelay,
          gases: [...(exposure?.gases ?? []), ...newlyLeaked],
        }
        record(
          draft,
          `模拟毒气泄漏：${incidentGasNames(newlyLeaked)}。${exposure ? '沿用首次泄漏的倒计时。' : '2 分钟后结算中毒。'}`,
          'warning',
        )
      }
      // State-machine driven exposure: sealing, venting, washing or removing the source rescues the user.
      if (exposure && !newlyLeaked.length) {
        const stillLeaking = draft.items.some(
          (v) =>
            gasExposed(draft, v) &&
            toxicGases(gases(v)).some((gas) => exposure.gases.includes(gas)),
        )
        if (!stillLeaking) {
          rescued = true
          record(draft, `毒气泄漏已解除（${incidentGasNames(exposure.gases)}），取消中毒倒计时。`, 'info')
        }
      }
      const progress = draft.textbook
      const preset = progress && findTextbook(progress.id)
      if (progress && preset && !outcome) {
        advanceSteps(preset.steps, progress.step, draft, (i) => {
          record(draft, `已完成：${preset.steps[i].title}`, 'info')
          progress.step = i + 1
          if (progress.step === preset.steps.length) record(draft, preset.result, 'info')
        })
      }
    })
    if (next !== lab) {
      if (rescued) {
        clearTimeout(exposureTimer)
        exposureTimer = undefined
      }
      set({
        lab: next,
        ...(remember || outcome ? { past: [...past.slice(-59), lab], future: [] } : {}),
        ...(outcome && incidentUpdate(outcome, totem)),
        ...((nextExposure || rescued) && { exposure: nextExposure ?? null }),
      })
      const progress = next.textbook
      if (
        !outcome &&
        progress &&
        lab.textbook?.id === progress.id &&
        lab.textbook.step < progress.step &&
        progress.step === findTextbook(progress.id)?.steps.length
      )
        benchSound({ kind: 'finish', delay: Math.max(0.19, ...batch.map((cue: any) => (cue.delay ?? 0) + 0.27)) })
      for (const cue of batch) {
        if (previousBatch) previousBatch.push(cue)
        else playSound(cue)
      }
      if (nextExposure) scheduleExposure(nextExposure)
      if (outcome) scheduleIncident(outcome)
    }
    return true
  } catch (e) {
    toast(e instanceof Error ? e.message : '操作失败')
    return false
  } finally {
    batchState.audio = previousBatch
    batchState.incidents = previousIncidents
  }
}

export function replace(lab: Lab) {
  if (get().incident) return
  clearSoundScene()
  commit(() => lab)
  clearTimeout(exposureTimer)
  exposureTimer = undefined
  set({
    exposure: null,
    interaction: get().interaction + 1,
    selection: [],
    view: initialView,
    totem: 'available',
    dialog: null,
    source: 0,
    tool: 'select',
    drawer: '',
    notice: '',
    fx: {},
    effects: {},
    pourMotion: null,
    initialSnapshot: cloneLab(lab),
    keyframes: [],
    paused: false,
    timeScale: 1,
    simTimeMs: 0,
  })
}

export function resetExperiment() {
  const snapshot = get().initialSnapshot
  if (!snapshot) return false
  replace(cloneLab(snapshot))
  toast('已恢复到初始快照')
  return true
}

export function undo(back = true) {
  const { past, future, lab, incident } = get()
  if (incident) return
  const val = back ? past.at(-1) : future.at(-1)
  if (val) {
    clearSoundScene()
    set({
      lab: val,
      selection: [],
      interaction: get().interaction + 1,
      past: back ? past.slice(0, -1) : [...past, lab],
      future: back ? [...future, lab] : future.slice(0, -1),
      dialog: null,
      source: 0,
      fx: {},
      effects: {},
      pourMotion: null,
      notice: '',
      drawer: '',
    })
    benchSound(back ? 'undo' : 'redo')
  }
}
