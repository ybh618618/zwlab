import {
  applyCommand,
  createVessel,
  createWorld,
  evaluateTaskDetailed,
  getSpecies,
  semantic,
  type Command,
  type Rule,
  type SimEvent,
  type TaskHistory,
  type WorldState,
} from '../../core-sim'

/** A v2 course task: core-sim semantic rules plus a prepared demo world. */
export interface V2Task {
  id: string
  title: string
  subtitle: string
  goal: string
  lesson: string
  difficulty: '基础' | '进阶' | '综合'
  /** Matching runtime demo key in state/examples.ts (when available). */
  demoKey?: string
  rules: Rule[]
  hints: string[]
  safety?: string[]
  prepare(): WorldState
}

export interface V2TaskRuleResult { rule: Rule; passed: boolean; description: string }

export interface V2TaskEvaluation {
  id: string
  title: string
  passed: boolean
  results: V2TaskRuleResult[]
  passedCount: number
  total: number
  percent: number
  pending: V2TaskRuleResult[]
  pendingHints: string[]
}

/** Minimal log/event history a UI can pass in (shape matches store state). */
export interface V2HistoryInput {
  logs?: ReadonlyArray<{ text: string }>
  events?: readonly SimEvent[]
  states?: readonly WorldState[]
}

export function buildTaskHistory(input: V2HistoryInput): TaskHistory {
  return {
    logs: input.logs ?? [],
    events: input.events ?? [],
    states: input.states ?? [],
  }
}

const PHASE_LABEL: Record<string, string> = { aq: '水相', org: '有机相', s: '固相', g: '气相', l: '液相', any: '任意相' }

function speciesLabel(species: string | string[] | undefined): string {
  if (!species) return '产物'
  const list = Array.isArray(species) ? species : [species]
  return list
    .map((id) => {
      const spec = getSpecies(id)
      return spec?.name ? `${spec.name}（${spec.formula}）` : id
    })
    .join(' 或 ')
}

function selectorLabel(selector: unknown): string {
  if (!selector) return '任意容器'
  if (typeof selector === 'string') return selector
  if (Array.isArray(selector)) return selector.join(' / ')
  const record = selector as { key?: string | string[] }
  if (Array.isArray(record.key)) return record.key.join(' / ')
  return record.key ?? '任意容器'
}

/** Human readable Chinese description of a core-sim semantic rule (used for progress and hints). */
export function describeRule(rule: Rule): string {
  switch (rule.type) {
    case 'hasSpecies': {
      const phase = rule.phase ? PHASE_LABEL[rule.phase] ?? rule.phase : '任意相'
      const vessel = rule.vesselKey ? `容器（${rule.vesselKey}）` : '任一容器'
      const amount = rule.minMmol !== undefined ? `不少于 ${rule.minMmol} mmol 的` : ''
      return `${vessel}${phase}中应含有${amount}${speciesLabel(rule.species)}`
    }
    case 'phaseObserved':
      return `观察到${PHASE_LABEL[rule.phase] ?? rule.phase}${rule.species ? `中的${speciesLabel(rule.species)}` : '物质'}`
    case 'gasDelivery':
      return `生成并导出${speciesLabel(rule.species)}${rule.to ? `至 ${selectorLabel(rule.to)}` : ''}`
    case 'temperatureAtLeast':
      return `${rule.vesselKey ? `容器（${rule.vesselKey}）` : '体系'}温度达到 ${rule.celsius} °C 以上`
    case 'bound':
      return `将${rule.vesselKey ? `容器（${rule.vesselKey}）` : '仪器'}固定安装在${rule.supportKey ?? '铁架台'}上`
    case 'phInRange':
      return `${rule.vesselKey ? `容器（${rule.vesselKey}）` : '溶液'} pH 处于 ${rule.min}–${rule.max} 之间`
    case 'indicatorPresent':
      return `${rule.vesselKey ? `容器（${rule.vesselKey}）` : '溶液'}中加入指示剂 ${rule.indicator}`
    case 'logContains':
      return `实验日志中出现“${rule.text}”`
    case 'all':
      return rule.rules.map(describeRule).join('，且')
    case 'any':
      return `（${rule.rules.map(describeRule).join(' 或 ')}）`
    case 'not':
      return `未满足：${describeRule(rule.rule)}`
    default:
      return '未知验收条件'
  }
}

// ---------------- world builders ----------------

function apply(state: WorldState, command: Command): WorldState {
  return applyCommand(state, command).state
}

function place(state: WorldState, key: string, id: number, x = 0, y = 0): WorldState {
  return apply(state, { type: 'add-vessel', vessel: createVessel(key, id, x, y) })
}

function add(state: WorldState, vesselId: number, speciesId: string, opts: { mmol?: number; volumeMl?: number; concentrationM?: number } = {}): WorldState {
  return apply(state, { type: 'add-species', vesselId, speciesId, ...opts })
}

function mount(state: WorldState, id: string, from: [number, string], to: [number, string]): WorldState {
  return apply(state, { type: 'connect-port', edge: { id, kind: 'mount', from: { vesselId: from[0], portId: from[1] }, to: { vesselId: to[0], portId: to[1] }, sealed: false } })
}

// ---------------- tasks ----------------

const acidBasePh: V2Task = {
  id: 'acid-base-ph',
  title: '酸碱中和与 pH 控制',
  subtitle: '用已知浓度的氢氧化钠中和盐酸，使溶液 pH 落在 6.8–7.2',
  goal: '向盛有 20 mL 0.1 mol/L 盐酸（已滴加酚酞）的烧杯中加入 20 mL 0.1 mol/L 氢氧化钠溶液，恰好中和使 pH 接近 7，并生成氯化钠。',
  lesson: '酸碱中和滴定',
  difficulty: '基础',
  demoKey: 'titration',
  rules: [
    semantic.phInRange(6.8, 7.2),
    semantic.hasSpecies('NaCl', { phase: 'aq', minMmol: 0.5 }),
  ],
  hints: [
    '盐酸与氢氧化钠按 1:1 的物质的量之比反应：HCl + NaOH → NaCl + H₂O。',
    '20 mL 0.1 mol/L 盐酸含 2 mmol HCl，需要 20 mL 0.1 mol/L NaOH 恰好中和。',
    '在左侧试剂面板搜索“氢氧化钠”，向烧杯中加入 20 mL、浓度 0.1 mol/L；随后等待反应平衡并查看 pH 传感器示数。',
  ],
  safety: ['酸碱中和会放热，缓慢加入并避免飞溅。'],
  prepare() {
    let s = createWorld(this.title)
    s = place(s, 'beaker', 1, 0, 0)
    s = add(s, 1, 'HCl', { volumeMl: 20, concentrationM: 0.1 })
    s = apply(s, { type: 'add-indicator', vesselId: 1, indicator: 'phenolphthalein' })
    return { ...s, taskId: this.id, lesson: this.lesson }
  },
}

const gasPrepCo2: V2Task = {
  id: 'gas-prep-co2',
  title: '二氧化碳的制取与检验',
  subtitle: '碳酸钙与稀盐酸反应，制取并收集二氧化碳',
  goal: '向盛有碳酸钙的锥形瓶中加入足量稀盐酸，观察气泡产生并收集到二氧化碳气体。',
  lesson: '气体制取',
  difficulty: '基础',
  demoKey: 'gas-collection',
  rules: [
    semantic.hasSpecies('CO2', { phase: 'g', minMmol: 0.05 }),
    semantic.hasSpecies('CaCl2', { phase: 'aq', minMmol: 0.05 }),
  ],
  hints: [
    '反应原理：CaCO₃ + 2HCl → CaCl₂ + CO₂↑ + H₂O。',
    '碳酸钙难溶于水，需要加入足量稀盐酸（建议 20 mL、1 mol/L）才能充分反应。',
    '加入盐酸后等待几分钟模拟时间或使用快进；若要“收集”，可用导管把锥形瓶与集气瓶连接，并盖紧瓶塞。',
  ],
  safety: ['制取 CO₂ 时通气要平缓；酸性废液倒入废液缸。'],
  prepare() {
    let s = createWorld(this.title)
    s = place(s, 'flask', 1, 0, 0)
    s = add(s, 1, 'CaCO3', { mmol: 2 })
    s = place(s, 'jar', 2, 220, 0)
    return { ...s, taskId: this.id, lesson: this.lesson }
  },
}

const filtrationSalt: V2Task = {
  id: 'filtration-salt',
  title: '粗盐提纯 · 过滤分离',
  subtitle: '过滤 NaCl 与 SiO₂ 的混合液，把不溶物截留在滤纸上',
  goal: '完成过滤准备（折叠润湿滤纸、漏斗贴壁、玻璃棒引流），将烧杯中的混合液过滤到另一烧杯，使 SiO₂ 留在滤纸上而 NaCl 进入滤液。',
  lesson: '过滤',
  difficulty: '基础',
  rules: [
    semantic.hasSpecies('NaCl', { phase: 'aq', minMmol: 1 }),
    semantic.hasSpecies('SiO2', { phase: 's', vesselKey: 'paper', minMmol: 0.5 }),
    semantic.not(semantic.hasSpecies('SiO2', { phase: 's', vesselKey: 'beaker', minMmol: 0.5 })),
  ],
  hints: [
    '过滤装置已连接：滤纸放在漏斗上，漏斗下端紧贴接收烧杯内壁，另有玻璃棒引流。',
    '先选中漏斗，执行“过滤准备”（prepare-filter），使滤纸折叠润湿并完成引流设置。',
    '再选中盛有混合液的烧杯，执行“过滤”并选择接收烧杯；一贴二低三靠，滤液应澄清。',
  ],
  safety: ['过滤时玻璃棒引流，防止液体溅出。'],
  prepare() {
    let s = createWorld(this.title)
    s = place(s, 'beaker', 1, -180, 0)
    s = place(s, 'beaker', 2, 180, 0)
    s = place(s, 'funnel', 3, 40, 0)
    s = place(s, 'paper', 4, 40, 0)
    s = place(s, 'rod', 5, 120, 60)
    s = add(s, 1, 'H2O', { volumeMl: 50 })
    s = add(s, 1, 'NaCl', { mmol: 5 })
    s = add(s, 1, 'SiO2', { mmol: 2 })
    s = mount(s, 'mount-paper-funnel', [4, 'center'], [3, 'mouth'])
    s = mount(s, 'mount-funnel-beaker', [3, 'stem'], [2, 'mouth'])
    return { ...s, taskId: this.id, lesson: this.lesson }
  },
}

const extractionIodine: V2Task = {
  id: 'extraction-iodine',
  title: '碘水的萃取与分液',
  subtitle: '用四氯化碳萃取碘水中的碘，观察有机相颜色变化',
  goal: '在分液漏斗中混合碘水与四氯化碳并振荡萃取，使碘转移到有机相中（可进一步静置分液）。',
  lesson: '萃取分液',
  difficulty: '进阶',
  demoKey: 'extraction',
  rules: [
    semantic.hasSpecies('I2:aq', { phase: 'aq', minMmol: 0.001 }),
    semantic.any(
      semantic.hasSpecies('I2:CCl4', { phase: 'org', minMmol: 0.01 }),
      semantic.hasSpecies('I2', { phase: 'org', minMmol: 0.01 }),
    ),
  ],
  hints: [
    '碘在水和四氯化碳中的溶解度差别很大（分配系数 KD≈85），振荡后大部分碘进入有机相。',
    '分液漏斗中已加入碘水与四氯化碳；选中分液漏斗，执行“振荡萃取/摇匀分液”。',
    '静置分层后下层为有机相（紫红色），打开旋塞可放出下层液体。',
  ],
  safety: ['四氯化碳有毒且易挥发，操作应在通风橱中进行，避免吸入蒸气。'],
  prepare() {
    let s = createWorld(this.title)
    s = place(s, 'sep', 1, 0, 0)
    s = add(s, 1, 'I2:aq', { volumeMl: 20, concentrationM: 0.01 })
    s = add(s, 1, 'CCl4', { volumeMl: 10, mmol: 100 })
    return { ...s, taskId: this.id, lesson: this.lesson }
  },
}

const esterification: V2Task = {
  id: 'esterification-ethyl-acetate',
  title: '酯化反应 · 乙酸乙酯的制备',
  subtitle: '乙酸与乙醇在浓硫酸催化并加热下生成乙酸乙酯',
  goal: '加热乙醇、乙酸与浓硫酸的混合液至 75 °C 以上，使生成的乙酸乙酯进入有机相。',
  lesson: '酯化反应',
  difficulty: '进阶',
  demoKey: 'esterification',
  rules: [
    semantic.temperatureAtLeast(75),
    semantic.hasSpecies('CH3COOC2H5', { phase: 'org', minMmol: 0.1 }),
  ],
  hints: [
    '反应原理：CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O，浓硫酸作催化剂和吸水剂，需加热。',
    '使用加热操作（或放置热源）把烧瓶加热到 80 °C 以上，并保持一段时间。',
    '反应可逆，注意冷凝回流；产物乙酸乙酯有果香气味，难溶于水，浮在上层。',
  ],
  safety: ['浓硫酸具有强腐蚀性，稀释时酸入水；加热时加入沸石防止暴沸。'],
  prepare() {
    let s = createWorld(this.title)
    s = place(s, 'round', 1, 0, 0)
    s = add(s, 1, 'C2H5OH', { volumeMl: 10, mmol: 100 })
    s = add(s, 1, 'CH3COOH', { volumeMl: 10, mmol: 100 })
    s = add(s, 1, 'H2SO4:conc', { volumeMl: 2, mmol: 2 })
    return { ...s, taskId: this.id, lesson: this.lesson }
  },
}

const silverMirror: V2Task = {
  id: 'silver-mirror',
  title: '银镜反应 · 乙醛的还原性',
  subtitle: '乙醛与银氨溶液在水浴加热下析出银镜',
  goal: '向银氨溶液中加入乙醛，加热至 50 °C 以上，观察到银白色固体（银镜）生成。',
  lesson: '银镜反应',
  difficulty: '综合',
  rules: [
    semantic.temperatureAtLeast(50),
    semantic.hasSpecies('Ag', { phase: 's', minMmol: 1e-9 }),
  ],
  hints: [
    '反应原理：CH₃CHO + 2Ag(NH₃)₂OH → CH₃COONH₄ + 2Ag↓ + 3NH₃↑ + H₂O。',
    '试管中已盛有银氨溶液；向其中加入少量乙醛（约 1 mmol），再用温水浴加热至 50 °C 以上。',
    '试管内壁应洁净；温热的银氨溶液随用随配，实验后废液加稀盐酸处理。',
  ],
  safety: ['银氨溶液久置会生成爆炸性氮化银，必须现配现用，实验后立即清洗试管。'],
  prepare() {
    let s = createWorld(this.title)
    s = place(s, 'tube', 1, 0, 0)
    s = add(s, 1, 'Ag(NH3)2OH', { volumeMl: 10, concentrationM: 0.1 })
    s = add(s, 1, 'H2O', { volumeMl: 10 })
    return { ...s, taskId: this.id, lesson: this.lesson }
  },
}

/** The v2 task library (ids are shared with runtime examples / browser tests). */
export const V2_TASKS: V2Task[] = [
  acidBasePh,
  gasPrepCo2,
  filtrationSalt,
  extractionIodine,
  esterification,
  silverMirror,
]

export const V2_TASK_IDS: string[] = V2_TASKS.map((task) => task.id)

export function listV2Tasks(): V2Task[] {
  return V2_TASKS
}

export function findV2Task(id: string | undefined | null): V2Task | undefined {
  if (!id) return undefined
  return V2_TASKS.find((task) => task.id === id)
}

export function activeV2Task(world: Pick<WorldState, 'taskId'>): V2Task | undefined {
  return findV2Task(world.taskId)
}

/** Prepare a task's starting world (does not load it into the store). */
export function prepareV2Task(taskOrId: V2Task | string): WorldState | null {
  const task = typeof taskOrId === 'string' ? findV2Task(taskOrId) : taskOrId
  return task ? task.prepare() : null
}

/** Live evaluation of a task against the current world plus optional logs/events/states. */
export function evaluateV2Task(
  taskOrId: V2Task | string,
  world: WorldState,
  historyInput?: V2HistoryInput,
): V2TaskEvaluation | null {
  const task = typeof taskOrId === 'string' ? findV2Task(taskOrId) : taskOrId
  if (!task) return null
  const history = buildTaskHistory(historyInput ?? {})
  const detailed = evaluateTaskDetailed({ rules: task.rules }, world, history)
  const results: V2TaskRuleResult[] = detailed.results.map((item) => ({
    rule: item.rule as Rule,
    passed: item.passed,
    description: item.rule ? describeRule(item.rule as Rule) : '未知条件',
  }))
  const total = results.length
  const passedCount = results.filter((item) => item.passed).length
  const pending = results.filter((item) => !item.passed)
  return {
    id: task.id,
    title: task.title,
    passed: detailed.passed,
    results,
    passedCount,
    total,
    percent: total ? Math.round((passedCount / total) * 100) : 0,
    pending,
    pendingHints: [...pending.map((item) => item.description), ...task.hints],
  }
}

/** Convenience for UI: evaluate the task referenced by world.taskId (if any). */
export function evaluateActiveTask(world: WorldState, historyInput?: V2HistoryInput): V2TaskEvaluation | null {
  const task = activeV2Task(world)
  return task ? evaluateV2Task(task, world, historyInput) : null
}
