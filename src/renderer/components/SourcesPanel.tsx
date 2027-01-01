/** 采集设置页：渠道卡片 + 启用开关 + 今日摘要 + 检测横幅。 */
import { useMemo, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { SourceSettingState } from '@shared/types'
import { Button } from './Button'
import { Badge } from './Badge'
import { Icon } from './Icon'
import { ImportPanel } from './ImportPanel'

export interface SourcesPanelProps {
  /** 打开「接入 AI 助手」引导（原版第二个 tab）。 */
  onOpenAssist: () => void
}

/** 渠道卡片图标映射（按 channel_id 前缀）。 */
function channelIcon(id: string): 'brain' | 'mcp' | 'pro' | 'file' {
  if (id.includes('codex')) return 'brain'
  if (id.includes('claude')) return 'brain'
  if (id.includes('workbuddy')) return 'pro'
  if (id.includes('mcp')) return 'mcp'
  return 'file'
}

export function SourcesPanel({ onOpenAssist }: SourcesPanelProps) {
  const { t } = useI18n()
  const toast = useToast()
  const [showUndetected, setShowUndetected] = useState(false)

  const sources = useInvoke((api) => api.getSourcesState(), [])
  const list = (sources.data ?? []) as SourceSettingState[]

  useSubscribe((events, handler) => events.onSourcesChanged(handler), () => sources.reload(), true)

  const detected = useMemo(() => list.filter((s) => s.detected), [list])
  const undetected = useMemo(() => list.filter((s) => !s.detected), [list])
  const enabledCount = list.filter((s) => s.enabled).length

  const enableAll = async (): Promise<void> => {
    for (const item of list.filter((s) => !s.enabled)) {
      await call((api) => api.toggleSource(item.id, true))
    }
    sources.reload()
  }

  const toggle = async (item: SourceSettingState, enabled: boolean): Promise<void> => {
    const result = await call((api) => api.toggleSource(item.id, enabled))
    if (result) {
      sources.reload()
      toast.push(enabled ? t('sources.enabled') : t('sources.disabled'), 'success')
    }
  }

  const renderCard = (item: SourceSettingState): JSX.Element => (
    <div key={item.id} className="cm-card cm-card-pad cm-row" style={{ gap: 12, alignItems: 'flex-start' }}>
      <span className="cm-att__icon"><Icon name={channelIcon(item.id)} size={16} /></span>
      <div className="cm-att__meta" style={{ flex: 1, minWidth: 0 }}>
        <div className="cm-row" style={{ gap: 8 }}>
          <span className="cm-att__name">{item.label}</span>
          {item.detected ? (
            <Badge kind="success">{t('sources.detected')}</Badge>
          ) : (
            <Badge kind="default">{t('sources.notDetected')}</Badge>
          )}
        </div>
        <div className="cm-att__sub">
          {item.detected
            ? t('sources.todaySummary', { messages: item.todayMessages, conversations: item.todayConversations })
            : t('sources.notDetectedHint')}
        </div>
      </div>
      <input
        type="checkbox"
        className="cm-check"
        checked={item.enabled}
        aria-label={item.label}
        onChange={() => void toggle(item, !item.enabled)}
      />
    </div>
  )


  return (
    <div className="cm-stack" style={{ gap: 14 }}>
      <div className="cm-card cm-card-pad cm-row-between">
        <div className="cm-stack" style={{ gap: 4 }}>
          <span className="cm-section-title">{t('sources.title')}</span>
          <span className="cm-muted" style={{ fontSize: 12 }}>{t('sources.desc')}</span>
        </div>
        <div className="cm-row" style={{ gap: 8 }}>
          <span className="cm-muted" style={{ fontSize: 12 }}>
            {t('sources.enabledCount', { on: enabledCount, total: list.length })}
          </span>
          <Button size="sm" onClick={() => void enableAll()}>
            {t('sources.enableAll')}
          </Button>
          <Button size="sm" variant="primary" onClick={onOpenAssist}>
            {t('sources.assist')}
          </Button>
        </div>
      </div>

      <ImportPanel onOpenAssist={onOpenAssist} />

      {detected.length > 0 ? (
        <div className="cm-stack" style={{ gap: 8 }}>
          <span className="cm-section-title">{t('sources.detectedTitle')}</span>
          {detected.map(renderCard)}
        </div>
      ) : (
        <div className="cm-card cm-card-pad cm-muted">{t('sources.noneDetected')}</div>
      )}

      {undetected.length > 0 ? (
        <div className="cm-stack" style={{ gap: 8 }}>
          <button className="cm-btn cm-btn--ghost cm-btn--sm" onClick={() => setShowUndetected((v) => !v)}>
            <Icon name={showUndetected ? 'chevronDown' : 'chevronRight'} size={13} />
            {t('sources.otherChannels', { n: undetected.length })}
          </button>
          {showUndetected ? undetected.map(renderCard) : null}
        </div>
      ) : null}
    </div>
  )
}

export default SourcesPanel
