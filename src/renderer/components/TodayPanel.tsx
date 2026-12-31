/** 今日区块：存下数 / 被读数两卡并排 + 全部卡。 */
import { useI18n } from '../hooks/useI18n'

export interface TodayPanelProps {
  saved: number
  read: number
  total: number
}

export function TodayPanel({ saved, read, total }: TodayPanelProps) {
  const { t } = useI18n()
  const cards = [
    { key: 'saved', value: saved, label: t('home.today.saved'), unit: t('home.today.savedConversations') },
    { key: 'read', value: read, label: t('home.today.read'), unit: t('home.today.readConversations') }
  ]
  return (
    <div className="cm-stack">
      <div className="cm-section-title">{t('home.today.title')}</div>
      <div className="cm-row" style={{ gap: 12 }}>
        {cards.map((card) => (
          <div key={card.key} className="cm-card cm-card-pad" style={{ flex: '1 1 0', minWidth: 0 }}>
            <div className="cm-stat__value">{card.value}</div>
            <div className="cm-stat__label">{card.label}</div>
            <div className="cm-muted" style={{ fontSize: 11 }}>{card.unit}</div>
          </div>
        ))}
      </div>
      <div className="cm-card cm-card-pad">
        <div className="cm-row-between">
          <span className="cm-section-title">{t('home.today.all')}</span>
          <span className="cm-stat__value" style={{ fontSize: 18 }}>{total}</span>
        </div>
      </div>
    </div>
  )
}

export default TodayPanel
