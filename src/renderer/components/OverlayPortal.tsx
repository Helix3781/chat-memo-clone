/** 浮层 Portal 宿主：把子节点渲染到 document.body。 */
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface OverlayPortalProps {
  children: ReactNode
  onEscape?: () => void
  lockScroll?: boolean
}

export function OverlayPortal({ children, onEscape, lockScroll = true }: OverlayPortalProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!onEscape) return undefined
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onEscape()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onEscape])

  useEffect(() => {
    if (!lockScroll) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [lockScroll])

  return createPortal(<div ref={ref}>{children}</div>, document.body)
}

export default OverlayPortal
