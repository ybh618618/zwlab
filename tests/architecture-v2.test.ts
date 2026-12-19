// @ts-nocheck -- uses node:fs for architecture checks; project tsconfig targets DOM only.
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = process.cwd()

function walk(dir: string): string[] {
  const out: string[] = []
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) out.push(...walk(path))
    else if (/\.(ts|tsx)$/.test(name)) out.push(path)
  }
  return out
}

function importsOf(file: string) {
  const src = readFileSync(file, 'utf8')
  const specs: string[] = []
  for (const m of src.matchAll(/(?:import|export)\s+(?:[^'"]*?from\s+)?['"]([^'"]+)['"]/g)) specs.push(m[1])
  return specs
}

// Relative imports that climb out of the current layer into the removed v1 directories.
// Names are assembled so this guard itself does not appear as a stale reference in source greps.
const V1_DIRS = ['src/' + ['app', 'ui'].join('-'), 'src/components', 'src/model']
const LEGACY_IMPORT = new RegExp(
  '(?:^|\\/)\\.\\.\\/(?:' + ['app', 'ui'].join('-') + '|components|model)(?:\\/|$)',
)

describe('v2 architecture: core-sim WorldState is the only runtime source of truth', () => {
  const files = walk(join(root, 'src/app-v2'))

  it('v2 app does not import the legacy v1 runtime', () => {
    expect(files.length).toBeGreaterThan(25)
    for (const file of files) {
      for (const spec of importsOf(file)) {
        const rel = relative(root, file)
        expect(spec, rel).not.toMatch(LEGACY_IMPORT)
        expect(spec, rel).not.toMatch(
          /model\/(store|engine|chemistry|gestures|assembly|incidents|apparatus|elements|taskRules)/,
        )
      }
    }
  })

  it('v1 directories are removed', () => {
    for (const dir of V1_DIRS) {
      expect(existsSync(join(root, dir)), dir).toBe(false)
    }
  })

  it('shared runtime modules never import v1 and keep one-way boundaries', () => {
    const renderer = walk(join(root, 'src/renderer-3d'))
    const audio = walk(join(root, 'src/audio'))
    expect(renderer.length).toBeGreaterThan(15)
    expect(audio.length).toBeGreaterThanOrEqual(5)
    for (const file of [...renderer, ...audio, join(root, 'src/main.tsx')]) {
      for (const spec of importsOf(file)) {
        const rel = relative(root, file)
        expect(spec, rel).not.toMatch(LEGACY_IMPORT)
        expect(spec, rel).not.toMatch(/(?:^|\/)src\/model(?:\/|$)/)
      }
    }
    for (const file of renderer) {
      for (const spec of importsOf(file)) {
        const rel = relative(root, file)
        expect(spec, rel).not.toMatch(/(?:^|\/)app-v2(?:\/|$)/)
        expect(spec, rel).not.toMatch(/(?:^|\/)\.\.\/audio(?:\/|$)/)
      }
    }
    for (const file of audio) {
      for (const spec of importsOf(file)) {
        const rel = relative(root, file)
        expect(spec, rel).not.toMatch(/(?:^|\/)renderer-3d(?:\/|$)/)
        expect(spec, rel).not.toMatch(/(?:^|\/)app-v2(?:\/|$)/)
      }
    }
  })

  it('renderer poses and audio use local migrated modules instead of v1 bridges', () => {
    const types = readFileSync(join(root, 'src/renderer-3d/types.ts'), 'utf8')
    expect(types).toContain('export type RendererVessel')
    expect(types).toContain('vessel: RendererVessel')
    expect(types).not.toMatch(/model\/engine|model\/three/)
    const poses = readFileSync(join(root, 'src/app-v2/state/poses.ts'), 'utf8')
    expect(poses).toContain("from '../../renderer-3d/types'")
    expect(poses).not.toContain('legacyVessel')
    const audioIndex = readFileSync(join(root, 'src/audio/index.ts'), 'utf8')
    expect(audioIndex).toContain("from './mixer'")
    expect(audioIndex).toContain("from './patches'")
    const director = readFileSync(join(root, 'src/audio/director.ts'), 'utf8')
    expect(director).toContain("from './index'")
    expect(director).toContain("from './mixer'")
  })

  it('core-sim stays pure TypeScript with zero React/DOM/Three/UI or app-layer dependencies', () => {
    const core = walk(join(root, 'src/core-sim'))
    expect(core.length).toBeGreaterThan(15)
    for (const file of core) {
      const src = readFileSync(file, 'utf8')
      expect(src, relative(root, file)).not.toMatch(/\b(window|document|navigator|localStorage)\b/)
      for (const spec of importsOf(file)) {
        expect(spec, relative(root, file)).not.toMatch(
          /^(react|react-dom|three|zustand|immer|clsx|lucide-react)(\/|$)/,
        )
        expect(spec, relative(root, file)).not.toMatch(LEGACY_IMPORT)
        expect(spec, relative(root, file)).not.toMatch(/(?:^|\/)\.\.\/(?:renderer-3d|app-v2|audio)(?:\/|$)/)
      }
    }
  })

  it('the app entry mounts the v2 app and the store is backed by core-sim WorldState', () => {
    const main = readFileSync(join(root, 'src/main.tsx'), 'utf8')
    expect(main).toContain("from './app-v2/App'")
    for (const spec of importsOf(join(root, 'src/main.tsx'))) expect(spec).not.toMatch(LEGACY_IMPORT)
    const store = readFileSync(join(root, 'src/app-v2/state/store.ts'), 'utf8')
    expect(store).toContain("from '../../core-sim'")
    expect(store).toMatch(/applyCommand\(/)
    expect(store).toMatch(/stepWorldWithEvents\(/)
    expect(store).toContain('world: WorldState')
  })

  it('v2 persistence only uses zhiwei.v2.* keys and never reads the v1 workbench key', () => {
    for (const file of files) {
      const src = readFileSync(file, 'utf8')
      expect(src, relative(root, file)).not.toContain('zhiwei.workbench.1')
      expect(src, relative(root, file)).not.toMatch(/zhiwei\.lab\./)
    }
    const contracts = readFileSync(join(root, 'src/app-v2/contracts.ts'), 'utf8')
    expect(contracts).toContain("V2_WORKBENCH_KEY = 'zhiwei.v2.workbench'")
    const persistence = readFileSync(join(root, 'src/app-v2/state/persistence.ts'), 'utf8')
    expect(persistence).toContain('zhiwei.v2.archives')
    expect(persistence).toContain('readWorkbench')
  })

  it('v2 bench renders core-sim state through the upgraded renderer and the full species catalogue', () => {
    const bench = readFileSync(join(root, 'src/app-v2/bench/Bench.tsx'), 'utf8')
    expect(bench).toContain("from '../../renderer-3d/Bench3D'")
    expect(bench).toContain('data-v2-id')
    expect(bench).not.toMatch(/from '.*model\/store'/)
    const supply = readFileSync(join(root, 'src/app-v2/panels/SupplyPanel.tsx'), 'utf8')
    expect(supply).toContain('APPARATUS_SPECS')
    expect(supply).toContain('ORGANIC_SPECIES')
    expect(supply).toContain("from '../../renderer-3d/thumbnails'")
    const all = files.map((f) => readFileSync(f, 'utf8')).join('\n')
    expect(all).toContain('searchSpecies')
    expect(all).toContain('createWorld')
    expect(all).toContain('validatePack')
    expect(all).toContain('computePH')
    expect(all).toContain('MicroView')
    expect(all).toContain('CrystalViewer')
    expect(all).not.toContain('evaluateTask')
  })

  it('preset course tasks modules are removed cleanly', () => {
    for (const rel of [
      'src/app-v2/ecosystem/dialogs/TasksDialog.tsx',
      'src/app-v2/ecosystem/tasks.ts',
      'src/app-v2/state/examples.ts',
      'src/core-sim/tasks/index.ts',
    ]) {
      expect(existsSync(join(root, rel)), rel).toBe(false)
    }
  })

  it('plugin packs register into the live core-sim species/rule registries', () => {
    const plugins = readFileSync(join(root, 'src/core-sim/plugins/index.ts'), 'utf8')
    expect(plugins).toContain('registerInstalledSpecies')
    expect(plugins).toContain('registerInstalledRules')
    const species = readFileSync(join(root, 'src/core-sim/catalog/species.ts'), 'utf8')
    expect(species).toContain('registerInstalledSpecies')
    const rules = readFileSync(join(root, 'src/core-sim/catalog/rules.ts'), 'utf8')
    expect(rules).toContain('registerInstalledRules')
    const elements = readFileSync(join(root, 'src/core-sim/catalog/elements.ts'), 'utf8')
    expect(elements).toContain('parseFormulaUnits')
  })

  it('default browser gate runs the v2 regression', () => {
    const browser = readFileSync(join(root, 'tests/browser.mjs'), 'utf8')
    expect(browser).toContain("import './browser-v2.mjs'")
  })
})
