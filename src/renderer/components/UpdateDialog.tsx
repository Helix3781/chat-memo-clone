/** \u66F4\u65B0\u5F39\u7A97\uFF08M16\uFF09\uFF1A\u68C0\u67E5 / \u4E0B\u8F7D / \u5B89\u88C5 / \u53D6\u6D88\u3002 */
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { UpdaterState } from '@shared/types'
import { Dialog } from './Dialog'
import { Button } from './Button'
import { Badge } from './Badge'
import { ProgressBar } from './ProgressBar'
import { Icon } from './Icon'
import { formatPercent } from '../lib/format'

export interface UpdateDialogProps {
  open: boolean
  onClose: () => void
}

export function UpdateDialog({ open, onClose }: UpdateDialogProps) {
  const { t } = useI18n()
  const toast = useToast()
  const snap = useInvoke((api) => api.getUpdaterSnapshot(), [])
  useSubscribe((events, handler) => events.onUpdaterChanged(handler), () => snap.reload(), true)

  const state = snap.data as UpdaterState | undefined
  const status = state?.status ?? 'idle'

  const act = async (method: 'check' | 'download' | 'install' | 'cancel'): Promise<void> => {
    const result = await call((api) => (method === 'check'
      ? api.checkForUpdates()
      : method === 'download'
        ? api.downloadUpdate()
        : method === 'install'
          ? api.installUpdate()
          : api.cancelUpdate()))
    snap.reload()
    toast.push(result !== undefined ? t('common.done') : t('common.error'), result !== undefined ? 'success' : 'error')
  }

  const statusLabel = (value: string): string => {
    const key = 'update.status.' + value
    const text = t(key as never)
    return text === key ? t('update.status.idle') : text
  }

  return (
    <Dialog open={open} title={t('update.title')} onClose={onClose} footer={<Button onClick={onClose}>{t('update.dismiss')}</Button>}>
      <div className="cm-stack" style={{ gap: 12 }}>
        <div className="cm-row-between">
          <span className="cm-section-title">{t('update.title')}</span>
          <Badge kind={status === 'error' ? 'danger' : status === 'downloading' ? 'warning' : 'success'}>{statusLabel(status)}</Badge>
        </div>
        <div className="cm-muted" style={{ fontSize: 12 }}>
          {state?.currentVersion ? 'v' + state.currentVersion : t('common.unknown')}
          {state?.availableVersion ? ' -> v' + state.availableVersion : ''}
        </div>
        {state?.releaseNotes ? (
          <pre className="cm-selectable" style={{ whiteSpace: 'pre-wrap', background: 'var(--cm-bg-inset)', border: '1px solid var(--cm-border)', borderRadius: 'var(--cm-radius-sm)', padding: 10, fontSize: 12, margin: 0 }}>{state.releaseNotes}</pre>
        ) : null}
        {status === 'downloading' ? <ProgressBar value={Math.round((state?.progress ?? 0) * 100)} label={t('update.status.downloading', { pct: formatPercent(state?.progress ?? 0) })} /> : null}
        {state?.restartRequired ? <Badge kind="warning">{t('update.restart')}</Badge> : null}
        <div className="cm-row">
          <Button size="sm" onClick={() => void act('check')}><Icon name="refresh" size={13} />{t('update.check')}</Button>
          <Button size="sm" disabled={status !== 'available'} onClick={() => void act('download')}>{t('update.download')}</Button>
          <Button size="sm" disabled={status !== 'downloaded'} onClick={() => void act('install')}>{t('update.install')}</Button>
          <Button size="sm" variant="danger" onClick={() => void act('cancel')}>{t('update.cancel')}</Button>
        </div>
      </div>
    </Dialog>
  )
}

export default UpdateDialog
