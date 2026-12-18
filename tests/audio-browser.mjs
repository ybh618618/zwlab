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
const browser = await chromium.launch({
  executablePath,
  args: [
    '--no-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ozone-platform=headless',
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
  await app.locator('.webglGate').waitFor({ state: 'detached', timeout: 40000 })
  await app.locator('.emptyDesk').waitFor()
  const trace = () => app.evaluate(() => globalThis.audioTrace)
  const button = (name, scope = app) => scope.getByRole('button', { name, exact: true })
  const hasBed = (active) =>
    app.waitForFunction((wanted) => {
      const { sources, stopped } = globalThis.audioTrace
      return sources > stopped === wanted
    }, active)
  assert.equal((await trace()).contexts, 0, 'no audio context before user activation')
  await button('辅助器材').click()
  await app.locator('.supply input').fill('酒精灯')
  await app.locator('.card').first().click()
  await button('点燃酒精灯').click()
  await hasBed(true)
  await button('设置').click()
  const settings = app.getByRole('dialog')
  await hasBed(false)
  const before = await app.evaluate(() => localStorage.getItem('zhiwei.workbench.1'))
  const startCount = (await trace()).sources
  await settings.getByLabel('试听场景').selectOption('pressure')
  await button('试听音效', settings).click()
  await app.waitForFunction((n) => globalThis.audioTrace.sources > n, startCount)
  assert.equal(await app.evaluate(() => localStorage.getItem('zhiwei.workbench.1')), before)
  await settings.getByRole('slider', { name: '音效音量' }).focus()
  await app.keyboard.press('End')
  await app.keyboard.press('ArrowLeft')
  await button('持续场景声：开', settings).click()
  await app.keyboard.press('Escape')
  await hasBed(false)
  await button('关闭音效').click()
  await app.reload()
  await button('设置').click()
  assert.equal((await trace()).contexts, 0, 'saved mute does not unlock audio on a gesture')
  assert.equal(await settings.getByRole('slider', { name: '音效音量' }).getAttribute('aria-valuetext'), '99%')
  assert.ok(await button('持续场景声：关', settings).isVisible())
  assert.ok(await button('试听音效', settings).isDisabled())
  await button('开启音效', settings).click()
  await button('持续场景声：关', settings).click()
  await app.keyboard.press('Escape')
  await hasBed(true)
  await button('熄灭酒精灯').click()
  await hasBed(false)
  console.log(`离线音频渲染通过：音色、声像、落点、停声；密集同播峰值 ${m.peak.all.peak.toFixed(3)}`)
} finally {
  await browser.close()
}
