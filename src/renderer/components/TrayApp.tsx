/** \u6258\u76D8\u7A97\u53E3\uFF08M13\uFF09\uFF1A\u7D27\u51D1\u5217\u8868 + \u5FEB\u901F\u641C\u7D22 + \u663E\u793A\u4E3B\u7A97\u53E3 + \u9000\u51FA\u3002 */
import { useMemo, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import type { ConversationListItem } from '@shared/types'
import { Icon } from './Icon'
import { SearchInput } from './SearchInput'
import { truncate, relativeTime } from '../lib/format'

export interface TrayAppProps {
  onOpenConversation: (item: ConversationListItem) => void
}

export function TrayApp({ onOpenConversation }: TrayAppProps) {
  const { t, locale } = useI18n()
  const [query, setQuery] = useState('')
  const list = useInvoke((api) => api.listConversations({ limit: 20 }), [])

  useSubscribe((events, handler) => events.onLibraryChanged(handler), () => list.reload(), true)

  const items = (list.data ?? []) as unknown as ConversationListItem[]
  const filtered = useMemo(
    () => items.filter((item) => !query || item.title.includes(query) || item.preview.includes(query)).slice(0, 12),
    [items, query]
  )

  return (
    <div className="cm-tray">
      <div className="cm-tray__head cm-stack" style={{ gap: 8 }}>
        <div className="cm-row" style={{ gap: 8 }}>
          <Icon name="brain" size={16} className="cm-primary" />
          <strong>{t('tray.title')}</strong>
        </div>
        <SearchInput value={query} onChange={setQuery} placeholder={t('tray.searchPlaceholder')} />
      </div>

      <div className="cm-tray__list">
        <div className="cm-section-title" style={{ padding: '6px 8px' }}>{t('tray.recent')}</div>
        {filtered.length === 0 ? (
          <div className="cm-muted" style={{ padding: '8px 10px', fontSize: 12 }}>{t('tray.empty')}</div>
        ) : (
          <div className="cm-stack" style={{ gap: 2 }}>
            {filtered.map((item) => (
              <button
                key={item.channelId + item.threadId}
                className="cm-list-item"
                onClick={() => onOpenConversation(item)}
              >
                <div className="cm-row-between">
                  <span className="cm-truncate" style={{ fontWeight: 600, fontSize: 12.5 }}>{truncate(item.title, 30)}</span>
                  <span className="cm-muted" style={{ fontSize: 10 }}>{item.channelId}</span>
                </div>
                <div className="cm-truncate cm-muted" style={{ fontSize: 11 }}>{truncate(item.preview, 50)}</div>
                <div className="cm-muted" style={{ fontSize: 10 }}>{relativeTime(item.lastActiveAt, locale)}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="cm-tray__foot">
        <button className="cm-btn cm-btn--sm" style={{ flex: 1 }} onClick={() => void call((api) => api.showMainWindow())}>
          <Icon name="external" size={13} />{t('tray.showMain')}
        </button>
        <button className="cm-btn cm-btn--sm cm-btn--danger" style={{ flex: 1 }} onClick={() => void call((api) => api.requestQuit())}>
          <Icon name="quit" size={13} />{t('tray.quit')}
        </button>
      </div>
    </div>
  )
}

export default TrayApp
