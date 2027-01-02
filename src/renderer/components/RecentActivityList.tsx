/** 最近活动列表 + 查看全部。 */
import type { ReactNode } from 'react'
import { useI18n } from '../hooks/useI18n'
import { truncate } from '../lib/format'
import { stripSystemInjection } from '@shared/text'
import { Badge } from './Badge'
import { Button } from './Button'

export interface ActivityItem {
  id: string
  channelId: string
  threadId: string
  title: string
  excerpt: string
  time: string
  /** 会话轮数（来自资料库 message_count）。 */
  turns?: number
}

export interface RecentActivityListProps {
  items: ActivityItem[]
  onSelect: (item: ActivityItem) => void
  onViewAll: () => void
}

export function RecentActivityList({ items, onSelect, onViewAll }: RecentActivityListProps) {
  const { t } = useI18n()
  return (
    <div className="cm-card cm-stack">
      <div className="cm-row-between">
        <span className="cm-section-title">{t('home.recent.title')}</span>
        <Button variant="ghost" size="sm" onClick={onViewAll}>
          {t('common.viewAll')}
        </Button>
      </div>
      {items.length === 0 ? (
        <div className="cm-muted" style={{ padding: '12px 0' }}>{t('home.recent.empty')}</div>
      ) : (
        <div className="cm-stack" style={{ gap: 2 }}>
          {items.map((item) => (
            <button key={item.id} className="cm-list-item" onClick={() => onSelect(item)}>
              <div className="cm-recent-row">
                <span className="cm-recent-row__title">{item.title}</span>
                <span className="cm-recent-row__badges">
                  {typeof item.turns === 'number' && item.turns > 0 ? (
                    <Badge kind="primary" className="cm-recent-row__badge--turns">{t('home.recent.turns', { n: item.turns })}</Badge>
                  ) : null}
                  <Badge kind="primary" className="cm-recent-row__badge">
                    <span className="cm-truncate">{item.channelId}</span>
                  </Badge>
                </span>
              </div>
              <div className="cm-truncate cm-muted" style={{ fontSize: 12 }}>
                {truncate(stripSystemInjection(item.excerpt).replace(/^(User|Assistant|用户|助手)\n?/i, '').trim(), 80)}
              </div>
              <div className="cm-muted" style={{ fontSize: 12 }}>{item.time}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function RecentActivitySkeleton(): ReactNode {
  return <div className="cm-stack" style={{ gap: 6 }} />
}

export default RecentActivityList
