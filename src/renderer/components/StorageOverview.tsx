/** 存储概览卡：总量 + 来源分布条。 */
import { useMemo } from 'react'
import { formatBytes } from '../lib/format'
import { useI18n } from '../hooks/useI18n'

export interface StorageSource {
  channelId: string
  count: number
}

export interface StorageOverviewProps {
  totalBytes: number
  conversations: number
  messages: number
  sources: StorageSource[]
  lastSyncAt: string | null
}

const COLORS = ['var(--cm-source-1)', 'var(--cm-source-2)', 'var(--cm-source-3)']

export function StorageOverview({ totalBytes, conversations, messages, sources, lastSyncAt }: StorageOverviewProps) {
  const { t, locale } = useI18n()
  const total = useMemo(() => sources.reduce((acc, item) => acc + item.count, 0), [sources])

  return (
    <div className="cm-card cm-card-pad cm-stack">
      <div className="cm-row-between">
        <span className="cm-section-title">{t('home.storage.title')}</span>
        <span className="cm-muted" style={{ fontSize: 12 }}>
          {t('home.storage.used')} {formatBytes(totalBytes, locale === 'zh-CN' ? 1 : 1)}
        </span>
      </div>
      <div className="cm-row" style={{ gap: 24 }}>
        <div>
          <div className="cm-stat__value">{conversations}</div>
          <div className="cm-stat__label">{t('home.storage.conversations')}</div>
        </div>
        <div>
          <div className="cm-stat__value">{messages}</div>
          <div className="cm-stat__label">{t('home.storage.messages')}</div>
        </div>
      </div>
      <div>
        <div className="cm-section-title" style={{ marginBottom: 6 }}>{t('home.storage.bySource')}</div>
        <div className="cm-source-bar">
          {sources.map((source, index) => (
            <div
              key={source.channelId}
              className="cm-source-bar__seg"
              style={{
                width: total > 0 ? (source.count / total) * 100 + '%' : '0%',
                background: COLORS[index % COLORS.length]
              }}
            />
          ))}
        </div>
        <div className="cm-source-legend">
          {sources.map((source, index) => (
            <span key={source.channelId}>
              <span className="cm-source-legend__dot" style={{ background: COLORS[index % COLORS.length] }} />
              {source.channelId} · {source.count} · {total > 0 ? Math.round((source.count / total) * 100) : 0}%
            </span>
          ))}
        </div>
      </div>
      <div className="cm-muted" style={{ fontSize: 12 }}>
        {lastSyncAt ? t('home.resync.at', { time: lastSyncAt }) : t('home.resync.never')}
      </div>
    </div>
  )
}

export default StorageOverview
