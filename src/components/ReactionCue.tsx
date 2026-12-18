import type { Effect } from '../model/phenomena'

// The small label distinguishes instructional motion from observable chemistry.
export function ReactionCue({ effect, height }: { effect: Effect; height: number }) {
  const visual = effect.reaction
  const label = visual?.schematic
    ? '反应示意 · 无明显可见变化'
    : visual?.heat
      ? '放热 · 热效应示意'
      : visual?.cooling
        ? '降温 · 热效应示意'
        : undefined
  if (!label) return null
  return (
    <div
      className="reactionCue"
      style={{ bottom: height + 12 }}
      data-animation={visual?.schematic ? 'reaction-schematic' : 'reaction-heat-label'}
      aria-hidden="true"
    >
      <span className="reactionCueDot" />
      {label}
    </div>
  )
}
