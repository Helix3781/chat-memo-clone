/** 今日区块：今日消息（较昨日）/ 今日新会话 + 全部消息卡。 */
import { useI18n } from '../hooks/useI18n'

export interface TodayPanelProps {
  /** 今日消息数。 */
  todayMessages: number
  /** 较昨日增减（正为多，负为少，0 持平）。 */
  yesterdayDelta: number
  /** 今日新会话数。 */
  todayConversations: number
  /** 总消息数。 */
  totalMessages: number
}

export function TodayPanel({ todayMessages, yesterdayDelta, todayConversations, totalMessages }: TodayPanelProps) {
  const { t } = useI18n()
  const deltaText = yesterdayDelta > 0 ? `+${yesterdayDelta}` : String(yesterdayDelta)
  const deltaKey = yesterdayDelta > 0 ? 'home.trend.comparisonMore' : yesterdayDelta < 0 ? 'home.trend.comparisonLess' : 'home.trend.comparisonSame'
  return (
    <div className="cm-stack">
      <div className="cm-section-title">{t('home.today.title')}</div>
      <div className="cm-row" style={{ gap: 12 }}>
        <div className="cm-card cm-card-pad" style={{ flex: '1 1 0', minWidth: 0 }}>
          <div className="cm-stat__value">{todayMessages}</div>
          <div className="cm-stat__label">{t('home.today.messages')}</div>
          <div className="cm-muted" style={{ fontSize: 11 }}>
            {t('home.today.vsYesterday', { delta: deltaText })} · {t(deltaKey as never)}
          </div>
        </div>
        <div className="cm-card cm-card-pad" style={{ flex: '1 1 0', minWidth: 0 }}>
          <div className="cm-stat__value">{todayConversations}</div>
          <div className="cm-stat__label">{t('home.today.newConversations')}</div>
          <div className="cm-muted" style={{ fontSize: 11 }}>{t('home.today.savedConversations')}</div>
        </div>
      </div>
      <div className="cm-card cm-card-pad">
        <div className="cm-row-between">
          <span className="cm-section-title">{t('home.today.all')}</span>
          <span className="cm-stat__value" style={{ fontSize: 18 }}>{totalMessages}</span>
        </div>
        <div className="cm-muted" style={{ fontSize: 11 }}>{t('home.today.totalMessages')}</div>
      </div>
    </div>
  )
}

export default TodayPanel
