/** 空态占位。 */
import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export function EmptyState({ icon = 'info', title, hint, action }: { icon?: IconName; title: ReactNode; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="cm-empty">
      <Icon name={icon} size={28} />
      <div style={{ fontWeight: 600, color: 'var(--cm-text-secondary)' }}>{title}</div>
      {hint ? <div style={{ fontSize: 12, maxWidth: 320 }}>{hint}</div> : null}
      {action}
    </div>
  )
}

export default EmptyState
