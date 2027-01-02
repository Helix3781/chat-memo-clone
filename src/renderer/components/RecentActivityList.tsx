/** 最近活动（对齐原版首页）：同批次同渠道聚合为「标题 等 N 个会话 · 存入 M 条新消息」时间线。 */
import type { ReactNode } from 'react'
import { useI18n } from '../hooks/useI18n'
import { channelDisplayName } from '@shared/channel-labels'
import { ChannelGlyph } from './ChannelGlyph'

export interface ActivityItem {
  id: string
  channelId: string
  threadId: string
  title: string
  excerpt: string
  /** ISO 时间字符串（由 HomeTab 传入 lastActiveAt）。 */
  time: string
  /** 消息数（来自资料库 message_count）。 */
  turns?: number
}

export interface RecentActivityListProps {
  items: ActivityItem[]
  onSelect: (item: ActivityItem) => void
  onViewAll: () => void
}

interface ActivityGroup {
  key: string
  first: ActivityItem
  count: number
  messageCount: number
}

/** 相邻同渠道且时间差 ≤5 分钟的会话归为同一次同步活动（与原版分组表现一致）。 */
function groupActivities(items: ActivityItem[]): ActivityGroup[] {
  const groups: ActivityGroup[] = []
  for (const item of items) {
    const last = groups[groups.length - 1]
    const t = Date.parse(item.time)
    const lt = last ? Date.parse(last.first.time) : NaN
    if (last && last.first.channelId === item.channelId && Number.isFinite(t) && Number.isFinite(lt) && Math.abs(lt - t) <= 5 * 60 * 1000) {
      last.count += 1
      last.messageCount += item.turns ?? 0
    } else {
      groups.push({ key: item.id, first: item, count: 1, messageCount: item.turns ?? 0 })
    }
  }
  return groups
}

function formatActivityTime(iso: string, locale: 'zh-CN' | 'en'): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (v: number): string => String(v).padStart(2, '0')
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d >= today) return hm
  if (d >= yesterday) return `${locale === 'zh-CN' ? '昨天' : 'Yesterday'} ${hm}`
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${hm}`
}

export function RecentActivityList({ items, onSelect, onViewAll }: RecentActivityListProps) {
  const { t, locale } = useI18n()
  const groups = groupActivities(items)
  return (
    <div className="cm-recent">
      <div className="cm-row-between cm-recent__head">
        <span className="cm-section-title">{t('home.recent.title')}</span>
        <button type="button" className="cm-recent__more" onClick={onViewAll}>
          {t('common.viewAll')}<span aria-hidden> ›</span>
        </button>
      </div>
      {items.length === 0 ? (
        <div className="cm-muted" style={{ padding: '12px 0' }}>{t('home.recent.empty')}</div>
      ) : (
        <div className="cm-recent__list">
          {groups.map((group, idx) => {
            const title = group.count > 1
              ? locale === 'zh-CN' ? `${group.first.title} 等 ${group.count} 个会话` : `${group.first.title} and ${group.count - 1} more`
              : group.first.title
            const sub = locale === 'zh-CN'
              ? `${channelDisplayName(group.first.channelId)} 存入 ${group.messageCount} 条新消息`
              : `${channelDisplayName(group.first.channelId)} saved ${group.messageCount} messages`
            return (
              <button
                key={group.key}
                type="button"
                className={'cm-recent__row' + (idx === groups.length - 1 ? ' cm-recent__row--last' : '')}
                onClick={() => onSelect(group.first)}
              >
                <span className="cm-recent__rail">
                  <span className="cm-recent__icon"><ChannelGlyph id={group.first.channelId} size={28} /></span>
                </span>
                <span className="cm-recent__body">
                  <span className="cm-recent__line1">
                    <span className="cm-recent__title">{title}</span>
                    <span className="cm-recent__time">{formatActivityTime(group.first.time, locale)}</span>
                  </span>
                  <span className="cm-recent__sub">{sub}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function RecentActivitySkeleton(): ReactNode {
  return <div className="cm-stack" style={{ gap: 6 }} />
}

export default RecentActivityList
