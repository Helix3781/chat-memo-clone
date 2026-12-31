/** 菜单项。 */
import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export interface MenuItemProps {
  icon?: IconName
  label: ReactNode
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}

export function MenuItem({ icon, label, danger, disabled, onSelect }: MenuItemProps) {
  return (
    <button
      className={'cm-menu__item' + (danger ? ' cm-menu__item--danger' : '')}
      disabled={disabled}
      onClick={onSelect}
    >
      {icon ? <Icon name={icon} size={14} /> : null}
      <span>{label}</span>
    </button>
  )
}

export default MenuItem
