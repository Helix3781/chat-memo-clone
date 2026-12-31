import { CONVERSATION_LIST_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** 会话列表（采集）通道（3 个）。 */
export function registerConversationListHandlers(context: AppContext): void {
  handle(CONVERSATION_LIST_CHANNELS.list, (_ctx, query) => {
    const record = (query ?? {}) as Record<string, unknown>
    const limit = typeof record.limit === 'number' ? record.limit : 50
    const offset = typeof record.offset === 'number' ? record.offset : 0
    return {
      activities: context.library.list({ limit, offset }),
      total: context.library.state().conversationCount
    }
  })

  handle(CONVERSATION_LIST_CHANNELS.read, (_ctx, activityId) => {
    const key = String(activityId ?? '')
    const [channelId, threadId] = key.split('::')
    return context.library.read(
      (channelId || 'external-ai') as Parameters<AppContext['library']['read']>[0],
      threadId ?? ''
    )
  })

  handle(CONVERSATION_LIST_CHANNELS.changed, () => context.library.state())
}

/** 订阅资料库变更并转发到 conversation-list:changed。 */
export function bindConversationListEvents(context: AppContext): void {
  context.library.onChanged((payload) => {
    send(CONVERSATION_LIST_CHANNELS.changed, payload)
  })
}
