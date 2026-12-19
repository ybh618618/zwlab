export type Device = {
  name: string
  group: string
  width: number
  height: number
  cap: number
  role: string
  help: string
  incident?: { shatters?: boolean; vent?: 'outlet' }
}
export const devices: Record<string, Device> = {}
function device(
  key: string,
  name: string,
  group: string,
  width: number,
  height: number,
  cap = 0,
  role = 'vessel',
  help = '可添加试剂、混合、转移并观察反应。',
) {
  devices[key] = { name, group, width, height, cap, role, help }
}
device('beaker', '烧杯', '容器', 188, 210, 250)
device('tube', '试管', '容器', 50, 216, 20)
device('flask', '锥形瓶', '容器', 180, 264, 250)
device('cylinder', '量筒', '计量', 91, 274, 100, 'measure', '用于量取液体，可读数并转移。')
device(
  'lamp',
  '酒精灯',
  '加热',
  134,
  176,
  0,
  'heat',
  '拖到容器下方摆放，再操作点燃或熄灭；加热时可看到温度逐渐上升。',
)
device('dropper', '胶头滴管', '移取', 42, 206, 3, 'pipette', '吸取溶液后，可逐滴加入其他容器。')
device('round', '圆底烧瓶', '容器', 166, 262, 250)
device('rack', '试管架', '辅助', 250, 155, 0, 'rack', '把试管拖到空位上放置，拖出可单独使用。')
device('rod', '玻璃棒', '辅助', 18, 231, 0, 'stir', '拖至容器搅拌或选择对象进行搅拌。')
device('jar', '集气瓶', '容器', 150, 222, 250, 'gas', '使用导管连接气体发生器，可收集生成的气体。')
device(
  'funnel',
  '普通漏斗',
  '分离',
  130,
  187,
  0,
  'filter',
  '先将滤纸装入漏斗，再把漏斗放到接收容器上；滤渣留在滤纸中。',
)
device('evap', '蒸发皿', '加热', 180, 80, 120, 'evap', '用于蒸发溶剂并观察结晶。')
device('stand', '铁架台', '辅助', 191, 326, 0, 'stand', '将容器拖到夹具上固定，也可手动选择固定对象。')
device(
  'wire',
  '导气管',
  '连接',
  174,
  118,
  0,
  'link',
  '点击管口，再点容器确定方向；上拉滑块，让导管伸入容器。',
)
device('water', '水槽', '容器', 284, 125, 1000)
device('balance', '电子天平', '计量', 184, 103, 0, 'weigh', '按水的密度和溶质摩尔质量估算样品质量。')
device('thermo', '温度计', '计量', 30, 235, 0, 'temperature', '把温度计拖到容器上，读取模拟温度。')
device('ph', 'pH 试纸', '检验', 126, 86, 0, 'ph', '测定溶液酸碱性，与标准比色卡对照。')
device(
  'spoon',
  '药匙',
  '移取',
  53,
  189,
  0,
  'spoon',
  '空药匙拖到开盖的固体试剂瓶上取样，再拖到接收容器上放入。',
)
device('bottle', '细口瓶', '容器', 135, 231, 250)
device('wide', '广口瓶', '容器', 141, 213, 250)
device('amber', '棕色试剂瓶', '容器', 135, 231, 250)
device('vol', '容量瓶', '计量', 151, 305, 100, 'vol', '加水定容至刻度线。')
device('buret', '酸式滴定管', '计量', 42, 329, 50, 'pipette', '可吸取、滴加和转移定量溶液。')
device('rubberBuret', '碱式滴定管', '计量', 42, 329, 50, 'pipette', '可吸取、滴加和转移定量溶液。')
device('pipette', '移液管', '移取', 35, 277, 25, 'pipette', '精确移取一定体积的溶液。')
device('wash', '洗瓶', '移取', 144, 217, 500, 'pipette', '预装蒸馏水，可选择目标容器加水。')
device('flat', '平底烧瓶', '容器', 166, 262, 250)
device('distill', '蒸馏烧瓶', '分离', 215, 262, 250, 'distill', '连接冷凝管或选择接收容器进行水的蒸馏。')
device('sep', '分液漏斗', '分离', 124, 256, 100, 'sep', '通过活塞向其他容器定量放液。')
device('long', '长颈漏斗', '移取', 88, 211, 20, 'pipette', '用于向其他容器移取液体。')
device('condenser', '直形冷凝管', '分离', 86, 271, 0, 'distiller', '冷凝水蒸气并送入接收容器。')
device('paper', '滤纸', '分离', 124, 96, 0, 'filter', '自动配套普通漏斗，截留不溶物。')
device('glass', '表面皿', '容器', 148, 46, 30)
device('crucible', '坩埚', '加热', 119, 103, 50, 'evap', '盛装固体，可进行高温反应。')
device('tripod', '三脚架', '加热', 162, 164, 0, 'base', '把加热容器拖到架上，作为支撑。')
device('mesh', '陶土网', '加热', 156, 72, 0, 'base', '为容器提供均匀受热的支撑面。')
device('burner', '酒精喷灯', '加热', 133, 204, 0, 'heat', '用于模拟高温条件。')
device('hotplate', '电热板', '加热', 201, 83, 0, 'heat', '选择容器进行加热。')
device('tongs', '坩埚钳', '辅助', 91, 211, 0, 'clamp', '夹持器材，拖动时一起移动。')
device('clip', '试管夹', '辅助', 133, 52, 0, 'clamp', '夹持试管，拖动时一起移动。')
device('stopper', '橡胶塞', '连接', 76, 56, 0, 'seal', '塞紧或打开容器，控制生成气体的逸出。')
device('hose', '橡胶管', '连接', 159, 93, 0, 'link', '点击两端管口，分别将导管伸入发生容器和接收容器。')
device('electro', '电解装置', '连接', 147, 160, 0, 'electric', '接入电源，选择容器进行模拟电解。')
device('splint', '带火星木条', '检验', 22, 170, 0, 'oxygen', '检验容器中是否有氧气。')
device('litmus', '石蕊试纸', '检验', 124, 84, 0, 'litmus', '检验溶液酸碱性。')
device('flame', '焰色反应棒', '检验', 31, 196, 0, 'flame', '对含金属元素的样品进行焰色检验。')
device('brush', '试管刷', '辅助', 44, 193, 0, 'clean', '清洗选中的容器，清除所有内容物。')
device('clock', '秒表', '计量', 119, 138, 0, 'timer', '计时、暂停或复位。')
device('combust', '燃烧匙', '加热', 58, 168, 10)
device('dripBottle', '滴瓶', '移取', 135, 231, 100, 'pipette', '盛装少量溶液，选择目标容器滴加。')
device(
  'gasWash',
  '洗气瓶',
  '分离',
  141,
  213,
  250,
  'gas',
  '加入洗涤液，串联在两个容器之间，吸收可反应的气体。',
)
device('suction', '吸滤瓶', '分离', 215, 264, 250, 'vessel', '配合漏斗接收滤液，使用过滤操作模拟抽滤。')
device('twoNeck', '双口烧瓶', '容器', 180, 262, 250)
device('sideTube', '具支试管', '容器', 122, 216, 20, 'gas', '可与其他容器连接，收集或传送气体。')
device('beam', '托盘天平', '计量', 218, 160, 0, 'weigh', '估算样品质量，模拟称量至 0.1 g。')
device('mortar', '研钵', '辅助', 180, 140, 90, 'evap', '加入固体后选择研磨，使其成为粉末。')
device('tweezers', '镊子', '移取', 40, 186, 0, 'spoon', '夹取少量固体，加入目标容器。')
device('meter', 'pH 计', '检验', 63, 187, 0, 'ph', '读取溶液的估算 pH 值。')
device('ring', '铁圈', '辅助', 163, 69, 0, 'base', '用于支撑漏斗或蒸发皿。')
device('bath', '水浴锅', '加热', 201, 104, 0, 'heat', '使用水浴模拟间接加热。')
device('matchstick', '火柴', '辅助', 104, 58, 0, 'igniter', '点击火柴头模拟点燃；拖动到可点燃器材上。')
device('match', '燃着的木条', '检验', 24, 173, 0, 'match', '用燃着的木条检验气体是否支持燃烧。')
device('capTube', '带孔橡胶塞', '连接', 76, 102, 0, 'link', '点击管口伸长导管，可选择是否加橡胶塞。')
device('glassCap', '玻璃片', '连接', 118, 41, 0, 'seal', '封闭或打开集气瓶。')
device('syringe', '注射器', '移取', 65, 217, 20, 'pipette', '可从一个容器抽取液体，注入另一容器。')
device(
  'gasBag',
  '集气囊',
  '连接',
  135,
  104,
  250,
  'gasBag',
  '左阀收集，右阀控制模拟供气；支持的气体可在管口显示各自的火焰。气囊可重复演示。',
)
device(
  'smell',
  '闻气味（虚拟）',
  '检验',
  108,
  111,
  0,
  'smell',
  '拖到容器上，通过动画查看虚拟嗅觉反馈；现实中不要直接闻实验气体。',
)
device(
  'breath',
  '哈气（虚拟）',
  '检验',
  100,
  106,
  0,
  'breath',
  '把哈气图标拖到目标容器，模拟呼出气体中的少量二氧化碳进入容器。',
)
device('buretClamp', '滴定管夹', '辅助', 120, 50, 0, 'clamp', '固定在铁架台上，用于夹持酸式或碱式滴定管。')
device('kipp', '启普发生器', '气体', 176, 310, 500, 'gas', '块状固体与液体反应制气，可随时控制反应启停（如制 H₂、CO₂）。')
device('ammeter', '电流表', '计量', 120, 120, 0, 'ammeter', '串联在电路中测量原电池或电解池电流。')
device('voltmeter', '电压表', '计量', 120, 120, 0, 'voltmeter', '并联在电极两端测量原电池电动势。')
device('saltBridge', '盐桥', '连接', 130, 96, 0, 'saltBridge', '连接两个半电池溶液，构成闭合离子通道。')
device('buchner', '布氏漏斗', '分离', 130, 150, 0, 'filter', '配合吸滤瓶与滤纸进行减压抽滤。')
device('uTube', 'U形干燥管', '连接', 140, 180, 50, 'gas', '装入无水 CaCl₂ 或碱石灰，用于干燥或吸收气体。')
device('cobaltGlass', '蓝钴玻璃片', '检验', 110, 90, 0, 'flame', '透过蓝色钴玻璃观察钾元素的紫色焰色，滤除钠黄光干扰。')
export const groups = [...new Set(Object.values(devices).map((d) => d.group))]

// Virtual accident capabilities, independent of rendering and geometry.
const fragileDevices = [
  'beaker',
  'flask',
  'round',
  'flat',
  'distill',
  'twoNeck',
  'tube',
  'sideTube',
  'jar',
  'cylinder',
  'vol',
  'buret',
  'rubberBuret',
  'pipette',
  'bottle',
  'wide',
  'amber',
  'dripBottle',
  'sep',
  'long',
  'gasWash',
  'suction',
  'glass',
  'dropper',
] as const
for (const key of fragileDevices) devices[key].incident = { shatters: true }
devices.gasBag.incident = { vent: 'outlet' }
