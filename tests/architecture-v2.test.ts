// @ts-nocheck -- uses node:fs for architecture checks; project tsconfig targets DOM only.
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = process.cwd()

function walk(dir: string): string[] {
  const out: string[] = []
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

describe('v2 architecture: core-sim WorldState is the only runtime source of truth', () => {
  const files = walk(join(root, 'src/app-v2'))

  it('v2 app does not import the legacy v1 runtime (app-ui, components, model engine/store)', () => {
    expect(files.length).toBeGreaterThan(25)
    for (const file of files) {
      for (const spec of importsOf(file)) {
        const rel = relative(root, file)
        // Type-only renderer/audio bridge imports are allowed; runtime never touches v1 state.
        if (spec === '../../model/three/bench' || spec === '../../model/audio/mixer') continue
        expect(spec, rel).not.toMatch(/app-ui|components\/|model\/(store|engine|chemistry|gestures|assembly|incidents|apparatus|elements|taskRules)/)
      }
    }
  })

  it('the app entry mounts the v2 app and the store is backed by core-sim WorldState', () => {
    const main = readFileSync(join(root, 'src/main.tsx'), 'utf8')
    expect(main).toContain("from './app-v2/App'")
    expect(main).not.toMatch(/components\/Desk|model\/store|app-ui/)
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

  it('v2 bench renders core-sim state through the upgraded renderer and the 416-species catalogue', () => {
    const bench = readFileSync(join(root, 'src/app-v2/bench/Bench.tsx'), 'utf8')
    expect(bench).toContain("from '../../renderer-3d/Bench3D'")
    expect(bench).toContain('data-v2-id')
    expect(bench).not.toMatch(/from '.*model\/store'/)
    const supply = readFileSync(join(root, 'src/app-v2/panels/SupplyPanel.tsx'), 'utf8')
    expect(supply).toContain('APPARATUS_SPECS')
    expect(supply).toContain('ORGANIC_SPECIES')
    const all = files.map((f) => readFileSync(f, 'utf8')).join('\n')
    expect(all).toContain('searchSpecies')
    expect(all).toContain('createWorld')
    expect(all).toContain('evaluateTask')
    expect(all).toContain('validatePack')
    expect(all).toContain('computePH')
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
