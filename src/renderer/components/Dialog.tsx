/** 居中弹窗（Portal）。 */
import type { ReactNode } from 'react'
import { Icon } from './Icon'
import { OverlayPortal } from './OverlayPortal'

export interface DialogProps {
  open: boolean
  title: ReactNode
  wide?: boolean
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
}

export function Dialog({ open, title, wide, children, footer, onClose }: DialogProps) {
  if (!open) return null
  return (
    <OverlayPortal onEscape={onClose}>
      <div className="cm-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
        <div className={'cm-overlay__panel cm-slide-up' + (wide ? ' cm-overlay__panel--wide' : '')} role="dialog" aria-modal="true">
          <header className="cm-overlay__header">
            <span className="cm-overlay__title">{title}</span>
            <button className="cm-btn cm-btn--ghost cm-btn--sm" onClick={onClose} aria-label="close">
              <Icon name="close" size={14} />
            </button>
          </header>
          <div className="cm-overlay__body cm-selectable">{children}</div>
          {footer ? <footer className="cm-overlay__footer">{footer}</footer> : null}
        </div>
      </div>
    </OverlayPortal>
  )
}

export default Dialog
