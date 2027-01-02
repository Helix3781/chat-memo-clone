/** 本地备份 tab（对齐原版「连接 → 本地备份」）：本机 AI 对话开关列表 + 网页 AI 对话（浏览器插件状态）。 */
import { useMemo, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { BrowserConnectionState, SourceSettingState } from '@shared/types'
import { Button } from './Button'
import { Icon } from './Icon'
import { ChannelGlyph } from './ChannelGlyph'

/** 本机 AI 的展示顺序（对齐原版）；其余渠道排在后面。 */
const LOCAL_ORDER = [
  'codex',
  'claude-code',
  'workbuddy',
  'deepseek-harness',
  'qwen-work',
  'antigravity',
  'zcode',
  'opencode',
  'claude',
  'chatgpt'
]

const orderOf = (id: string): number => {
  const index = LOCAL_ORDER.indexOf(id)
  return index === -1 ? LOCAL_ORDER.length : index
}

export function SourcesPanel(): JSX.Element {
  const { t } = useI18n()
  const toast = useToast()
  const [showUndetected, setShowUndetected] = useState(false)

  const sources = useInvoke((api) => api.getSourcesState(), [])
  const browser = useInvoke((api) => api.getBrowserConnectionState(), [])
  const list = (sources.data ?? []) as SourceSettingState[]

  useSubscribe((events, handler) => events.onSourcesChanged(handler), () => sources.reload(), true)
  useSubscribe((events, handler) => events.onBrowserConnectionChanged(handler), () => browser.reload(), true)

  const detected = useMemo(
    () => list.filter((s) => s.detected).sort((a, b) => orderOf(a.id) - orderOf(b.id)),
    [list]
  )
  const undetected = useMemo(
    () => list.filter((s) => !s.detected).sort((a, b) => orderOf(a.id) - orderOf(b.id)),
    [list]
  )
  const enabledCount = detected.filter((s) => s.enabled).length

  const toggle = async (item: SourceSettingState, enabled: boolean): Promise<void> => {
    const result = await call((api) => api.toggleSource(item.id, enabled))
    if (result) {
      sources.reload()
      toast.push(enabled ? t('sources.enabled') : t('sources.disabled'), 'success')
    }
  }

  const subText = (item: SourceSettingState): string => {
    if (!item.detected) return t('connect.local.missing')
    if (item.todayConversations > 0) {
      return t('connect.local.todaySaved', { c: item.todayConversations, m: item.todayMessages })
    }
    return t('connect.local.todayNone')
  }

  const renderRow = (item: SourceSettingState): JSX.Element => (
    <div key={item.id} className={'cm-interop-row' + (item.detected ? '' : ' is-missing')}>
      <span className="cm-interop-row__icon"><ChannelGlyph id={item.id} /></span>
      <span className="cm-interop-row__main">
        <b>{item.label}</b>
        <span title={subText(item)}>{subText(item)}</span>
      </span>
      <span className="cm-interop-row__cell">
        <button
          type="button"
          role="switch"
          aria-checked={item.enabled}
          aria-label={t('connect.local.saveAria', { name: item.label })}
          className={'cm-switch' + (item.enabled ? ' is-on' : '')}
          onClick={() => void toggle(item, !item.enabled)}
        >
          <span className="cm-switch__knob" />
        </button>
      </span>
    </div>
  )

  const browserState = browser.data as BrowserConnectionState | undefined
  const browserStatus = browserState?.status ?? 'disconnected'
  // 服务启动失败（端口被占用等）：status 仍是 disconnected，失败原因在 lastError 里。
  const portBlocked = browserState?.lastError?.code === 'browser_port_in_use'
  const serviceUnavailable = browserState?.lastError?.code === 'browser_port_unavailable'
  const browserPort = browserState?.port ?? 3791

  const browserStatusText = portBlocked
    ? t('browser.status.portInUse')
    : serviceUnavailable
      ? t('browser.status.serviceUnavailable')
      : t(('browser.state.' + browserStatus) as 'browser.state.disconnected')

  const browserDesc = portBlocked
    ? t('browser.hint.portInUse', { port: browserPort })
    : serviceUnavailable
      ? t('browser.hint.serviceUnavailable')
      : browserStatus === 'paired'
        ? t('browser.hint.paired')
        : browserStatus === 'pairing'
          ? t('browser.hint.pairing')
          : browserStatus === 'expired'
            ? t('browser.hint.expired')
            : browserStatus === 'error' && browserState?.lastError?.message
              ? browserState.lastError.message
              : t('connect.local.pluginDesc')

  const browserAct = async (
    method: 'pair' | 'cancel' | 'retry' | 'unlink' | 'openPlugin' | 'reconnect'
  ): Promise<void> => {
    const result = await call((api) =>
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
                : api.reconnectBrowser()
    )
    browser.reload()
    if (result !== undefined) toast.push(t('common.done'), 'success')
  }

  const renderBrowserActions = (): JSX.Element | null => {
    if (portBlocked || serviceUnavailable) return null
    if (browserStatus === 'paired') {
      return (
        <>
          <Button size="sm" variant="primary" onClick={() => void browserAct('openPlugin')}>
            <Icon name="external" size={12} />{t('browser.plugin')}
          </Button>
          <Button size="sm" onClick={() => void browserAct('reconnect')}>
            <Icon name="refresh" size={12} />{t('browser.reconnect')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void browserAct('unlink')}>{t('browser.unlink')}</Button>
        </>
      )
    }
    if (browserStatus === 'pairing') {
      return (
        <>
          <Button size="sm" variant="primary" onClick={() => void browserAct('retry')}>
            <Icon name="refresh" size={12} />{t('browser.retry')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void browserAct('cancel')}>{t('browser.cancel')}</Button>
        </>
      )
    }
    if (browserStatus === 'expired' || browserStatus === 'error') {
      return (
        <Button size="sm" variant="primary" onClick={() => void browserAct('retry')}>
          <Icon name="refresh" size={12} />{t('browser.retry')}
        </Button>
      )
    }
    return (
      <>
        <Button size="sm" variant="primary" onClick={() => void browserAct('pair')}>
          <Icon name="plusCircle" size={12} />{t('browser.pair')}
        </Button>
        <Button size="sm" onClick={() => void browserAct('openPlugin')}>
          <Icon name="external" size={12} />{t('browser.plugin')}
        </Button>
      </>
    )
  }

  return (
    <div className="cm-stack" style={{ gap: 0 }}>
      <section className="cm-interop-group" style={{ marginTop: 0 }}>
        <div className="cm-interop-group__head">
          <h2 className="cm-interop-label">{t('connect.local.title')}</h2>
          <span className="cm-muted" style={{ fontSize: 12 }}>
            {t('sources.enabledCount', { on: enabledCount, total: detected.length })}
          </span>
        </div>
        <div className="cm-interop-list">
          {detected.length > 0 ? (
            detected.map(renderRow)
          ) : (
            <div className="cm-muted" style={{ fontSize: 12, padding: '14px 0' }}>{t('sources.noneDetected')}</div>
          )}
          {undetected.length > 0 ? (
            <>
              {showUndetected ? undetected.map(renderRow) : null}
              <button
                type="button"
                className="cm-cn-more"
                aria-expanded={showUndetected}
                onClick={() => setShowUndetected((v) => !v)}
              >
                {t('sources.otherChannels', { n: undetected.length })}
                <Icon name={showUndetected ? 'chevronDown' : 'chevronRight'} size={13} />
              </button>
            </>
          ) : null}
        </div>
      </section>

      <section className="cm-interop-group">
        <div className="cm-interop-group__head">
          <h2 className="cm-interop-label">{t('connect.local.webTitle')}</h2>
        </div>
        <div className="cm-interop-list">
          <div className="cm-interop-row is-plugin">
            <span className="cm-interop-row__icon"><ChannelGlyph id="memo" /></span>
            <span className="cm-interop-row__main">
              <b>
                {t('connect.local.pluginName')}
                <span
                  className={
                    'cm-plugin-status' +
                    (browserStatus === 'paired' ? ' is-ok' : '') +
                    (portBlocked || serviceUnavailable ? ' is-warn' : '')
                  }
                >
                  {browserStatusText}
                </span>
              </b>
              <span title={browserDesc}>{browserDesc}</span>
              {browserStatus === 'pairing' && browserState?.pairingCode ? (
                <span className="cm-plugin-pair-code">
                  {t('browser.pairingCode')}
                  <b className="cm-mono cm-plugin-pair-code__value">{browserState.pairingCode}</b>
                </span>
              ) : null}
            </span>
            <span className="cm-interop-row__acts">{renderBrowserActions()}</span>
          </div>
        </div>
      </section>
    </div>
  )
}

export default SourcesPanel
