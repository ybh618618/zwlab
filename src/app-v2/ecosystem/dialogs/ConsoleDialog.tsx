import { useCallback, useEffect, useRef, useState } from 'react'
import { Copy, Database, Download, FolderOpen, Plus, RefreshCw, Save, Share2, Trash2, Upload } from 'lucide-react'
import { createWorld } from '../../../core-sim'
import { actions, useV2 } from '../../state/store'
import { Modal } from './Modal'
import { deleteV2Archive, listV2Archives, openV2Archive, saveV2Archive, type V2ArchiveMeta } from '../archive'
import { buildShareUrl, exportWorldJSON, importWorldJSON } from '../share'
import { copyText, downloadTextFile, formatBytes, formatClock, formatDateTime, readFileAsText, safeFileName } from '../dom'

/** 实验档案控制台：归档列表 / 新建 / 打开 / 删除 / 导入导出 JSON / 分享链接。 */
export function ConsoleDialog() {
  const world = useV2((s) => s.world)
  const savedAt = useV2((s) => s.savedAt)
  const [archives, setArchives] = useState<V2ArchiveMeta[]>(() => listV2Archives())
  const [newName, setNewName] = useState('')
  const [archiveName, setArchiveName] = useState('')
  const [jsonText, setJsonText] = useState(() => exportWorldJSON(world))
  const [errors, setErrors] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [share, setShare] = useState<{ url: string; tooLong: boolean } | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  const refresh = useCallback(() => setArchives(listV2Archives()), [])
  useEffect(() => {
    refresh()
  }, [refresh])

  const handleNew = () => {
    const name = newName.trim() || '未命名实验'
    const next = createWorld(name)
    actions.load(next)
    setJsonText(exportWorldJSON(next))
    setShare(null)
    setErrors([])
    setNewName('')
    setStatus(`已新建实验：${name}`)
    actions.toast(`已新建实验：${name}`, 'success')
  }

  const handleSave = () => {
    const meta = saveV2Archive(world, archiveName.trim() || world.name)
    if (!meta) {
      setErrors(['保存失败：本机存储不可用或已满，请先导出 JSON 备份。'])
      setStatus('')
      return
    }
    refresh()
    setArchiveName('')
    setErrors([])
    setStatus(`已保存归档：${meta.name}`)
    actions.toast(`已保存到归档：${meta.name}`, 'success')
  }

  const handleOpen = (id: string) => {
    const stored = openV2Archive(id)
    if (!stored) {
      setErrors(['打开失败：归档不存在或数据已损坏。'])
      setStatus('')
      refresh()
      return
    }
    actions.load(stored)
    setJsonText(exportWorldJSON(stored))
    setShare(null)
    setErrors([])
    setStatus(`已打开归档：${stored.name}`)
    actions.toast(`已打开归档：${stored.name}`, 'success')
  }

  const handleDelete = (id: string) => {
    const meta = archives.find((item) => item.id === id)
    const ok = deleteV2Archive(id)
    refresh()
    if (ok) {
      setStatus(`已删除归档：${meta?.name ?? id}`)
      setErrors([])
    } else {
      setErrors(['删除失败：归档不存在或本机存储不可用。'])
    }
  }

  const handleExport = () => {
    const text = exportWorldJSON(world)
    setJsonText(text)
    const downloaded = downloadTextFile(`${safeFileName(world.name, 'zhiwei-world')}.v2.json`, text, 'application/json;charset=utf-8')
    setShare(null)
    setErrors([])
    setStatus(downloaded ? `已导出 JSON（${formatBytes(text.length)}）` : '已生成 JSON 文本，请从下方文本框复制保存。')
  }

  const handleCopyJson = async () => {
    const ok = await copyText(jsonText)
    setStatus(ok ? '已复制 JSON 到剪贴板' : '复制失败，请手动全选文本框内容复制。')
  }

  const handleImport = () => {
    const result = importWorldJSON(jsonText)
    if (!result.ok || !result.world) {
      setErrors(result.errors.length ? result.errors : ['导入失败：存档结构无效'] )
      setStatus('')
      return
    }
    actions.load(result.world)
    setErrors([])
    setShare(null)
    setJsonText(exportWorldJSON(result.world))
    setStatus(`已导入并打开实验：${result.world.name}`)
    actions.toast('已导入实验存档', 'success')
  }

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    try {
      const text = await readFileAsText(file)
      setJsonText(text)
      setErrors([])
      setStatus(`已读入文件 ${file.name}，点击“导入并打开”生效。`)
    } catch (error) {
      setErrors([`读取文件失败：${error instanceof Error ? error.message : String(error)}`])
    }
  }

  const handleShare = async () => {
    const link = buildShareUrl(world)
    setShare({ url: link.url, tooLong: link.tooLong })
    setErrors([])
    try {
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${link.hash}`)
      }
    } catch {
      /* hash still shown below */
    }
    const ok = await copyText(link.url)
    setStatus(ok ? '已生成分享链接并复制到剪贴板（地址栏 hash 已同步）。' : '已生成分享链接并写入地址栏 hash，请点击“复制链接”。')
  }

  const handleCopyShare = async () => {
    if (!share) return
    const ok = await copyText(share.url)
    setStatus(ok ? '已复制分享链接' : '复制失败，请手动选择链接复制。')
  }

  return (
    <Modal
      name="console"
      title="实验档案控制台"
      subtitle={`v2 归档与本机存储 · 自动保存于 ${formatDateTime(savedAt)}`}
      icon={<Database size={18} />}
      size="xl"
    >
      <div className="v2-consoleGrid">
        <div className="v2-consoleCol">
          <section className="v2-card">
            <h3>当前实验</h3>
            <p className="v2-hint" data-v2-role="console-current">
              <strong>{world.name}</strong> · 时长 {formatClock(world.timeMs)} · {world.vessels.length} 件器材
            </p>
            <div className="v2-row">
              <input
                type="text"
                className="v2-input"
                aria-label="新实验名称"
                placeholder="新实验名称（可留空）"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') handleNew()
                }}
              />
              <button type="button" className="v2-btn" data-v2-action="console-new" aria-label="新建实验" onClick={handleNew}>
                <Plus size={15} /> 新建
              </button>
            </div>
            <div className="v2-row">
              <input
                type="text"
                className="v2-input"
                aria-label="归档名称"
                placeholder={`归档名称（默认：${world.name}）`}
                value={archiveName}
                onChange={(event) => setArchiveName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') handleSave()
                }}
              />
              <button type="button" className="v2-btn v2-btnPrimary" data-v2-action="console-save" aria-label="保存到归档" onClick={handleSave}>
                <Save size={15} /> 保存归档
              </button>
            </div>
            <div className="v2-btnRow">
              <button type="button" className="v2-btn" data-v2-action="console-export" aria-label="导出 JSON" onClick={handleExport}>
                <Download size={15} /> 导出 JSON
              </button>
              <button type="button" className="v2-btn" data-v2-action="console-share" aria-label="生成分享链接" onClick={handleShare}>
                <Share2 size={15} /> 分享链接
              </button>
              <button type="button" className="v2-btn" data-v2-action="console-sync-json" aria-label="同步当前实验 JSON" onClick={() => { setJsonText(exportWorldJSON(world)); setStatus('已同步当前实验 JSON 到文本框'); setErrors([]) }}>
                <RefreshCw size={15} /> 同步 JSON
              </button>
            </div>
            <div className="v2-jsonBlock">
              <label className="v2-label" htmlFor="v2-console-json">
                JSON 文本（可编辑后导入，或复制到剪贴板备份）
              </label>
              <textarea
                id="v2-console-json"
                className="v2-textarea"
                data-v2-role="console-json"
                aria-label="实验 JSON 文本"
                spellCheck={false}
                rows={10}
                value={jsonText}
                onChange={(event) => setJsonText(event.target.value)}
              />
              <div className="v2-btnRow">
                <button type="button" className="v2-btn v2-btnPrimary" data-v2-action="console-import" aria-label="导入并打开" onClick={handleImport}>
                  <Upload size={15} /> 导入并打开
                </button>
                <button type="button" className="v2-btn" data-v2-action="console-copy-json" aria-label="复制 JSON" onClick={handleCopyJson}>
                  <Copy size={15} /> 复制 JSON
                </button>
                <button type="button" className="v2-btn" data-v2-action="console-choose-file" aria-label="选择 JSON 文件" onClick={() => fileRef.current?.click()}>
                  <FolderOpen size={15} /> 选择文件
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,application/json"
                  className="v2-hiddenFile"
                  aria-label="选择 JSON 文件导入"
                  data-v2-role="console-file"
                  onChange={(event) => {
                    void handleFile(event.target.files?.[0])
                    event.target.value = ''
                  }}
                />
              </div>
            </div>
            {share ? (
              <div className="v2-shareBox" data-v2-role="console-share-box">
                <label className="v2-label" htmlFor="v2-share-url">分享链接（已写入地址栏 hash，可发给同学打开）</label>
                <div className="v2-row">
                  <input id="v2-share-url" className="v2-input" data-v2-role="share-url" aria-label="分享链接" readOnly value={share.url} onFocus={(event) => event.target.select()} />
                  <button type="button" className="v2-btn" data-v2-action="console-copy-share" aria-label="复制分享链接" onClick={handleCopyShare}>
                    <Copy size={15} /> 复制链接
                  </button>
                </div>
                {share.tooLong ? <p className="v2-warnText">链接较长（{share.url.length} 字符），部分聊天工具可能截断，建议改用“导出 JSON”。</p> : <p className="v2-hint">链接长度 {share.url.length} 字符。</p>}
              </div>
            ) : null}
            {errors.length ? (
              <div className="v2-alert is-danger" role="alert" data-v2-role="console-errors">
                <strong>操作未完成（{errors.length} 项）</strong>
                <ul>
                  {errors.map((message, index) => (
                    <li key={index}>{message}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {status ? (
              <p className="v2-statusText" role="status" data-v2-role="console-status">
                {status}
              </p>
            ) : null}
          </section>
        </div>
        <div className="v2-consoleCol">
          <section className="v2-card v2-archiveCard">
            <div className="v2-cardHead">
              <h3>本机归档（{archives.length}）</h3>
              <button type="button" className="v2-btn v2-btnSmall" data-v2-action="console-refresh" aria-label="刷新归档列表" onClick={() => { refresh(); setStatus('已刷新归档列表') }}>
                <RefreshCw size={14} /> 刷新
              </button>
            </div>
            {archives.length === 0 ? (
              <div className="v2-empty" data-v2-role="archive-empty">
                暂无归档。点击左侧“保存归档”，即可把当前实验存入本机（zhiwei.v2.archives）。
              </div>
            ) : (
              <ul className="v2-archiveList" data-v2-role="archive-list">
                {archives.map((meta) => (
                  <li key={meta.id} className="v2-archiveItem" data-v2-archive-id={meta.id} data-v2-role="archive-item">
                    <div className="v2-archiveInfo">
                      <strong>{meta.name}</strong>
                      <span>
                        {formatDateTime(meta.savedAt)} · 时长 {formatClock(meta.timeMs)} · {meta.vesselCount} 件器材
                        {meta.taskId ? ' · 课程任务' : ''}
                      </span>
                    </div>
                    <div className="v2-archiveActions">
                      <button type="button" className="v2-btn v2-btnSmall v2-btnPrimary" data-v2-action="archive-open" aria-label={`打开归档：${meta.name}`} onClick={() => handleOpen(meta.id)}>
                        <FolderOpen size={14} /> 打开
                      </button>
                      <button type="button" className="v2-btn v2-btnSmall v2-danger" data-v2-action="archive-delete" aria-label={`删除归档：${meta.name}`} onClick={() => handleDelete(meta.id)}>
                        <Trash2 size={14} /> 删除
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="v2-hint">本机归档最多保留 50 条，存储键为 zhiwei.v2.archives；分享链接仅包含实验场景（不含采样缓存），打开链接后由应用自动载入。</p>
          </section>
        </div>
      </div>
    </Modal>
  )
}
