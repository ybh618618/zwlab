import {
  applyCommand,
  evaluateTask,
  semantic,
  type Command,
  type TaskDefinition,
  type TaskHistory,
  type WorldState,
} from '../../core-sim'
import { createVessel } from '../../core-sim'
import { actions } from './store'

export type DemoKey = 'titration' | 'gas-collection' | 'extraction' | 'esterification'

export interface DemoSummary {
  key: string
  name: string
  description: string
  taskId?: string
}

export interface DemoDefinition extends DemoSummary {
  build(): WorldState
}

/** Build a demo world by replaying real core-sim commands (so the result is a valid v2 WorldState). */
function buildWorld(name: string, commands: Command[], meta: { taskId?: string; lesson?: string; notes?: string } = {}): WorldState {
  let state: WorldState = {
    schemaVersion: 2,
    name,
    timeMs: 0,
    timeScale: 1,
    sequence: 0,
    vessels: [],
    graph: { ports: {}, edges: [] },
    selectedId: 0,
    fumeHood: false,
    exposure: { concentrationPpm: 0, toxicMmol: 0, fumeHood: false, shieldedVessels: [] },
    compliance: [],
    sensors: { running: false, channels: [], samples: {}, capacity: 2000 },
  }
  for (const command of commands) {
    try {
      state = applyCommand(state, command, { allowNoCompliance: true }).state
    } catch {
      /* tolerate optional demo steps; required steps are covered by tests */
    }
  }
  return {
    ...state,
    ...(meta.taskId ? { taskId: meta.taskId } : {}),
    ...(meta.lesson ? { lesson: meta.lesson } : {}),
    ...(meta.notes ? { notes: meta.notes } : {}),
  }
}

// Named apparatus ids are stable per demo so the layout and edges stay readable.
function addVessel(key: string, id: number, x: number, y: number): Command {
  return { type: 'add-vessel', vessel: createVessel(key, id, x, y) }
}

// ---------------- Demo 1: acid-base titration ----------------
export function buildTitrationWorld(): WorldState {
  const commands: Command[] = [
    addVessel('buret', 1, -70, 122),
    addVessel('flask', 2, 105, 122),
    addVessel('beaker', 3, -205, 122),
    { type: 'add-species', vesselId: 2, speciesId: 'NaOH', volumeMl: 25, concentrationM: 0.1 },
    { type: 'add-indicator', vesselId: 2, indicator: 'phenol', mmol: 0.05 },
    { type: 'add-species', vesselId: 3, speciesId: 'H2O', volumeMl: 80 },
    { type: 'add-species', vesselId: 1, speciesId: 'HCl', volumeMl: 50, concentrationM: 0.1 },
    {
      type: 'connect-port',
      edge: { id: 'titration-drop', kind: 'liquid-drop', from: { vesselId: 1, portId: 'tip' }, to: { vesselId: 2, portId: 'mouth' }, sealed: false },
    },
    { type: 'set-stopcock', vesselId: 1, state: 'closed' },
    { type: 'set-sensor', vesselId: 2, kind: 'ph', active: true },
    { type: 'move-vessel', vesselId: 3, x: -205, y: 122, group: false },
  ]
  return buildWorld('酸碱滴定与指示剂', commands, {
    taskId: 'acid-base-ph',
    lesson: 'acid-base-titration',
    notes: '锥形瓶中为 25 mL 0.1 mol/L NaOH 与酚酞；滴定管中为 0.1 mol/L 盐酸。打开旋塞缓慢滴加，观察 pH 曲线与颜色变化，接近 pH 7 时关闭旋塞。',
  })
}

// ---------------- Demo 2: gas preparation & collection ----------------
export function buildGasCollectionWorld(): WorldState {
  const commands: Command[] = [
    addVessel('flask', 1, -105, 124),
    addVessel('jar', 2, 115, 124),
    { type: 'add-species', vesselId: 1, speciesId: 'CaCO3', mmol: 60 },
    { type: 'add-species', vesselId: 1, speciesId: 'HCl', volumeMl: 40, concentrationM: 3 },
    {
      type: 'connect-port',
      edge: { id: 'co2-tube', kind: 'gas-tube', from: { vesselId: 1, portId: 'mouth' }, to: { vesselId: 2, portId: 'mouth' }, sealed: false },
    },
    { type: 'seal-vessel', vesselId: 2, sealed: true },
    { type: 'set-sensor', vesselId: 2, kind: 'pressure', active: true },
  ]
  return buildWorld('二氧化碳的制取与收集', commands, {
    taskId: 'gas-prep-co2',
    lesson: 'gas-preparation',
    notes: '锥形瓶中大理石（CaCO3）与稀盐酸反应生成 CO2，经导气管通入集气瓶；可用燃着的木条检验。',
  })
}

// ---------------- Demo 3: extraction & separation ----------------
export function buildExtractionWorld(): WorldState {
  const commands: Command[] = [
    addVessel('sep', 1, -45, 124),
    addVessel('beaker', 2, 140, 124),
    { type: 'add-species', vesselId: 1, speciesId: 'I2:aq', volumeMl: 30, mmol: 0.06 },
    { type: 'add-species', vesselId: 1, speciesId: 'CCl4', volumeMl: 15 },
    {
      type: 'connect-port',
      edge: { id: 'sep-drain', kind: 'liquid-drop', from: { vesselId: 1, portId: 'stem' }, to: { vesselId: 2, portId: 'mouth' }, sealed: false },
    },
  ]
  return buildWorld('碘水的萃取与分液', commands, {
    taskId: 'extraction-iodine',
    lesson: 'extraction',
    notes: '分液漏斗中为 30 mL 碘水与 15 mL 四氯化碳。振荡后碘按分配系数进入有机相；静置分层后可放出下层液体。',
  })
}

// ---------------- Demo 4: esterification ----------------
export function buildEsterificationWorld(): WorldState {
  const commands: Command[] = [
    addVessel('round', 1, -65, 124),
    addVessel('beaker', 2, 145, 124),
    { type: 'add-species', vesselId: 1, speciesId: 'CH3COOH', volumeMl: 15, concentrationM: 8 },
    { type: 'add-species', vesselId: 1, speciesId: 'C2H5OH', volumeMl: 15, concentrationM: 10 },
    { type: 'add-species', vesselId: 1, speciesId: 'H2SO4:conc', volumeMl: 3, concentrationM: 9 },
    { type: 'add-species', vesselId: 1, speciesId: 'boilingChips', mmol: 1 },
    { type: 'add-species', vesselId: 2, speciesId: 'H2O', volumeMl: 100 },
    { type: 'toggle-heat', vesselId: 1, active: true, powerW: 450, targetC: 95 },
  ]
  return buildWorld('乙酸乙酯的制备', commands, {
    taskId: 'esterification-ethyl-acetate',
    lesson: 'esterification',
    notes: '圆底烧瓶中为乙酸、乙醇与浓硫酸（催化剂），加入沸石后加热至约 95 °C。生成的乙酸乙酯进入有机相（约 3 mmol 即可观察到酯层）。',
  })
}

export const V2_DEMOS: DemoDefinition[] = [
  {
    key: 'titration',
    name: '酸碱滴定与指示剂',
    description: 'NaOH 与酚酞 + 盐酸滴定，pH 传感器实时采样，接近 pH 7 时停止滴加。',
    taskId: 'acid-base-ph',
    build: buildTitrationWorld,
  },
  {
    key: 'gas-collection',
    name: '二氧化碳的制取与收集',
    description: '大理石与稀盐酸反应，CO2 经导管进入集气瓶，练习气体制取与收集。',
    taskId: 'gas-prep-co2',
    build: buildGasCollectionWorld,
  },
  {
    key: 'extraction',
    name: '碘水的萃取与分液',
    description: '碘水与四氯化碳在分液漏斗中振荡萃取，观察分层与有机相颜色。',
    taskId: 'extraction-iodine',
    build: buildExtractionWorld,
  },
  {
    key: 'esterification',
    name: '乙酸乙酯的制备',
    description: '乙酸与乙醇在浓硫酸催化下加热酯化，生成乙酸乙酯。',
    taskId: 'esterification-ethyl-acetate',
    build: buildEsterificationWorld,
  },
]

export const EXAMPLE_KEYS: string[] = V2_DEMOS.map((demo) => demo.key)

export function listDemos(): DemoSummary[] {
  return V2_DEMOS.map(({ key, name, description, taskId }) => ({ key, name, description, ...(taskId ? { taskId } : {}) }))
}

export function createDemoWorld(key: string): WorldState | null {
  const demo = V2_DEMOS.find((item) => item.key === key)
  if (!demo) return null
  try {
    return demo.build()
  } catch {
    return null
  }
}

/** Alias kept for callers that prefer a build-oriented name. */
export const buildDemoWorld = createDemoWorld

/** Load a demo world into the v2 store (undo history is reset). */
export function loadDemo(key: string): boolean {
  const world = createDemoWorld(key)
  if (!world) {
    actions.toast(`未知演示：${key}`, 'danger')
    return false
  }
  actions.load(world)
  actions.toast(`已载入演示：${world.name}`, 'success')
  return true
}

export const loadExample = loadDemo

// ---------------- Demo-aligned task definitions (ids match the v2 task library) ----------------

export interface V2TaskEntry {
  id: string
  name: string
  goal: string
  hint: string
  task: TaskDefinition
}

export const V2_TASKS: V2TaskEntry[] = [
  {
    id: 'acid-base-ph',
    name: '酸碱滴定与指示剂',
    goal: '加入酚酞后，用盐酸滴定 NaOH 溶液至 pH 约 7（6.5–7.5）。',
    hint: '载入“酸碱滴定”演示，打开滴定管旋塞缓慢滴加，观察 pH 曲线到 7 附近立即关闭旋塞。',
    task: {
      id: 'acid-base-ph',
      name: '酸碱滴定与指示剂',
      semantic: semantic.all(
        semantic.indicatorPresent('phenol', { vesselKey: 'flask' }),
        semantic.phInRange(6.5, 7.5, { vesselKey: 'flask' }),
      ),
    },
  },
  {
    id: 'gas-prep-co2',
    name: '二氧化碳的制取与收集',
    goal: '用大理石与稀盐酸制取 CO2，并收集到集气瓶中。',
    hint: '载入“气体制取”演示，连接导管并盖紧集气瓶，等待反应产生的 CO2 进入集气瓶。',
    task: {
      id: 'gas-prep-co2',
      name: '二氧化碳的制取与收集',
      semantic: semantic.any(
        semantic.hasSpecies('CO2', { phase: 'g', vesselKey: 'jar', minMmol: 0.2 }),
        semantic.gasDelivery('CO2', { to: 'jar' }),
      ),
    },
  },
  {
    id: 'extraction-iodine',
    name: '碘水的萃取与分液',
    goal: '将碘水中的碘萃取到四氯化碳有机相中并观察到分层。',
    hint: '载入“萃取分液”演示，选中分液漏斗后点击“振荡萃取”，碘会进入有机相。',
    task: {
      id: 'extraction-iodine',
      name: '碘水的萃取与分液',
      semantic: semantic.all(
        semantic.hasSpecies('I2:CCl4', { phase: 'org', vesselKey: 'sep', minMmol: 0.005 }),
        semantic.phaseObserved('org', ['I2:CCl4']),
      ),
    },
  },
  {
    id: 'esterification-ethyl-acetate',
    name: '乙酸乙酯的制备',
    goal: '在浓硫酸催化下加热乙酸与乙醇，生成乙酸乙酯。',
    hint: '载入“酯化反应”演示（已加入催化剂与沸石并开始加热），保持加热等待产物生成。',
    task: {
      id: 'esterification-ethyl-acetate',
      name: '乙酸乙酯的制备',
      semantic: semantic.hasSpecies('CH3COOC2H5', { minMmol: 0.5 }),
    },
  },
]

export function evaluateV2Task(id: string, world: WorldState, history?: TaskHistory): boolean {
  const entry = V2_TASKS.find((task) => task.id === id)
  if (!entry) return false
  return evaluateTask(entry.task, world, history)
}
