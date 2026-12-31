/** 状态行：顶栏右上角连接状态。 */
import { useI18n } from '../hooks/useI18n'

export type ConnectionState = 'connected' | 'syncing' | 'unavailable'

export interface StatusRowProps {
  state: ConnectionState
  detail?: string
}

const DOT_CLASS: Record<ConnectionState, string> = {
  connected: 'cm-status__dot--ok',
  syncing: 'cm-status__dot--busy',
  unavailable: ''
}

export function StatusRow({ state, detail }: StatusRowProps) {
  const { t } = useI18n()
  const label = state === 'connected' ? t('home.status.connected') : state === 'syncing' ? t('home.status.syncing') : t('home.status.unavailable')
  return (
    <div className="cm-status">
      <span className={'cm-status__dot ' + DOT_CLASS[state]} />
      <span>{label}</span>
      {detail ? <span className="cm-muted">· {detail}</span> : null}
    </div>
  )
}

export default StatusRow
