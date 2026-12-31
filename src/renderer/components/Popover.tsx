/** 相对锚点的浮层。 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface PopoverProps {
  trigger: ReactNode
  children: (close: () => void) => ReactNode
  align?: 'start' | 'end'
}

export function Popover({ trigger, children, align = 'start' }: PopoverProps) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ left: 0, top: 0 })
  const anchorRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return undefined
    const el = anchorRef.current
    if (el) {
      const rect = el.getBoundingClientRect()
      setPos({
        left: align === 'end' ? rect.right - 180 : rect.left,
        top: rect.bottom + 6
      })
    }
    const outside = (event: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', outside)
    return () => window.removeEventListener('mousedown', outside)
  }, [open, align])

  return (
    <>
      <span ref={anchorRef} onClick={() => setOpen((v) => !v)} style={{ display: 'inline-flex' }}>{trigger}</span>
      {open
        ? createPortal(
            <div className="cm-popover cm-fade-in" style={{ position: 'fixed', left: pos.left, top: pos.top, zIndex: 1000, minWidth: 180 }}>
              {children(() => setOpen(false))}
            </div>,
            document.body
          )
        : null}
    </>
  )
}

export default Popover
