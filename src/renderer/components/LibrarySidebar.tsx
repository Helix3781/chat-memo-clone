/** 资料库左栏（对齐原版「记录」页）：搜索 + 全部来源下拉 + 按日期分组列表。 */
import { useMemo, useState } from 'react'
import type { ChannelId, ConversationListItem } from '@shared/types'
import { useI18n } from '../hooks/useI18n'
import { SearchInput } from './SearchInput'
import { Icon } from './Icon'

export interface LibrarySidebarProps {
  items: ConversationListItem[]
  selectedId: string | null
  onOpen: (item: ConversationListItem) => void
}

const keyOf = (item: ConversationListItem): string => item.channelId + '/' + item.threadId

/** 本地日期键 YYYY-MM-DD。 */
function dayKey(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (v: number): string => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 今天的 0 点（本地）。 */
function startOfToday(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

/** 分组标签：今天 / 昨天 / YYYY/MM/DD。 */
function groupLabel(key: string, locale: 'zh-CN' | 'en'): string {
  const today = startOfToday()
  const todayKey = dayKey(today.toISOString())
  if (key === todayKey) return locale === 'zh-CN' ? '今天' : 'Today'
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (key === dayKey(yesterday.toISOString())) return locale === 'zh-CN' ? '昨天' : 'Yesterday'
  const [y, m, d] = key.split('-')
  return `${y}/${m}/${d}`
}

export function LibrarySidebar({ items, selectedId, onOpen }: LibrarySidebarProps) {
  const { t, locale } = useI18n()
  const [query, setQuery] = useState('')
  const [channel, setChannel] = useState<ChannelId | ''>('')
  const [sourceOpen, setSourceOpen] = useState(false)

  const channels = useMemo(
    () => Array.from(new Set(items.map((item) => item.channelId))),
    [items]
  )

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        if (channel && item.channelId !== channel) return false
        if (query && !(item.title.includes(query) || item.preview.includes(query))) return false
        return true
      }),
    [items, channel, query]
  )

  const groups = useMemo(() => {
    const map = new Map<string, ConversationListItem[]>()
    for (const item of filtered) {
      const key = dayKey(item.lastActiveAt) || '未知'
      const bucket = map.get(key) ?? []
      bucket.push(item)
      map.set(key, bucket)
    }
    return [...map.entries()]
  }, [filtered])

  return (
    <div className="cm-lib__side">
      <div className="cm-lib__side-search">
        <SearchInput value={query} onChange={setQuery} placeholder={t('library.searchPlaceholder')} />
      </div>
      <div className="cm-lib__side-filter">
        <button className="cm-lib__source" onClick={() => setSourceOpen((v) => !v)}>
          <span>{channel ? channel : t('library.filter.all')}</span>
          <Icon name={sourceOpen ? 'chevronDown' : 'chevronRight'} size={12} />
        </button>
        {sourceOpen ? (
          <div className="cm-lib__source-menu">
            <button
              className={'cm-lib__source-item' + (channel === '' ? ' cm-lib__source-item--on' : '')}
              onClick={() => { setChannel(''); setSourceOpen(false) }}
            >
              {t('library.filter.all')}
            </button>
            {channels.map((id) => (
              <button
                key={id}
                className={'cm-lib__source-item' + (channel === id ? ' cm-lib__source-item--on' : '')}
                onClick={() => { setChannel(id); setSourceOpen(false) }}
              >
                {id}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="cm-lib__side-list">
        {groups.map(([key, bucket]) => (
          <div key={key} className="cm-lib__group">
            <div className="cm-lib__group-head">{groupLabel(key, locale)}</div>
            {bucket.map((item) => {
              const id = keyOf(item)
              return (
                <button
                  key={id}
                  className={'cm-lib__item' + (selectedId === id ? ' cm-lib__item--on' : '')}
                  onClick={() => onOpen(item)}
                >
                  <span className="cm-lib__item-title">{item.title}</span>
                  <span className="cm-lib__item-time">{item.lastActiveAt ? item.lastActiveAt.slice(11, 16) : ''}</span>
                </button>
              )
            })}
          </div>
        ))}
        {filtered.length === 0 ? (
          <div className="cm-muted" style={{ fontSize: 12, padding: '12px 10px' }}>{t('library.empty')}</div>
        ) : null}
      </div>
    </div>
  )
}

export default LibrarySidebar
