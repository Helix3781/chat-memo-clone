/** \u9996\u9875\uFF08M9\uFF09\uFF1A\u641C\u7D22 \u2192 \u72B6\u6001\u884C \u2192 \u4ECA\u5929 \u2192 \u603B\u5B58\u50A8 \u2192 \u6700\u8FD1\u6D3B\u52A8 + \u8D8B\u52BF\u3002 */
import { useMemo, useState } from 'react'
import type { ConversationListItem } from '@shared/types'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import { formatBytes, formatCount, relativeTime, truncate } from '../lib/format'
import { SearchInput } from './SearchInput'
import { StatusRow, type ConnectionState } from './StatusRow'
import { TodayPanel } from './TodayPanel'
import { StorageOverview } from './StorageOverview'
import { RecentActivityList, type ActivityItem } from './RecentActivityList'
import { ActivityTrend, type TrendPoint } from './ActivityTrend'
import { Button } from './Button'
import { Icon } from './Icon'
import { EmptyState } from './EmptyState'
import { Skeleton } from './Skeleton'

export type { ActivityItem } from './RecentActivityList'

export interface HomeTabProps {
  onSearch: (query: string) => void
  onOpenConversation: (item: ConversationListItem) => void
  onOpenActivity: (item: ActivityItem) => void
}

export function HomeTab({ onSearch, onOpenConversation, onOpenActivity }: HomeTabProps) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [syncing, setSyncing] = useState(false)

  const home = useInvoke((api) => api.homeRead(8), [])
  const library = useInvoke((api) => api.getLibraryState(), [])

  useSubscribe((events, handler) => events.onLibraryChanged(handler), () => {
    home.reload()
    library.reload()
  }, true)

  const data = home.data
  const state = library.data
  const activities: ActivityItem[] = ((data?.recent ?? []) as ConversationListItem[]).map((item) => ({
    id: item.channelId + item.threadId,
    channelId: String(item.channelId ?? ''),
    threadId: String(item.threadId ?? ''),
    title: String(item.title ?? ''),
    excerpt: String(item.preview ?? ''),
    time: relativeTime(String(item.lastActiveAt ?? ''), locale),
    turns: Number(item.messageCount ?? 0)
  }))

  const trend: TrendPoint[] = useMemo(() => {
    const days: TrendPoint[] = []
    for (let i = 13; i >= 0; i -= 1) {
      const day = new Date()
      day.setDate(day.getDate() - i)
      const iso = day.toISOString().slice(0, 10)
      const count = ((data?.recent ?? []) as ConversationListItem[]).filter((item) => String(item.lastActiveAt ?? '').slice(0, 10) === iso).length
      days.push({ date: iso.slice(5), count })
    }
    return days
  }, [data])

  const connection: ConnectionState = syncing ? 'syncing' : state?.ready ? 'connected' : 'unavailable'

  const resync = async (): Promise<void> => {
    setSyncing(true)
    toast.push(t('home.resync.resyncing'), 'info')
    const result = await call((api) => api.resyncLibrary())
    setSyncing(false)
    toast.push(result ? t('home.resync.done') : t('common.error'), result ? 'success' : 'error')
    home.reload()
    library.reload()
  }

  return (
    <div className="cm-stack">
      <SearchInput value={search} onChange={setSearch} placeholder={t('home.searchPlaceholder')} onSubmit={() => onSearch(search)} />
      <div className="cm-row-between">
        <div className="cm-section-title">{t('app.name')}</div>
        <StatusRow state={connection} detail={state?.error ?? undefined} />
      </div>

      {home.loading && !data ? (
        <Skeleton height={80} />
      ) : (
        <>
          <TodayPanel
            todayMessages={data?.todayMessages ?? 0}
            yesterdayDelta={(data?.todayMessages ?? 0) - (data?.yesterdayMessages ?? 0)}
            todayConversations={data?.todayConversations ?? 0}
            totalMessages={data?.totalMessages ?? 0}
          />
          <StorageOverview
            totalBytes={state?.indexBytes ?? 0}
            conversations={data?.totalConversations ?? 0}
            messages={data?.totalMessages ?? 0}
            sources={(data?.channels ?? []) as Array<{ channelId: string; count: number }>}
            lastSyncAt={state?.lastSyncAt ?? data?.lastSyncAt ?? null}
          />
          <div className="cm-row-between">
            <span className="cm-section-title">{t('home.resync.title')}</span>
            <Button size="sm" variant={syncing ? 'primary' : 'default'} onClick={() => void resync()}>
              <Icon name="refresh" size={13} className={syncing ? 'cm-icon--spin' : undefined} />
              {syncing ? t('home.resync.resyncing') : t('home.resync.resync')}
            </Button>
          </div>
          <RecentActivityList items={activities} onSelect={onOpenActivity} onViewAll={() => onSearch('')} />
          <ActivityTrend data={trend} />
          <div className="cm-card cm-card-pad">
            <div className="cm-row-between">
              <span className="cm-section-title">{t('home.recent.title')}</span>
              <span className="cm-muted" style={{ fontSize: 12 }}>{t('common.items', { n: formatCount(data?.recent.length ?? 0) })}</span>
            </div>
            <div className="cm-stack" style={{ gap: 4, marginTop: 10 }}>
              {((data?.recent ?? []) as ConversationListItem[]).slice(0, 5).map((item) => (
                <button key={item.channelId + item.threadId} className="cm-list-item" onClick={() => onOpenConversation(item)}>
                  <div className="cm-row-between">
                    <span className="cm-truncate" style={{ fontWeight: 600, fontSize: 13 }}>{truncate(item.title, 50)}</span>
                    <span className="cm-muted" style={{ fontSize: 11 }}>{item.messageCount}</span>
                  </div>
                  <div className="cm-truncate cm-muted" style={{ fontSize: 12 }}>{truncate(item.preview, 90)}</div>
                  <div className="cm-muted" style={{ fontSize: 11 }}>{t('library.size', { bytes: formatBytes(item.byteSize) })}</div>
                </button>
              ))}
              {(data?.recent ?? []).length === 0 ? <EmptyState icon="reminder" title={t('home.recent.empty')} /> : null}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export default HomeTab
