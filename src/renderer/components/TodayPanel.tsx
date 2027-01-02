/** 今日动态区（对齐原版首页）：本地备份卡 + 跨 AI 互通卡。 */
import { useI18n } from '../hooks/useI18n'
import { Icon } from './Icon'
import { ChannelGlyph } from './ChannelGlyph'

export interface TodayPanelProps {
  /** 今日消息数。 */
  todayMessages: number
  /** 较昨日增减（正为多，负为少，0 持平）。 */
  yesterdayDelta: number
  /** 今日新会话数。 */
  todayConversations: number
  /** 近 14 天每日消息数（迷你柱状图）。 */
  trend?: number[]
  /** 跨 AI 互通：已接入的本机 AI 图标链。 */
  interopIcons?: Array<{ key: string; label: string }>
  /** 跨 AI 互通：是否已开通 Pro（默认不展示 Pro 角标）。 */
  interopPro?: boolean
  /** 点击「看看效果」。 */
  onOpenInterop?: () => void
  /** 点击本地备份卡。 */
  onOpenLocalBackup?: () => void
}

export function TodayPanel({
  todayMessages,
  yesterdayDelta,
  trend = [],
  interopIcons = [],
  interopPro = false,
  onOpenInterop,
  onOpenLocalBackup
}: TodayPanelProps) {
  const { t, locale } = useI18n()
  const compareText =
    yesterdayDelta > 0
      ? locale === 'zh-CN' ? `比昨天多 ${yesterdayDelta} 条` : `${yesterdayDelta} more than yesterday`
      : yesterdayDelta < 0
        ? locale === 'zh-CN' ? `比昨天少 ${Math.abs(yesterdayDelta)} 条` : `${Math.abs(yesterdayDelta)} fewer than yesterday`
        : t('home.trend.comparisonSame')
  const peak = Math.max(1, ...trend)

  const leftKey = interopIcons[0]?.key ?? 'workbuddy'
  const rightKey = interopIcons[1]?.key ?? 'codex'

  return (
    <div className="cm-stack" style={{ gap: 10 }}>
      <span className="cm-section-title">{t('home.today.title')}</span>
      <div className="cm-row" style={{ gap: 12, alignItems: 'stretch' }}>
        {/* 本地备份 */}
        <div className="cm-card cm-card-pad cm-stack" style={{ flex: '1 1 0', minWidth: 0, gap: 8, cursor: onOpenLocalBackup ? 'pointer' : undefined }} onClick={onOpenLocalBackup}>
          <div className="cm-row-between">
            <span className="cm-row" style={{ gap: 6 }}>
              <Icon name="library" size={14} />
              <span style={{ fontWeight: 600, fontSize: 13 }}>{t('home.today.localBackup')}</span>
            </span>
            <Icon name="chevronRight" size={13} className="cm-muted" />
          </div>
          <div className="cm-row" style={{ gap: 12, alignItems: 'flex-end' }}>
            <div>
              <div className="cm-stat__value" style={{ fontSize: 32, lineHeight: 1.1 }}>{todayMessages.toLocaleString(locale)}</div>
              <div className="cm-muted" style={{ fontSize: 12, marginTop: 2 }}>{t('home.today.messages')}</div>
            </div>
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
            {todayMessages === 0 ? t('home.today.noNewMessages') : compareText}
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
          <div className="cm-row" style={{ gap: 8, alignItems: 'center', minHeight: 32 }}>
            <span className="cm-interop-flow" title={interopIcons[0]?.label}>
              <ChannelGlyph id={leftKey} size={28} />
            </span>
            <span className="cm-interop-dots" aria-hidden />
            <span className="cm-interop-flow" title="Chat Memo">
              <ChannelGlyph id="memo" size={28} />
            </span>
            <span className="cm-interop-dots" aria-hidden />
            <span className="cm-interop-flow" title={interopIcons[1]?.label}>
              <ChannelGlyph id={rightKey} size={28} />
            </span>
            <span className="cm-spacer" />
            <button className="cm-btn cm-btn--sm cm-btn--ghost cm-interop-see" onClick={onOpenInterop}>
              {t('home.today.seeEffect')}<Icon name="chevronRight" size={12} />
            </button>
          </div>
          <div className="cm-muted" style={{ fontSize: 12 }}>{t('home.today.interopDesc')}</div>
        </div>
      </div>
    </div>
  )
}

export default TodayPanel
