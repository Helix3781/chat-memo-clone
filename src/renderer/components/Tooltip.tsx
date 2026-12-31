/** 轻量 tooltip：跟随鼠标位置。 */
import { useEffect, useRef, useState, type ReactNode } from 'react'

export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  const [pos, setPos] = useState({ x: 0, y: 0, show: false })
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const onEnter = () => {
      const rect = el.getBoundingClientRect()
      setPos({ x: rect.left, y: rect.top - 6, show: true })
    }
    const onLeave = () => setPos((p) => ({ ...p, show: false }))
    el.addEventListener('mouseenter', onEnter)
    el.addEventListener('mouseleave', onLeave)
    return () => {
      el.removeEventListener('mouseenter', onEnter)
      el.removeEventListener('mouseleave', onLeave)
    }
  }, [])

  return (
    <>
      <span ref={ref} style={{ display: 'inline-flex' }}>{children}</span>
      {pos.show && (
        <span className="cm-tooltip cm-fade-in" style={{ position: 'fixed', left: pos.x, top: pos.y, zIndex: 1200, pointerEvents: 'none' }}>
          {content}
        </span>
      )}
    </>
  )
}

export default Tooltip
