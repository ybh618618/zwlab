import { checkPassed } from '../../model/taskRules'
import { practicals } from '../../model/practicals'
import { findTextbook } from '../../model/textbook'
import { useLab } from '../state'
import { assessLabCompliance } from '../console/report'
import { publisherOf } from './Curriculum'

export function Assessment() {
  const lab = useLab((s) => s.lab)
  const preset = lab.textbook ? findTextbook(lab.textbook.id) : undefined
  const completed = preset ? preset.steps.filter((step, i) => i < (lab.textbook?.step ?? 0) || checkPassed(step, lab)).length : 0
  const total = preset?.steps.length ?? 0
  const task = lab.task != null ? practicals[lab.task] : undefined
  const taskDone = task ? checkPassed(task, lab) : false
  const safety = assessLabCompliance(lab)
  return (
    <div className="assessment">
      <div className="assessmentHead">
        <strong>{lab.name}</strong>
        <span>
          {preset ? `${publisherOf(preset.id) || '人教'}版 · ${preset.grade} · ${preset.title}` : task ? `综合实践 · ${task.name}` : '自由实验'}
        </span>
      </div>
      {preset && (
        <>
          <div className="assessmentScore">
            课本任务进度：{completed} / {total}
            <b>{total ? Math.round((completed / total) * 100) : 0} 分</b>
          </div>
          <ol className="assessmentSteps">
            {preset.steps.map((step, i) => {
              const done = i < (lab.textbook?.step ?? 0) || checkPassed(step, lab)
              return (
                <li key={i} className={done ? 'done' : ''}>
                  <span>{done ? '✓' : i + 1}</span>
                  <div>
                    <strong>{step.title}</strong>
                    <small>{step.hint}</small>
                  </div>
                </li>
              )
            })}
          </ol>
        </>
      )}
      {task && (
        <div className="assessmentTask">
          <p>{task.goal}</p>
          <p>{taskDone ? '✓ 实践目标已达成' : '○ 实践目标尚未达成'}</p>
        </div>
      )}
      {!preset && !task && (
        <p className="muted">当前是自由实验。可在「预制实验」中选择教材版本，或从「预制实验」中开启考评模式查看评分单。</p>
      )}
      <div className="assessmentSafety">
        规范评分：<b>{safety.score} / 100（{safety.grade}）</b>
        {safety.issues.length > 0 && (
          <ul>
            {safety.issues.slice(0, 5).map((issue, i) => (
              <li key={i}>{issue}</li>
            ))}
          </ul>
        )}
      </div>
      <p className="muted">课本任务按人教 / 苏教 / 鲁科章节组织；自由模式用于探究，考评模式显示分步评分与规范分。</p>
    </div>
  )
}
