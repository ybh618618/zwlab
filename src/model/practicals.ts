import { clear, insert, make, type Vessel } from './engine'
import { blank, replace, record, type Lab } from './store'
import { checks, checkPassed, type Acceptance } from './taskRules'
export interface Practical extends Acceptance<Lab> {
  name: string
  note: string
  goal: string
  setup: () => Vessel[]
  test: (lab: Lab) => boolean
}
function vessel(key: string, n: number, x: number, s = '', amount = 0, c = 0.1) {
  const v = make(key, n, x, 140)
  clear(v)
  if (s) insert(v, s, amount, c)
  return v
}
const { all, has, lacks, noSolids, field, volume, amount, ph, titration, log } = checks
const practicalDefinitions: Omit<Practical, 'test'>[] = [
  {
    name: '酸碱滴定与 pH 曲线',
    note: '用滴定管逐步加入碱液，找到强酸强碱反应的等量点。',
    goal: '打开滴定面板，量取碱液至 pH 约为 7，记录滴定曲线。',
    setup: () => {
      const flask = vessel('flask', 1, 118, 'HCl', 20)
      flask.indicator = 'phenol'
      return [flask, vessel('rubberBuret', 2, -95, 'NaOH', 40), vessel('stand', 3, -220)]
    },
    check: titration(7, 0.2),
  },
  {
    name: '粗盐提纯 · 过滤与蒸发',
    note: '分离食盐水与不溶物，蒸发滤液得到晶体。',
    goal: '将烧杯内的混合物过滤到蒸发皿，再打开蒸发皿的「蒸发」操作，蒸干溶剂。',
    setup: () => {
      const v = vessel('beaker', 1, -220, 'NaCl', 80, 2)
      insert(v, 'SiO2', 4)
      return [v, vessel('evap', 2, 230), vessel('funnel', 3, 0)]
    },
    check: all(has(1, 'SiO2'), has(2, 'NaCl:s'), lacks(2, 'SiO2')),
  },
  {
    name: '二氧化碳的制取和检验',
    note: '用导气管连接发生装置和石灰水，观察沉淀。',
    goal: '用「连接」在锥形瓶上装导管，点烧杯确定方向，再上拉滑块接管并继续实验。',
    setup: () => [vessel('flask', 1, -165, 'CaCO3', 2), vessel('beaker', 2, 160, 'Ca(OH)2', 125, 0.02)],
    check: all(field(1, 'to', 2), has(2, 'CaCO3')),
  },
  {
    name: '氧气的收集',
    note: '观察发生瓶的气泡和集气瓶中的收集过程。',
    goal: '用「连接」在发生瓶上装导管，点集气瓶确定方向，再上拉滑块接管并继续实验。',
    setup: () => [vessel('flask', 1, -220, 'MnO2', 1), vessel('jar', 2, 40)],
    check: has(2, 'O2'),
  },
  {
    name: '溶液的稀释与定容',
    note: '从原液量取指定体积，用容量瓶配制稀溶液。',
    goal: '移取 10 mL 原液至 100 mL 容量瓶，点击「定容」得到 0.1 mol/L 溶液。',
    setup: () => [vessel('beaker', 1, -200, 'CuSO4', 70, 1), vessel('vol', 2, 210), vessel('pipette', 3, 0)],
    check: all(volume(2, 100), amount(2, 'CuSO4', 10)),
  },
  {
    name: '蒸馏法制取纯水',
    note: '选择接收器，比较蒸馏前后的物质组成。',
    goal: '从蒸馏烧瓶中蒸馏 30 mL 水到锥形瓶。检查馏出液是否含盐。',
    setup: () => [
      vessel('distill', 1, -230, 'NaCl', 90),
      vessel('flask', 2, 225),
      vessel('condenser', 3, 15),
    ],
    check: all(volume(1, 60), volume(2, 30), lacks(2, 'NaCl')),
  },
  {
    name: '沉淀的生成与转化',
    note: '观察氢氧化铜沉淀及加热后的颜色。',
    goal: '向硫酸铜溶液加入足量氢氧化钠，生成沉淀后用酒精灯加热，得到氧化铜。',
    setup: () => [vessel('beaker', 1, 120, 'CuSO4', 20), vessel('lamp', 2, -120)],
    check: has(1, 'CuO'),
  },
  {
    name: '用焰色反应鉴别盐溶液',
    note: '对比钠盐、钾盐与铜盐的焰色。',
    goal: '依次使用焰色反应棒检验三支试管，在记录中比较颜色。',
    setup: () => [
      vessel('tube', 1, -240, 'NaCl', 8),
      vessel('tube', 2, -80, 'KCl', 8),
      vessel('tube', 3, 80, 'CuCl2', 8),
      vessel('flame', 4, 240),
    ],
    check: all(
      ...['黄色', '紫色', '绿色'].map((color) =>
        log((text) => text.includes('焰色') && text.includes(color)),
      ),
    ),
  },
  {
    name: '过滤分离置换出的金属',
    note: '通过置换反应和过滤获得铜，检查滤液。',
    goal: '将锌粒加入硫酸铜溶液，反应后把滤液转移到另一个烧杯，保留铜。',
    setup: () => [vessel('beaker', 1, -203, 'CuSO4', 10), vessel('beaker', 2, 203), vessel('funnel', 3, 0)],
    check: all(has(1, 'Cu'), has(2, 'ZnSO4'), noSolids(2)),
  },
  {
    name: '比较两种溶液的酸碱性',
    note: '用指示剂观察酸、碱溶液的颜色。',
    goal: '给两个容器都添加紫色石蕊试液，比较溶液颜色及 pH 值。',
    setup: () => [vessel('beaker', 1, -135, 'HCl', 100), vessel('beaker', 2, 135, 'NaOH', 100)],
    check: all(
      field(1, 'indicator', 'litmus'),
      field(2, 'indicator', 'litmus'),
      ph(1, (n) => n < 7),
      ph(2, (n) => n > 7),
    ),
  },
  {
    name: '蒸馏水定量倾倒',
    note: '对照官方自由实验台的开盖、杯边竖向手柄和读数反馈。',
    goal: '拖下瓶塞，把蒸馏水瓶拖到烧杯旁；上拖竖向手柄，读出增量和总量，松手完成倾倒。',
    setup: () => [vessel('beaker', 1, 145), demoBottle('H2O', 2, -150, 150, '蒸馏水')],
    check: all(
      field(2, 'sealed', false),
      checks.vessel(1, (v) => v.vol > 0),
    ),
  },
  {
    name: '胶头滴管吸液与滴加',
    note: '对照官方台面的滴管吸附、拔出和胶头点击。',
    goal: '打开试剂瓶，将滴管放入瓶口，点击胶头吸液；把滴管移到空烧杯，再点击胶头滴加。',
    setup: () => [
      demoBottle('CuSO4', 1, -210, 90, '硫酸铜溶液'),
      vessel('dropper', 2, 0),
      vessel('beaker', 3, 210),
    ],
    check: has(3, 'CuSO4'),
  },
  {
    name: '滤纸折叠与漏斗过滤',
    note: '对照官方台面的滤纸折叠；过滤结果由本项目模拟。',
    goal: '点击滤纸折叠，拖入漏斗，再将漏斗装到空烧杯上。把混合样品倒入漏斗，观察出液和截留物。',
    setup: () => {
      const sample = vessel('beaker', 4, -310, 'NaCl', 60)
      insert(sample, 'SiO2', 4)
      return [vessel('beaker', 1, 220), vessel('funnel', 2, 0), vessel('paper', 3, -155), sample]
    },
    check: all(has(1, 'NaCl'), has(3, 'SiO2'), lacks(1, 'SiO2')),
  },
]
function demoBottle(s: string, n: number, x: number, amount: number, name: string) {
  const bottle = vessel('bottle', n, x, s, amount)
  bottle.stock = s
  bottle.name = name
  bottle.sealed = true
  return bottle
}
export const practicals: Practical[] = practicalDefinitions.map((rule) => ({
  ...rule,
  test: (lab) => checkPassed(rule, lab),
}))
export const referencePractices = practicals.slice(-3).map((practice, i) => ({
  ...practice,
  id: practicals.length - 3 + i,
}))
export function startTask(i: number) {
  const task = practicals[i],
    l = blank(task.name)
  l.items = task.setup()
  l.serial = l.items.length
  l.selected = 1
  l.task = i
  record(l, task.goal, 'new')
  replace(l)
}
