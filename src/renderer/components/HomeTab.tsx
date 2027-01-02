/** 首页（M9）：搜索 → 今日双卡 → 总存储 → 最近活动（对齐原版结构）。 */
import { useMemo, useState } from 'react'
import type { ConversationListItem } from '@shared/types'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import { channelDisplayName } from '@shared/channel-labels'
import { SearchInput } from './SearchInput'
import { TodayPanel } from './TodayPanel'
import { StorageOverview } from './StorageOverview'
import { RecentActivityList, type ActivityItem } from './RecentActivityList'
import type { TrendPoint } from './ActivityTrend'
import { Skeleton } from './Skeleton'

export type { ActivityItem } from './RecentActivityList'

export interface HomeTabProps {
  onSearch: (query: string) => void
  onOpenActivity: (item: ActivityItem) => void
  /** 打开「跨 AI 互通引导」。 */
  onOpenInterop?: () => void
  onOpenLocalBackup?: () => void
}

export function HomeTab({ onSearch, onOpenActivity, onOpenInterop, onOpenLocalBackup }: HomeTabProps) {
  const { t } = useI18n()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [syncing, setSyncing] = useState(false)

  const home = useInvoke((api) => api.homeRead(40), [])
  const agents = useInvoke((api) => api.getLocalAgents(), [])

  /** 已检测到的本机 AI（跨 AI 互通卡里的图标链）。 */
  const interopIcons = useMemo(
    () =>
      ((agents.data ?? []) as Array<{ id: string; label: string; detected: boolean }>)
        .filter((a) => a.detected)
        .slice(0, 5)
        .map((a) => ({ key: a.id, label: a.label })),
    [agents.data]
  )

  /** 渠道 ID → 显示名（总存储占比列表用，补齐全渠道中文显示名）。 */
  const channelLabels = useMemo(() => {
    const labels: Record<string, string> = {}
    for (const id of ['workbuddy', 'deepseek-harness', 'codex', 'claude', 'claude-code', 'chatgpt', 'zcode', 'antigravity']) {
      labels[id] = channelDisplayName(id)
    }
    for (const a of (agents.data ?? []) as Array<{ id: string; label: string }>) {
      if (a.id !== 'codex') labels[a.id] = a.label
    }
    labels.codex = 'ChatGPT（Codex）'
    return labels
  }, [agents.data])

  useSubscribe((events, handler) => events.onLibraryChanged(handler), () => {
    home.reload()
  }, true)

  const data = home.data
  const activities: ActivityItem[] = ((data?.recent ?? []) as ConversationListItem[]).map((item) => ({
    id: item.channelId + item.threadId,
    channelId: String(item.channelId ?? ''),
    threadId: String(item.threadId ?? ''),
    title: String(item.title ?? ''),
    excerpt: String(item.preview ?? ''),
    time: String(item.lastActiveAt ?? ''),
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

  const resync = async (): Promise<void> => {
    setSyncing(true)
    toast.push(t('home.resync.resyncing'), 'info')
    const result = await call((api) => api.resyncLibrary())
    setSyncing(false)
    toast.push(result ? t('home.resync.done') : t('common.error'), result ? 'success' : 'error')
    home.reload()
  }

  return (
    <div className="cm-stack">
      <SearchInput value={search} onChange={setSearch} placeholder={t('home.searchPlaceholder')} onSubmit={() => onSearch(search)} />
      {home.loading && !data ? (
        <Skeleton height={80} />
      ) : (
        <>
          <TodayPanel
            todayMessages={data?.todayMessages ?? 0}
            yesterdayDelta={(data?.todayMessages ?? 0) - (data?.yesterdayMessages ?? 0)}
            todayConversations={data?.todayConversations ?? 0}
            trend={trend.map((d) => d.count)}
            interopIcons={interopIcons}
            interopPro={false}
            onOpenInterop={onOpenInterop}
            onOpenLocalBackup={onOpenLocalBackup}
          />
          <StorageOverview
            messages={data?.totalMessages ?? 0}
            sources={(data?.channels ?? []) as Array<{ channelId: string; count: number }>}
            labels={channelLabels}
            onResync={() => void resync()}
            syncing={syncing}
          />
          <RecentActivityList items={activities} onSelect={onOpenActivity} onViewAll={() => onSearch('')} />
        </>
      )}
    </div>
  )
}

export default HomeTab
