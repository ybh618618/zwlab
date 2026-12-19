import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  Copy,
  Download,
  FileText,
  FolderOpen,
  Plus,
  RefreshCw,
  Save,
  Search,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react'
import { cloneLab, replace, show, toast } from '../state'
import {
  createFolder,
  deleteExperiment,
  deleteFolder,
  duplicateExperiment,
  exportCorruptText,
  featuredExperiments,
  getConsoleSync,
  importLabText,
  initConsole,
  moveExperiment,
  purgeExpiredTrash,
  reloadConsole,
  removeCorrupt,
  renameExperiment,
  renameFolder,
  restoreExperiment,
  saveExperiment,
  searchExperimentsIn,
  serializeBundle,
  serializeExperiment,
  trashExperiment,
  type ConsoleExperiment,
} from './storage'
import { captureThumbnail } from '../bench/screenshot'
import { buildMarkdownReport, downloadTextFile, openPrintableReport } from './report'
import { buildShareUrl } from './urlShare'
import { useLab as useLabState } from '../state'

function fmtDate(ts: number) {
  if (!ts) return '内置同步'
  try {
    return new Date(ts).toLocaleString('zh-CN', { hour12: false })
  } catch {
    return String(ts)
  }
}

export function Console() {
  const lab = useLabState((s) => s.lab)
  const [data, setData] = useState(() => getConsoleSync())
  const [tab, setTab] = useState<'featured' | 'mine' | 'trash' | 'corrupt'>('mine')
  const [query, setQuery] = useState('')
  const [folderFilter, setFolderFilter] = useState<string>('all')
  const [folderName, setFolderName] = useState('')
  const [message, setMessage] = useState('')
  const [shareUrl, setShareUrl] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [currentId, setCurrentId] = useState<string | undefined>()
  const fileInput = useRef<HTMLInputElement>(null)
  const refresh = async (msg?: string) => {
    const next = await reloadConsole()
    setData(next)
    if (msg) setMessage(msg)
  }
  useEffect(() => {
    initConsole().then(() => setData(getConsoleSync()))
  }, [])
  const featured = useMemo(() => featuredExperiments(), [])
  const folders = data.folders
  const visible = useMemo(() => {
    if (tab === 'featured') {
      const q = query.trim().toLowerCase()
      return featured.filter((e) => !q || e.name.toLowerCase().includes(q) || e.lab.name.toLowerCase().includes(q))
    }
    if (tab === 'corrupt') return []
    const list = searchExperimentsIn(data, query, { includeTrash: tab === 'trash' })
    if (tab === 'trash') return list.filter((e) => e.trashedAt)
    return list.filter((e) => !e.trashedAt && (folderFilter === 'all' || (folderFilter === 'none' ? !e.folderId : e.folderId === folderFilter)))
  }, [data, tab, query, folderFilter, featured])

  const saveCurrent = async () => {
    const thumbnail = await captureThumbnail(lab)
    const exp = await saveExperiment(lab, {
      id: currentId,
      name: lab.name,
      folderId: folderFilter !== 'all' && folderFilter !== 'none' ? folderFilter : undefined,
      thumbnail,
    })
    setCurrentId(exp.id)
    await refresh(`已保存到控制台：${exp.name}`)
  }

  const openExperiment = (exp: ConsoleExperiment) => {
    replace(cloneLab(exp.lab))
    show(null)
    toast(`已打开：${exp.name}`)
  }

  const exportVisible = () => {
    const exps = visible.filter((e) => !e.readonly)
    if (!exps.length) return setMessage('没有可导出的实验')
    downloadTextFile('nblab-batch.nblab.json', serializeBundle(exps), 'application/json')
    setMessage(`已批量导出 ${exps.length} 个实验`)
  }

  const cardActions = (exp: ConsoleExperiment, readonly = false) => (
    <div className="consoleCardActions">
      <button type="button" className="primary" onClick={() => openExperiment(exp)}>
        打开
      </button>
      {!readonly && (
        <>
          <button
            type="button"
            title="复制实验"
            onClick={async () => {
              const copy = await duplicateExperiment(exp.id)
              await refresh(copy ? `已复制为：${copy.name}` : '复制失败')
            }}
          >
            <Copy size={14} />
            复制
          </button>
          <button
            type="button"
            title="重命名"
            onClick={async () => {
              const name = typeof window !== 'undefined' ? window.prompt('新的实验名称', exp.name) : null
              if (!name) return
              await renameExperiment(exp.id, name)
              await refresh('已重命名')
            }}
          >
            重命名
          </button>
          <select
            aria-label={`移动到文件夹 · ${exp.name}`}
            value={exp.folderId || ''}
            onChange={async (e) => {
              await moveExperiment(exp.id, e.currentTarget.value || null)
              await refresh('已移动')
            }}
          >
            <option value="">未分类</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          {exp.trashedAt ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  await restoreExperiment(exp.id)
                  await refresh('已从回收站恢复')
                }}
              >
                <RefreshCw size={14} />
                恢复
              </button>
              <button
                type="button"
                className="danger"
                onClick={async () => {
                  await deleteExperiment(exp.id)
                  await refresh('已永久删除')
                }}
              >
                <Trash2 size={14} />
                永久删除
              </button>
            </>
          ) : (
            <button
              type="button"
              className="danger"
              onClick={async () => {
                await trashExperiment(exp.id)
                await refresh('已移入回收站（保留 30 天）')
              }}
            >
              <Trash2 size={14} />
              回收站
            </button>
          )}
        </>
      )}
      <button
        type="button"
        onClick={() =>
          downloadTextFile(`${exp.name}.nblab.json`, serializeExperiment(exp.lab, { name: exp.name }), 'application/json')
        }
      >
        <Download size={14} />
        导出
      </button>
      <button
        type="button"
        onClick={async () => {
          try {
            const url = await buildShareUrl(exp.lab)
            setShareUrl(url)
            try {
              await navigator.clipboard.writeText(url)
              setMessage('分享链接已复制到剪贴板')
            } catch {
              setMessage('已生成分享链接，请手动复制下方链接')
            }
          } catch (error) {
            setMessage(error instanceof Error ? error.message : '生成分享链接失败')
          }
        }}
      >
        <Share2 size={14} />
        分享链接
      </button>
      <button
        type="button"
        onClick={() =>
          downloadTextFile(
            `${exp.name}.md`,
            buildMarkdownReport({ lab: exp.lab, thumbnail: exp.thumbnail, equationSymbol: '→' }),
            'text/markdown;charset=utf-8',
          )
        }
      >
        <FileText size={14} />
        报告 MD
      </button>
      <button type="button" onClick={() => openPrintableReport({ lab: exp.lab, thumbnail: exp.thumbnail })}>
        <FileText size={14} />
        报告 HTML
      </button>
      {!readonly && (
        <label className="consoleCheck">
          <input
            type="checkbox"
            checked={selected.includes(exp.id)}
            onChange={(e) =>
              setSelected(e.currentTarget.checked ? [...selected, exp.id] : selected.filter((id) => id !== exp.id))
            }
          />
          批量
        </label>
      )}
    </div>
  )

  return (
    <div className="console">
      <div className="consoleTop">
        <div className="console-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索实验名称、笔记或内容物…"
            aria-label="搜索控制台实验"
          />
        </div>
        <button type="button" className="primary" onClick={saveCurrent}>
          <Save size={15} />
          保存当前实验
        </button>
        <button type="button" onClick={() => fileInput.current?.click()}>
          <Upload size={15} />
          导入 .nblab.json
        </button>
        <button type="button" onClick={exportVisible}>
          <Archive size={15} />
          批量导出
        </button>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const exps = data.experiments.filter((e) => selected.includes(e.id))
              if (exps.length) downloadTextFile('nblab-selected.nblab.json', serializeBundle(exps), 'application/json')
              setSelected([])
            }}
          >
            导出所选 ({selected.length})
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept=".json,.nblab.json,application/json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            if (file.size > 2e6) {
              setMessage('文件不能超过 2 MB')
              return
            }
            const result = await importLabText(await file.text(), {
              folderId: folderFilter !== 'all' && folderFilter !== 'none' ? folderFilter : null,
            })
            await refresh(
              result.ok
                ? `已导入 ${result.experiments.length} 个实验${result.errors.length ? `（${result.errors.length} 条失败）` : ''}`
                : `导入失败：${result.errors.join('；')}`,
            )
            if (fileInput.current) fileInput.current.value = ''
            if (result.ok && result.experiments[0]) openExperiment(result.experiments[0])
          }}
        />
      </div>
      {shareUrl && (
        <div className="shareBox">
          <input readOnly value={shareUrl} aria-label="实验分享链接" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" onClick={() => setShareUrl('')}>
            关闭
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="consoleMessage">
          {message}
        </p>
      )}
      <div className="consoleTabs" role="tablist">
        {(
          [
            ['featured', `精品同步实验 (${featured.length})`],
            ['mine', `我的实验 (${data.experiments.filter((e) => !e.trashedAt).length})`],
            ['trash', `回收站 (${data.experiments.filter((e) => e.trashedAt).length})`],
            ['corrupt', `损坏存档 (${data.corrupt.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? 'active' : ''}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="secondary"
          onClick={async () => {
            const removed = await purgeExpiredTrash()
            await refresh(removed ? `已清理 ${removed} 个超过 30 天的回收站实验` : '回收站无需清理')
          }}
        >
          清理过期回收站
        </button>
      </div>
      {tab === 'mine' && (
        <div className="folderBar">
          <label>
            文件夹
            <select
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.currentTarget.value)}
              aria-label="按文件夹筛选"
            >
              <option value="all">全部实验</option>
              <option value="none">未分类</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({data.experiments.filter((e) => e.folderId === f.id && !e.trashedAt).length})
                </option>
              ))}
            </select>
          </label>
          <input
            value={folderName}
            maxLength={60}
            placeholder="新文件夹名称"
            aria-label="新文件夹名称"
            onChange={(e) => setFolderName(e.currentTarget.value)}
          />
          <button
            type="button"
            onClick={async () => {
              if (!folderName.trim()) return
              await createFolder(folderName)
              setFolderName('')
              await refresh('已创建文件夹')
            }}
          >
            <Plus size={14} />
            新建文件夹
          </button>
          {folders.length > 0 && (
            <button
              type="button"
              className="danger secondary"
              onClick={async () => {
                if (folderFilter === 'all' || folderFilter === 'none') return setMessage('请先选择要删除的文件夹')
                if (typeof window !== 'undefined' && !window.confirm('删除文件夹？其中的实验会回到未分类。')) return
                await deleteFolder(folderFilter)
                setFolderFilter('all')
                await refresh('文件夹已删除')
              }}
            >
              删除当前文件夹
            </button>
          )}
          <button
            type="button"
            className="secondary"
            onClick={async () => {
              if (folderFilter === 'all' || folderFilter === 'none') return
              const name = typeof window !== 'undefined' ? window.prompt('新的文件夹名称') : null
              if (!name) return
              await renameFolder(folderFilter, name)
              await refresh('文件夹已重命名')
            }}
          >
            重命名当前文件夹
          </button>
        </div>
      )}
      {tab === 'trash' && <p className="muted">回收站中的实验保留 30 天，到期后自动清理；可随时恢复。</p>}
      {tab !== 'corrupt' ? (
        <div className="consoleGrid">
          {visible.map((exp) => (
            <article className="consoleCard" key={exp.id} data-experiment-id={exp.id}>
              <img src={exp.thumbnail || undefined} alt={`${exp.name} 缩略图`} draggable={false} />
              <div className="consoleCardBody">
                <strong title={exp.name}>{exp.name}</strong>
                <small>
                  {exp.lab.items.length} 件器材 · {fmtDate(exp.updatedAt)}
                  {exp.folderId ? ` · ${folders.find((f) => f.id === exp.folderId)?.name || ''}` : ''}
                  {exp.trashedAt ? ` · 回收于 ${fmtDate(exp.trashedAt)}` : ''}
                </small>
                {cardActions(exp, !!exp.readonly || tab === 'featured')}
              </div>
            </article>
          ))}
          {visible.length === 0 && (
            <div className="empty">
              <FolderOpen size={30} />
              {query ? '未找到符合条件的实验' : tab === 'trash' ? '回收站为空' : '暂无实验，点击「保存当前实验」'}
            </div>
          )}
        </div>
      ) : (
        <div className="corruptList">
          {data.corrupt.length === 0 && <p className="muted">没有损坏的存档。损坏条目会逐条隔离，不影响其他实验。</p>}
          {data.corrupt.length > 0 && (
            <button
              type="button"
              onClick={() => downloadTextFile('nblab-corrupt-raw.json', exportCorruptText(data), 'application/json')}
            >
              <Download size={14} />
              导出损坏原始 JSON
            </button>
          )}
          {data.corrupt.map((c) => (
            <div className="corruptItem" key={c.key + c.raw.slice(0, 20)}>
              <strong>{c.key}</strong>
              <small>{c.error}</small>
              <pre>{c.raw.slice(0, 300)}</pre>
              <button
                type="button"
                className="secondary"
                onClick={async () => {
                  await removeCorrupt(c.key)
                  await refresh('已移除损坏记录')
                }}
              >
                移除记录
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
