/** 总存储卡（对齐原版单卡）：标题 + 大数字 + 条消息 + 渠道占比 + 溢出标记。 */
import { useMemo } from 'react'
import { useI18n } from '../hooks/useI18n'
import { Icon } from './Icon'

export interface StorageSource {
  channelId: string
  count: number
}

export interface StorageOverviewProps {
  totalBytes?: number
  conversations?: number
  /** 总消息数（卡片大数字）。 */
  messages: number
  sources: StorageSource[]
  lastSyncAt?: string | null
  /** 渠道显示名映射，缺失时回退为 channelId。 */
  labels?: Record<string, string>
  /** 手动重新扫描入口（仅图标，不占独立行）。 */
  onResync?: () => void
  syncing?: boolean
}

const COLORS = ['var(--cm-source-1)', 'var(--cm-source-2)', 'var(--cm-source-3)']

export function StorageOverview({ messages, sources, labels, onResync, syncing }: StorageOverviewProps) {
  const { t, locale } = useI18n()
  const total = useMemo(() => sources.reduce((acc, item) => acc + item.count, 0), [sources])

  const rows = useMemo(
    () =>
      sources.map((source, index) => ({
        channelId: source.channelId,
        label: labels?.[source.channelId] || source.channelId,
        count: source.count,
        pct: total > 0 ? Math.round((source.count / total) * 100) : 0,
        color: COLORS[index % COLORS.length]
      })),
    [sources, total, labels]
  )

  // 一行最多显示 4 项；不足 4 项时仍留 1 项进「+N」溢出标记（与原版一致）。
  const visibleCount = rows.length <= 1 ? rows.length : Math.min(4, rows.length - 1)
  const visible = rows.slice(0, visibleCount)
  const hidden = rows.slice(visibleCount)

  return (
    <div className="cm-card cm-card-pad cm-storage-card cm-stack" style={{ gap: 8 }}>
      <div className="cm-row-between cm-storage-card__head">
        <span className="cm-storage-sum">
          <span className="cm-section-title">{t('home.storage.title')}</span>
          <span className="cm-storage-sum__value">{messages.toLocaleString(locale)}</span>
          <span className="cm-storage-sum__unit">{t('home.today.messages')}</span>
        </span>
        {onResync ? (
          <button
            type="button"
            className="cm-storage-card__refresh"
            onClick={onResync}
            title={syncing ? t('home.resync.resyncing') : t('home.resync.resync')}
            aria-label={t('home.resync.resync')}
          >
            <Icon name="refresh" size={13} className={syncing ? 'cm-icon--spin' : undefined} />
          </button>
        ) : null}
      </div>
      <div className="cm-source-bar" aria-hidden>
        {rows.map((row) => (
          <div
            key={row.channelId}
            className="cm-source-bar__seg"
            style={{ width: total > 0 ? (row.count / total) * 100 + '%' : '0%', background: row.color }}
          />
        ))}
      </div>
      <div className="cm-storage-legend">
        {visible.map((row) => (
          <span key={row.channelId} className="cm-storage-legend__item" title={`${row.label} ${row.pct}%`}>
            <span className="cm-source-legend__dot" style={{ background: row.color }} />
            <span className="cm-storage-legend__name">{row.label}</span>
            <b>{row.pct}%</b>
          </span>
        ))}
        {hidden.length > 0 ? (
          <span className="cm-storage-legend__more" tabIndex={0} title={hidden.map((r) => `${r.label} ${r.pct}%`).join('、')}>
            +{hidden.length}
            <span className="cm-storage-legend__pop" aria-hidden>
              {hidden.map((r) => (
                <span key={r.channelId}>
                  <span className="cm-source-legend__dot" style={{ background: r.color }} />
                  <span className="cm-storage-legend__name">{r.label}</span>
                  <b>{r.pct}%</b>
                </span>
              ))}
            </span>
          </span>
        ) : null}
      </div>
    </div>
  )
}

export default StorageOverview
