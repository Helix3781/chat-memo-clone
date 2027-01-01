/** 顶部对话源状态条（对齐原版 v1-header-status）：三态 + 悬停详情。 */
import { useMemo } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import type { SourceSettingState } from '@shared/types'
import { Icon } from './Icon'

export function SourceStatusBar() {
  const { t } = useI18n()
  const sources = useInvoke((api) => api.getSourcesState(), [])
  useSubscribe((events, handler) => events.onSourcesChanged(handler), () => sources.reload(), true)

  const list = (sources.data ?? []) as SourceSettingState[]
  const enabled = useMemo(() => list.filter((s) => s.enabled), [list])
  const offline = useMemo(() => enabled.filter((s) => s.offline), [enabled])

  // 三态：全部离线 / 部分离线 / 已接入
  const state: 'offline' | 'partial' | 'connected' = offline.length === 0
    ? 'connected'
    : offline.length >= enabled.length
      ? 'offline'
      : 'partial'

  const label =
    state === 'connected'
      ? t('status.connected', { n: enabled.length })
      : state === 'partial'
        ? t('status.sourcesPartiallyOffline')
        : t('status.sourcesOffline')

  const detail = offline.map((s) => t('status.offlineSource', { name: s.label })).join('；')

  return (
    <div className={`cm-statusbar cm-statusbar--${state}`} title={detail || label}>
      <span className="cm-statusbar__dot" />
      <span className="cm-statusbar__label">{label}</span>
      <Icon name="refresh" size={13} className="cm-statusbar__icon" />
    </div>
  )
}

export default SourceStatusBar
