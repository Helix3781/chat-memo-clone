/** 今日动态区（对齐原版首页）：本地备份卡 + 跨 AI 互通卡。 */
import { useI18n } from '../hooks/useI18n'
import { Icon } from './Icon'

export interface TodayPanelProps {
  /** 今日消息数。 */
  todayMessages: number
  /** 较昨日增减（正为多，负为少，0 持平）。 */
  yesterdayDelta: number
  /** 今日新会话数。 */
  todayConversations: number
  /** 总消息数。 */
  totalMessages: number
  /** 近 14 天每日消息数（迷你柱状图）。 */
  trend?: number[]
  /** 跨 AI 互通：已接入的本机 AI 图标链。 */
  interopIcons?: Array<{ key: string; label: string }>
  /** 跨 AI 互通：是否已开通 Pro。 */
  interopPro?: boolean
  /** 点击「看看效果」。 */
  onOpenInterop?: () => void
}

export function TodayPanel({
  todayMessages,
  yesterdayDelta,
  todayConversations,
  totalMessages,
  trend = [],
  interopIcons = [],
  interopPro = false,
  onOpenInterop
}: TodayPanelProps) {
  const { t } = useI18n()
  const deltaText = yesterdayDelta > 0 ? `+${yesterdayDelta}` : String(yesterdayDelta)
  const deltaKey =
    yesterdayDelta > 0
      ? 'home.trend.comparisonMore'
      : yesterdayDelta < 0
        ? 'home.trend.comparisonLess'
        : 'home.trend.comparisonSame'
  const peak = Math.max(1, ...trend)

  return (
    <div className="cm-stack" style={{ gap: 10 }}>
      <span className="cm-section-title">{t('home.today.title')}</span>
      <div className="cm-row" style={{ gap: 12, alignItems: 'stretch' }}>
        {/* 本地备份 */}
        <div className="cm-card cm-card-pad cm-stack" style={{ flex: '1 1 0', minWidth: 0, gap: 8 }}>
          <div className="cm-row-between">
            <span className="cm-row" style={{ gap: 6 }}>
              <Icon name="library" size={14} />
              <span style={{ fontWeight: 600, fontSize: 13 }}>{t('home.today.localBackup')}</span>
            </span>
            <Icon name="chevronRight" size={13} className="cm-muted" />
          </div>
          <div className="cm-row" style={{ gap: 12, alignItems: 'flex-end' }}>
            <div>
              <div className="cm-stat__value" style={{ fontSize: 30 }}>{todayMessages}</div>
              <div className="cm-muted" style={{ fontSize: 12 }}>{t('home.today.messages')}</div>
            </div>
            {/* 迷你柱状图 */}
            <div className="cm-spark" aria-hidden>
              {trend.map((value, index) => (
                <span
                  key={index}
                  className="cm-spark__bar"
                  style={{ height: `${Math.max(6, Math.round((value / peak) * 26))}px` }}
                />
              ))}
            </div>
          </div>
          <div className="cm-muted" style={{ fontSize: 12 }}>
            {todayMessages === 0
              ? t('home.today.noNewMessages')
              : `${t('home.today.vsYesterday', { delta: deltaText })} · ${t(deltaKey as never)} · ${t('home.today.newConversations', { n: todayConversations })}`}
          </div>
        </div>

        {/* 跨 AI 互通 */}
        <div className="cm-card cm-card-pad cm-stack" style={{ flex: '1 1 0', minWidth: 0, gap: 8 }}>
          <div className="cm-row-between">
            <span className="cm-row" style={{ gap: 6 }}>
              <Icon name="interop" size={14} />
              <span style={{ fontWeight: 600, fontSize: 13 }}>{t('home.today.interop')}</span>
            </span>
            {interopPro ? <span className="cm-badge cm-badge--primary">{t('home.today.pro')}</span> : null}
          </div>
          <div className="cm-row" style={{ gap: 6, alignItems: 'center' }}>
            {interopIcons.slice(0, 4).map((icon, index) => (
              <span key={icon.key} className="cm-row" style={{ gap: 6 }}>
                {index > 0 ? <span className="cm-muted" style={{ fontSize: 12 }}>—</span> : null}
                <span className="cm-interop__icon" title={icon.label}>
                  <Icon name="brain" size={14} />
                </span>
              </span>
            ))}
            {interopIcons.length > 4 ? (
              <span className="cm-muted" style={{ fontSize: 12 }}>+{interopIcons.length - 4}</span>
            ) : null}
            <span className="cm-spacer" />
            <button className="cm-btn cm-btn--sm cm-btn--ghost" onClick={onOpenInterop}>
              {t('home.today.seeEffect')}<Icon name="chevronRight" size={12} />
            </button>
          </div>
          <div className="cm-muted" style={{ fontSize: 12 }}>{t('home.today.interopDesc')}</div>
          <div className="cm-muted" style={{ fontSize: 12 }}>{t('home.today.totalMessages')}：{totalMessages}</div>
        </div>
      </div>
    </div>
  )
}

export default TodayPanel
