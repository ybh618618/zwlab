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

describe('architecture boundaries (Design Doc 05)', () => {
  it('core-sim is pure TypeScript with zero React/DOM/Three/UI dependencies', () => {
    const files = walk(join(root, 'src/core-sim'))
    expect(files.length).toBeGreaterThan(15)
    for (const file of files) {
      const src = readFileSync(file, 'utf8')
      expect(src, relative(root, file)).not.toMatch(/\b(window|document|navigator|localStorage)\b/)
      for (const spec of importsOf(file)) {
        expect(spec, relative(root, file)).not.toMatch(/^(react|react-dom|three|zustand|immer|clsx|lucide-react)(\/|$)/)
        expect(spec, relative(root, file)).not.toMatch(/app-ui|components|renderer-3d|model\//)
      }
    }
  })

  it('renderer-3d does not write business state or depend on app-ui', () => {
    for (const file of walk(join(root, 'src/renderer-3d'))) {
      for (const spec of importsOf(file)) {
        expect(spec, relative(root, file)).not.toMatch(/app-ui|model\/store|model\/engine|components\//)
      }
    }
  })

  it('legacy god files are thin compatibility entries', () => {
    const store = readFileSync(join(root, 'src/model/store.ts'), 'utf8').split(/\r?\n/).filter(Boolean)
    expect(store.length).toBeLessThanOrEqual(12)
    expect(store.join('\n')).toContain("export * from '../app-ui/state'")
    const desk = readFileSync(join(root, 'src/components/Desk.tsx'), 'utf8').split(/\r?\n/).filter(Boolean)
    expect(desk.length).toBeLessThan(240)
  })

  it('app-ui state does not import React or Three', () => {
    for (const file of walk(join(root, 'src/app-ui/state'))) {
      for (const spec of importsOf(file)) {
        expect(spec, relative(root, file)).not.toMatch(/^(react|react-dom|three)(\/|$)/)
      }
    }
  })

  it('v2 schema and migration are present and versioned', () => {
    const state = readFileSync(join(root, 'src/core-sim/schema/state.ts'), 'utf8')
    expect(state).toContain('schemaVersion: z.literal(2)')
    const migrate = readFileSync(join(root, 'src/core-sim/schema/migrate.ts'), 'utf8')
    expect(migrate).toContain('migrateV1ToV2')
    expect(migrate).toContain('LEGACY_RULE_INDEX_TO_KEY')
  })
})
