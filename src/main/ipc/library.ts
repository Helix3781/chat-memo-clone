import { LIBRARY_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'
import type { ChannelId, ConversationListQuery, LibrarySearchQuery } from '@shared/types'

/** 资料库通道（13 个）。 */
export function registerLibraryHandlers(context: AppContext): void {
  handle(LIBRARY_CHANNELS.state, () => context.library.state())

  handle(LIBRARY_CHANNELS.list, (_ctx, query) =>
    context.library.list(normalizeListQuery(query))
  )

  handle(LIBRARY_CHANNELS.read, (_ctx, channelId, threadId) =>
    context.library.read(String(channelId) as ChannelId, String(threadId ?? ''))
  )

  handle(LIBRARY_CHANNELS.search, (_ctx, query) => {
    const normalized = normalizeSearchQuery(query)
    return context.library.search(normalized)
  })

  handle(LIBRARY_CHANNELS.resync, async () => {
    return context.library.resync(context.settings.disabledSourceIds())
  })

  handle(LIBRARY_CHANNELS.grokHistoryStart, () => context.library.startGrokHistory())

  handle(LIBRARY_CHANNELS.grokHistoryCancel, () => context.library.cancelGrokHistory())

  handle(LIBRARY_CHANNELS.presented, (_ctx, channelId, threadId) =>
    context.library.presented(String(channelId) as ChannelId, String(threadId ?? ''))
  )

  handle(LIBRARY_CHANNELS.homeRead, (_ctx, limit) => context.library.homeRead(toLimit(limit)))

  handle(LIBRARY_CHANNELS.saving, (_ctx, channelId, threadId) =>
    context.library.savingProgress({
      channelId: String(channelId) as ChannelId,
      threadId: String(threadId ?? ''),
      phase: 'indexing',
      completed: 0,
      total: 0
    })
  )

  handle(LIBRARY_CHANNELS.savingBatch, async (_ctx, items) => {
    const list = Array.isArray(items) ? items : []
    return context.library.saveBatch(list as never)
  })

  handle(LIBRARY_CHANNELS.refresh, () => context.library.refresh())

  handle(LIBRARY_CHANNELS.changed, () => context.library.state())

  // 资料库完成重扫/批量导入/刷新后统一推送一次变更（含后台自适应采集，跳过逐条 saved 风暴）。
  context.library.onChanged((payload) => {
    if (payload.reason !== 'saved') send(LIBRARY_CHANNELS.changed, payload)
  })
}

function toLimit(value: unknown): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return 20
  return Math.min(Math.trunc(parsed), 200)
}

function normalizeListQuery(query: unknown): ConversationListQuery {
  if (!query || typeof query !== 'object') return {}
  const record = query as Record<string, unknown>
  return {
    channelId: typeof record.channelId === 'string' ? (record.channelId as ChannelId) : undefined,
    limit: typeof record.limit === 'number' ? record.limit : undefined,
    offset: typeof record.offset === 'number' ? record.offset : undefined,
    query: typeof record.query === 'string' ? record.query : undefined
  }
}

function normalizeSearchQuery(query: unknown): LibrarySearchQuery {
  const record = (query ?? {}) as Record<string, unknown>
  return {
    query: typeof record.query === 'string' ? record.query : '',
    limit: typeof record.limit === 'number' ? record.limit : undefined,
    offset: typeof record.offset === 'number' ? record.offset : undefined,
    channelId: typeof record.channelId === 'string' ? (record.channelId as ChannelId) : undefined
  }
}
