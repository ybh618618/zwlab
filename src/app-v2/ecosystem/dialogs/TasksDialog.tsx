import { useMemo, useState } from 'react'
import { BookOpenCheck, CheckCircle2, Circle, Lightbulb, PlayCircle } from 'lucide-react'
import { loadDemo } from '../../state/examples'
import { actions, useV2 } from '../../state/store'
import { Modal } from './Modal'
import { V2_TASKS, evaluateV2Task, prepareV2Task, type V2Task } from '../tasks'

/** 课程任务：任务库列表 + 实时 evaluateTask 结果 + 提示 + 一键准备演示世界。 */
export function TasksDialog() {
  const world = useV2((s) => s.world)
  const logs = useV2((s) => s.logs)
  const events = useV2((s) => s.events)
  const past = useV2((s) => s.past)
  const [hintOpen, setHintOpen] = useState<Record<string, boolean>>({})

  const history = useMemo(() => ({ logs: logs.map((entry) => ({ text: entry.text })), events, states: [...past, world] }), [logs, events, past, world])
  const rows = useMemo(
    () =>
      V2_TASKS.map((task) => ({
        task,
        evaluation: evaluateV2Task(task, world, history)!,
      })),
    [world, history],
  )
  const activeRow = rows.find((row) => row.task.id === world.taskId)

  const handlePrepare = (task: V2Task) => {
    if (task.demoKey) {
      const loaded = loadDemo(task.demoKey)
      if (loaded) {
        actions.setUi({ dialog: null })
        return
      }
    }
    const prepared = prepareV2Task(task.id)
    if (!prepared) {
      actions.toast(`任务准备失败：${task.title}`, 'danger')
      return
    }
    actions.load(prepared)
    actions.toast(`已准备：${task.title}`, 'success')
    actions.setUi({ dialog: null })
  }

  return (
    <Modal
      name="tasks"
      title="课程任务"
      subtitle={`共 ${V2_TASKS.length} 个任务 · 基于 core-sim evaluateTask 实时评估当前实验世界`}
      icon={<BookOpenCheck size={18} />}
      size="lg"
    >
      <div className="v2-taskActive" data-v2-role="task-active">
        {activeRow ? (
          <div className="v2-taskActiveBody">
            <div className="v2-taskActiveHead">
              <span className="v2-chip isActive">当前任务</span>
              <strong>{activeRow.task.title}</strong>
              <span className={`v2-taskState ${activeRow.evaluation.passed ? 'isOk' : ''}`} data-v2-role="task-active-status">
                {activeRow.evaluation.passed ? '已通过全部验收条件' : `进行中 · 已达成 ${activeRow.evaluation.passedCount} / ${activeRow.evaluation.total} 项`}
              </span>
            </div>
            <div className="v2-progress" role="progressbar" aria-label="当前任务进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={activeRow.evaluation.percent}>
              <span style={{ width: `${activeRow.evaluation.percent}%` }} />
            </div>
            {activeRow.evaluation.pending.length ? (
              <p className="v2-hint">待完成：{activeRow.evaluation.pending.map((item) => item.description).join('；')}</p>
            ) : (
              <p className="v2-hint">全部条件已满足，可打开“报告”生成实验报告。</p>
            )}
          </div>
        ) : (
          <p>当前为自由实验。选择下方任一任务并点击“一键准备”，即可载入对应的演示世界开始探究。</p>
        )}
      </div>

      <div className="v2-taskList" data-v2-role="tasks-list">
        {rows.map(({ task, evaluation }) => (
          <article
            key={task.id}
            className={`v2-taskCard ${task.id === world.taskId ? 'isActive' : ''} ${evaluation.passed ? 'isPassed' : ''}`}
            data-v2-task-id={task.id}
            data-v2-role="task-card"
            data-passed={evaluation.passed ? 'true' : 'false'}
            aria-label={`任务：${task.title}`}
          >
            <header className="v2-taskHead">
              <div className="v2-taskTitle">
                <h3>{task.title}</h3>
                <p className="v2-taskSub">{task.subtitle}</p>
              </div>
              <div className="v2-taskBadges">
                <span className="v2-chip">{task.difficulty}</span>
                {task.id === world.taskId ? <span className="v2-chip isActive">当前</span> : null}
                {evaluation.passed ? <span className="v2-chip isOk">已完成</span> : null}
              </div>
            </header>
            <p className="v2-taskGoal">{task.goal}</p>
            <div className="v2-taskProgress">
              <div className="v2-progress" aria-hidden="true">
                <span style={{ width: `${evaluation.percent}%` }} />
              </div>
              <span className="v2-taskCount" data-v2-role="task-progress">
                {evaluation.passedCount} / {evaluation.total}
              </span>
            </div>
            <ul className="v2-ruleList">
              {evaluation.results.map((result, index) => (
                <li key={index} className={result.passed ? 'isOk' : ''} data-v2-role="task-rule" data-passed={result.passed ? 'true' : 'false'}>
                  {result.passed ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                  <span>{result.description}</span>
                </li>
              ))}
            </ul>
            {task.safety?.length ? <p className="v2-safety">安全提示：{task.safety.join(' ')}</p> : null}
            <div className="v2-taskActions">
              <button
                type="button"
                className="v2-btn v2-btnSmall"
                data-v2-action="task-hint"
                aria-label={`查看提示：${task.title}`}
                aria-expanded={!!hintOpen[task.id]}
                onClick={() => setHintOpen((prev) => ({ ...prev, [task.id]: !prev[task.id] }))}
              >
                <Lightbulb size={14} /> {hintOpen[task.id] ? '收起提示' : '查看提示'}
              </button>
              <button
                type="button"
                className="v2-btn v2-btnSmall v2-btnPrimary"
                data-v2-action="task-prepare"
                data-v2-task-id={task.id}
                aria-label={`一键准备：${task.title}`}
                onClick={() => handlePrepare(task)}
              >
                <PlayCircle size={14} /> 一键准备
              </button>
            </div>
            {hintOpen[task.id] ? (
              <ul className="v2-hintList" data-v2-role="task-hints">
                {task.hints.map((hint, index) => (
                  <li key={index}>{hint}</li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
      </div>
    </Modal>
  )
}
