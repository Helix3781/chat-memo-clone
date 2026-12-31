/** 小标签。 */
import type { ReactNode } from 'react'

export type BadgeKind = 'default' | 'primary' | 'success' | 'warning' | 'danger'

export function Badge({ kind = 'default', children, className }: { kind?: BadgeKind; children: ReactNode; className?: string }) {
  const classes = ['cm-badge']
  if (kind !== 'default') classes.push('cm-badge--' + kind)
  if (className) classes.push(className)
  return <span className={classes.join(' ')}>{children}</span>
}

export default Badge
