# 知微化学 · 2.0 虚拟化学实验平台

知微化学是一个**中文化、真物理、纯前端、零登录、可离线**的虚拟化学实验台。2.0 版本按《架构与产品重构设计总览》及 Design Doc 01–05 完成了从“静态规则查表 + 伪 3D”到**混合化学仿真内核 + 多端口物理装置图 + 真物理 3D 渲染 + 开放课堂生态**的整体重构。

- 无需账号、无付费墙、无服务端；可在线部署，也可直接打开离线单文件 `dist/index.html`。
- 工作台需要支持 **WebGL 2** 的现代浏览器；不支持时会提示换用浏览器或开启 2D 降级模式。
- 实验台自动保存于 `zhiwei.v2.workbench`，归档/设置/插件同样使用 `zhiwei.v2.*` 键；移动离线文件或换设备前可从控制台导出 v2 WorldState JSON 或使用 `#v2=` 分享链接。

## 核心能力

### 1. 混合化学仿真内核（`src/core-sim/`）
- **纯 TypeScript**，零 React / DOM / Three.js 依赖，可在 Node 与 WebWorker 中运行。
- **416 种物种**：原有 313 种无机/分析试剂 + 44 种核心有机与配套试剂（烃、醇、醛、酸、酯、酚、糖、淀粉、蛋白质、油脂及银氨溶液、新制 Cu(OH)₂、饱和 Na₂CO₃、酸性 KMnO₄、溴/CCl₄、碘水等）。
- **离子平衡**：电荷守恒 + 对数空间二分 pH 求解（支持温度修正 Kw、多元酸碱分布、盐类水解、缓冲与双突跃滴定）；通用 Ksp 沉淀/酸溶/两性溶解与 Cu(NH₃)₄²⁺、Ag(NH₃)₂⁺ 络合。
- **连续动力学**：稳定语义 ID 规则（775 条，含旧 699 条完整映射与 76 条有机/配套规则）、Arrhenius 温度加速、浓度/表面积/催化剂、可逆平衡范特霍夫移动、浓稀硝酸竞争通道、Fe + CuSO₄ 表面镀层。
- **热力学与相变**：密度表与质量分数修正、稀释放热/飞溅、牛顿冷却、沸腾蒸发与沸点升高、冷却析晶、蒸干残留、干烧/热应力/石棉网校验。
- **两相分层与萃取**：水相/有机相按密度排布，I₂ 在 CCl₄/水中 KD≈85 分配，支持振荡萃取与逐相放液。
- **装置物理**：69 件器材多端口图谱（双孔塞、长颈漏斗液封、洗气瓶长短管、冷凝水下进上出、铁架台多夹具调高）、PV=nRT 气路、排水/排空气集气、倒吸与炸裂、真过滤（漏斗 + 折叠润湿滤纸 + 贴壁 + 引流）、Raoult 近似乙醇-水蒸馏、天平去皮、集气囊质量守恒、燃着木条/焰色（含 Rb/Cs/Sr）检验。
- **规范与传感**：三级操作规范诊断（水入浓硫酸、先灭灯后撤管、瓶塞正放、滴管碰壁、仰/俯视读数、滴定管禁忌等）、可逆毒气暴露槽与通风橱、温度/pH/压强/电导率/电压五类探头与环形缓冲、CSV/SVG 导出。
- **开放协议**：Zod v2 存档结构与 v1→v2 迁移（规则下标→语义 ID、`mix` 拆相、`to`/`hoseEnds`→图上边）、语义化课程验收 DSL（不绑定 vessel.id）、`.nblab-pack.json` 声明式扩展包与元素/电荷守恒自动校验。

### 2. 真物理 3D 渲染（`src/renderer-3d/`）
- 世界空间水平液面 Shader + 256 段旋转体体积积分（倾斜恒水平、凹液面、两相双界面与乳化）。
- 比尔-朗伯透光混色与指示剂连续变色；透明液体不遮挡底部固体，浊度随沉降衰减。
- 多固体 `InstancedMesh` 共存、晶体生长/溶解缩放、金属置换镀层 Shader、主台面 3D 有色气体层。
- 统一 GPU 粒子池（4000 上限）：气泡/沸腾、程序化分层火焰（含完整焰色与钴玻璃）、白雾、倾倒液束/液滴、飞溅、3D 碎玻璃。
- 窄 FOV 透视/正交切换、`Alt`+拖动/中键轻度轨道旋转、双击回正、自适应画质（右键拖动保留为框选多选）。
- 3D 晶体/分子视图（11 种结构、球棍/比例堆积、配位高亮、均摊法数原子动画、半透明透视）与容器微观离子视图。
- 缩略图复用主渲染器单上下文，LRU 缓存、按需离屏渲染，支持 `webglcontextlost` 自愈。

### 3. v2 交互台与课堂生态（`src/app-v2/`）

- **单一状态源**：`core-sim` 的 `WorldState` 是唯一权威状态；所有操作经 `applyCommand` 命令层提交，`stepWorldWithEvents` 以 50ms 固定步长推进，撤销/重做保存 `WorldState` 快照。交互台不再读写 v1 `Lab` 存档，旧 `zhiwei.workbench.1` 不再被读取。
- **命令全覆盖**：加器材/试剂、倾倒/移取/过滤/蒸馏、连接与断开端口、旋塞、加热、密封/开盖、称量/去皮、摇匀分液/逐相放液、指示剂、传感器、定容、研磨、润湿滤纸、焰色/木条/点燃、时间倍率/快进、通风橱等全部映射为 core-sim Command。
- **台面交互**：`Bench3D` 真物理渲染 + DOM 命中层，支持选择/Shift 多选、拖拽移动、右键/Delete 删除、空白平移、滚轮缩放、双击属性、方向键微调；底部操作条、空台引导、WebGL 不可用时的 2D 降级模式。
- **试剂与检查器**：直接读取 core-sim `APPARATUS_SPECS`（70 件）与 `ALL_SPECIES`（416 种，含 44 种有机/配套试剂），支持中文/拼音/化学式/离子/相态检索；检查器按水相/有机相/固相/气相展示 mmol 与浓度，pH/电导/电压/电流/压强来自 core-sim 传感器求解器。
- **课堂生态**：v2 控制台（`zhiwei.v2.workbench` 自动保存 + `zhiwei.v2.archives` 50 条归档 / JSON 导入导出 / `#v2=` URL 分享）、6 个语义任务（调用 core-sim `evaluateTask`，不绑定 vessel.id）、插件包（`validatePack`/`installPack` 真实注册进 `SPECIES`/`RULES_V2`/`RULE_MAP`，安装后立即参与反应，重载自动恢复）、传感器曲线与 CSV/SVG 导出、Markdown/HTML 实验报告、设置（主题/动效/背景/爆炸时长/方程符号/科学计数法/钴玻璃/新手引导）。
- **声景**：SimEvent → 既有 WebAudio 程序化音效引擎（`src/audio/`：`index` 实现入口 + `director`/`mixer`/`patches`/`scenes`），音效开关随设置持久化。

> 旧 v1 交互台（`src/app-ui/`、`src/components/`、`src/model/`）已彻底移除；renderer-3d 所需的 units/vessels/models/shards/thumbnails 与音频 mixer/patches/scenes 已分别迁入 `src/renderer-3d/` 与 `src/audio/`，`src/main.tsx` 只加载 `src/app-v2/`。

## 打开实验台

```sh
npm ci
npm run dev             # 本地开发服务
npm run build           # 生成离线单文件 dist/index.html
npm run package:offline # 构建并生成离线 ZIP（需要 zip）
```

在线部署或离线使用说明见 [在线运行与部署](docs/在线运行与部署.md) 与 [离线使用与数据保存](docs/离线使用.md)。项目根目录的 `index.html` 是 Vite 开发入口；离线请打开 `dist/index.html`。

## 自动检查与测试门禁

```sh
npm test                # Vitest：core-sim 守恒/分析化学/物理 + renderer-3d + audio + v2 运行时/台面/面板/生态/插件/架构边界
npm run check           # TypeScript 类型检查
npm run test:browser    # 对已构建离线 HTML 的 v2 Playwright 回归（18 步；需先 build；优先硬件 Vulkan WebGL，无 GPU 时回退 SwiftShader）
npm run test:audio      # 离线双声道音色/时序/峰值验收
npm run verify          # 单元测试 + 构建 + 音频验收/浏览器回归（并行）
npm run verify:fast     # 快速门禁：TypeScript 类型检查 + 单元测试（约 10 秒，不含浏览器/音频）
```

浏览器回归依赖本机 Chrome/Chromium（Playwright 的 `playwright-core` 不内置浏览器）。可用 `CHROME_PATH` 指定可执行文件；Linux 存在 `/dev/dri/renderD128` 时默认走 ANGLE/Vulkan 硬件渲染，无 GPU 机器会自动回退 SwiftShader，也可设置 `NBLAB_SOFTWARE_GL=1` 强制软件渲染以复现时序问题。

测试矩阵对应 Design Doc 05 四层门禁：
1. **化学守恒不变量**：旧 699 + 新规则原子/电荷守恒、所有物质的量非负；有机规则专项。
2. **分析化学基准**：HCl/NaOH、HAc/NaOH、HCl/NH₃·H₂O、Na₂CO₃/HCl 滴定曲线误差 < 0.05 pH；H₂SO₄ 质量分数与密度表校准。
3. **物理与状态机回归**：气密性水柱、倒吸炸裂、无石棉网裂损、倒放 CO₂ 漏气、I₂ 萃取、毒气暴露可逆、酸入水放热、无漏斗拒绝过滤、坏档隔离、深拷贝与方向键支架联动等。
4. **渲染与资源治理**：体积积分/水平面/光学/粒子池/晶体均摊/Context Lost 状态机/资源 dispose 回归；缩略图单上下文与缓存上限。
5. **架构边界**：`tests/architecture-v2.test.ts` 校验 `core-sim` 零 React/DOM/Three/UI 依赖、`renderer-3d`/`audio` 不反向依赖 v2 或已删除的 v1 目录、v2 台面不 import 旧 v1 运行时、状态源为 `WorldState`、只使用 `zhiwei.v2.*` 存储、插件注册进入线上物种/规则表；旧 `app-ui/components/model` 目录必须不存在。
6. **v2 端到端**：`tests/browser-v2.mjs`（默认 `test:browser`）覆盖 416 试剂、AgCl 沉淀、倾倒、加热、撤销重做、保存重载、控制台/归档/分享、任务、插件安装卸载、传感器、报告、设置、手机抽屉与无 WebGL 降级；`tests/app-v2-*.test.ts` 覆盖运行时、台面、面板、生态与插件热注册。

## 目录结构

```text
src/
├── core-sim/      纯 TS 仿真内核与数据（catalog / solvers / graph / compliance / sensors / tasks / plugins / schema / world）
├── renderer-3d/   Three.js 真物理渲染、GPU 粒子、晶体与微观视图、单上下文缩略图；
│                  以及 v2 所需 3D 基础模块（units / vessels / models / shards / thumbnails / types）
├── audio/         SimEvent → WebAudio 声景导演与程序化音效（index / director / mixer / patches / scenes）
└── app-v2/        v2 应用：state(WorldState store/命令/选择器/姿态/持久化/模拟) · bench · panels · ecosystem · App
```

更详细的重构映射见 [架构重构说明](docs/架构重构说明.md)，交互参考见 [NB 交互对照](docs/NB-交互对照.md)，通用规则维护见 [通用规则机制](docs/通用规则机制.md)。器材/试剂/反应清单见 `docs/*.csv`。

> 仿真现象与数值为教学模型输出，不用于判断真实实验可行性与安全。真实实验请严格遵守实验室规范并在教师指导下进行。

## 许可证

本项目以 **GNU Lesser General Public License v3.0（LGPL-3.0）** 发布，许可证全文见 [LICENSE](LICENSE)；LGPL-3.0 引用的 GNU GPL v3.0 全文见 [COPYING](COPYING)。第三方依赖的许可证声明见 [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)。
