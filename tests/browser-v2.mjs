// node tests/browser-v2.mjs — 知微化学 2.0 v2 端到端回归（针对构建后的 dist/index.html，离线 file://）
// 优先硬件 Vulkan（ANGLE Vulkan），无 DRM render node 时回退 SwiftShader；NBLAB_SOFTWARE_GL=1 可强制软件渲染。
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'

const executablePath =
  process.env.CHROME_PATH ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/google/chrome/chrome', '/usr/local/bin/google-chrome'].find(existsSync)
const forceSoftware = process.env.NBLAB_SOFTWARE_GL === '1'
const hasRenderNode = process.platform === 'linux' && existsSync('/dev/dri/renderD128')
const glArgs = (software) => [
  '--no-sandbox',
  '--ozone-platform=headless',
  ...(software
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : ['--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan']),
]
async function launchBrowser() {
  const modes = forceSoftware ? [true] : hasRenderNode ? [false, true] : [false]
  let lastError
  for (const software of modes) {
    let browser
    try {
      browser = await chromium.launch({ executablePath, args: glArgs(software) })
      const probe = await browser.newPage()
      const ok = await probe.evaluate(() => {
        try {
          const canvas = document.createElement('canvas')
          const gl = canvas.getContext('webgl2')
          if (!gl) return false
          const ext = gl.getExtension('WEBGL_debug_renderer_info')
          const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
          return typeof renderer === 'string' && renderer.length > 0
        } catch {
          return false
        }
      })
      await probe.close()
      if (ok) {
        console.log(`Chromium WebGL mode: ${software ? 'SwiftShader (software)' : 'hardware/Vulkan'}`)
        return browser
      }
      await browser.close()
    } catch (error) {
      lastError = error
      await browser?.close().catch(() => {})
    }
  }
  throw lastError ?? new Error('无法启动支持 WebGL 2 的 Chromium')
}

const pageUrl = new URL('../dist/index.html', import.meta.url).href
const browser = await launchBrowser()
const results = []
async function step(name, fn) {
  const started = Date.now()
  try {
    await fn()
    results.push({ name, ok: true })
    console.log(`  ✓ ${name} (${Date.now() - started} ms)`)
  } catch (error) {
    results.push({ name, ok: false })
    console.error(`  ✗ ${name}: ${error instanceof Error ? error.message : String(error)}`)
    throw error
  }
}

const p = await browser.newPage({ offline: true, viewport: { width: 1366, height: 820 } })
p.setDefaultTimeout(30000) // 软件渲染（SwiftShader）下首次编译着色器可能阻塞数秒，超时留足余量
const errors = []
p.on('pageerror', (error) => {
  errors.push(`pageerror: ${error.message}`)
  console.error('[pageerror]', error.message)
})
p.on('console', (message) => {
  if (message.type() === 'error') {
    errors.push(`console: ${message.text()}`)
    console.error('[console.error]', message.text())
  }
})

const getWorld = (page = p) => page.evaluate(() => JSON.parse(localStorage.getItem('zhiwei.v2.workbench') || 'null'))
async function waitWorld(expr, arg = null, page = p, timeout = 20000) {
  await page.waitForFunction(
    ({ source, arg }) => {
      let world = null
      try {
        world = JSON.parse(localStorage.getItem('zhiwei.v2.workbench') || 'null')
      } catch {
        world = null
      }
      // eslint-disable-next-line no-new-func
      const fn = new Function('w', 'arg', `return (${source})(w, arg)`)
      return !!fn(world, arg)
    },
    { source: expr.toString(), arg },
    { timeout },
  )
  return getWorld(page)
}

const click = async (selector, page = p) => {
  const locator = page.locator(selector).first()
  await locator.waitFor({ state: 'visible' })
  await locator.click()
}
const supplyTab = async (tab, page = p) => {
  await click(`.v2-supply [data-v2-action="supply-tab-${tab}"]`, page)
}
const selectVessel = async (id, page = p) => {
  const hit = page.locator(`.v2-bench [data-v2-id="${id}"]`).first()
  await hit.waitFor({ state: 'visible' })
  await hit.click()
  await page.waitForFunction(
    (vesselId) => {
      const el = document.querySelector(`.v2-bench [data-v2-id="${vesselId}"]`)
      return el?.getAttribute('data-selected') === 'true' || el?.getAttribute('aria-pressed') === 'true'
    },
    id,
  )
}
const pickReagentCard = async (speciesId, page = p) => {
  await supplyTab('reagents', page)
  const card = page.locator(`.v2-supply [data-v2-action="add-reagent"][data-species-id="${speciesId}"]`).first()
  await card.waitFor({ state: 'attached' })
  await card.scrollIntoViewIfNeeded()
  await card.click({ force: true })
  await page.waitForSelector('.v2-modal', { state: 'visible' })
}
const fillAndConfirmAdd = async ({ amount, conc } = {}, page = p) => {
  const modal = page.locator('.v2-modal').first()
  if (amount !== undefined) {
    const amountInput = modal.locator('input[type="number"]').first()
    await amountInput.fill(String(amount))
  }
  if (conc !== undefined) {
    const concInput = modal.locator('input[aria-label="浓度（mol/L）"]')
    if (await concInput.count()) await concInput.fill(String(conc))
  }
  await page.locator('[data-v2-action="add-species-confirm"]').click()
  await page.waitForSelector('.v2-modal', { state: 'detached' })
}

try {
  await step('页面加载：App 挂载，v2 台面 / 试剂面板 / 属性面板可见', async () => {
    await p.goto(pageUrl, { waitUntil: 'load' })
    await p.waitForSelector('.v2-app')
    await p.waitForSelector('.v2-bench')
    assert.equal(await p.locator('.v2-app').isVisible(), true)
    assert.equal(await p.locator('.v2-bench').isVisible(), true)
    assert.equal(await p.locator('.v2-supply').isVisible(), true)
    assert.equal(await p.locator('.v2-inspector').isVisible(), true)
    assert.equal(await p.locator('.v2-bench').getAttribute('data-webgl'), 'ok')
    assert.equal(await p.locator('.v2-bench [data-v2-id]').count(), 0, '初始应为空实验台')
  })

  await step('试剂面板：切换到试剂 tab，416 种试剂可见（含有机/配套）', async () => {
    await supplyTab('reagents')
    await p.waitForSelector('.v2-reagentGrid [data-v2-action="add-reagent"]')
    const count = await p.locator('.v2-reagentGrid [data-v2-action="add-reagent"]').count()
    assert.ok(count >= 400, `试剂卡片数量应 ≥400，实际 ${count}`)
    const supplyText = await p.locator('.v2-supply').innerText()
    assert.match(supplyText, /共\s*416\s*种/, '应显示 416 种试剂计数')
    assert.equal(await p.locator('.v2-supply [data-species-id="CH3COOC2H5"]').count() > 0, true, '应包含乙酸乙酯')
  })

  await step('空台引导：添加烧杯 → 加水 40 mL → 加 NaCl 溶液 20 mL (0.1 M)', async () => {
    await click('[data-v2-action="empty-add-beaker"]')
    await waitWorld((w) => w && w.vessels.length === 1 && w.vessels[0].key === 'beaker')
    await p.waitForSelector('.v2-bench [data-v2-id="1"]')
    await pickReagentCard('H2O')
    assert.match(await p.locator('.v2-modal').innerText(), /水/)
    await fillAndConfirmAdd({ amount: 40 })
    await waitWorld((w) => w.vessels[0].chem.aqueous && w.vessels[0].chem.aqueous.volumeMl >= 39.9)
    await pickReagentCard('NaCl')
    await fillAndConfirmAdd({ amount: 20, conc: 0.1 })
    await waitWorld((w) => (w.vessels[0].chem.aqueous?.species?.NaCl ?? 0) > 1)
    const after = await getWorld()
    assert.ok(after.vessels[0].chem.aqueous.volumeMl >= 59.9, '烧杯应约有 60 mL 液体')
  })

  await step('加入 AgNO3：出现白色沉淀日志/事件（AgCl）', async () => {
    await pickReagentCard('AgNO3')
    await fillAndConfirmAdd({ amount: 10, conc: 0.1 })
    await waitWorld((w) => (w.vessels[0].chem.solids || []).some((solid) => solid.speciesId === 'AgCl' && solid.mmol > 0.1))
    // 取消选中后属性面板显示完整实验日志，确认沉淀现象已写入日志
    await p.keyboard.press('Escape')
    await p.waitForFunction(() => {
      const text = document.querySelector('.v2-inspector')?.innerText ?? ''
      return /沉淀|氯化银/.test(text)
    })
    const inspectorText = await p.locator('.v2-inspector').innerText()
    assert.match(inspectorText, /沉淀|氯化银/)
  })

  await step('倾倒：添加第二只烧杯，将 10 mL 液体倒入其中', async () => {
    await supplyTab('apparatus')
    const beakerBtn = p.locator('.v2-supply [data-v2-action="add-apparatus"][aria-label="添加器材：烧杯"]').first()
    await beakerBtn.waitFor({ state: 'attached' })
    await beakerBtn.click({ force: true })
    await waitWorld((w) => w.vessels.length === 2 && w.vessels[1].key === 'beaker')
    await p.waitForSelector('.v2-bench [data-v2-id="2"]')
    const beforePour = await getWorld()
    const sourceBefore = beforePour.vessels[0].chem.aqueous.volumeMl
    await selectVessel(1)
    await click('[data-v2-action="open-pour"]')
    await p.waitForSelector('.v2-modal')
    await p.locator('.v2-modal select[aria-label="目标容器"]').selectOption('2')
    await p.locator('.v2-modal input[aria-label="倾倒体积（毫升）"]').fill('10')
    await click('[data-v2-action="transfer-confirm"]')
    await p.waitForSelector('.v2-modal', { state: 'detached' })
    await waitWorld((w) => w.vessels[1].chem.aqueous && w.vessels[1].chem.aqueous.volumeMl > 5)
    const after = await getWorld()
    const sourceAfter = after.vessels[0].chem.aqueous.volumeMl
    assert.ok(sourceAfter < sourceBefore - 5 && sourceAfter > 50, `源烧杯液体应减少约 10 mL（倒前 ${sourceBefore.toFixed(1)} → 倒后 ${sourceAfter.toFixed(1)}）`)
    assert.ok(after.vessels[1].chem.aqueous.volumeMl > 5, '目标烧杯应有倾倒后的液体')
    assert.ok(['NaCl', 'AgNO3', 'NaNO3'].some((id) => (after.vessels[1].chem.aqueous.species[id] ?? 0) > 0), '目标烧杯应含倾倒后的溶质')
  })

  await step('加热与撤销/重做：加热所选烧杯，undo 恢复未加热，redo 恢复加热', async () => {
    await selectVessel(2)
    await click('[data-v2-action="toggle-heat"]')
    await waitWorld((w) => w.vessels[1].heat && w.vessels[1].heat.active === true)
    await p.waitForFunction(() => /加热中|正在加热/.test(document.querySelector('.v2-benchTop')?.textContent ?? ''))
    await click('.v2-header [data-v2-action="undo"]')
    await waitWorld((w) => !(w.vessels[1].heat && w.vessels[1].heat.active === true))
    await click('.v2-header [data-v2-action="redo"]')
    await waitWorld((w) => w.vessels[1].heat && w.vessels[1].heat.active === true)
  })

  await step('搜索有机试剂“乙酸乙酯”：筛出 CH3COOC2H5 并能打开添加对话框', async () => {
    await supplyTab('reagents')
    const search = p.locator('.v2-supply input[aria-label="搜索试剂"]')
    await search.fill('乙酸乙酯')
    await p.waitForFunction(() => {
      const cards = [...document.querySelectorAll('.v2-supply [data-v2-action="add-reagent"]')]
      return cards.length > 0 && cards.length < 40 && cards.some((card) => card.getAttribute('data-species-id') === 'CH3COOC2H5')
    })
    await p.locator('.v2-supply [data-v2-action="add-reagent"][data-species-id="CH3COOC2H5"]').click()
    await p.waitForSelector('.v2-modal')
    const modalText = await p.locator('.v2-modal').innerText()
    assert.match(modalText, /乙酸乙酯/)
    await click('[data-v2-action="add-species-cancel"]')
    await p.waitForSelector('.v2-modal', { state: 'detached' })
    await search.fill('')
  })

  await step('保存到 v2 localStorage 并重载恢复（器材/液体/加热状态）', async () => {
    await click('.v2-header [data-v2-action="save"]')
    await p.waitForFunction(() => (document.querySelector('.v2-saveState')?.textContent ?? '').includes('已保存'))
    const saved = await getWorld()
    assert.ok(saved && saved.vessels.length === 2, '保存后 localStorage 应有 2 件器材')
    const savedName = saved.name
    await p.reload({ waitUntil: 'load' })
    await p.waitForSelector('.v2-app')
    await p.waitForSelector('.v2-bench [data-v2-id="1"]')
    await p.waitForSelector('.v2-bench [data-v2-id="2"]')
    const restored = await getWorld()
    assert.equal(restored.vessels.length, 2)
    assert.equal(restored.name, savedName)
    assert.ok((restored.vessels[1].heat?.active ?? false) === true, '重载后应恢复加热状态')
    assert.ok(restored.vessels[0].chem.aqueous.volumeMl > 40)
  })

  let shareUrl = ''
  await step('控制台：打开对话框，导出/保存归档/新建/导入 JSON/生成分享链接/打开归档', async () => {
    await click('.v2-header [data-v2-action="open-console"]')
    await p.waitForSelector('.v2-dialog--console')
    assert.equal(await p.locator('.v2-dialog--console').getAttribute('role'), 'dialog')
    assert.match(await p.locator('.v2-dialog--console').getAttribute('aria-labelledby') ?? '', /console/)
    const json1 = await p.locator('[data-v2-role="console-json"]').inputValue()
    assert.match(json1, /"schemaVersion": 2/)
    const savedName = (await getWorld()).name
    assert.ok(json1.includes(savedName), 'JSON 文本应包含实验名称')

    // 保存归档
    await click('[data-v2-action="console-save"]')
    await p.waitForSelector('[data-v2-role="archive-item"]')
    assert.equal(await p.locator('[data-v2-role="archive-item"]').count(), 1)
    const archiveText = await p.locator('[data-v2-role="archive-item"]').first().innerText()
    assert.ok(archiveText.includes(savedName) || archiveText.includes('实验') || archiveText.length > 0)
    const storedArchives = await p.evaluate(() => JSON.parse(localStorage.getItem('zhiwei.v2.archives') || '[]'))
    assert.equal(storedArchives.length, 1, '归档应写入 zhiwei.v2.archives')
    assert.equal(storedArchives[0].world.vessels.length, 2)

    // 新建空实验
    await p.locator('.v2-dialog--console input[aria-label="新实验名称"]').fill('导入测试')
    await click('[data-v2-action="console-new"]')
    await waitWorld((w) => w.vessels.length === 0 && w.name === '导入测试')

    // 导入刚保存的 JSON
    await p.locator('[data-v2-role="console-json"]').fill(json1)
    await click('[data-v2-action="console-import"]')
    await waitWorld((w) => w.vessels.length === 2 && w.name === '导入测试' ? false : w.vessels.length === 2)
    const importStatus = await p.locator('[data-v2-role="console-status"]').innerText()
    assert.match(importStatus, /已导入/)

    // 导出 JSON（下载 + 状态提示）
    await click('[data-v2-action="console-export"]')
    await p.waitForFunction(() => /已导出 JSON/.test(document.querySelector('[data-v2-role="console-status"]')?.textContent ?? ''))

    // 生成分享链接（写入地址栏 hash）
    await click('[data-v2-action="console-share"]')
    await p.waitForSelector('[data-v2-role="share-url"]')
    shareUrl = await p.locator('[data-v2-role="share-url"]').inputValue()
    assert.ok(shareUrl.includes('#v2='), `分享链接应包含 #v2= hash：${shareUrl.slice(0, 80)}`)
    const hashInBar = await p.evaluate(() => location.hash)
    assert.ok(hashInBar.startsWith('#v2='), '地址栏 hash 应同步写入')

    // 归档打开：先新建空实验，再从归档恢复
    await click('[data-v2-action="console-new"]')
    await waitWorld((w) => w.vessels.length === 0)
    await click('[data-v2-action="archive-open"]')
    await waitWorld((w) => w.vessels.length === 2)
    const openStatus = await p.locator('[data-v2-role="console-status"]').innerText()
    assert.match(openStatus, /已打开归档/)
    await click('[data-v2-action="dialog-close"]')
    await p.waitForSelector('.v2-dialog--console', { state: 'detached' })
    // 清掉控制台写入地址栏的分享 hash，避免后续 reload 触发分享载入（分享启动由独立页面覆盖）
    await p.evaluate(() => history.replaceState(null, '', location.pathname + location.search))
  })

  await step('分享链接启动：新页面打开 #v2= 链接自动载入实验并清除 hash', async () => {
    assert.ok(shareUrl, '上一步应已生成分享链接')
    const shared = await browser.newPage({ offline: true, viewport: { width: 1280, height: 760 } })
    shared.setDefaultTimeout(30000)
    await shared.goto(shareUrl, { waitUntil: 'load' })
    await shared.waitForSelector('.v2-app')
    // 提示 toast 3.2s 自动消失；软件渲染较慢时可能已错过，因此作为尽力检查（核心断言是自动载入 + 清 hash）
    let noticeText = ''
    try {
      await shared.waitForSelector('.v2-notice', { timeout: 5000 })
      noticeText = await shared.locator('.v2-notice').innerText()
    } catch {
      noticeText = ''
    }
    await waitWorld((w) => w.vessels.length === 2, null, shared)
    await shared.waitForFunction(() => location.hash === '', null, { timeout: 10000 })
    await shared.waitForSelector('.v2-bench [data-v2-id="1"]')
    if (noticeText) assert.match(noticeText, /分享/, `应提示已从分享链接载入，实际：${noticeText}`)
    await shared.close()
  })

  await step('任务面板：≥5 个任务、提示、一键准备载入演示世界、当前任务实时状态', async () => {
    await click('.v2-header [data-v2-action="open-tasks"]')
    await p.waitForSelector('.v2-dialog--tasks')
    const cards = p.locator('[data-v2-role="task-card"]')
    assert.ok((await cards.count()) >= 5, `任务卡片应 ≥5，实际 ${await cards.count()}`)
    assert.equal(await p.locator('[data-v2-role="task-card"][data-v2-task-id="acid-base-ph"]').count(), 1)
    // 查看提示
    await click('[data-v2-task-id="filtration-salt"] [data-v2-action="task-hint"]')
    await p.waitForSelector('[data-v2-role="task-hints"]')
    assert.match(await p.locator('[data-v2-role="task-hints"]').innerText(), /过滤|滤纸/)
    // 一键准备：酸碱中和演示（loadDemo）
    await click('[data-v2-action="task-prepare"][data-v2-task-id="acid-base-ph"]')
    await p.waitForSelector('.v2-dialog--tasks', { state: 'detached' })
    const demo = await waitWorld((w) => w.taskId === 'acid-base-ph' && w.vessels.length >= 3)
    assert.equal(demo.vessels.length, 3, '滴定演示应有 3 件器材')
    await p.waitForSelector('.v2-bench [data-v2-id="1"]')
    // 重新打开：当前任务与实时进度可见
    await click('.v2-header [data-v2-action="open-tasks"]')
    await p.waitForSelector('.v2-dialog--tasks')
    const activeText = await p.locator('[data-v2-role="task-active"]').innerText()
    assert.match(activeText, /当前任务/)
    assert.match(activeText, /酸碱中和/)
    assert.ok((await p.locator('[data-v2-role="task-rule"]').count()) >= 6, '每个任务都应有验收条件列表')
    await click('[data-v2-action="dialog-close"]')
    await p.waitForSelector('.v2-dialog--tasks', { state: 'detached' })
  })

  await step('插件：校验示例包 → 安装 → 详细错误示例 → 重载恢复 → 卸载', async () => {
    await click('.v2-header [data-v2-action="open-plugins"]')
    await p.waitForSelector('.v2-dialog--plugins')
    const initialJson = await p.locator('[data-v2-role="plugin-json"]').inputValue()
    assert.ok(initialJson.includes('v2-demo-neutralization'), '默认应填入示例插件包')
    await click('[data-v2-action="plugin-validate"]')
    await p.waitForFunction(() => /校验通过/.test(document.querySelector('[data-v2-role="plugin-status"]')?.textContent ?? ''))
    await click('[data-v2-action="plugin-install"]')
    await p.waitForSelector('[data-v2-role="plugin-installed-item"]')
    assert.equal(await p.locator('[data-v2-role="plugin-installed-item"]').count(), 1)
    assert.match(await p.locator('[data-v2-role="plugin-installed-item"]').innerText(), /酸碱中和（演示包）/)
    const pluginStore = await p.evaluate(() => JSON.parse(localStorage.getItem('zhiwei.v2.plugins') || '[]'))
    assert.equal(pluginStore.length, 1)
    assert.equal(pluginStore[0].packId, 'v2-demo-neutralization')
    // 错误示例包 → 详细校验信息
    await click('[data-v2-action="plugin-fill-invalid"]')
    await click('[data-v2-action="plugin-validate"]')
    await p.waitForSelector('[data-v2-role="plugin-errors"]')
    const errText = await p.locator('[data-v2-role="plugin-errors"]').innerText()
    assert.match(errText, /校验失败/)
    assert.match(errText, /物种 ID 重复/)
    assert.match(errText, /未知物种/)
    await click('[data-v2-action="dialog-close"]')
    await p.waitForSelector('.v2-dialog--plugins', { state: 'detached' })
    // 重载后恢复插件包
    await p.reload({ waitUntil: 'load' })
    await p.waitForSelector('.v2-app')
    await p.waitForSelector('.v2-bench [data-v2-id="1"]')
    await click('.v2-header [data-v2-action="open-plugins"]')
    await p.waitForSelector('[data-v2-role="plugin-installed-item"]')
    assert.equal(await p.locator('[data-v2-role="plugin-installed-item"]').count(), 1, '重载后应从本机恢复已安装插件')
    await click('[data-v2-action="plugin-uninstall"]')
    await p.waitForSelector('[data-v2-role="plugin-installed-empty"]')
    assert.equal(await p.locator('[data-v2-role="plugin-installed-item"]').count(), 0)
    await click('[data-v2-action="dialog-close"]')
    await p.waitForSelector('.v2-dialog--plugins', { state: 'detached' })
  })

  await step('传感器：通道曲线、开始采样、CSV/SVG 导出预览', async () => {
    await click('.v2-header [data-v2-action="open-sensors"]')
    await p.waitForSelector('.v2-dialog--sensors')
    await p.waitForSelector('[data-v2-role="sensor-channel"]')
    const channelCount = await p.locator('[data-v2-role="sensor-channel"]').count()
    assert.ok(channelCount >= 1, `应有传感器通道，实际 ${channelCount}`)
    await p.locator('[data-v2-role="sensor-kind"]').selectOption('temperature')
    await click('[data-v2-action="sensor-toggle"]')
    await p.waitForFunction(() => !!document.querySelector('[data-v2-role="sensor-chart"] svg'), null, { timeout: 20000 })
    await p.waitForFunction(() => document.querySelectorAll('[data-v2-role="sensor-latest"]').length >= 1)
    await p.waitForFunction(() => {
      const text = document.querySelector('[data-v2-role="sensor-channel-list"]')?.textContent ?? ''
      return /temperature:1|温度/.test(text)
    }, null, { timeout: 20000 })
    await click('[data-v2-action="sensor-export-csv"]')
    await p.waitForSelector('[data-v2-role="sensor-export-preview"]')
    const csvPreview = await p.locator('[data-v2-role="sensor-export-preview"]').innerText()
    assert.match(csvPreview, /t_ms/)
    assert.match(csvPreview, /temperature:1/)
    await click('[data-v2-action="sensor-export-svg"]')
    await p.waitForFunction(() => (document.querySelector('[data-v2-role="sensor-export-preview"]')?.textContent ?? '').includes('<svg'))
    const svgPreview = await p.locator('[data-v2-role="sensor-export-preview"]').innerText()
    assert.match(svgPreview, /polyline|<circle/)
    const toggleLabel = await p.locator('[data-v2-action="sensor-toggle"]').getAttribute('aria-label')
    if (toggleLabel === '停止采样') await click('[data-v2-action="sensor-toggle"]')
    await click('[data-v2-action="dialog-close"]')
    await p.waitForSelector('.v2-dialog--sensors', { state: 'detached' })
  })

  await step('实验报告：预览含器材/日志/合规/传感器与任务，Markdown 源码、复制与下载', async () => {
    await click('.v2-header [data-v2-action="open-report"]')
    await p.waitForSelector('.v2-dialog--report')
    const preview = await p.locator('[data-v2-role="report-preview"]').innerText()
    assert.match(preview, /实验报告/)
    assert.match(preview, /实验目的与任务/)
    assert.match(preview, /实验器材与试剂/)
    assert.match(preview, /实验步骤与现象记录/)
    assert.match(preview, /合规与安全记录/)
    assert.match(preview, /传感器数据/)
    assert.match(preview, /任务完成情况/)
    assert.match(preview, /实验结论与反思/)
    const markdown = await p.locator('[data-v2-role="report-markdown"]').textContent()
    assert.ok(markdown && markdown.length > 200, 'Markdown 源码应非空')
    assert.match(markdown, /## 1\. 实验目的与任务/)
    assert.match(markdown, /# 知微化学 2\.0 · 实验报告/)
    await click('[data-v2-action="report-refresh"]')
    await p.waitForFunction(() => /已刷新/.test(document.querySelector('[data-v2-role="report-status"]')?.textContent ?? ''))
    await click('[data-v2-action="report-copy-md"]')
    await p.waitForFunction(() => /已复制|复制失败/.test(document.querySelector('[data-v2-role="report-status"]')?.textContent ?? ''))
    await click('[data-v2-action="report-download-md"]')
    await p.waitForFunction(() => /已下载/.test(document.querySelector('[data-v2-role="report-status"]')?.textContent ?? ''))
    assert.equal(await p.locator('[data-v2-action="report-print"]').isVisible(), true)
    await click('[data-v2-action="dialog-close"]')
    await p.waitForSelector('.v2-dialog--report', { state: 'detached' })
  })

  await step('设置：主题/动效/背景/爆炸时长/方程符号/科学计数法/钴玻璃持久化，进入新手引导', async () => {
    await click('.v2-header [data-v2-action="open-settings"]')
    await p.waitForSelector('.v2-dialog--settings')
    await click('[data-v2-action="setting-theme-dark"]')
    await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
    await click('[data-v2-action="setting-theme-light"]')
    await p.waitForFunction(() => !document.documentElement.dataset.theme)
    await click('[data-v2-action="setting-reduced-motion"]')
    await p.waitForFunction(() => document.querySelector('.v2-app')?.getAttribute('data-reduced-motion') === 'true')
    await click('[data-v2-action="setting-reduced-motion"]')
    await click('[data-v2-action="setting-bg-paper"]')
    await p.waitForFunction(() => document.documentElement.dataset.v2Bg === 'paper')
    await p.locator('[data-v2-action="setting-explosion"]').fill('1200')
    await click('[data-v2-action="setting-eq-ascii"]')
    await click('[data-v2-action="setting-sci"]')
    await click('[data-v2-action="setting-cobalt"]')
    await p.waitForSelector('[data-v2-role="cobalt-glass"]')
    const extras = await p.evaluate(() => JSON.parse(localStorage.getItem('zhiwei.v2.settings') || '{}'))
    assert.equal(extras.background, 'paper')
    assert.equal(extras.equationSymbols, 'ascii')
    assert.equal(extras.scientificNotation, true)
    assert.equal(extras.cobaltGlass, true)
    assert.equal(extras.explosionDurationMs, 1200)
    await click('[data-v2-action="setting-cobalt"]')
    await p.waitForSelector('[data-v2-role="cobalt-glass"]', { state: 'detached' })
    // 重新查看新手引导（不自动弹出，由入口进入）
    await click('[data-v2-action="setting-onboarding"]')
    await p.waitForSelector('.v2-dialog--onboarding')
    assert.match(await p.locator('[data-v2-role="onboarding-step"]').innerText(), /欢迎/)
    await click('[data-v2-action="onboarding-next"]')
    await p.waitForFunction(() => /摆放器材/.test(document.querySelector('[data-v2-role="onboarding-step"]')?.textContent ?? ''))
    await click('[data-v2-action="onboarding-prev"]')
    await p.waitForFunction(() => /欢迎/.test(document.querySelector('[data-v2-role="onboarding-step"]')?.textContent ?? ''))
    await click('[data-v2-action="onboarding-skip"]')
    await p.waitForSelector('.v2-dialog--onboarding', { state: 'detached' })
    assert.equal(await p.evaluate(() => localStorage.getItem('zhiwei.v2.onboarded')), '1')
  })

  await step('帮助：快捷键与使用帮助、从帮助再次进入引导', async () => {
    await click('.v2-header [data-v2-action="open-help"]')
    await p.waitForSelector('.v2-dialog--help')
    const helpText = await p.locator('.v2-dialog--help').innerText()
    assert.match(helpText, /快捷键/)
    assert.match(helpText, /Ctrl/)
    assert.match(helpText, /使用帮助/)
    assert.match(helpText, /新手引导/)
    await click('[data-v2-action="help-onboarding"]')
    await p.waitForSelector('.v2-dialog--onboarding')
    await click('[data-v2-action="onboarding-skip"]')
    await p.waitForSelector('.v2-dialog--onboarding', { state: 'detached' })
  })

  await step('手机 390×844：抽屉按钮开合器材/属性侧栏', async () => {
    const m = await browser.newPage({ offline: true, viewport: { width: 390, height: 844 } })
    m.setDefaultTimeout(30000)
    await m.goto(pageUrl, { waitUntil: 'load' })
    await m.waitForSelector('.v2-app')
    const supplyBtn = m.locator('.v2-header [data-v2-action="drawer-supply"]')
    const inspectorBtn = m.locator('.v2-header [data-v2-action="drawer-inspector"]')
    assert.equal(await supplyBtn.isVisible(), true, '手机端应显示器材抽屉按钮')
    assert.equal(await inspectorBtn.isVisible(), true, '手机端应显示属性抽屉按钮')
    await supplyBtn.click()
    await m.waitForSelector('.v2-main .v2-left.isOpen')
    await m.waitForTimeout(320)
    const leftBox = await m.locator('.v2-main .v2-left').boundingBox()
    assert.ok(leftBox && leftBox.x >= -2 && leftBox.x + leftBox.width <= 392, `器材抽屉应在视口内：${JSON.stringify(leftBox)}`)
    assert.equal(await m.locator('.v2-supply').isVisible(), true)
    // 抽屉打开时由遮罩层接管点击（header 被遮罩覆盖），点击遮罩关闭
    await m.locator('.v2-drawerCover').dispatchEvent('click')
    await m.waitForFunction(() => !document.querySelector('.v2-main .v2-left')?.classList.contains('isOpen'))
    await m.waitForSelector('.v2-drawerCover', { state: 'detached' })
    await m.waitForTimeout(320)
    await inspectorBtn.click()
    await m.waitForSelector('.v2-main .v2-right.isOpen')
    await m.waitForTimeout(320)
    const rightBox = await m.locator('.v2-main .v2-right').boundingBox()
    assert.ok(rightBox && rightBox.x >= -2 && rightBox.x + rightBox.width <= 392, `属性抽屉应在视口内：${JSON.stringify(rightBox)}`)
    assert.equal(await m.locator('.v2-inspector').isVisible(), true)
    await m.locator('.v2-drawerCover').dispatchEvent('click')
    await m.waitForFunction(() => !document.querySelector('.v2-main .v2-right')?.classList.contains('isOpen'))
    await m.waitForSelector('.v2-drawerCover', { state: 'detached' })
    await m.close()
  })

  await step('无 WebGL 降级：显示 .webglGate，可进入 2D 降级模式并继续添加器材', async () => {
    const g = await browser.newPage({ offline: true, viewport: { width: 1280, height: 760 } })
    g.setDefaultTimeout(30000)
    await g.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (typeof type === 'string' && type.toLowerCase().includes('webgl')) return null
        return original.apply(this, [type, ...args])
      }
    })
    await g.goto(pageUrl, { waitUntil: 'load' })
    await g.waitForSelector('.v2-app')
    await g.waitForSelector('.webglGate', { timeout: 30000 })
    const gate = g.locator('.webglGate')
    assert.equal(await gate.isVisible(), true)
    assert.match(await gate.innerText(), /3D 实验台无法渲染|WebGL/)
    await g.locator('[data-v2-action="webgl-fallback"]').click()
    await g.waitForSelector('.v2-fallbackBar')
    assert.match(await g.locator('.v2-fallbackBar').innerText(), /2D 降级模式/)
    await g.locator('[data-v2-action="empty-add-beaker"]').click()
    await g.waitForSelector('.v2-bench [data-v2-id="1"]')
    assert.equal(await g.locator('.v2-bench [data-v2-id="1"]').isVisible(), true)
    await g.close()
  })

  assert.deepEqual(errors, [], `页面不应出现未处理的错误：\n${errors.join('\n')}`)
  console.log(`\nbrowser-v2 全部通过：${results.length} 个步骤（桌面 v2 台面/试剂/沉淀/倾倒/加热/搜索/撤销重做/保存恢复/控制台/分享/任务/插件/传感器/报告/设置/引导/帮助 + 手机抽屉 + 无 WebGL 降级）`)
} catch (error) {
  try {
    await p.screenshot({ path: '/tmp/browser-v2-failure.png', animations: 'disabled' })
    console.error('失败截图已保存：/tmp/browser-v2-failure.png')
  } catch {
    /* ignored */
  }
  console.error('browser-v2 失败：', error instanceof Error ? error.stack || error.message : String(error))
  process.exitCode = 1
} finally {
  await browser.close().catch(() => {})
}
