/** \u66F4\u65B0\u60AC\u6D6E\u6309\u94AE\uFF08M16\uFF09\uFF1A\u6709\u53EF\u7528\u66F4\u65B0\u65F6\u663E\u793A\u3002 */
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import type { UpdaterState } from '@shared/types'
import { Icon } from './Icon'

export interface UpdateFloatingButtonProps {
  onOpen: () => void
}

export function UpdateFloatingButton({ onOpen }: UpdateFloatingButtonProps) {
  const { t } = useI18n()
  const snap = useInvoke((api) => api.getUpdaterSnapshot(), [])
  useSubscribe((events, handler) => events.onUpdaterChanged(handler), () => snap.reload(), true)

  const state = snap.data as UpdaterState | undefined
  const show = state?.status === 'available' || state?.status === 'downloaded' || state?.status === 'downloading'
  if (!show) return null

  return (
    <button
      className="cm-btn cm-btn--primary cm-fade-in"
      style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 800, boxShadow: 'var(--cm-shadow-md)' }}
      onClick={onOpen}
    >
      <Icon name="refresh" size={14} className="cm-icon--spin" />
      {t('update.floating')}
    </button>
  )
}

export default UpdateFloatingButton
