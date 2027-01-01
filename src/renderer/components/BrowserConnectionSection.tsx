/** 浏览器连接（设置页内的内嵌区块，对齐原版「连接」页的网页 AI 对话卡片）。 */
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { BrowserConnectionState } from '@shared/types'
import { Button } from './Button'
import { Badge } from './Badge'
import { Icon } from './Icon'

const STATUS_KIND: Record<string, 'success' | 'warning' | 'danger' | 'default'> = {
  paired: 'success',
  pairing: 'warning',
  expired: 'warning',
  error: 'danger',
  disconnected: 'default'
}

export function BrowserConnectionSection() {
  const { t } = useI18n()
  const toast = useToast()
  const state = useInvoke((api) => api.getBrowserConnectionState(), [])
  useSubscribe((events, handler) => events.onBrowserConnectionChanged(handler), () => state.reload(), true)

  const conn = state.data as BrowserConnectionState | undefined

  const act = async (
    method: 'pair' | 'cancel' | 'retry' | 'unlink' | 'openPlugin' | 'reconnect' | 'openConnection'
  ): Promise<void> => {
    await call((api) =>
      method === 'pair'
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
                  : api.openBrowserConnection()
    )
    state.reload()
    toast.push(t('common.done'), 'success')
  }

  const status = conn?.status ?? 'disconnected'
  const statusText = t(('browser.state.' + status) as never)

  return (
    <div className="cm-card cm-card-pad cm-stack" style={{ gap: 12 }}>
      <div className="cm-row-between">
        <div className="cm-row" style={{ gap: 8 }}>
          <span className="cm-section-title">{t('browser.title')}</span>
          <Badge kind={STATUS_KIND[status] ?? 'default'}>{statusText}</Badge>
        </div>
      </div>
      <div className="cm-muted" style={{ fontSize: 12 }}>{t('browser.desc')}</div>

      {status === 'pairing' && conn?.pairingCode ? (
        <div className="cm-row-between">
          <span className="cm-muted" style={{ fontSize: 12 }}>{t('browser.pairingCode')}</span>
          <span className="cm-mono" style={{ fontSize: 20, letterSpacing: 5, fontWeight: 700 }}>{conn.pairingCode}</span>
        </div>
      ) : null}

      <div className="cm-stack" style={{ gap: 6, fontSize: 13 }}>
        <div className="cm-row-between">
          <span className="cm-muted">{t('browser.device')}</span>
          <span>{conn?.deviceName ?? t('common.unknown')}</span>
        </div>
        <div className="cm-row-between">
          <span className="cm-muted">Plugin</span>
          <span className="cm-mono">{conn?.pluginVersion ?? t('common.unknown')}</span>
        </div>
        <div className="cm-row-between">
          <span className="cm-muted">Port</span>
          <span className="cm-mono">{conn?.port ?? t('common.unknown')}</span>
        </div>
      </div>

      {conn?.lastError ? (
        <div className="cm-muted" style={{ fontSize: 12 }}>{conn.lastError.message}</div>
      ) : null}

      <div className="cm-row" style={{ flexWrap: 'wrap', gap: 6 }}>
        {status === 'paired' ? (
          <>
            <Button size="sm" onClick={() => void act('reconnect')}><Icon name="refresh" size={13} />{t('browser.reconnect')}</Button>
            <Button size="sm" onClick={() => void act('unlink')}>{t('browser.unlink')}</Button>
          </>
        ) : status === 'pairing' ? (
          <Button size="sm" onClick={() => void act('cancel')}>{t('browser.cancel')}</Button>
        ) : (
          <Button size="sm" variant="primary" onClick={() => void act('pair')}>
            <Icon name="plusCircle" size={13} />{t('interop.pair')}
          </Button>
        )}
        <Button size="sm" onClick={() => void act('openPlugin')}>{t('browser.plugin')}</Button>
        <Button size="sm" onClick={() => void act('openConnection')}>{t('browser.openConnection')}</Button>
      </div>
    </div>
  )
}

export default BrowserConnectionSection
