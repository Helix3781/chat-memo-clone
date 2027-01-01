import { AUTO_SYNC_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** 后台自动采集（auto-sync:state / sync / changed）。 */
export function registerAutoSyncHandlers(context: AppContext): void {
  handle(AUTO_SYNC_CHANNELS.state, () => context.autoSync.snapshot())
  handle(AUTO_SYNC_CHANNELS.sync, async () => {
    await context.autoSync.syncNow()
    return context.autoSync.snapshot()
  })

  // 状态变化转发到渲染层
  context.autoSync.onChanged((state) => {
    send(AUTO_SYNC_CHANNELS.changed, state)
  })
}
