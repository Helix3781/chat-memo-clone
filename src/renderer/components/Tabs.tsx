/** 顶部页签。 */

export interface TabItem<T extends string> {
  value: T
  label: string
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: TabItem<T>[]; value: T; onChange: (next: T) => void }) {
  return (
    <div className="cm-tabs">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          className={'cm-tabs__btn' + (tab.value === value ? ' cm-tabs__btn--active' : '')}
          onClick={() => onChange(tab.value)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

export default Tabs
