/** \u6D4F\u89C8\u5668\u8FDE\u63A5\u9762\u677F\uFF08M8\uFF09\u3002 */
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { BrowserConnectionState } from '@shared/types'
import { Sheet } from './Sheet'
import { Button } from './Button'
import { Badge } from './Badge'
import { Icon } from './Icon'
import { ProgressBar } from './ProgressBar'

export interface BrowserConnectionSheetProps {
  open: boolean
  onClose: () => void
}

const STATUS_KIND: Record<string, string> = {
  paired: 'success',
  pairing: 'warning',
  expired: 'warning',
  error: 'danger',
  disconnected: 'default'
}

export function BrowserConnectionSheet({ open, onClose }: BrowserConnectionSheetProps) {
  const { t } = useI18n()
  const toast = useToast()
  const state = useInvoke((api) => api.getBrowserConnectionState(), [])
  useSubscribe((events, handler) => events.onBrowserConnectionChanged(handler), () => state.reload(), true)

  const conn = state.data as BrowserConnectionState | undefined

  const act = async (method: 'pair' | 'cancel' | 'retry' | 'unlink' | 'openPlugin' | 'reconnect' | 'openConnection'): Promise<void> => {
    const result = await call((api) => (method === 'pair'
      ? api.pairBrowser()
      : method === 'cancel'
        ? api.cancelBrowserPairing()
        : method === 'retry'
          ? api.retryBrowserPairing()
          : method === 'unlink'
            ? api.unlinkBrowser()
            : method === 'openPlugin'
              ? api.openBrowserPlugin()
              : method === 'reconnect'
                ? api.reconnectBrowser()
                : api.openBrowserConnection()))
    state.reload()
    toast.push(result !== undefined ? t('common.done') : t('common.error'), result !== undefined ? 'success' : 'error')
  }

  const statusText = (): string => {
    const key = 'browser.state.' + (conn?.status ?? 'disconnected')
    const text = t(key as never)
    return text === key ? t('browser.state.disconnected') : text
  }

  return (
    <Sheet open={open} title={t('browser.title')} onClose={onClose} width={480}>
      <div className="cm-stack" style={{ gap: 14 }}>
        <div className="cm-muted" style={{ fontSize: 12 }}>{t('browser.desc')}</div>
        <div className="cm-row-between">
          <span className="cm-section-title">{t('browser.title')}</span>
          <Badge kind={(STATUS_KIND[conn?.status ?? ''] ?? 'default') as never}>{statusText()}</Badge>
        </div>

        {conn?.status === 'pairing' && conn.pairingCode ? (
          <div className="cm-card cm-card-pad cm-stack" style={{ gap: 6 }}>
            <span className="cm-section-title">{t('browser.pairingCode')}</span>
            <div className="cm-mono" style={{ fontSize: 26, letterSpacing: 6, fontWeight: 700 }}>{conn.pairingCode}</div>
            <ProgressBar value={conn.pairingExpiresAt ? Math.max(0, 100 - Math.round((Date.now() - conn.pairingExpiresAt) / 1000)) : 0} label={conn.pairingExpiresAt ? new Date(conn.pairingExpiresAt).toLocaleTimeString() : ''} />
          </div>
        ) : null}

        <div className="cm-stack" style={{ gap: 6, fontSize: 13 }}>
          <div className="cm-row-between"><span className="cm-muted">{t('browser.device')}</span><span>{conn?.deviceName ?? t('common.unknown')}</span></div>
          <div className="cm-row-between"><span className="cm-muted">Plugin</span><span className="cm-mono">{conn?.pluginVersion ?? t('common.unknown')}</span></div>
          <div className="cm-row-between"><span className="cm-muted">Port</span><span className="cm-mono">{conn?.port ?? t('common.unknown')}</span></div>
        </div>

        {conn?.lastError ? <div className="cm-muted" style={{ fontSize: 12 }}>{conn.lastError.message}</div> : null}

        <div className="cm-row" style={{ flexWrap: 'wrap' }}>
          <Button size="sm" variant="primary" onClick={() => void act('pair')}><Icon name="plusCircle" size={13} />{t('interop.pair')}</Button>
          <Button size="sm" onClick={() => void act('retry')}>{t('browser.retry')}</Button>
          <Button size="sm" onClick={() => void act('reconnect')}>{t('browser.reconnect')}</Button>
          <Button size="sm" onClick={() => void act('unlink')}>{t('browser.unlink')}</Button>
          <Button size="sm" onClick={() => void act('openPlugin')}>{t('browser.plugin')}</Button>
          <Button size="sm" onClick={() => void act('openConnection')}>{t('browser.openConnection')}</Button>
        </div>
      </div>
    </Sheet>
  )
}

export default BrowserConnectionSheet
