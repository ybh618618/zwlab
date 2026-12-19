import { chromium } from 'playwright-core'
import { build } from 'vite'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const executablePath =
  process.env.CHROME_PATH ||
  [
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
    '/opt/google/chrome/chrome',
    '/usr/local/bin/google-chrome',
  ].find(existsSync)
const result = await build({
  configFile: false,
  logLevel: 'silent',
  build: {
    write: false,
    lib: {
      entry: fileURLToPath(new URL('./audio-render.ts', import.meta.url)),
      name: 'AudioChecks',
      formats: ['iife'],
    },
  },
})
const chunk = result[0].output.find((file) => file.type === 'chunk')
const hasRenderNode = process.platform === 'linux' && existsSync('/dev/dri/renderD128')
const browser = await chromium.launch({
  executablePath,
  args: [
    '--no-sandbox',
    '--ozone-platform=headless',
    ...(hasRenderNode
      ? ['--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan']
      : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
  ],
})
try {
  const p = await browser.newPage({ offline: true })
  await p.addScriptTag({ content: chunk.code })
  const m = await p.evaluate(() => globalThis.AudioChecks.measureLabAudio())
  if (process.env.MEASURE) console.dir(m, { depth: 4 })
  for (const [name, { all }] of Object.entries(m))
    assert.ok(all.peak > 0.005 && all.peak < 0.92, `${name}: peak ${all.peak}`)
  assert.ok(m.glass.early.l > m.glass.early.r * 2, 'left position')
  assert.ok(m.wet.middle.r > m.wet.middle.l * 2, 'right position')
  assert.equal(m.wet.early.peak, 0, 'scheduled impact does not play early')
  assert.ok(m.wet.middle.r > m.dry.middle.r * 1.15, 'wet and dry droplets differ')
  assert.ok(m.pour.middle.l > m.wet.middle.l, 'liquid stream sustains instead of tapping once')
  assert.ok(
    m.pressure.middle.edge > m.flash.middle.edge * 1.3,
    'pressure release remains bright; flash has a short dark tail',
  )
  assert.ok(m.rapid.middle.l > m.pressure.middle.l, 'rapid bubbling retains discrete resonant energy')
  assert.ok(m.bed.late.r > 0.002, 'sustained submerged flow remains audible')
  assert.ok(m.cut.late.peak < 0.00001, 'reset stops the bed and cancels the queued flash')

  // ---- v2 app integration: user-gesture unlock, sound switch persistence, event cues ----
  const app = await browser.newPage({ offline: true, viewport: { width: 1280, height: 720 } })
  await app.addInitScript(() => {
    const Native = globalThis.AudioContext
    globalThis.audioTrace = { contexts: 0, sources: 0, stopped: 0 }
    globalThis.AudioContext = class extends Native {
      constructor(...args) {
        super(...args)
        globalThis.audioTrace.contexts++
      }
      createBufferSource() {
        const node = super.createBufferSource()
        const start = node.start.bind(node),
          stop = node.stop.bind(node)
        let stopped = false
        node.start = (...args) => {
          start(...args)
          globalThis.audioTrace.sources++
        }
        node.stop = (...args) => {
          stop(...args)
          if (!stopped) globalThis.audioTrace.stopped++
          stopped = true
        }
        return node
      }
    }
  })
  await app.goto(new URL('../dist/index.html', import.meta.url).href)
  await app.locator('.v2-app').waitFor({ timeout: 40000 })
  await app.locator('.v2-bench[data-webgl="ok"]').waitFor({ timeout: 40000 })
  const trace = () => app.evaluate(() => globalThis.audioTrace)
  assert.equal((await trace()).contexts, 0, 'v2: no audio context before user activation')

  // First real click unlocks WebAudio, then adding HCl emits a flow event that maps to a cue.
  await app.locator('[data-v2-action="empty-add-beaker"]').click()
  await app.locator('.v2-bench [data-v2-id="1"]').waitFor()
  await app.waitForFunction(() => globalThis.audioTrace.contexts > 0, null, { timeout: 10000 })
  await app.locator('[data-v2-action="supply-tab-reagents"]').click()
  await app.locator('.v2-supply input[aria-label="搜索试剂"]').fill('HCl')
  await app.locator('.v2-supply [data-v2-action="add-reagent"][data-species-id="HCl"]').first().click()
  await app.locator('.v2-modal[role="dialog"][aria-label="添加试剂"]').waitFor()
  const beforeCue = (await trace()).sources
  await app.locator('[data-v2-action="add-species-confirm"]').click()
  await app.waitForFunction((n) => globalThis.audioTrace.sources > n, beforeCue, { timeout: 10000 })
  await app.waitForFunction(() => (JSON.parse(localStorage.getItem('zhiwei.v2.workbench') || 'null')?.vessels?.[0]?.chem?.aqueous?.species?.HCl ?? 0) > 0)

  // Sound switch in v2 settings must reach the shared audio engine and persist to zhiwei.sound.1.
  await app.locator('.v2-header [data-v2-action="open-settings"]').click()
  const settings = app.locator('.v2-dialog--settings')
  await settings.waitFor()
  const soundSwitch = settings.locator('[data-v2-action="setting-sound"]')
  assert.equal(await soundSwitch.getAttribute('aria-checked'), 'true', 'v2: sound defaults on')
  await soundSwitch.click()
  await app.waitForFunction(() => localStorage.getItem('zhiwei.sound.1') === 'off', null, { timeout: 5000 })
  assert.equal(await soundSwitch.getAttribute('aria-checked'), 'false', 'v2: sound switch turns off')
  await app.keyboard.press('Escape')
  await app.locator('.v2-dialog--settings').waitFor({ state: 'detached' })
  assert.equal(await app.locator('.v2-header [data-v2-action="toggle-sound"]').getAttribute('aria-label'), '开启音效')

  // Muted: a new chemical event must not create audio sources.
  const mutedBefore = (await trace()).sources
  await app.locator('.v2-supply input[aria-label="搜索试剂"]').fill('NaOH')
  await app.locator('.v2-supply [data-v2-action="add-reagent"][data-species-id="NaOH"]').first().click()
  await app.locator('.v2-modal[role="dialog"][aria-label="添加试剂"]').waitFor()
  await app.locator('[data-v2-action="add-species-confirm"]').click()
  await app.waitForFunction(() => (JSON.parse(localStorage.getItem('zhiwei.v2.workbench') || 'null')?.vessels?.[0]?.chem?.aqueous?.species?.NaCl ?? 0) > 0)
  await app.waitForTimeout(500)
  assert.equal((await trace()).sources, mutedBefore, 'v2: muted app emits no cues')

  // Reload muted: a gesture must not unlock/create an AudioContext.
  await app.reload({ waitUntil: 'load' })
  await app.locator('.v2-app').waitFor({ timeout: 40000 })
  await app.locator('.v2-bench[data-webgl="ok"]').waitFor({ timeout: 40000 })
  await app.locator('.v2-header [data-v2-action="open-settings"]').click()
  await app.locator('.v2-dialog--settings').waitFor()
  assert.equal((await trace()).contexts, 0, 'v2: saved mute does not unlock audio on a gesture')
  assert.equal(await app.locator('.v2-dialog--settings [data-v2-action="setting-sound"]').getAttribute('aria-checked'), 'false')

  // Turn sound back on in settings: engine unlocks, persists 'on', and later events produce cues.
  const enableBefore = (await trace()).sources
  await app.locator('.v2-dialog--settings [data-v2-action="setting-sound"]').click()
  await app.waitForFunction(() => localStorage.getItem('zhiwei.sound.1') === 'on', null, { timeout: 5000 })
  await app.waitForFunction(() => globalThis.audioTrace.contexts > 0, null, { timeout: 5000 })
  await app.keyboard.press('Escape')
  await app.locator('.v2-dialog--settings').waitFor({ state: 'detached' })
  await app.locator('[data-v2-action="supply-tab-reagents"]').click()
  await app.locator('.v2-supply input[aria-label="搜索试剂"]').fill('HCl')
  await app.locator('.v2-supply [data-v2-action="add-reagent"][data-species-id="HCl"]').first().click()
  await app.locator('.v2-modal[role="dialog"][aria-label="添加试剂"]').waitFor()
  await app.locator('[data-v2-action="add-species-confirm"]').click()
  await app.waitForFunction((n) => globalThis.audioTrace.sources > n, enableBefore, { timeout: 10000 })

  console.log(`离线音频渲染通过：音色、声像、落点、停声；密集同播峰值 ${m.peak.all.peak.toFixed(3)}；v2 解锁/静音持久化/事件声景通过`)
} finally {
  await browser.close()
}
