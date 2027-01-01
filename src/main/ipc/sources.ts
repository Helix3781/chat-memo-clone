import { SOURCES_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import { listSources } from '../sources'
import { detectLocalAgents } from '../services/local-agents'
import type { AppContext } from './context'
import type { SourceSettingState, IngestMethod } from '@shared/types'

/** 采集设置（sources:state / toggle / changed）。 */
export function registerSourcesHandlers(context: AppContext): void {
  const build = (): SourceSettingState[] => {
    const disabled = new Set(context.settings.disabledSourceIds())
    const detected = new Map(detectLocalAgents().map((a) => [a.id, a.detected]))
    const stats = new Map(context.library.channelTodayStats().map((s) => [s.channelId, s]))
    return listSources().map((s) => {
      const st = stats.get(s.id)
      const isDetected = detected.get(s.id) ?? false
      const isEnabled = !disabled.has(s.id)
      return {
        id: s.id,
        label: s.label,
        method: s.method as IngestMethod,
        enabled: isEnabled,
        detected: isDetected,
        // 离线：用户已开启采集，但本机读不到该渠道的数据目录。
        offline: isEnabled && !isDetected,
        todayMessages: st?.messages ?? 0,
        todayConversations: st?.conversations ?? 0
      }
    })
  }

  handle(SOURCES_CHANNELS.state, () => build())
  handle(SOURCES_CHANNELS.changed, () => build())
  handle(SOURCES_CHANNELS.toggle, async (_ctx, id, enabled) => {
    await context.settings.setSourceEnabled(String(id ?? ''), Boolean(enabled))
    send(SOURCES_CHANNELS.changed, build())
    return build()
  })
}
