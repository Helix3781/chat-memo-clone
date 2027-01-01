import { CLOUD_SYNC_CHANNELS } from '@shared/ipc'
import { handle } from './registry'
import type { AppContext } from './context'

/** 跨设备云同步开关（本地闭环：无服务端，仅持久化偏好）。 */
export function registerCloudSyncHandlers(context: AppContext): void {
  handle(CLOUD_SYNC_CHANNELS.get, () => context.settings.cloudSync())
  handle(CLOUD_SYNC_CHANNELS.set, async (_ctx, enabled) =>
    context.settings.setCloudSync(Boolean(enabled))
  )
}
