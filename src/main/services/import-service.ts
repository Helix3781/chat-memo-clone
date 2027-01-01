import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { EventEmitter } from 'node:events'
import { AppError } from '../util/errors'
import { createLogger } from '../util/logger'
import { importStagingDir } from '../util/paths'
import type {
  ChannelId,
  ConversationImportEntry,
  ConversationImportProgress,
  ImportStatus
} from '@shared/types'
import type { SourceConversation } from '../sources/types'

const log = createLogger('import')

/** 允许导入的扩展名。 */
const ALLOWED_EXTENSIONS = new Set(['.json', '.zip', '.html', '.txt', '.md', '.jsonl'])

/**
 * 会话导入服务：管理导入条目（选择 → 添加 → 进度 → 列表 → 移除）。
 */
export class ImportService {
  private readonly events = new EventEmitter()
  private readonly entries = new Map<string, ConversationImportEntry>()
  /** 落库回调（由 main 注入 library.saveConversation）。 */
  private saveConversation: ((conversation: SourceConversation) => void) | null = null

  constructor() {
    this.events.setMaxListeners(32)
  }

  /** 注入资料库落库函数：导入解析出的会话必须真正写入资料库，否则导入等于没做。 */
  attachLibrary(save: (conversation: SourceConversation) => void): void {
    this.saveConversation = save
  }

  onProgress(listener: (progress: ConversationImportProgress) => void): () => void {
    this.events.on('progress', listener)
    return () => this.events.off('progress', listener)
  }

  private emitProgress(progress: ConversationImportProgress): void {
    this.events.emit('progress', progress)
  }

  /** 列出全部导入条目。 */
  list(): ConversationImportEntry[] {
    return [...this.entries.values()].sort((a, b) => b.id.localeCompare(a.id))
  }

  /** 添加一个导入条目并开始解析。 */
  async add(input: { sourcePath: string; displayName?: string; channelId?: ChannelId }): Promise<ConversationImportEntry> {
    const sourcePath = input.sourcePath
    let stats: Awaited<ReturnType<typeof fs.stat>>
    try {
      stats = await fs.stat(sourcePath)
    } catch (cause) {
      throw new AppError('import_file_invalid', `导入文件不存在：${sourcePath}`, { cause })
    }
    if (!stats.isFile()) {
      throw new AppError('import_file_invalid', `导入路径不是文件：${sourcePath}`)
    }
    const extension = extname(sourcePath).toLowerCase()
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      throw new AppError('import_file_invalid', `不支持的导入格式：${extension}`, {
        details: { extension }
      })
    }
    if (stats.size > 512 * 1024 * 1024) {
      throw new AppError('import_entry_too_large', '导入文件超过 512MB 上限')
    }
    const existing = this.list().find((entry) => entry.sourcePath === sourcePath)
    if (existing) {
      throw new AppError('import_duplicate_entry', `该文件已存在于导入列表：${basename(sourcePath)}`)
    }

    const id = randomUUID()
    const entry: ConversationImportEntry = {
      id,
      displayName: input.displayName ?? basename(sourcePath),
      sourcePath,
      channelId: input.channelId ?? detectChannel(sourcePath),
      status: 'pending',
      conversationCount: 0,
      importedAt: null,
      error: null
    }
    this.entries.set(id, entry)
    this.emitProgress({
      requestId: id,
      entryId: id,
      phase: 'queued',
      completed: 0,
      total: 1
    })

    void this.runImport(entry).catch((error) => {
      log.error('导入失败', error)
    })
    return entry
  }

  /** 实际执行导入解析。 */
  private async runImport(entry: ConversationImportEntry): Promise<void> {
    entry.status = 'running'
    this.emitProgress({
      requestId: entry.id,
      entryId: entry.id,
      phase: 'reading',
      completed: 0,
      total: 1
    })
    try {
      const { parseImportFile } = await import('../sources/web-import')
      const parsed = await parseImportFile(entry.sourcePath, entry.channelId)
      // 真正落库：解析出的会话逐条写入资料库（否则导入只是解析、没有效果）。
      if (this.saveConversation) {
        for (const conversation of parsed.conversations) {
          this.saveConversation(conversation)
        }
      } else {
        log.warn('未注入落库函数，导入结果未写入资料库')
      }
      entry.conversationCount = parsed.conversations.length
      entry.status = 'done'
      entry.importedAt = new Date().toISOString()
      this.emitProgress({
        requestId: entry.id,
        entryId: entry.id,
        phase: 'done',
        completed: parsed.conversations.length,
        total: parsed.conversations.length
      })
    } catch (error) {
      entry.status = 'failed'
      entry.error = error instanceof Error ? error.message : String(error)
      this.emitProgress({
        requestId: entry.id,
        entryId: entry.id,
        phase: 'failed',
        completed: 0,
        total: 1,
        message: entry.error
      })
    }
  }

  /** 移除导入条目（同时清理暂存副本）。 */
  async remove(id: string): Promise<{ removed: boolean }> {
    const entry = this.entries.get(id)
    if (!entry) return { removed: false }
    this.entries.delete(id)
    const staging = join(importStagingDir(), basename(entry.sourcePath))
    await fs.rm(staging, { force: true }).catch(() => undefined)
    this.emitProgress({
      requestId: id,
      entryId: null,
      phase: 'failed',
      completed: 0,
      total: 0,
      message: 'removed'
    })
    return { removed: true }
  }

  /** 导入条目的整体状态摘要。 */
  summary(): { total: number; byStatus: Record<ImportStatus, number> } {
    const byStatus: Record<ImportStatus, number> = {
      pending: 0,
      running: 0,
      done: 0,
      failed: 0,
      removed: 0
    }
    for (const entry of this.entries.values()) byStatus[entry.status] += 1
    return { total: this.entries.size, byStatus }
  }
}

/** 依据文件名推断采集渠道。 */
export function detectChannel(filePath: string): ChannelId {
  const name = basename(filePath).toLowerCase()
  if (name.includes('chatgpt') || name.includes('conversations.json')) return 'chatgpt-web-import'
  if (name.includes('deepseek')) return 'deepseek-web-import'
  if (name.includes('claude')) return 'claude'
  if (name.includes('gemini')) return 'gemini'
  if (name.includes('cursor')) return 'cursor_user'
  if (name.includes('codex')) return 'codex'
  if (name.includes('qwen')) return 'qwen'
  if (name.includes('kimi')) return 'kimi'
  if (name.includes('doubao')) return 'doubao'
  if (name.includes('grok')) return 'grok-bot'
  if (name.includes('opencode')) return 'opencode'
  return 'external-ai'
}
