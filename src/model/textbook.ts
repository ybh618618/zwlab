import { hasBottleCap, insert, make, type Transfer, type Vessel } from './engine'
import type { Lab } from './store'
import { checks, type StepDefinition } from './taskRules'

export const grades = ['初三', '高一', '高二', '高三'] as const
export type Grade = (typeof grades)[number]
type Action =
  | { kind: 'transfer'; from: number; to: number; mode: Transfer; amount?: number; via?: number }
  | { kind: 'tool' | 'mount' | 'heat'; from: number; to: number }
  | { kind: 'link'; from: number; to: number }
  | { kind: 'fill' | 'cool' | 'titrate'; to: number; via: number }
export type TextbookStep = StepDefinition<Action, Lab>
type Textbook = {
  id: string
  grade: Grade
  title: string
  topic: string
  goal: string
  result: string
  setup: () => Vessel[]
  steps: TextbookStep[]
}
type Sample = [chemical: string, amount: number, concentration?: number]
function v(id: number, key: string, x: number, sample?: Sample, name?: string) {
  const item = make(key, id, x, 185)
  if (name) item.name = name
  if (sample) insert(item, ...sample)
  item.sealed = hasBottleCap(item) && key !== 'jar'
  if (item.sealed && sample) item.stock = sample[0]
  return item
}
const bottle = (id: number, x: number, sample: Sample, name: string) => v(id, 'bottle', x, sample, name)
const at = (l: Lab, id: number) => l.items.find((item) => item.id === id)
const { all, has, lacks, reads, field, ph, titration, volume, amount, noSolids } = checks
const near = (a: number | undefined, b: number) => a != null && Math.abs(a - b) < 0.001
const step = (title: string, hint: string, action: Action, check: TextbookStep['check']): TextbookStep => ({
  title,
  hint,
  action,
  check,
})
const transfer = (mode: Transfer, from: number, to: number, amount?: number, via?: number): Action => ({
  kind: 'transfer',
  mode,
  from,
  to,
  amount,
  via,
})
const tool = (from: number, to: number): Action => ({ kind: 'tool', from, to })
const mount = (item: number, base: number, title: string, hint: string) =>
  step(title, hint, { kind: 'mount', from: item, to: base }, field(item, 'holder', base))
const heating = (lamp: number, target: number, title: string, check: TextbookStep['check']) =>
  step(title, '把酒精灯放到样品下方，点燃后等温度上升。', { kind: 'heat', from: lamp, to: target }, check)
const pipe = (from: number, to: number, hint: string) =>
  step('连接导气管', hint, { kind: 'link', from, to }, field(from, 'to', to))
export const textbooks: Textbook[] = [
  {
    id: 'oxygen',
    grade: '初三',
    title: '氧气的制取与检验',
    topic: '实验室制取气体',
    goal: '观察发生瓶中的气泡、导管内的气流和集气瓶中的收集过程。',
    result: '氧气已收集，可在实验记录和集气瓶属性中查看变化。',
    setup: () => [
      v(1, 'flask', 0, ['MnO2', 1], '发生瓶'),
      v(2, 'jar', 220),
      bottle(4, -225, ['H2O2', 20], '过氧化氢溶液'),
    ],
    steps: [
      pipe(1, 2, '把发生瓶拖到集气瓶上以摆好导管，再上拉滑块，直到管口进入集气瓶。'),
      step(
        '向发生瓶加入过氧化氢溶液',
        '把试剂瓶拖到发生瓶上，上拉滑块加入溶液，观察氧气进入集气瓶。',
        transfer('倾倒', 4, 1),
        has(2, 'O2'),
      ),
    ],
  },
  {
    id: 'carbon-dioxide',
    grade: '初三',
    title: '二氧化碳的制取与检验',
    topic: '实验室制取气体',
    goal: '用集气瓶收集二氧化碳，再用石灰水检验。',
    result: '碳酸钙遇稀盐酸产生二氧化碳；二氧化碳使澄清石灰水变浑浊。',
    setup: () => [
      v(1, 'flask', -110, ['CaCO3', 2], '发生瓶'),
      v(2, 'beaker', 275, ['Ca(OH)2', 120, 0.02], '澄清石灰水'),
      bottle(3, -300, ['HCl', 20], '稀盐酸'),
      v(4, 'jar', 85),
    ],
    steps: [
      pipe(1, 4, '把发生瓶拖到集气瓶上以摆好导管，再上拉滑块，直到管口进入集气瓶。'),
      step(
        '向发生瓶加入稀盐酸',
        '把稀盐酸瓶拖到发生瓶上，上拉滑块加液，观察二氧化碳进入集气瓶。',
        transfer('倾倒', 3, 1),
        has(4, 'CO2'),
      ),
      step(
        '用石灰水检验二氧化碳',
        '把集气瓶拖到石灰水烧杯上，再上拉滑块，让导管伸入烧杯，观察石灰水变化。',
        { kind: 'link', from: 4, to: 2 },
        has(2, 'CaCO3'),
      ),
    ],
  },
  {
    id: 'salt-filter',
    grade: '初三',
    title: '粗盐中难溶性杂质的去除',
    topic: '过滤和蒸发',
    goal: '过滤含泥沙的粗盐水，并把滤液蒸发至析出食盐。',
    result: '泥沙被滤纸截留，溶解的食盐随滤液通过；蒸发溶剂后得到晶体。',
    setup: () => {
      const sample = v(1, 'beaker', -240, ['NaCl', 60, 2], '含泥沙的粗盐水')
      insert(sample, 'SiO2', 4)
      const dish = v(2, 'evap', 230)
      dish.y = 105
      return [sample, dish, v(3, 'funnel', 0), v(4, 'lamp', 105), v(5, 'paper', 330)]
    },
    steps: [
      mount(5, 3, '安放滤纸', '把滤纸拖入漏斗。'),
      mount(3, 2, '装好漏斗', '将已铺滤纸的漏斗放在接收容器上。'),
      step(
        '过滤至蒸发皿',
        '把粗盐水倒入漏斗，观察滤纸上的泥沙和下方滤液。',
        transfer('过滤', 1, 2, undefined, 3),
        all(has(5, 'SiO2'), has(2, 'NaCl'), lacks(2, 'SiO2')),
      ),
      heating(4, 2, '蒸发滤液', has(2, 'NaCl:s')),
    ],
  },
  {
    id: 'neutralization',
    grade: '初三',
    title: '酸碱中和与指示剂变色',
    topic: '酸和碱',
    goal: '向滴有酚酞的氢氧化钠溶液加入稀盐酸，观察褪色和 pH 的变化。',
    result: '酚酞由红色褪为无色；这里等量的酸、碱反应后，pH 接近 7。仅凭褪色不能确定恰好中和。',
    setup: () => {
      const base = v(1, 'beaker', 45, ['NaOH', 20], '氢氧化钠与酚酞')
      insert(base, 'phenol', 1)
      return [base, bottle(2, -225, ['HCl', 20], '稀盐酸'), v(3, 'ph', 265)]
    },
    steps: [
      step(
        '用稀盐酸中和碱液',
        '把稀盐酸瓶拖到烧杯上，上拉滑块至 20 mL 后松手，观察颜色。',
        transfer('倾倒', 2, 1, 20),
        has(1, 'NaCl'),
      ),
      step(
        '测定中和后的 pH',
        '把 pH 试纸拖到烧杯上，读取显示值。',
        tool(3, 1),
        all(
          reads(3, 'pH ≈ 7'),
          ph(1, (n) => n === 7),
        ),
      ),
    ],
  },
  {
    id: 'water-electrolysis',
    grade: '初三',
    title: '水的组成：电解水',
    topic: '水与氢、氧元素',
    goal: '使用电解装置，观察生成气体并比较氢气和氧气的量。',
    result: '氢气和氧气的物质的量之比为 2∶1；同温同压下体积比也约为 2∶1。本模拟将两种气体一起列出。',
    setup: () => [v(1, 'beaker', -140, ['H2O', 30], '电解槽'), v(2, 'electro', 155)],
    steps: [
      step('给电解装置通电', '把电解装置拖到电解槽上，查看容器内的气体。', tool(2, 1), (l) => {
        const mix = at(l, 1)?.mix
        return !!mix?.O2 && near(mix.H2 / mix.O2, 2)
      }),
    ],
  },
  {
    id: 'exhale',
    grade: '初三',
    title: '检验呼出气体中的二氧化碳',
    topic: '生活中的化学',
    goal: '用虚拟哈气动作把呼出气体送到石灰水中，观察变化。',
    result:
      '呼出气体中含二氧化碳，通入澄清石灰水后生成碳酸钙，溶液变浑浊。这里只是屏幕模拟，不要对真实试剂哈气。',
    setup: () => [v(1, 'beaker', 115, ['Ca(OH)2', 45, 0.02], '澄清石灰水'), v(2, 'breath', -150)],
    steps: [
      step('模拟哈气', '把「哈气」图标拖到石灰水烧杯上，观察气流和浑浊。', tool(2, 1), has(1, 'CaCO3')),
    ],
  },
  {
    id: 'ions',
    grade: '高一',
    title: '氯离子与硫酸根离子的检验',
    topic: '离子反应',
    goal: '对两份已知、不含干扰离子的样品做沉淀检验。',
    result: '氯离子与银离子生成氯化银；硫酸根离子与钡离子生成硫酸钡。两种沉淀均为白色。',
    setup: () => [
      v(1, 'tube', -145, ['NaCl', 5], '氯化钠样品'),
      v(2, 'tube', 145, ['Na2SO4', 5], '硫酸钠样品'),
      bottle(3, -315, ['AgNO3', 5], '硝酸银溶液'),
      bottle(4, 315, ['BaCl2', 5], '氯化钡溶液'),
    ],
    steps: [
      step(
        '检验氯离子',
        '将硝酸银试液加入氯化钠样品中，观察白色沉淀。',
        transfer('倾倒', 3, 1),
        has(1, 'AgCl'),
      ),
      step(
        '检验硫酸根离子',
        '将氯化钡试液加入另一支试管，查看沉淀的组成。',
        transfer('倾倒', 4, 2),
        has(2, 'BaSO4'),
      ),
    ],
  },
  {
    id: 'dilution',
    grade: '高一',
    title: '配制一定物质的量浓度的溶液',
    topic: '移液和定容',
    goal: '从 1.00 mol/L 硫酸铜原液配制 100 mL 的 0.100 mol/L 溶液。',
    result: '移取原液 10 mL 后加水至 100 mL。稀释时溶质的物质的量不变。',
    setup: () => [
      v(1, 'beaker', -220, ['CuSO4', 70, 1], '硫酸铜原液'),
      v(2, 'vol', 220),
      v(3, 'pipette', -40),
      bottle(4, 60, ['H2O', 90], '定容用水'),
    ],
    steps: [
      step(
        '移取 10 mL 原液',
        '将空移液管拖到原液烧杯上，滑到 10 mL 后松手。',
        transfer('移取', 1, 3, 10),
        volume(3, 10, 0.001),
      ),
      step(
        '转移至容量瓶',
        '将移液管拖到容量瓶上，上拉滑块至 10 mL 后松手。',
        transfer('倾倒', 3, 2, 10),
        all(volume(2, 10, 0.001), amount(2, 'CuSO4', 10, 0.001)),
      ),
      step(
        '加水定容',
        '把定容用水拖到容量瓶上，用滑块加水至刻度线。',
        { kind: 'fill', to: 2, via: 4 },
        all(volume(2, 100, 0.001), amount(2, 'CuSO4', 10, 0.001)),
      ),
    ],
  },
  {
    id: 'iron',
    grade: '高一',
    title: '铁盐与亚铁盐的显色对比',
    topic: '铁及其化合物',
    goal: '分别向铁盐与亚铁盐样品加入硫氰酸钾，比较颜色。',
    result: '含铁(Ⅲ)离子的样品出现血红色；亚铁(Ⅱ)样品不出现同样的显色。',
    setup: () => [
      v(1, 'tube', -140, ['FeCl3', 3], '氯化铁样品'),
      v(2, 'tube', 150, ['FeCl2', 3], '氯化亚铁样品'),
      bottle(3, 0, ['KSCN', 20, 0.2], '硫氰酸钾溶液'),
    ],
    steps: [
      step(
        '检验氯化铁样品',
        '将试剂瓶拖到氯化铁试管上，滑到 5 mL。',
        transfer('倾倒', 3, 1, 5),
        has(1, 'Fe(SCN)3'),
      ),
      step(
        '检验氯化亚铁样品',
        '将试剂瓶拖到氯化亚铁试管上，同样滑到 5 mL。',
        transfer('倾倒', 3, 2, 5),
        all(has(2, 'KSCN'), lacks(2, 'Fe(SCN)3')),
      ),
    ],
  },
  {
    id: 'flame',
    grade: '高一',
    title: '钠盐和钾盐的焰色试验',
    topic: '钠及其化合物',
    goal: '用焰色反应棒分别检验钠盐和钾盐。',
    result: '钠的焰色为黄色；钾的焰色透过蓝色钴玻璃观察呈紫色。模拟器显示观察结果。',
    setup: () => [
      v(1, 'tube', -205, ['NaCl', 5], '钠盐样品'),
      v(2, 'tube', 205, ['KCl', 5], '钾盐样品'),
      v(3, 'flame', 0),
    ],
    steps: [
      step('观察钠盐焰色', '拖动焰色反应棒到钠盐样品。', tool(3, 1), reads(3, '黄色')),
      step('观察钾盐焰色', '拖动焰色反应棒到钾盐样品，比较显示的焰色。', tool(3, 2), reads(3, '紫色')),
    ],
  },
  {
    id: 'carbonate-heat',
    grade: '高一',
    title: '碳酸钠与碳酸氢钠的热稳定性',
    topic: '钠盐的性质',
    goal: '加热两份固体样品，比较能否分解产生气体。',
    result: '同样的模拟加热条件下，碳酸氢钠分解放出二氧化碳，碳酸钠无明显变化。',
    setup: () =>
      [
        v(1, 'tube', -210, ['NaHCO3:s', 2], '碳酸氢钠'),
        v(2, 'tube', 210, ['Na2CO3:s', 2], '碳酸钠'),
        v(3, 'lamp', 0),
      ].map((item) => ({ ...item, y: item.key === 'tube' ? 104 : item.y })),
    steps: [
      heating(3, 1, '加热碳酸氢钠', has(1, 'CO2')),
      heating(3, 2, '加热碳酸钠', all(field(2, 'temp', 100), has(2, 'Na2CO3:s'), lacks(2, 'CO2'))),
    ],
  },
  {
    id: 'titration',
    grade: '高二',
    title: '酸碱中和滴定',
    topic: '化学反应原理 · pH 曲线',
    goal: '用已知浓度的碱液滴定稀盐酸，找到 pH 曲线上的等量点。',
    result: '等量点附近 pH 变化很快。本实验为强酸强碱滴定，模拟等量点 pH 约为 7。',
    setup: () => {
      const acid = v(1, 'flask', 150, ['HCl', 20], '待测盐酸')
      insert(acid, 'phenol', 1)
      return [acid, v(2, 'rubberBuret', -105, ['NaOH', 40]), v(3, 'stand', -260)]
    },
    steps: [
      step(
        '用滴定管逐步加入碱液',
        '把滴定管拖到锥形瓶上，反复滑动加液；接近等量点时减小每次用量。',
        { kind: 'titrate', to: 1, via: 2 },
        titration(7, 0.2, { from: 2, to: 1 }),
      ),
    ],
  },
  {
    id: 'copper-electrolysis',
    grade: '高二',
    title: '电解硫酸铜溶液',
    topic: '化学反应原理 · 电解池',
    goal: '用惰性电极电解硫酸铜溶液，查看产物。',
    result: '阴极析出铜，阳极生成氧气。模拟器在同一只容器内显示两种产物。',
    setup: () => [v(1, 'beaker', -140, ['CuSO4', 40], '硫酸铜电解槽'), v(2, 'electro', 150)],
    steps: [
      step(
        '连接电解装置并通电',
        '把电解装置拖到电解槽上，查看固体和气体产物。',
        tool(2, 1),
        all(has(1, 'Cu'), has(1, 'O2')),
      ),
    ],
  },
  {
    id: 'dissolution-heat',
    grade: '高二',
    title: '比较溶解过程的热效应',
    topic: '化学反应原理 · 吸热与放热',
    goal: '比较硝酸钾和氢氧化钠在水中溶解时的温度变化。',
    result: '模拟中硝酸钾溶解时温度降低，氢氧化钠溶解时温度升高。',
    setup: () => [
      v(1, 'beaker', -160, ['H2O', 40], '烧杯 A'),
      v(2, 'beaker', 160, ['H2O', 40], '烧杯 B'),
      v(3, 'wide', -330, ['KNO3:s', 40], '硝酸钾固体'),
      v(4, 'wide', 330, ['NaOH:s', 40], '氢氧化钠固体'),
    ],
    steps: [
      step(
        '观察硝酸钾溶解',
        '把硝酸钾固体倒入 A，读取烧杯温度。',
        transfer('倾倒', 3, 1),
        (l) => has(1, 'KNO3')(l) && (at(l, 1)?.temp ?? 25) < 25,
      ),
      step(
        '观察氢氧化钠溶解',
        '把氢氧化钠固体倒入 B，比较两个烧杯的温度。',
        transfer('倾倒', 4, 2),
        (l) => has(2, 'NaOH')(l) && (at(l, 2)?.temp ?? 25) > 25,
      ),
    ],
  },
  {
    id: 'salts-ph',
    grade: '高二',
    title: '探究盐溶液的酸碱性',
    topic: '化学反应原理 · 盐类的水解',
    goal: '分别测试氯化铵、氯化钠和碳酸钠溶液的 pH。',
    result: '盐溶液不一定呈中性。在本实验中，氯化铵显酸性，氯化钠接近中性，碳酸钠显碱性。',
    setup: () => [
      v(1, 'tube', -230, ['NH4Cl', 5], '氯化铵'),
      v(2, 'tube', 0, ['NaCl', 5], '氯化钠'),
      v(3, 'tube', 230, ['Na2CO3', 5], '碳酸钠'),
      v(4, 'ph', 110),
    ],
    steps: [1, 2, 3].map((i) => {
      const name = ['氯化铵', '氯化钠', '碳酸钠'][i - 1]
      return step(`测定${name}溶液`, `把 pH 试纸拖到${name}试管上，读取数值。`, tool(4, i), (l) =>
        l.logs.some((e) => e.text.startsWith(`pH 试纸 · ${name}：pH ≈`)),
      )
    }),
  },
  {
    id: 'complex-ion',
    grade: '高二',
    title: '氢氧化铜沉淀的生成与溶解',
    topic: '化学反应原理 · 沉淀与配合物',
    goal: '观察蓝色沉淀的生成，以及加入氨水后溶液颜色的变化。',
    result: '氢氧化铜是浅蓝色沉淀，溶于过量氨水并形成深蓝色配合物。',
    setup: () => [
      v(1, 'beaker', 0, ['CuSO4', 10], '硫酸铜样品'),
      bottle(2, -225, ['NaOH', 20], '氢氧化钠溶液'),
      bottle(3, 225, ['NH3·H2O', 30, 0.2], '氨水'),
    ],
    steps: [
      step(
        '生成氢氧化铜沉淀',
        '把氢氧化钠溶液倒入样品，观察浅蓝色沉淀。',
        transfer('倾倒', 2, 1),
        has(1, 'Cu(OH)2'),
      ),
      step(
        '加入过量氨水',
        '把氨水倒入同一烧杯，观察沉淀溶解和溶液颜色。',
        transfer('倾倒', 3, 1),
        (l) => has(1, 'Cu(NH3)4(OH)2')(l) && !has(1, 'Cu(OH)2')(l),
      ),
    ],
  },
  {
    id: 'distillation',
    grade: '高三',
    title: '蒸馏法分离食盐水',
    topic: '综合复习 · 分离提纯',
    goal: '从食盐水中蒸馏出 30 mL 水，比较馏出液和原液。',
    result: '水经历汽化和冷凝，食盐主要留在蒸馏烧瓶内。',
    setup: () => [
      v(1, 'distill', -255, ['NaCl', 90], '蒸馏烧瓶'),
      v(2, 'flask', 230, undefined, '馏出液接收瓶'),
      v(3, 'condenser', 0),
    ],
    steps: [
      step(
        '蒸馏并收集 30 mL 水',
        '将蒸馏烧瓶拖到接收瓶上，通过冷凝管收集馏出液，滑到 30 mL。',
        transfer('蒸馏', 1, 2, 30, 3),
        all(volume(1, 60, 0.001), volume(2, 30, 0.001), lacks(2, 'NaCl')),
      ),
    ],
  },
  {
    id: 'crystallization',
    grade: '高三',
    title: '硝酸钾的冷却结晶',
    topic: '综合复习 · 溶解度',
    goal: '将热的硝酸钾溶液冷却，观察溶液中是否析出晶体。',
    result: '硝酸钾的溶解度随温度降低而明显减小，热溶液冷却后可析出晶体。',
    setup: () => {
      const sample = v(1, 'beaker', 0, ['KNO3', 30, 5.5], '热硝酸钾溶液')
      sample.temp = 60
      return [sample, v(2, 'thermo', -200), v(3, 'water', 270, ['H2O', 300], '冷水槽')]
    },
    steps: [
      step('测量热溶液温度', '将温度计拖到烧杯上，记录冷却前的温度。', tool(2, 1), reads(2, '60 ℃')),
      step(
        '冷却溶液',
        '把烧杯拖进冷水槽，观察是否析出晶体。',
        { kind: 'cool', to: 1, via: 3 },
        has(1, 'KNO3:s'),
      ),
    ],
  },
  {
    id: 'copper-sulfate-crystallization',
    grade: '高三',
    title: '硫酸铜溶液的冷却结晶',
    topic: '综合复习 · 溶解度',
    goal: '比较冷却前后的溶液，观察蓝色晶体析出。',
    result: '冷却使硫酸铜溶解度降低，一部分溶质以蓝色五水硫酸铜晶体析出。',
    setup: () => {
      const sample = v(1, 'beaker', 0, ['CuSO4', 70, 2.1], '热硫酸铜溶液')
      sample.temp = 60
      return [sample, v(2, 'thermo', -200), v(3, 'water', 270, ['H2O', 300], '冷水槽')]
    },
    steps: [
      step('测量热溶液温度', '将温度计拖到烧杯上，记录冷却前的温度。', tool(2, 1), reads(2, '60 ℃')),
      step(
        '观察蓝色晶体',
        '将烧杯拖到冷水槽，观察容器底部和实验记录。',
        { kind: 'cool', to: 1, via: 3 },
        has(1, 'CuSO4·5H2O'),
      ),
    ],
  },
  {
    id: 'displacement',
    grade: '高三',
    title: '金属置换与产物分离',
    topic: '综合复习 · 氧化还原与过滤',
    goal: '让锌与硫酸铜反应，并过滤分离生成的铜。',
    result: '锌置换出铜；过滤后，铜留在滤渣中，硫酸锌留在滤液中。',
    setup: () => [
      v(1, 'beaker', -85, ['CuSO4', 20], '硫酸铜溶液'),
      v(2, 'beaker', 260, undefined, '滤液烧杯'),
      v(3, 'funnel', 85),
      v(4, 'wide', -285, ['Zn', 2], '锌粒'),
      v(5, 'paper', 333),
    ],
    steps: [
      step(
        '将锌粒倒入硫酸铜溶液',
        '从锌粒瓶向硫酸铜烧杯倾倒，观察析出的固体。',
        transfer('倾倒', 4, 1),
        has(1, 'Cu'),
      ),
      mount(5, 3, '安放滤纸', '把滤纸拖入漏斗。'),
      mount(3, 2, '组装过滤装置', '把漏斗放到滤液烧杯上。'),
      step(
        '过滤分离铜',
        '将反应混合物倒入漏斗，比较滤纸和滤液。',
        transfer('过滤', 1, 2, undefined, 3),
        all(has(5, 'Cu'), has(2, 'ZnSO4'), noSolids(2)),
      ),
    ],
  },
  {
    id: 'unknown-salt',
    grade: '高三',
    title: '鉴别碳酸钠与氯化钠',
    topic: '综合复习 · 样品对照',
    goal: '向两份无色样品各加入少量稀盐酸，根据现象判断哪份含碳酸根。',
    result: 'A 遇酸放出二氧化碳，是碳酸钠溶液；B 无对应气泡，是氯化钠溶液。',
    setup: () => [
      v(1, 'tube', -180, ['Na2CO3', 5], '样品 A'),
      v(2, 'tube', 180, ['NaCl', 5], '样品 B'),
      bottle(3, 0, ['HCl', 20, 0.3], '稀盐酸'),
    ],
    steps: [
      step(
        '检验样品 A',
        '把稀盐酸拖到样品 A 上，滑到 5 mL，观察气泡。',
        transfer('倾倒', 3, 1, 5),
        has(1, 'CO2'),
      ),
      step(
        '检验样品 B',
        '把稀盐酸拖到样品 B 上，也滑到 5 mL，作对照。',
        transfer('倾倒', 3, 2, 5),
        all(has(2, 'HCl'), lacks(2, 'CO2')),
      ),
    ],
  },
  {
    id: 'crystal-water',
    grade: '高三',
    title: '硫酸铜晶体的失水与复水',
    topic: '综合复习 · 结晶水',
    goal: '观察蓝色晶体受热失水，再用少量水验证颜色变化。',
    result: '蓝色硫酸铜晶体受热失去结晶水；无水硫酸铜遇水复水后显蓝色。',
    setup: () => [
      { ...v(1, 'tube', 0, ['CuSO4·5H2O', 2], '蓝色硫酸铜晶体'), y: 105 },
      v(2, 'lamp', -200),
      bottle(3, 200, ['H2O', 1], '少量蒸馏水'),
    ],
    steps: [
      heating(2, 1, '加热蓝色硫酸铜晶体', has(1, 'CuSO4:s')),
      step(
        '向无水硫酸铜加入少量水',
        '将水瓶拖到试管上，上拉滑块加水，比较加水前后的颜色。',
        transfer('倾倒', 3, 1),
        all(has(1, 'CuSO4·5H2O'), lacks(1, 'CuSO4:s')),
      ),
    ],
  },
]

export const findTextbook = (id: string) => textbooks.find((p) => p.id === id)

export function textbookStepCount(id: string): number | undefined {
  return findTextbook(id)?.steps.length
}

export function currentStep(lab: Lab) {
  return lab.textbook && findTextbook(lab.textbook.id)?.steps[lab.textbook.step]
}
