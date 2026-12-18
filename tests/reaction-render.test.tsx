import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Artwork } from '../src/components/Artwork'
import { ReactionBurst } from '../src/components/ReactionBurst'
import { ReactionCue } from '../src/components/ReactionCue'
import { chemicals, rules } from '../src/model/chemistry'
import { insert, make, react } from '../src/model/engine'
import { combinedReactionEffect, reactionEffect } from '../src/model/phenomena'

it('所有规则在模拟执行后都有可渲染的反应动画，不依赖文字日志', () => {
  const names = new Map<string, number>()
  for (const rule of rules) {
    const v = make('beaker', 1, 0, 0)
    const reagents = [...Object.keys(rule.lhs), ...(rule.cat ? [rule.cat] : [])]
    let covered = false
    for (let i = 0; i < reagents.length + 2; i++) {
      const missing = reagents.find((s) => (s === 'H2O' ? !v.vol : !v.mix[s]))
      if (missing) {
        const n = rule.lhs[missing] || 1
        insert(
          v,
          missing,
          missing === 'H2O' ? 30 : ['aq', 'l'].includes(chemicals[missing].phase) ? n * 5 : n,
          0.2,
        )
      }
      const before = { ...v, mix: { ...v.mix } }
      const events = react(v, missing ? '常温' : rule.trigger, rule.id).map(({ r }) => r)
      if (!events.includes(rule)) continue
      const result = combinedReactionEffect(v, events, before)!
      const html = renderToStaticMarkup(
        <>
          <Artwork kind={v.key} v={v} overlays effect={{ result, serial: 1 }} />
          <ReactionCue effect={result} height={100} />
          {result.burstStyle && (
            <ReactionBurst x={0} y={0} scale={1} color={result.color} variant={result.burstStyle} />
          )}
        </>,
      )
      const effects = [...html.matchAll(/data-animation="([^"]+)"/g)]
        .map((m) => m[1])
        .filter((label) => !['warm-condensate', 'turbidity'].includes(label))
      expect(effects.length, `${rule.id} ${rule.eq}`).toBeGreaterThan(0)
      for (const name of new Set(effects)) names.set(name, (names.get(name) || 0) + 1)
      covered = true
      break
    }
    expect(covered, rule.eq).toBe(true)
  }
  for (const channel of [
    'electrolysis',
    'solid-dissolve',
    'solid-transform',
    'solid-coat',
    'gas-uptake',
    'reaction-heat',
    'reaction-light',
    'liquid-color-change',
    'reaction-schematic',
    'settling',
    'reaction-bubbles',
    'reaction-flame',
    'reaction-burst',
  ])
    expect(names.get(channel), channel).toBeGreaterThan(0)
  expect(names.get('reaction-schematic') ?? 0).toBeLessThan(rules.length / 10)
})

it('中和不凭空冒泡，金属置换是表面析出，电解水分别绘制两极', () => {
  const v = make('beaker', 1, 0, 0)
  insert(v, 'H2O', 100)
  const neutral = reactionEffect(
    v,
    rules.find((r) => r.lhs.HCl && r.lhs.NaOH)!,
  )
  expect(neutral).toMatchObject({ bubbles: false, reaction: { heat: true } })
  const displacement = reactionEffect(
    v,
    rules.find((r) => r.lhs.Fe && r.lhs.CuSO4)!,
  )
  expect(displacement.reaction?.solidChange?.style).toBe('coat')
  const electrolysis = reactionEffect(
    v,
    rules.find((r) => r.trigger === '通电' && r.rhs.H2 && r.rhs.O2)!,
  )
  expect(electrolysis.reaction?.electrodes).toMatchObject({
    ratio: 2,
    cathode: expect.any(String),
    anode: expect.any(String),
  })
  const html = renderToStaticMarkup(<Artwork kind={v.key} v={v} overlays effect={{ result: electrolysis }} />)
  expect(html).toContain('data-electrode="cathode"')
  expect(html).toContain('data-electrode="anode"')
  expect(html).not.toContain('data-animation="reaction-bubbles"')
})
