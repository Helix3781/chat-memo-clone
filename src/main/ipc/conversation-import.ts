import { CONVERSATION_IMPORT_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'
import type { ChannelId } from '@shared/types'

/** 会话导入通道（5 个）。 */
export function registerConversationImportHandlers(context: AppContext): void {
  handle(CONVERSATION_IMPORT_CHANNELS.add, async (_ctx, input) => {
    const record = (input ?? {}) as Record<string, unknown>
    const entry = await context.imports.add({
      sourcePath: String(record.sourcePath ?? ''),
      displayName: typeof record.displayName === 'string' ? record.displayName : undefined,
      channelId: typeof record.channelId === 'string' ? (record.channelId as ChannelId) : undefined
    })
    send(CONVERSATION_IMPORT_CHANNELS.progress, {
      requestId: entry.id,
      entryId: entry.id,
      phase: 'queued',
      completed: 0,
      total: 1
    })
    return entry
  })

  handle(CONVERSATION_IMPORT_CHANNELS.choose, async () => {
    const { dialog } = await import('electron')
    const result = await dialog.showOpenDialog({
      title: '选择导入文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '会话导出', extensions: ['json', 'jsonl', 'zip', 'html'] }
      ]
    })
    if (result.canceled) return { files: [] as string[] }
    return { files: result.filePaths }
  })

  handle(CONVERSATION_IMPORT_CHANNELS.list, () => context.imports.list())

  handle(CONVERSATION_IMPORT_CHANNELS.remove, async (_ctx, id) => {
    const result = await context.imports.remove(String(id ?? ''))
    return result
  })

  handle(CONVERSATION_IMPORT_CHANNELS.progress, () => context.imports.list())
}
