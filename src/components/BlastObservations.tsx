import { useEffect, useState } from 'react'
import { Play, RotateCcw } from 'lucide-react'
import { make } from '../model/engine'
import { previewObservation } from '../model/phenomena'
import { useLab } from '../model/store'
import { cancelSound, playSound } from '../model/audio'
import { reactionSounds } from '../model/audio/scenes'
import { Artwork, glassOpening } from './Artwork'
import { ReactionBurst } from './ReactionBurst'
import { useReducedMotion } from './useTransferFrame'

const examples = [
  {
    id: 'gas-flash',
    title: '快速燃烧与爆鸣',
    explanation: '气体快速燃烧时可能出现短暂闪光和压力波。普通火焰并不等于爆炸。',
    result: '观察：局部闪光后出现向外扩散的波纹。',
  },
  {
    id: 'pressure-release',
    title: '气体压强突释',
    explanation: '气体的压强突然下降时也可能发出很大的声响；这个过程本身不需要发生化学反应。',
    result: '观察：有扩散波纹，没有火焰或火星。',
  },
  {
    id: 'thermal-surge',
    title: '产气和放热加剧',
    explanation: '有些放热反应升温后会加快，可能使产气更加剧烈；快速冒泡本身不能证明发生了爆炸。',
    result: '观察：气泡加密并伴随雾状效果，没有爆炸闪光。',
  },
] as const

export function BlastObservations() {
  const [type, select] = useState<(typeof examples)[number]['id']>('gas-flash')
  const [serial, play] = useState(0)
  useEffect(() => () => cancelSound('phenomenon-preview'), [])
  const preference = useLab((s) => s.motion)
  const reduced = useReducedMotion() || preference === 'reduced'
  const example = examples.find((e) => e.id === type)!
  const vessel = make('beaker', 1, 0, 0)
  if (type === 'thermal-surge') vessel.vol = vessel.cap / 2
  const result = serial ? previewObservation(vessel, type) : undefined
  const anchor = glassOpening(vessel)
  return (
    <section className="blastObservations" aria-label="爆发现象对照">
      <div className="chips" aria-label="选择现象">
        {examples.map((e) => (
          <button
            key={e.id}
            aria-pressed={e.id === type}
            className={e.id === type ? 'active' : ''}
            onClick={() => {
              cancelSound('phenomenon-preview')
              select(e.id)
              play(0)
            }}
          >
            {e.title}
          </button>
        ))}
      </div>
      <div className="blastObservationGrid">
        <div className="blastObservationStage" data-motion={reduced ? 'reduced' : 'auto'} aria-hidden="true">
          <div className="blastObservationGlass">
            <Artwork kind={vessel.key} v={vessel} effect={result && { result, serial }} />
            {result?.burstStyle && (
              <ReactionBurst
                key={serial}
                x={anchor.x}
                y={anchor.y}
                scale={0.72}
                color={result.color}
                variant={result.burstStyle}
              />
            )}
          </div>
        </div>
        <div className="blastObservationText">
          <small className="muted">现象对照 · 不修改实验台</small>
          <h3>{example.title}</h3>
          <p>{example.explanation}</p>
          <button
            className="primary"
            onClick={() => {
              play((n) => n + 1)
              const [cue] = reactionSounds(previewObservation(vessel, type), vessel.vol > 0)
              if (cue) playSound({ ...cue, group: 'phenomenon-preview', intensity: 0.65 })
            }}
          >
            {serial ? <RotateCcw size={16} /> : <Play size={16} />}
            {serial ? '重播现象' : '播放现象'}
          </button>
          <p role="status">{serial ? example.result : '仅演示现象与模拟声效，不提供真实实验条件。'}</p>
        </div>
      </div>
    </section>
  )
}
