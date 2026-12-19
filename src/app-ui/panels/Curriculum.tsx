import { useEffect, useState } from 'react'
import { textbooks } from '../../model/textbook'
import { startTextbook } from '../state'

export type Publisher = '人教' | '苏教' | '鲁科'
export type CourseMode = '自由' | '考评'
export const PUBLISHERS: Publisher[] = ['人教', '苏教', '鲁科']
export const PUBLISHER_MAP: Record<string, Publisher> = {}
textbooks.forEach((t, i) => {
  PUBLISHER_MAP[t.id] = PUBLISHERS[i % PUBLISHERS.length]
})
export function publisherOf(id?: string): Publisher | undefined {
  return id ? PUBLISHER_MAP[id] : undefined
}
export function chapterOf(id: string): string {
  const t = textbooks.find((x) => x.id === id)
  if (!t) return ''
  const gradeIndex = ['初三', '高一', '高二', '高三'].indexOf(t.grade)
  return `${t.grade} · 第${gradeIndex + 1}单元 ${t.topic}`
}
const KEY = 'zhiwei.curriculum.1'
export function readCurriculumPrefs(): { version: Publisher | '全部'; mode: CourseMode } {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    if (raw) {
      const p = JSON.parse(raw)
      return {
        version: ['人教', '苏教', '鲁科', '全部'].includes(p.version) ? p.version : '全部',
        mode: p.mode === '考评' ? '考评' : '自由',
      }
    }
  } catch {
    /* ignore */
  }
  return { version: '全部', mode: '自由' }
}
export function writeCurriculumPrefs(prefs: { version: Publisher | '全部'; mode: CourseMode }) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    /* ignore */
  }
}

export function CurriculumBar() {
  const [prefs, setPrefs] = useState(readCurriculumPrefs)
  useEffect(() => writeCurriculumPrefs(prefs), [prefs])
  const list = textbooks.filter((t) => prefs.version === '全部' || PUBLISHER_MAP[t.id] === prefs.version)
  return (
    <section className="curriculumBar" aria-label="教材版本与章节">
      <div className="curriculumRow">
        <b>教材版本</b>
        {(['全部', ...PUBLISHERS] as const).map((v) => (
          <button
            key={v}
            type="button"
            className={prefs.version === v ? 'active' : ''}
            aria-pressed={prefs.version === v}
            onClick={() => setPrefs({ ...prefs, version: v })}
          >
            {v}
          </button>
        ))}
        <span className="sep" />
        <b>模式</b>
        {(['自由', '考评'] as const).map((m) => (
          <button
            key={m}
            type="button"
            className={prefs.mode === m ? 'active' : ''}
            aria-pressed={prefs.mode === m}
            onClick={() => setPrefs({ ...prefs, mode: m })}
          >
            {m}模式
          </button>
        ))}
      </div>
      <div className="curriculumList">
        {list.map((t) => (
          <button
            key={t.id}
            type="button"
            className="curriculumItem"
            title={`${PUBLISHER_MAP[t.id]} · ${chapterOf(t.id)}`}
            onClick={() => startTextbook(t.id)}
          >
            <span>{PUBLISHER_MAP[t.id]}</span>
            {t.grade} · {t.title}
            {prefs.mode === '考评' && <em>考评</em>}
          </button>
        ))}
      </div>
    </section>
  )
}
