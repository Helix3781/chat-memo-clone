/** 进度条。 */

export interface ProgressBarProps {
  value: number
  max?: number
  kind?: 'primary' | 'success' | 'danger'
  label?: string
}

export function ProgressBar({ value, max = 100, kind = 'primary', label }: ProgressBarProps) {
  const pct = max <= 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
      <div className="cm-progress"><div className={'cm-progress__bar' + (kind === 'primary' ? '' : ' cm-progress__bar--' + kind)} style={{ width: pct + '%' }} /></div>
      {label ? <span style={{ fontSize: 12, color: 'var(--cm-text-muted)' }}>{label}</span> : null}
    </div>
  )
}

export default ProgressBar
