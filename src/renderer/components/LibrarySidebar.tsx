/** 资料库左栏（对齐原版「记录」页）：搜索 + 全部来源下拉 + 本地时区日期分组列表 + 分页加载。 */
import { useMemo, useState } from 'react'
import type { ChannelId, ConversationListItem } from '@shared/types'
import { channelDisplayName, CHANNEL_LABELS } from '@shared/channel-labels'
import { useI18n } from '../hooks/useI18n'
import { SearchInput } from './SearchInput'
import { Icon } from './Icon'

export interface LibrarySidebarProps {
  items: ConversationListItem[]
  total: number
  loading: boolean
  query: string
  onQueryChange: (next: string) => void
  channel: ChannelId | ''
  onChannelChange: (next: ChannelId | '') => void
  hasMore: boolean
  onLoadMore: () => void
  selectedId: string | null
  onOpen: (item: ConversationListItem) => void
}

const keyOf = (item: ConversationListItem): string => item.channelId + '/' + item.threadId

function localKey(d: Date): string {
  const pad = (v: number): string => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function dayKey(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : localKey(d)
}

function groupLabel(key: string, locale: 'zh-CN' | 'en'): string {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  if (key === localKey(today)) return locale === 'zh-CN' ? '今天' : 'Today'
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (key === localKey(yesterday)) return locale === 'zh-CN' ? '昨天' : 'Yesterday'
  const [y, m, d] = key.split('-').map(Number)
  return `${y}/${m}/${d}`
}

/** 列表右侧时间：今天 HH:mm、昨天「昨天 HH:mm」、更早 YYYY/M/D（本地时区，与原版一致）。 */
export function formatLibraryItemTime(iso: string, locale: 'zh-CN' | 'en'): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const pad = (v: number): string => String(v).padStart(2, '0')
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d >= today) return hm
  if (d >= yesterday) return `${locale === 'zh-CN' ? '昨天' : 'Yesterday'} ${hm}`
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
}

export function LibrarySidebar({
  items,
  loading,
  query,
  onQueryChange,
  channel,
  onChannelChange,
  hasMore,
  onLoadMore,
  selectedId,
  onOpen
}: LibrarySidebarProps) {
  const { t, locale } = useI18n()
  const [sourceOpen, setSourceOpen] = useState(false)

  const channels = Object.keys(CHANNEL_LABELS) as ChannelId[]

  // 服务端已按 FTS / channel 过滤（>=3 字符）；此处再兜底 <3 字符的本地过滤与渠道筛选。
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((item) => {
      if (channel && item.channelId !== channel) return false
      if (q && !(item.title.toLowerCase().includes(q) || item.preview.toLowerCase().includes(q))) return false
      return true
    })
  }, [items, channel, query])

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
        <SearchInput value={query} onChange={onQueryChange} placeholder={t('library.searchPlaceholder')} />
      </div>
      <div className="cm-lib__side-filter">
        <button className="cm-lib__source" onClick={() => setSourceOpen((v) => !v)}>
          <span>{channel ? channelDisplayName(channel) : t('library.filter.all')}</span>
          <Icon name={sourceOpen ? 'chevronDown' : 'chevronRight'} size={12} />
        </button>
        {sourceOpen ? (
          <div className="cm-lib__source-menu">
            <button
              className={'cm-lib__source-item' + (channel === '' ? ' cm-lib__source-item--on' : '')}
              onClick={() => { onChannelChange(''); setSourceOpen(false) }}
            >
              {t('library.filter.all')}
            </button>
            {channels.map((id) => (
              <button
                key={id}
                className={'cm-lib__source-item' + (channel === id ? ' cm-lib__source-item--on' : '')}
                onClick={() => { onChannelChange(id); setSourceOpen(false) }}
              >
                {channelDisplayName(id)}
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
                  <span className="cm-lib__item-time">{formatLibraryItemTime(item.lastActiveAt, locale)}</span>
                </button>
              )
            })}
          </div>
        ))}
        {loading && filtered.length === 0 ? (
          <div className="cm-muted" style={{ fontSize: 12, padding: '12px 10px' }}>{t('common.loading')}</div>
        ) : filtered.length === 0 ? (
          <div className="cm-muted" style={{ fontSize: 12, padding: '12px 10px' }}>{t('library.empty')}</div>
        ) : null}
        {hasMore ? (
          <div style={{ padding: '8px 10px', textAlign: 'center' }}>
            <button className="cm-btn cm-btn--sm cm-btn--ghost" disabled={loading} onClick={onLoadMore}>
              {loading ? t('common.loading') : locale === 'zh-CN' ? '加载更多' : 'Load more'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

export default LibrarySidebar
