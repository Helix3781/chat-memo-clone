/** Toast 浮层宿主：挂载在 App 根，读取 useToast 队列。 */
import { Icon, type IconName } from './Icon'
import { useToast } from '../hooks/useToast'

const ICONS: Record<string, IconName> = {
  info: 'info',
  success: 'check',
  warning: 'warning',
  error: 'error'
}

export function ToastHost() {
  const { items, dismiss } = useToast()
  if (!items.length) return null
  return (
    <div className="cm-toasts">
      {items.map((item) => (
        <div key={item.id} className={'cm-toast cm-toast--' + item.kind}>
          <Icon name={ICONS[item.kind] ?? 'info'} size={14} />
          <span className="cm-toast__text">{item.message}</span>
          <button className="cm-btn cm-btn--ghost cm-btn--sm" onClick={() => dismiss(item.id)} aria-label="dismiss">
            <Icon name="close" size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}

export default ToastHost
