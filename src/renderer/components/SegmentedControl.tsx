/** 分段选择器。 */

export interface SegmentedOption<T extends string> {
  value: T
  label: string
}

export function SegmentedControl<T extends string>({ options, value, onChange }: { options: SegmentedOption<T>[]; value: T; onChange: (next: T) => void }) {
  return (
    <div className="cm-seg" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={option.value === value}
          className={'cm-seg__btn' + (option.value === value ? ' cm-seg__btn--active' : '')}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export default SegmentedControl
