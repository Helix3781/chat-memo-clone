/** 本地备份 tab（对齐原版「连接 → 本地备份」）：本机 AI 对话开关列表 + 网页 AI 对话（浏览器插件状态）。 */
import { useMemo, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { BrowserConnectionState, SourceSettingState } from '@shared/types'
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
  const browserStatusText = t(`browser.state.${browserStatus}`)
  const browserDesc =
    browserStatus === 'error' && browserState?.lastError?.message
      ? browserState.lastError.message
      : t('connect.local.pluginDesc')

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
          <div className="cm-interop-row">
            <span className="cm-interop-row__icon"><ChannelGlyph id="memo" /></span>
            <span className="cm-interop-row__main">
              <b>
                {t('connect.local.pluginName')}
                <span className={'cm-plugin-status' + (browserStatus === 'paired' ? ' is-ok' : '')}>{browserStatusText}</span>
              </b>
              <span title={browserDesc}>{browserDesc}</span>
            </span>
          </div>
        </div>
      </section>
    </div>
  )
}

export default SourcesPanel
