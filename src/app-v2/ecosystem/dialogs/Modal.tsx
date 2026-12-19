import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { actions } from '../../state/store'

export function closeDialog(): void {
  actions.setUi({ dialog: null })
}

export interface ModalProps {
  name: string
  title: string
  subtitle?: string
  icon?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  children: ReactNode
  footer?: ReactNode
  onClose?: () => void
}

/** Shared accessible modal shell for the v2 global dialogs. */
export function Modal({ name, title, subtitle, icon, size = 'md', children, footer, onClose }: ModalProps) {
  const titleId = `v2-dialog-title-${name}`
  const panelRef = useRef<HTMLElement | null>(null)
  const close = onClose ?? closeDialog

  useEffect(() => {
    const previous = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null
    panelRef.current?.focus()
    return () => {
      try {
        previous?.focus?.()
      } catch {
        /* ignored */
      }
    }
  }, [])

  return (
    <div
      className="v2-dialogBackdrop"
      data-v2-dialog={name}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <section
        ref={panelRef}
        className={`v2-dialog v2-dialog--${name} v2-dialog--${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="v2-dialogHead">
          <div className="v2-dialogHeading">
            {icon ? (
              <span className="v2-dialogIcon" aria-hidden="true">
                {icon}
              </span>
            ) : null}
            <div className="v2-dialogTitles">
              <h2 id={titleId}>{title}</h2>
              {subtitle ? <p className="v2-dialogSub">{subtitle}</p> : null}
            </div>
          </div>
          <button type="button" className="v2-dialogClose" aria-label="关闭" data-v2-action="dialog-close" onClick={close}>
            <X size={18} />
          </button>
        </header>
        <div className="v2-dialogBody">{children}</div>
        {footer ? <footer className="v2-dialogFoot">{footer}</footer> : null}
      </section>
    </div>
  )
}
