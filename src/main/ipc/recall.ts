import { RECALL_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** Recall 通道（3 个）。 */
export function registerRecallHandlers(context: AppContext): void {
  handle(RECALL_CHANNELS.list, (_ctx, query) => {
    const record = (query ?? {}) as Record<string, unknown>
    return context.recall.activities({
      limit: typeof record.limit === 'number' ? record.limit : undefined,
      offset: typeof record.offset === 'number' ? record.offset : undefined,
      callerId: typeof record.callerId === 'string' ? record.callerId : undefined
    })
  })

  handle(RECALL_CHANNELS.read, (_ctx, activityId) => context.recall.readActivity(String(activityId ?? '')))

  handle(RECALL_CHANNELS.changed, () => ({ committed: context.recall.committedCount() }))
}

/** 向 renderer 推送 recall 变更。 */
export function emitRecallChanged(context: AppContext, reason: string): void {
  send(RECALL_CHANNELS.changed, { reason, committed: context.recall.committedCount() })
}

/** 订阅 recall 服务变更并转发到 renderer。 */
export function bindRecallEvents(context: AppContext): void {
  context.recall.onChanged((payload) => {
    send(RECALL_CHANNELS.changed, payload)
  })
}
