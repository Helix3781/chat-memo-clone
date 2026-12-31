/** 侧边抽屉（Portal）。 */
import type { ReactNode } from 'react'
import { Icon } from './Icon'
import { OverlayPortal } from './OverlayPortal'

export interface SheetProps {
  open: boolean
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  width?: number
  onClose: () => void
}

export function Sheet({ open, title, children, footer, width = 460, onClose }: SheetProps) {
  if (!open) return null
  return (
    <OverlayPortal onEscape={onClose}>
      <div
        style={{ position: 'fixed', inset: 0, zIndex: 900, display: 'flex', justifyContent: 'flex-end', background: 'rgba(6,8,12,0.55)' }}
        onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
      >
        <aside
          role="dialog"
          aria-modal="true"
          style={{
            width: 'min(' + width + 'px, 96vw)',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--cm-bg-elevated)',
            borderLeft: '1px solid var(--cm-border-strong)',
            boxShadow: 'var(--cm-shadow-lg)'
          }}
        >
          <header className="cm-overlay__header">
            <span className="cm-overlay__title">{title}</span>
            <button className="cm-btn cm-btn--ghost cm-btn--sm" onClick={onClose} aria-label="close">
              <Icon name="close" size={14} />
            </button>
          </header>
          <div className="cm-overlay__body" style={{ flex: '1 1 auto', overflowY: 'auto' }}>{children}</div>
          {footer ? <footer className="cm-overlay__footer">{footer}</footer> : null}
        </aside>
      </div>
    </OverlayPortal>
  )
}

export default Sheet
