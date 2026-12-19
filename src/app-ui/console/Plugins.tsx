import { useEffect, useRef, useState } from 'react'
import { Download, Upload, Trash2 } from 'lucide-react'
import { downloadTextFile } from './report'
import {
  exportPluginBundle,
  importPluginText,
  listPlugins,
  removePlugin,
  serializePlugin,
  setPluginEnabled,
  templatePluginPack,
  type StoredPlugin,
} from './plugins'

export function PluginsPanel() {
  const [packs, setPacks] = useState<StoredPlugin[]>(() => listPlugins())
  const [message, setMessage] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => setPacks(listPlugins()), [])
  const refresh = (msg?: string) => {
    setPacks(listPlugins())
    if (msg) setMessage(msg)
  }
  return (
    <div className="pluginsPanel">
      <div className="actionGrid">
        <button type="button" onClick={() => input.current?.click()}>
          <Upload size={16} />
          导入 .nblab-pack.json
        </button>
        <button
          type="button"
          onClick={() =>
            downloadTextFile('nblab-plugin-template.nblab-pack.json', serializePlugin(templatePluginPack()), 'application/json')
          }
        >
          <Download size={16} />
          导出插件模板
        </button>
        <button
          type="button"
          onClick={() =>
            downloadTextFile('nblab-plugins.nblab-pack.json', exportPluginBundle(), 'application/json')
          }
        >
          <Download size={16} />
          导出已安装插件包
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".json,.nblab-pack.json,application/json"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0]
          if (!file) return
          if (file.size > 2e6) {
            setMessage('插件包不能超过 2 MB')
            return
          }
          const result = importPluginText(await file.text())
          refresh(result.ok ? `已安装插件：${result.pack?.name}` : `导入失败：${result.errors.join('；')}`)
          if (input.current) input.current.value = ''
        }}
      />
      {message && <p role="status" className="muted">{message}</p>}
      {packs.length === 0 ? (
        <p className="muted">尚未安装插件。插件包格式为 .nblab-pack.json，可包含 species / rules / apparatus 数组。</p>
      ) : (
        <ul className="pluginList">
          {packs.map((p) => (
            <li key={p.id}>
              <div>
                <strong>{p.name}</strong>
                <small>
                  {p.id} · v{p.version} · 试剂 {p.species?.length || 0} · 规则 {p.rules?.length || 0} · 器材{' '}
                  {p.apparatus?.length || 0}
                </small>
                {p.description && <p>{p.description}</p>}
              </div>
              <div className="pluginActions">
                <label>
                  <input
                    type="checkbox"
                    checked={p.enabled}
                    onChange={(e) => {
                      setPluginEnabled(p.id, e.currentTarget.checked)
                      refresh()
                    }}
                  />
                  启用
                </label>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => downloadTextFile(`${p.id}.nblab-pack.json`, serializePlugin(p), 'application/json')}
                >
                  <Download size={14} />
                </button>
                <button
                  type="button"
                  className="danger secondary"
                  aria-label={`移除插件 ${p.name}`}
                  onClick={() => {
                    removePlugin(p.id)
                    refresh('插件已移除')
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="muted">插件在本地浏览器保存与启用；导入不会自动执行任何外部代码。</p>
    </div>
  )
}
