/** 通用按钮。 */
import type { ButtonHTMLAttributes, ReactNode } from 'react'

export type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: 'md' | 'sm'
  children: ReactNode
}

export function Button({ variant = 'default', size = 'md', className, children, ...rest }: ButtonProps) {
  const classes = ['cm-btn']
  if (variant !== 'default') classes.push('cm-btn--' + variant)
  if (size === 'sm') classes.push('cm-btn--sm')
  if (className) classes.push(className)
  return <button {...rest} className={classes.join(' ')}>{children}</button>
}

export default Button
