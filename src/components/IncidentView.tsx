import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { ShieldAlert } from 'lucide-react'
import { incidentGasNames, totemDuration, type GasExposure, type Incident } from '../model/incidents'
import { equipTotem, returnToBench, useLab } from '../model/store'
import portrait from './Lavoisier.svg?inline'

export function TotemControl() {
  const totem = useLab((s) => s.totem)
  return (
    <button
      className="totemControl floating"
      onClick={equipTotem}
      aria-disabled={totem !== 'available'}
      title={totem === 'available' ? '领取并装备，抵御一次模拟死亡' : '每次打开实验只可领取一次'}
    >
      <img src={portrait} alt="" />
      {totem === 'available' ? '领取不死图腾' : totem === 'equipped' ? '图腾已装备 · 1 次' : '图腾已消耗'}
    </button>
  )
}
function DeathDialog({ incident }: { incident: Incident }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    action.current?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="deathDialog"
      data-reduced={incident.reduced}
      aria-labelledby="deathTitle"
      aria-describedby="deathCause"
      onCancel={(e) => e.preventDefault()}
    >
      <div className="deathContent">
        <ShieldAlert size={35} aria-hidden="true" />
        <h2 id="deathTitle">模拟死亡</h2>
        <ul id="deathCause">
          {incident.explosions.length > 0 && (
            <li>发生爆炸：{incident.explosions.map((e) => e.vessel.name).join('、')}</li>
          )}
          {incident.gases.length > 0 && <li>泄漏后中毒：{incidentGasNames(incident.gases)}</li>}
        </ul>
        <p>返回后保留事故记录与台面变化；可用「撤销」回到事故前。</p>
        <button
          ref={action}
          className="primary"
          onClick={() => {
            returnToBench()
            requestAnimationFrame(() =>
              document.querySelector<HTMLButtonElement>('.tools button:not(:disabled)')?.focus(),
            )
          }}
        >
          返回实验台
        </button>
      </div>
    </dialog>
  )
}

function ExposureWarning({ exposure }: { exposure: GasExposure }) {
  return (
    <div className="incidentStatus floating exposureStatus" role="status">
      模拟毒气泄漏：{incidentGasNames(exposure.gases)}
    </div>
  )
}

export function IncidentView({ incident }: { incident: Incident | null }) {
  const exposure = useLab((s) => s.exposure)
  if (!incident) return exposure ? <ExposureWarning exposure={exposure} /> : null
  if (incident.phase === 'dead') return <DeathDialog incident={incident} />
  if (incident.phase === 'playing')
    return (
      <div className="incidentStatus floating" role="status">
        模拟事故 · 爆炸冲击
      </div>
    )
  return <TotemRescue reduced={incident.reduced} />
}

function TotemRescue({ reduced }: { reduced: boolean }) {
  const model = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    if (reduced) return
    const portrait = model.current!,
      start = performance.now()
    let frame = 0
    const draw = (now: number) => {
      const t = Math.min(1, (now - start) / totemDuration)
      const eased = 10.3 * t ** 5 - 24.95 * t ** 4 + 25.5 * t ** 3 - 13.8 * t ** 2 + 4 * t
      const spin = 900 * Math.abs(Math.sin(eased * Math.PI)),
        sway = 6.7 * Math.cos(t * 8)
      const size = 0.42 + Math.max(0, Math.sin(eased * Math.PI)) * 0.86
      const drop = t > 0.77 ? ((t - 0.77) / 0.23) ** 2 : 0
      portrait.style.transform = `translateY(${(1 - eased) * 32 + drop * 64}vh) rotateY(${spin}deg) rotateZ(${sway}deg) scale(${size})`
      if (t < 1) frame = requestAnimationFrame(draw)
    }
    draw(start)
    return () => cancelAnimationFrame(frame)
  }, [reduced])
  return (
    <div
      className="totemRescue"
      role="status"
      data-animation="totem-rescue"
      data-reduced={reduced}
      style={{ '--totem-time': `${totemDuration}ms` } as CSSProperties}
    >
      <div className="totemAura" aria-hidden="true">
        {Array.from({ length: 30 }, (_, i) => (
          <i
            key={i}
            style={
              {
                '--angle': `${i * 137.508}deg`,
                '--radius': `${75 + ((i * 27) % 156)}px`,
                '--spark-delay': `${(i % 7) * 24}ms`,
                '--spark-size': `${5 + (i % 6)}px`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <img ref={model} src={portrait} alt="拉瓦锡头像" />
      <span className="totemRescueText">不死图腾已生效，抵御了这次模拟死亡；图腾已消耗。</span>
    </div>
  )
}
