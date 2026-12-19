import { useEffect, useState } from 'react'
import { CheckCircle2, Package, RefreshCw, ShieldAlert, Trash2, Upload } from 'lucide-react'
import { actions, useV2 } from '../../state/store'
import { Modal } from './Modal'
import {
  SAMPLE_PLUGIN_PACKS,
  clearAllPlugins,
  installPluginPack,
  installedPackInfos,
  invalidSamplePackText,
  parsePluginPackText,
  restoreInstalledPacks,
  samplePackText,
  uninstallPluginPack,
  validatePluginPack,
  type InstalledPackInfo,
} from '../plugins'

function packNameOf(raw: unknown): string {
  if (raw && typeof raw === 'object' && typeof (raw as { name?: unknown }).name === 'string') return (raw as { name: string }).name
  return '未命名插件包'
}

/** 插件与扩展包：core-sim validatePack / installPack / installedPacks 真实接入。 */
export function PluginsDialog() {
  const [text, setText] = useState(() => samplePackText(0))
  const [sampleId, setSampleId] = useState(SAMPLE_PLUGIN_PACKS[0].id)
  const [installed, setInstalled] = useState<InstalledPackInfo[]>(() => installedPackInfos())
  const [errors, setErrors] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [validated, setValidated] = useState<boolean | null>(null)

  useEffect(() => {
    const result = restoreInstalledPacks()
    setInstalled(installedPackInfos())
    if (result.errors.length) {
      setErrors(result.errors)
      setStatus('')
    } else if (result.restored > 0) {
      setStatus(`已从本机恢复 ${result.restored} 个插件包并刷新核心规则表。`)
      setValidated(true)
    }
  }, [])

  const refresh = () => setInstalled(installedPackInfos())
  const bumpWorldRevision = () => {
    const current = useV2.getState()
    useV2.setState({ revision: current.revision + 1 })
  }

  const handleValidate = () => {
    const parsed = parsePluginPackText(text)
    if (!parsed.ok || parsed.raw === undefined) {
      setErrors(parsed.errors)
      setValidated(false)
      setStatus('')
      return
    }
    const result = validatePluginPack(parsed.raw)
    setValidated(result.ok)
    setErrors(result.errors)
    setStatus(result.ok ? `校验通过：「${packNameOf(parsed.raw)}」格式、物种引用、元素与电荷守恒全部正确，可以安装。` : '')
  }

  const handleInstall = () => {
    const parsed = parsePluginPackText(text)
    if (!parsed.ok || parsed.raw === undefined) {
      setErrors(parsed.errors)
      setValidated(false)
      setStatus('')
      return
    }
    const result = installPluginPack(parsed.raw)
    if (!result.ok) {
      setErrors(result.errors)
      setValidated(false)
      setStatus('')
      return
    }
    refresh()
    bumpWorldRevision()
    setErrors([])
    setValidated(true)
    const info = result.installed
    setStatus(
      `已安装「${packNameOf(parsed.raw)}」：新增 ${info?.species ?? 0} 个物种、${info?.rules ?? 0} 条规则；核心规则表已刷新，下一步模拟立即生效。` +
        (result.persisted ? '' : '（本机存储不可用，刷新页面后需重新安装）'),
    )
    actions.toast('插件包已安装，世界规则已刷新', 'success')
  }

  const handleUninstall = (packId: string) => {
    const result = uninstallPluginPack(packId)
    refresh()
    bumpWorldRevision()
    if (!result.ok) {
      setErrors(result.errors.length ? result.errors : [`卸载失败：${packId}`])
      setStatus('')
      return
    }
    setErrors([])
    setStatus(`已卸载插件包：${packId}，核心规则表已恢复。`)
  }

  const handleClear = () => {
    clearAllPlugins()
    refresh()
    bumpWorldRevision()
    setErrors([])
    setStatus('已卸载全部插件包，核心规则表已恢复。')
  }

  const fillSample = (id: string) => {
    const index = Math.max(0, SAMPLE_PLUGIN_PACKS.findIndex((sample) => sample.id === id))
    setSampleId(SAMPLE_PLUGIN_PACKS[index].id)
    setText(samplePackText(index))
    setErrors([])
    setValidated(null)
    setStatus(`已填入示例包：「${SAMPLE_PLUGIN_PACKS[index].name}」`)
  }

  const fillInvalid = () => {
    setText(invalidSamplePackText())
    setErrors([])
    setValidated(null)
    setStatus('已填入错误示例包，点击“校验”查看详细校验信息。')
  }

  return (
    <Modal
      name="plugins"
      title="插件与扩展包"
      subtitle="声明式 .nblab-pack.json · 校验元素/电荷守恒 · 安装后立即参与 core-sim 反应"
      icon={<Package size={18} />}
      size="xl"
    >
      <div className="v2-pluginGrid">
        <div className="v2-consoleCol">
          <section className="v2-card">
            <div className="v2-cardHead">
              <h3>校验与安装</h3>
              <button type="button" className="v2-btn v2-btnSmall" data-v2-action="plugin-fill-invalid" aria-label="填入错误示例包" onClick={fillInvalid}>
                <ShieldAlert size={14} /> 错误示例
              </button>
            </div>
            <div className="v2-row">
              <select
                className="v2-input"
                aria-label="选择示例插件包"
                data-v2-role="plugin-sample-select"
                value={sampleId}
                onChange={(event) => fillSample(event.target.value)}
              >
                {SAMPLE_PLUGIN_PACKS.map((sample) => (
                  <option key={sample.id} value={sample.id}>
                    {sample.name}
                  </option>
                ))}
              </select>
              <button type="button" className="v2-btn" data-v2-action="plugin-fill-sample" aria-label="填入示例包" onClick={() => fillSample(sampleId)}>
                <RefreshCw size={15} /> 填入示例包
              </button>
            </div>
            <textarea
              className="v2-textarea v2-codeArea"
              data-v2-role="plugin-json"
              aria-label="插件包 JSON"
              spellCheck={false}
              rows={14}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <div className="v2-btnRow">
              <button type="button" className="v2-btn" data-v2-action="plugin-validate" aria-label="校验插件包" onClick={handleValidate}>
                <CheckCircle2 size={15} /> 校验
              </button>
              <button type="button" className="v2-btn v2-btnPrimary" data-v2-action="plugin-install" aria-label="校验并安装插件包" onClick={handleInstall}>
                <Upload size={15} /> 校验并安装
              </button>
              <button type="button" className="v2-btn" data-v2-action="plugin-clear-text" aria-label="清空 JSON 文本" onClick={() => { setText(''); setErrors([]); setValidated(null); setStatus('') }}>
                清空文本
              </button>
            </div>
            {errors.length ? (
              <div className="v2-alert is-danger" role="alert" data-v2-role="plugin-errors">
                <strong>校验失败（{errors.length} 项）</strong>
                <ul>
                  {errors.map((message, index) => (
                    <li key={index}>{message}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {validated === true && !errors.length ? (
              <p className="v2-statusText" role="status" data-v2-role="plugin-status">
                <CheckCircle2 size={14} /> {status || '校验通过'}
              </p>
            ) : null}
            {validated !== true && status ? (
              <p className="v2-statusText" role="status" data-v2-role="plugin-status">
                {status}
              </p>
            ) : null}
            <p className="v2-hint">
              协议：<code>packVersion: 1</code>、<code>packId</code>、<code>name</code>、<code>species[]</code>、<code>rules[]</code>。规则须满足元素与电荷守恒，引用的物种需在包内或现有物种库中定义。
            </p>
          </section>
        </div>
        <div className="v2-consoleCol">
          <section className="v2-card">
            <div className="v2-cardHead">
              <h3 data-v2-role="plugin-installed-count">已安装插件包（{installed.length}）</h3>
              <button type="button" className="v2-btn v2-btnSmall v2-danger" data-v2-action="plugin-clear" aria-label="卸载全部插件包" disabled={installed.length === 0} onClick={handleClear}>
                <Trash2 size={14} /> 全部卸载
              </button>
            </div>
            {installed.length === 0 ? (
              <div className="v2-empty" data-v2-role="plugin-installed-empty">
                尚未安装任何插件包。在左侧选择示例包并点击“校验并安装”，安装后的规则会注册进核心规则表并立即参与模拟。
              </div>
            ) : (
              <ul className="v2-installedList" data-v2-role="plugin-installed">
                {installed.map((info) => (
                  <li key={info.packId} className="v2-installedItem" data-v2-role="plugin-installed-item" data-v2-pack-id={info.packId}>
                    <div className="v2-installedHead">
                      <div>
                        <strong>{info.name}</strong>
                        <span className="v2-packId">{info.packId}</span>
                      </div>
                      <button type="button" className="v2-btn v2-btnSmall v2-danger" data-v2-action="plugin-uninstall" data-v2-pack-id={info.packId} aria-label={`卸载插件包：${info.name}`} onClick={() => handleUninstall(info.packId)}>
                        <Trash2 size={14} /> 卸载
                      </button>
                    </div>
                    <div className="v2-packStats">
                      <span className="v2-chip">{info.speciesCount} 个物种</span>
                      <span className="v2-chip">{info.ruleCount} 条规则</span>
                    </div>
                    <ul className="v2-packRules">
                      {info.rules.map((rule) => (
                        <li key={rule.id}>
                          <code>{rule.id}</code>
                          <span>{rule.category}</span>
                          {rule.equation ? <em>{rule.equation}</em> : null}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
            <p className="v2-hint">
              插件包保存在本机 <code>zhiwei.v2.plugins</code>，下次打开应用时自动恢复并通过 core-sim installPack 重新注册；卸载会调用 clearInstalledPacks 后按剩余包重建规则表。
            </p>
          </section>
        </div>
      </div>
    </Modal>
  )
}
