/** 14 天活动趋势细柱图。 */
import { useMemo } from 'react'
import { useI18n } from '../hooks/useI18n'

export interface TrendPoint {
  date: string
  count: number
}

export interface ActivityTrendProps {
  data: TrendPoint[]
  height?: number
}

export function ActivityTrend({ data, height = 72 }: ActivityTrendProps) {
  const { t, locale } = useI18n()
  const max = useMemo(() => {
    const peak = data.reduce((acc, item) => Math.max(acc, item.count), 0)
    return Math.max(peak, 1)
  }, [data])

  const today = data.length ? data[data.length - 1] : undefined
  const yesterday = data.length > 1 ? data[data.length - 2] : undefined

  const comparison = (): string => {
    if (!today || !yesterday) return t('home.trend.comparisonSame')
    if (today.count < yesterday.count) return t('home.trend.comparisonLess')
    if (today.count > yesterday.count) return t('home.trend.comparisonMore')
    return t('home.trend.comparisonSame')
  }

  return (
    <div>
      <div className="cm-row-between" style={{ marginBottom: 10 }}>
        <span className="cm-section-title">{t('home.trend.title')}</span>
        <span className="cm-muted" style={{ fontSize: 12 }}>
          {today ? String(today.count) : '0'} · {comparison()}
        </span>
      </div>
      <div className="cm-trend" style={{ height }}>
        {data.map((point, index) => {
          const isToday = index === data.length - 1
          const pct = Math.max(3, Math.round((point.count / max) * 100))
          return (
            <div
              key={point.date}
              className={'cm-trend__bar' + (isToday ? ' cm-trend__bar--today' : '')}
              style={{ height: pct + '%' }}
              title={locale === 'zh-CN' ? point.date + ' · ' + point.count : point.date + ' · ' + point.count}
            />
          )
        })}
      </div>
      <div className="cm-trend__axis">
        <span>{data.length ? data[0].date : ''}</span>
        <span>{today ? today.date : ''}</span>
      </div>
    </div>
  )
}

export default ActivityTrend
