/** \u8D44\u6599\u5E93\u4F1A\u8BDD\u5217\u8868\uFF08\u542B\u641C\u7D22 / \u7B5B\u9009 / \u4FDD\u5B58\u8FDB\u5EA6 / \u6279\u91CF\u4FDD\u5B58\uFF09\u3002 */
import { useState } from 'react'
import type { ChannelId, ConversationListItem, LibrarySavingProgress } from '@shared/types'
import type { Messages } from '../i18n'
import { useI18n } from '../hooks/useI18n'
import { call } from '../lib/bridge'
import { useSubscribe } from '../hooks/useBridge'
import { formatBytes, relativeTime, truncate } from '../lib/format'
import { Badge } from './Badge'
import { Button } from './Button'
import { SearchInput } from './SearchInput'
import { EmptyState } from './EmptyState'
import { Icon } from './Icon'

export interface LibraryListProps {
  items: ConversationListItem[]
  onOpen: (item: ConversationListItem) => void
}

const keyOf = (item: ConversationListItem): string => item.channelId + '/' + item.threadId

const SAVING_PHASE_KEYS: Record<LibrarySavingProgress['phase'], Messages> = {
  queued: 'library.saving.phase.queued',
  reading: 'library.saving.phase.reading',
  parsing: 'library.saving.phase.parsing',
  indexing: 'library.saving.phase.indexing',
  done: 'library.saving.phase.done',
  failed: 'library.saving.phase.failed'
}

export function LibraryList({ items, onOpen }: LibraryListProps) {
  const { t, locale } = useI18n()
  const [query, setQuery] = useState('')
  const [channel, setChannel] = useState<ChannelId | ''>('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState<LibrarySavingProgress | null>(null)

  useSubscribe((events, handler) => events.onLibrarySaving(handler), (payload: unknown) => {
    setSaving((payload as LibrarySavingProgress) ?? null)
  }, true)

  const filtered = items.filter((item) => {
    if (channel && item.channelId !== channel) return false
    if (query && !(item.title.includes(query) || item.preview.includes(query))) return false
    return true
  })

  const channels = Array.from(new Set(items.map((item) => item.channelId)))

  const saveBatch = async (): Promise<void> => {
    await call((api) => api.refreshLibrary())
  }

  const toggle = (id: string): void => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="cm-stack">
      <div className="cm-stack" style={{ gap: 8 }}>
        <SearchInput value={query} onChange={setQuery} placeholder={t('library.searchPlaceholder')} />
        <div className="cm-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <Button size="sm" variant={channel === '' ? 'primary' : 'default'} onClick={() => setChannel('')}>{t('library.filter.all')}</Button>
          {channels.map((id) => (
            <Button key={id} size="sm" variant={channel === id ? 'primary' : 'default'} onClick={() => setChannel(id)}>{id}</Button>
          ))}
          <span className="cm-spacer" />
          {selected.size > 0 ? <Button size="sm" onClick={() => void saveBatch()}>{t('library.saveBatch')}</Button> : null}
        </div>
        {saving ? (
          <div className="cm-row" style={{ gap: 8, fontSize: 12 }}>
            <Icon name="refresh" size={13} className="cm-icon--spin" />
            <span className="cm-muted">{t('library.saving')} - {t(SAVING_PHASE_KEYS[saving.phase])}</span>
          </div>
        ) : null}
      </div>
      {selected.size > 0 ? <div className="cm-muted" style={{ fontSize: 12 }}>{t('library.selected', { n: selected.size })}</div> : null}
      <div className="cm-muted" style={{ fontSize: 12 }}>{t('library.savedCount', { n: filtered.length })}</div>
      {filtered.length === 0
        ? <EmptyState icon="library" title={t('library.empty')} hint={t('library.empty.hint')} />
        : (
            <div className="cm-stack" style={{ gap: 4 }}>
              {filtered.map((item) => {
                const id = keyOf(item)
                return (
                  <div key={id} className="cm-card" style={{ padding: 12 }}>
                    <div className="cm-row-between">
                      <label className="cm-row" style={{ gap: 8, minWidth: 0 }}>
                        <input type="checkbox" checked={selected.has(id)} onChange={() => toggle(id)} />
                        <span className="cm-truncate" style={{ fontWeight: 600, fontSize: 13 }}>{truncate(item.title, 60)}</span>
                      </label>
                      <Badge kind="primary">{item.channelId}</Badge>
                    </div>
                    <div className="cm-truncate cm-muted" style={{ fontSize: 12, marginTop: 4 }}>{truncate(item.preview, 100)}</div>
                    <div className="cm-row" style={{ gap: 10, marginTop: 6, fontSize: 11, color: 'var(--cm-text-muted)' }}>
                      <span>{t('library.messages', { n: item.messageCount })}</span>
                      <span>{t('library.size', { bytes: formatBytes(item.byteSize) })}</span>
                      <span>{t('library.lastActive', { time: relativeTime(item.lastActiveAt, locale) })}</span>
                    </div>
                    <div className="cm-row" style={{ marginTop: 8 }}>
                      <Button size="sm" variant="primary" onClick={() => onOpen(item)}>{t('library.openDetail')}</Button>
                      <Button size="sm" onClick={() => void call((api) => api.markPresented(item.channelId, item.threadId))}>{t('library.preview')}</Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
    </div>
  )
}

export default LibraryList
