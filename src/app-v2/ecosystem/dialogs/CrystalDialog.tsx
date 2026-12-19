import { useMemo, useState } from 'react'
import { Box, Eye, EyeOff, Play, RotateCcw, Sparkles, Square } from 'lucide-react'
import { CrystalViewer } from '../../../renderer-3d/CrystalViewer'
import {
  CRYSTAL_IDS,
  CRYSTAL_STRUCTURES,
  sharingNetCount,
  sharingSteps,
  type CrystalId,
  type CrystalStructureSpec,
  type CrystalVisualStyle,
  type SharingAnimationState,
} from '../../../renderer-3d/crystalViewer'
import { actions, useV2 } from '../../state/store'
import { Modal } from './Modal'

function pickHighlightAtom(spec: CrystalStructureSpec): number {
  const interior = spec.atoms.findIndex((a) => a.role === 'interior')
  if (interior >= 0) return interior
  const face = spec.atoms.findIndex((a) => a.role === 'face')
  if (face >= 0) return face
  const basis = spec.atoms.findIndex((a) => a.role === 'basis')
  if (basis >= 0) return basis
  return 0
}

function formatNetCount(net: Record<string, number>): string {
  const entries = Object.entries(net)
  if (!entries.length) return '—'
  return entries
    .map(([el, count]) => {
      const clean = Number.isInteger(count) ? String(count) : count.toFixed(2).replace(/\.?0+$/, '')
      return `${el} ×${clean}`
    })
    .join(' · ')
}

function formatCoordination(spec: CrystalStructureSpec): string {
  const entries = Object.entries(spec.coordination)
  if (!entries.length) return '—'
  return entries.map(([el, cn]) => `${el} 配位数 ${cn}`).join(' · ')
}

function formatFraction(val: number): string {
  if (Math.abs(val - 0.125) < 1e-3) return '1/8'
  if (Math.abs(val - 0.25) < 1e-3) return '1/4'
  if (Math.abs(val - 0.5) < 1e-3) return '1/2'
  if (Math.abs(val - 1) < 1e-3) return '1'
  return val.toFixed(2).replace(/\.?0+$/, '')
}

/** 3D 晶体结构实验室：11 种经典晶胞模型、球棍/比例堆积切换、配位数高亮与均摊法原子计数动画。 */
export function CrystalDialog() {
  const dialog = useV2((s) => s.dialog)
  const [crystalId, setCrystalId] = useState<CrystalId>('NaCl')
  const [style, setStyle] = useState<CrystalVisualStyle>('ball-stick')
  const [translucent, setTranslucent] = useState(false)
  const [highlightOn, setHighlightOn] = useState(false)
  const [sharingOn, setSharingOn] = useState(false)
  const [sharingState, setSharingState] = useState<SharingAnimationState | null>(null)
  const [resetKey, setResetKey] = useState(0)

  const spec = CRYSTAL_STRUCTURES[crystalId]
  const netCount = useMemo(() => sharingNetCount(spec), [spec])
  const totalSteps = useMemo(() => sharingSteps(spec).length, [spec])
  const highlightIndex = useMemo(() => (highlightOn ? pickHighlightAtom(spec) : null), [highlightOn, spec])

  const close = () => {
    actions.setUi({
      crystalOpen: false,
      ...(dialog === 'crystal' ? { dialog: null } : {}),
    })
  }

  const selectCrystal = (id: CrystalId) => {
    setCrystalId(id)
    setSharingOn(false)
    setSharingState(null)
    setHighlightOn(false)
  }

  const toggleSharing = () => {
    if (sharingOn) {
      setSharingOn(false)
    } else {
      setSharingState(null)
      setSharingOn(true)
    }
  }

  const handleReset = () => {
    setSharingOn(false)
    setSharingState(null)
    setResetKey((k) => k + 1)
  }

  return (
    <Modal
      name="crystal"
      title="3D 晶体结构实验室"
      subtitle="浏览 11 种经典晶胞模型 · 拖拽旋转、滚轮缩放 · 支持球棍 / 比例堆积、配位数高亮与均摊法计数演示"
      icon={<Box size={18} />}
      size="xl"
      onClose={close}
    >
      <div className="v2-crystalLayout">
        <nav className="v2-crystalNav" aria-label="晶体结构列表">
          {CRYSTAL_IDS.map((id) => {
            const item = CRYSTAL_STRUCTURES[id]
            const active = id === crystalId
            return (
              <button
                key={id}
                type="button"
                className={`v2-crystalItem ${active ? 'isActive' : ''}`}
                aria-pressed={active}
                data-v2-crystal={id}
                onClick={() => selectCrystal(id)}
              >
                <div className="v2-crystalItemTop">
                  <strong>{item.name}</strong>
                  <span className="v2-crystalLattice">{item.lattice === 'hex' ? '六方' : '立方'}</span>
                </div>
                <span className="v2-crystalFormula">{item.formula}</span>
              </button>
            )
          })}
        </nav>

        <div className="v2-crystalMain">
          <div className="v2-crystalToolbar">
            <div className="v2-segmented" role="group" aria-label="模型风格">
              <button
                type="button"
                className={style === 'ball-stick' ? 'isActive' : ''}
                aria-pressed={style === 'ball-stick'}
                onClick={() => setStyle('ball-stick')}
              >
                球棍模型
              </button>
              <button
                type="button"
                className={style === 'space-filling' ? 'isActive' : ''}
                aria-pressed={style === 'space-filling'}
                onClick={() => setStyle('space-filling')}
              >
                比例堆积
              </button>
            </div>

            <button
              type="button"
              className={`v2-btn v2-btnSmall ${translucent ? 'v2-btnPrimary' : ''}`}
              aria-pressed={translucent}
              onClick={() => setTranslucent((v) => !v)}
            >
              {translucent ? <Eye size={14} /> : <EyeOff size={14} />}
              {translucent ? '显示完整结构' : '半透明外壳'}
            </button>

            <button
              type="button"
              className={`v2-btn v2-btnSmall ${highlightOn ? 'v2-btnPrimary' : ''}`}
              aria-pressed={highlightOn}
              onClick={() => setHighlightOn((v) => !v)}
            >
              <Sparkles size={14} /> 配位数高亮
            </button>

            <button
              type="button"
              className={`v2-btn v2-btnSmall ${sharingOn ? 'v2-danger' : 'v2-btnPrimary'}`}
              aria-pressed={sharingOn}
              onClick={toggleSharing}
            >
              {sharingOn ? <Square size={14} /> : <Play size={14} />}
              {sharingOn ? '停止均摊法' : '均摊法动画'}
            </button>

            <button type="button" className="v2-btn v2-btnSmall" onClick={handleReset}>
              <RotateCcw size={14} /> 回正
            </button>
          </div>

          <div className="v2-crystalCanvasWrap" data-v2-role="crystal-stage">
            <CrystalViewer
              key={resetKey}
              structure={crystalId}
              style={style}
              translucent={translucent}
              highlight={highlightIndex}
              sharing={sharingOn}
              controls={false}
              height={380}
              onSharing={(state) => setSharingState(state)}
            />
          </div>

          {sharingState?.current ? (
            <div className="v2-crystalSharingBar" role="status" data-v2-role="crystal-sharing-status">
              <strong>
                均摊法演示：{sharingState.current.label}（贡献 {formatFraction(sharingState.current.share)}）
              </strong>
              <span>
                第 {sharingState.stepIndex + 1} / {totalSteps} 步 · 累计 {formatNetCount(sharingState.net)}
                {sharingState.done ? ' · 已完成' : ''}
              </span>
            </div>
          ) : null}

          <section className="v2-card v2-crystalInfo">
            <div className="v2-cardHead">
              <h3>
                {spec.name}（{spec.formula}）
              </h3>
              <span className="v2-chip isActive">每晶胞净含：{formatNetCount(netCount)}</span>
            </div>
            <p className="v2-hint">{spec.notes}</p>
            <div className="v2-crystalMetaRow">
              <span className="v2-chip">
                晶胞参数：a={spec.cell.a} Å · b={spec.cell.b} Å · c={spec.cell.c} Å
              </span>
              <span className="v2-chip">
                晶角：α={spec.cell.alpha}° · β={spec.cell.beta}° · γ={spec.cell.gamma}°
              </span>
              <span className="v2-chip">{formatCoordination(spec)}</span>
            </div>
          </section>
        </div>
      </div>
    </Modal>
  )
}
