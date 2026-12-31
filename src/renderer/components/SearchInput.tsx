/** 搜索输入框。 */
import type { ReactNode } from 'react'
import { Icon } from './Icon'

export interface SearchInputProps {
  value: string
  onChange: (next: string) => void
  placeholder: string
  onSubmit?: () => void
  autoFocus?: boolean
  right?: ReactNode
}

export function SearchInput({ value, onChange, placeholder, onSubmit, autoFocus, right }: SearchInputProps) {
  return (
    <div className="cm-search">
      <Icon name="search" size={15} className="cm-muted" />
      <input
        className="cm-search__input"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onSubmit?.()
        }}
      />
      {value ? (
        <button className="cm-btn cm-btn--ghost cm-btn--sm" onClick={() => onChange('')} aria-label="clear">
          <Icon name="close" size={13} />
        </button>
      ) : null}
      {right}
    </div>
  )
}

export default SearchInput
