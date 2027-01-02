/** 顶部对话源状态条（对齐原版 v1-header-status）：三态 + 悬停详情。 */
import { useMemo } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import type { SourceSettingState, AutoSyncState } from '@shared/types'
import { call } from '../lib/bridge'
import { Icon } from './Icon'

export function SourceStatusBar() {
  const { t } = useI18n()
  const sources = useInvoke((api) => api.getSourcesState(), [])
  useSubscribe((events, handler) => events.onSourcesChanged(handler), () => sources.reload(), true)

  const auto = useInvoke((api) => api.getAutoSyncState(), [])
  useSubscribe((events, handler) => events.onAutoSyncChanged(handler), () => auto.reload(), true)
  const sync = auto.data as AutoSyncState | undefined

  const list = (sources.data ?? []) as SourceSettingState[]
  const enabled = useMemo(() => list.filter((s) => s.enabled), [list])
  const offline = useMemo(() => enabled.filter((s) => s.offline), [enabled])
  const unreadable = useMemo(() => enabled.filter((s) => s.unreadableConversations > 0), [enabled])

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

  const detail = [
    ...offline.map((s) => t('status.offlineSource', { name: s.label })),
    ...unreadable.map((s) => t('status.unreadableSource', { name: s.label, n: s.unreadableConversations }))
  ].join('；')
  const tip = [label, detail, t('status.autoRefresh')].filter(Boolean).join('；')

  return (
    <div className={`cm-statusbar cm-statusbar--${state}`} title={tip}>
      <span className="cm-statusbar__dot" />
      <span className="cm-statusbar__label">{sync?.updating ? t('status.updating') : label}</span>
      {sync?.checkedAt ? (
        <span className="cm-statusbar__meta">{t('status.autoRefresh')}</span>
      ) : null}
      <button className="cm-statusbar__refresh" onClick={() => void call((api) => api.runAutoSync())} title={t('status.refreshNow')}>
        <Icon name="refresh" size={13} className={sync?.updating ? 'cm-icon--spin' : undefined} />
      </button>
    </div>
  )
}

export default SourceStatusBar
