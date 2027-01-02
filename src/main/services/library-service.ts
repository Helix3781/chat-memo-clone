import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import type { DatabaseService } from '../db'
import type { SourceConversation } from '../sources/types'
import type { SQLInputValue as SQLParam } from 'node:sqlite'
import { AppError } from '../util/errors'
import { createLogger } from '../util/logger'
import { stripSystemInjection } from '@shared/text'
import { dataRoot, libraryAssetsDir } from '../util/paths'
import type {
  ChannelId,
  Conversation,
  ConversationDetail,
  DailyMemory,
  DailyMemoryChannel,
  ConversationListItem,
  ConversationListQuery,
  IngestionEvent,
  LibraryHomeRead,
  LibrarySavingBatchProgress,
  LibrarySavingProgress,
  LibrarySearchQuery,
  LibrarySearchResult,
  LibraryState,
  Turn
} from '@shared/types'

const log = createLogger('library')

/** trigram 索引要求关键词长度 ≥ 3；不足时直接过滤。 */
const MIN_TRIGRAM_LENGTH = 3

/** 规范化检索文本：小写、去除多余空白、压缩标点。 */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 把 FTS5 查询串转义为安全的字面量查询。 */
export function toFtsQuery(input: string): string {
  const normalized = normalizeSearchText(input)
  if (normalized.length < MIN_TRIGRAM_LENGTH) return ''
  return `"${normalized.replace(/"/g, '""')}"`
}

/**
 * 资料库服务：会话读写、搜索、保存与统计。
 *
 * 所有查询直接打在 `node:sqlite` 上，搜索走 `conversation_search` FTS5 trigram 虚拟表。
 */
export class LibraryService {
  private readonly events = new EventEmitter()
  private saving = false
  private grokHistoryJob: { cancel(): void } | null = null
  private lastSyncAt: string | null = null
  private activeJobs = 0
  private resyncInFlight: Promise<{ scanned: number; saved: number }> | null = null
  /** 最近一次扫描中各渠道「发现但无法读取」的会话数（解析过程中顺带上报，无额外目录扫描）。 */
  private unreadableByChannel: Map<ChannelId, number> = new Map()

  constructor(private readonly database: DatabaseService) {
    this.events.setMaxListeners(64)
  }

  /* ---------------------------------------------------------------- *
   * 事件
   * ---------------------------------------------------------------- */

  onChanged(listener: (payload: { reason: string }) => void): () => void {
    this.events.on('changed', listener)
    return () => this.events.off('changed', listener)
  }

  private emitChanged(reason: string): void {
    this.events.emit('changed', { reason })
  }

  /* ---------------------------------------------------------------- *
   * 状态
   * ---------------------------------------------------------------- */

  state(): LibraryState {
    const db = this.database.handle
    const conversationCount = Number(
      (db.prepare('SELECT COUNT(*) AS c FROM conversations').get() as { c: number }).c
    )
    const turnCount = Number((db.prepare('SELECT COUNT(*) AS c FROM turns').get() as { c: number }).c)
    let indexBytes = 0
    try {
      const row = db
        .prepare("SELECT SUM(LENGTH(text) + LENGTH(title_search)) AS s FROM conversations")
        .get() as { s: number | null }
      indexBytes = Number(row.s ?? 0)
    } catch {
      indexBytes = 0
    }
    return {
      ready: true,
      databasePath: this.database.file,
      dataDirectory: dataRoot(),
      conversationCount,
      turnCount,
      lastSyncAt: this.lastSyncAt,
      activeJobs: this.activeJobs,
      savingEnabled: this.saving,
      indexBytes,
      error: null
    }
  }

  /** 各渠道今日活跃统计（采集设置页的“今日摘要”）。 */
  channelTodayStats(): Array<{ channelId: ChannelId; conversations: number; messages: number }> {
    const db = this.database.handle
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    const rows = db
      .prepare(
        "SELECT channel_id AS channelId, COUNT(*) AS conversations, COALESCE(SUM(message_count), 0) AS messages FROM conversations WHERE last_active_at >= ? GROUP BY channel_id"
      )
      .all(d.toISOString()) as Array<{ channelId: ChannelId; conversations: number; messages: number }>
    return rows.map((r) => ({
      channelId: r.channelId,
      conversations: Number(r.conversations ?? 0),
      messages: Number(r.messages ?? 0)
    }))
  }

  homeRead(limit = 20): LibraryHomeRead {
    const db = this.database.handle
    const recent = this.list({ limit })
    const totals = db
      .prepare(
        'SELECT COUNT(*) AS conversations, COALESCE(SUM(message_count), 0) AS messages FROM conversations'
      )
      .get() as { conversations: number; messages: number }
    const channels = db
      .prepare(
        'SELECT channel_id AS channelId, COUNT(*) AS count FROM conversations GROUP BY channel_id ORDER BY count DESC'
      )
      .all() as Array<{ channelId: ChannelId; count: number }>
    // 今日/昨日按本地时区 0 点分界（last_active_at 为 UTC ISO 字符串，字典序可比）
    const dayStart = (offsetDays: number): string => {
      const d = new Date()
      d.setHours(0, 0, 0, 0)
      d.setDate(d.getDate() - offsetDays)
      return d.toISOString()
    }
    const messagesSince = (iso: string): number => {
      const row = db
        .prepare(
          'SELECT COALESCE(SUM(message_count), 0) AS m FROM conversations WHERE last_active_at >= ?'
        )
        .get(iso) as { m: number }
      return Number(row.m ?? 0)
    }
    const todayMessages = messagesSince(dayStart(0))
    const yesterdayMessages = messagesSince(dayStart(1)) - todayMessages
    const todayConversations = Number(
      (
        db
          .prepare('SELECT COUNT(*) AS c FROM conversations WHERE last_active_at >= ?')
          .get(dayStart(0)) as { c: number }
      ).c ?? 0
    )
    return {
      recent,
      totalConversations: Number(totals.conversations ?? 0),
      totalMessages: Number(totals.messages ?? 0),
      channels,
      lastSyncAt: this.lastSyncAt,
      todayConversations,
      todayMessages,
      yesterdayMessages
    }
  }

  /* ---------------------------------------------------------------- *
   * 读
   * ---------------------------------------------------------------- */

  /**
   * 今日记忆：聚合今天所有渠道的对话，生成可被任意 AI 读取的记忆文本。
   * 对齐原版「把你在各个 AI 里的对话整理成你的长期记忆，供它们来问」的语义。
   */
  dailyMemory(): DailyMemory {
    const db = this.database.handle
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const date = start.toISOString().slice(0, 10)
    const rows = db
      .prepare(
        `SELECT channel_id, thread_id, title, last_active_at, message_count, text
         FROM conversations
         WHERE last_active_at >= ?
         ORDER BY last_active_at DESC`
      )
      .all(start.toISOString()) as unknown as Array<Record<string, unknown>>

    const byChannel = new Map<string, DailyMemoryChannel>()
    for (const row of rows) {
      const channelId = String(row.channel_id)
      const text = stripSystemInjection(String(row.text ?? ''))
      // 取第一段用户消息作为摘要片段
      const firstUser = text
        .split(/\n(?=(?:User|用户)\n)/)
        .find((seg) => /^(User|用户)/i.test(seg.trim()))
      const excerpt = (firstUser ?? text)
        .replace(/^(User|用户)\n?/i, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200)
      const bucket = byChannel.get(channelId) ?? {
        channelId: channelId as ChannelId,
        conversations: []
      }
      bucket.conversations.push({
        threadId: String(row.thread_id),
        title: String(row.title ?? ''),
        turns: Number(row.message_count ?? 0),
        lastActiveAt: String(row.last_active_at ?? ''),
        excerpt
      })
      byChannel.set(channelId, bucket)
    }

    const channels = [...byChannel.values()].sort(
      (a, b) => b.conversations.length - a.conversations.length
    )
    const totalConversations = rows.length
    const totalMessages = rows.reduce((sum, row) => sum + Number(row.message_count ?? 0), 0)

    const lines: string[] = [
      `# ${date} 对话记忆`,
      '',
      `来源：Chat Memo（本机已备份的 AI 对话）`,
      `会话：${totalConversations} 个 · 消息：${totalMessages} 条`,
      ''
    ]
    for (const channel of channels) {
      lines.push(`## ${channel.channelId}（${channel.conversations.length} 个会话）`)
      for (const conversation of channel.conversations) {
        lines.push(`- **${conversation.title}**（${conversation.turns} 条消息）`)
        if (conversation.excerpt) lines.push(`  ${conversation.excerpt}`)
      }
      lines.push('')
    }

    return {
      date,
      generatedAt: new Date().toISOString(),
      totalConversations,
      totalMessages,
      channels,
      markdown: lines.join('\n')
    }
  }

  list(query: ConversationListQuery = {}): ConversationListItem[] {
    const db = this.database.handle
    const limit = clamp(query.limit ?? 50, 1, 500)
    const offset = Math.max(query.offset ?? 0, 0)
    const clauses: string[] = []
    const params: unknown[] = []
    if (query.channelId) {
      clauses.push('channel_id = ?')
      params.push(query.channelId)
    }
    if (query.query && query.query.trim().length >= MIN_TRIGRAM_LENGTH) {
      const fts = toFtsQuery(query.query)
      if (fts) {
        clauses.push(
          'rowid IN (SELECT rowid FROM conversation_search WHERE conversation_search MATCH ?)'
        )
        params.push(fts)
      }
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
    const rows = db
      .prepare(
        `SELECT channel_id, thread_id, title, last_active_at, message_count, byte_size, text, image_names
         FROM conversations ${where}
         ORDER BY last_active_at DESC, channel_id ASC, thread_id ASC
         LIMIT ? OFFSET ?`
      )
      .all(...(params as SQLParam[]), limit, offset) as unknown as Array<Record<string, unknown>>
    return rows.map((row) => toListItem(row))
  }

  read(channelId: ChannelId, threadId: string): ConversationDetail {
    const db = this.database.handle
    const row = db
      .prepare(
        `SELECT channel_id, thread_id, title, last_active_at, message_count, byte_size,
                text, title_search, text_search, input_version, image_names
         FROM conversations WHERE channel_id = ? AND thread_id = ?`
      )
      .get(channelId, threadId) as Record<string, unknown> | undefined
    if (!row) {
      throw new AppError('not_found', `会话不存在：${channelId}/${threadId}`, {
        details: { channelId, threadId }
      })
    }
    const turns = db
      .prepare('SELECT seq, time, activity FROM turns WHERE chat = ? ORDER BY time, seq')
      .all(`${channelId}:${threadId}`) as Array<{ seq: number; time: number; activity: string }>
    return {
      ...toConversation(row),
      turns: turns.map((turn) => decodeTurn(turn.seq, turn.time, turn.activity))
    }
  }

  /** FTS5 trigram 全文搜索。 */
  search(query: LibrarySearchQuery): LibrarySearchResult {
    const started = Date.now()
    const db = this.database.handle
    const limit = clamp(query.limit ?? 30, 1, 200)
    const offset = Math.max(query.offset ?? 0, 0)
    const fts = toFtsQuery(query.query)
    if (!fts) {
      // FTS5 trigram 需要 ≥3 个字符；1-2 字查询（如“异步”）退回 LIKE 匹配，
      // 避免短查询在 UI 上永远返回空结果。
      const raw = query.query.trim()
      if (!raw) {
        return { items: [], total: 0, tookMs: Date.now() - started, normalizedQuery: '' }
      }
      const like = '%' + raw.replace(/[%_\\]/g, (m) => '\\' + m) + '%'
      const likeChannel = query.channelId ? 'AND c.channel_id = ?' : ''
      const likeWhere = `(c.title LIKE ? ESCAPE '\\' OR c.text LIKE ? ESCAPE '\\') ${likeChannel}`
      const likeParams: SQLParam[] = query.channelId ? [like, like, query.channelId] : [like, like]
      const totalRow = db
        .prepare(`SELECT COUNT(*) AS c FROM conversations c WHERE ${likeWhere}`)
        .get(...likeParams) as { c: number }
      const rows = db
        .prepare(
          `SELECT c.channel_id, c.thread_id, c.title, c.last_active_at, c.message_count,
                  c.byte_size, c.text, c.image_names
           FROM conversations c
           WHERE ${likeWhere}
           ORDER BY c.last_active_at DESC
           LIMIT ? OFFSET ?`
        )
        .all(...likeParams, limit, offset) as Array<Record<string, unknown>>
      const items = rows.map((row) => toListItem(row))
      return { items, total: Number(totalRow.c ?? 0), tookMs: Date.now() - started, normalizedQuery: normalizeSearchText(raw) }
    }
    const params: SQLParam[] = [fts]
    let channelClause = ''
    if (query.channelId) {
      channelClause = 'AND c.channel_id = ?'
      params.push(query.channelId)
    }
    const totalRow = db
      .prepare(
        `SELECT COUNT(*) AS c FROM conversation_search s
         JOIN conversations c ON c.rowid = s.rowid
         WHERE conversation_search MATCH ? ${channelClause}`
      )
      .get(...params) as { c: number }
    const rows = db
      .prepare(
        `SELECT c.channel_id, c.thread_id, c.title, c.last_active_at, c.message_count,
                c.byte_size, c.text, c.image_names,
                snippet(conversation_search, 1, '«', '»', '…', 12) AS snippet
         FROM conversation_search s
         JOIN conversations c ON c.rowid = s.rowid
         WHERE conversation_search MATCH ? ${channelClause}
         ORDER BY rank
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as unknown as Array<Record<string, unknown>>
    const items = rows.map((row) => ({
      ...toListItem(row),
      preview: typeof row.snippet === 'string' ? stripSystemInjection(row.snippet) : ''
    }))
    return {
      items,
      total: Number(totalRow.c ?? 0),
      tookMs: Date.now() - started,
      normalizedQuery: normalizeSearchText(query.query)
    }
  }

  /* ---------------------------------------------------------------- *
   * 写
   * ---------------------------------------------------------------- */

  /** 保存一个会话（含轮次），返回保存结果。 */
  saveConversation(input: {
    channelId: ChannelId
    threadId: string
    title: string
    lastActiveAt?: string
    turns: Turn[]
    inputVersion?: string | null
    imageNames?: string[]
  }): Conversation {
    const db = this.database.handle
    const turns = input.turns
    const text = turns
      .map((turn) => `${turn.role === 'user' ? 'User' : turn.role === 'assistant' ? 'Assistant' : turn.role}\n${turn.text}`)
      .join('\n\n')
    const titleSearch = normalizeSearchText(input.title)
    const textSearch = normalizeSearchText(text)
    const lastActiveAt = input.lastActiveAt ?? new Date().toISOString()
    const byteSize = Buffer.byteLength(text, 'utf8')
    const imageNames = JSON.stringify(input.imageNames ?? [])

    this.database.transaction(() => {
      db.prepare(
        `INSERT INTO conversations
           (channel_id, thread_id, title, last_active_at, message_count, byte_size,
            text, title_search, text_search, input_version, image_names)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(channel_id, thread_id) DO UPDATE SET
           title = excluded.title,
           last_active_at = excluded.last_active_at,
           message_count = excluded.message_count,
           byte_size = excluded.byte_size,
           text = excluded.text,
           title_search = excluded.title_search,
           text_search = excluded.text_search,
           input_version = excluded.input_version,
           image_names = excluded.image_names`
      ).run(
        input.channelId,
        input.threadId,
        input.title,
        lastActiveAt,
        turns.length,
        byteSize,
        text,
        titleSearch,
        textSearch,
        input.inputVersion ?? null,
        imageNames
      )
      const chatKey = `${input.channelId}:${input.threadId}`
      db.prepare('DELETE FROM turns WHERE chat = ?').run(chatKey)
      const insertTurn = db.prepare('INSERT INTO turns (chat, time, seq, activity) VALUES (?, ?, ?, ?)')
      turns.forEach((turn, index) => {
        insertTurn.run(chatKey, turn.time || Date.now(), index + 1, JSON.stringify(turn))
      })
    })

    this.lastSyncAt = new Date().toISOString()
    this.emitChanged('saved')
    return this.read(input.channelId, input.threadId)
  }

  /** 批量保存：逐条写入并推送进度。 */
  async saveBatch(
    items: Array<{
      channelId: ChannelId
      threadId: string
      title: string
      lastActiveAt?: string
      turns: Turn[]
    }>,
    onProgress?: (progress: LibrarySavingBatchProgress) => void
  ): Promise<{ saved: number; failed: number; batchId: string }> {
    const batchId = randomUUID()
    const total = items.length
    let saved = 0
    let failed = 0
    this.saving = true
    onProgress?.({ batchId, phase: 'running', completed: 0, total })
    for (const item of items) {
      try {
        this.saveConversation(item)
        saved += 1
      } catch (error) {
        failed += 1
        log.error('批量保存失败', error)
      }
      onProgress?.({
        batchId,
        phase: 'running',
        completed: saved + failed,
        total,
        current: { channelId: item.channelId, threadId: item.threadId }
      })
    }
    this.saving = false
    onProgress?.({ batchId, phase: failed ? 'failed' : 'done', completed: saved + failed, total })
    this.emitChanged('batch')
    return { saved, failed, batchId }
  }

  /** 单条保存进度事件负载。 */
  savingProgress(payload: LibrarySavingProgress): void {
    this.events.emit('saving', payload)
  }

  /** 重新扫描（重扫采集来源）；并发调用合并为同一任务，避免多轮全量扫描互相拖慢。 */
  resync(skipSourceIds: readonly string[] = []): Promise<{ scanned: number; saved: number }> {
    if (this.resyncInFlight) return this.resyncInFlight
    const job = this.runResync(skipSourceIds).finally(() => {
      if (this.resyncInFlight === job) this.resyncInFlight = null
    })
    this.resyncInFlight = job
    return job
  }

  private async runResync(skipSourceIds: readonly string[]): Promise<{ scanned: number; saved: number }> {
    this.activeJobs += 1
    try {
      const { runAllSources } = await import('../sources/index')
      let written = 0
      const result = await runAllSources({
        skipSourceIds,
        onConversation: (conversation) => {
          if (this.saveConversationIfChanged(conversation)) written += 1
        }
      })
      this.unreadableByChannel = result.unreadableByChannel
      this.lastSyncAt = new Date().toISOString()
      this.emitChanged('resync')
      return { scanned: result.scanned, saved: written }
    } finally {
      this.activeJobs -= 1
    }
  }

  /** 未变化（标题/最后活跃时间/轮数/字节数一致）则跳过 FTS 重索引与 turns 重写；返回是否实际写入。 */
  saveConversationIfChanged(conversation: SourceConversation): boolean {
    const db = this.database.handle
    const lastActiveAt = conversation.lastActiveAt ?? new Date().toISOString()
    const text = conversation.turns
      .map((turn) => `${turn.role === 'user' ? 'User' : turn.role === 'assistant' ? 'Assistant' : turn.role}\n${turn.text}`)
      .join('\n\n')
    const byteSize = Buffer.byteLength(text, 'utf8')
    const row = db
      .prepare('SELECT title, last_active_at AS lastActiveAt, message_count AS messageCount, byte_size AS byteSize FROM conversations WHERE channel_id = ? AND thread_id = ?')
      .get(conversation.channelId, conversation.threadId) as { title: string; lastActiveAt: string; messageCount: number; byteSize: number } | undefined
    if (
      row &&
      row.title === conversation.title &&
      row.lastActiveAt === lastActiveAt &&
      Number(row.messageCount) === conversation.turns.length &&
      Number(row.byteSize) === byteSize
    ) {
      return false
    }
    this.saveConversation(conversation)
    return true
  }

  /** 最近一次扫描中各渠道「发现但无法读取」的会话数（对齐原版：解析时顺带统计，无额外扫描）。 */
  unreadableCounts(): ReadonlyMap<ChannelId, number> {
    return this.unreadableByChannel
  }

  /** 手动刷新：重建 FTS 索引并重算统计。 */
  refresh(): { rebuilt: boolean; conversations: number } {
    const db = this.database.handle
    db.exec("INSERT INTO conversation_search(conversation_search) VALUES('rebuild')")
    const conversations = Number(
      (db.prepare('SELECT COUNT(*) AS c FROM conversations').get() as { c: number }).c
    )
    this.lastSyncAt = new Date().toISOString()
    this.emitChanged('refresh')
    return { rebuilt: true, conversations }
  }

  /** 标记已呈现（防重复弹窗）。 */
  presented(channelId: ChannelId, threadId: string): { presented: boolean } {
    const db = this.database.handle
    const row = db
      .prepare('SELECT 1 AS x FROM conversations WHERE channel_id = ? AND thread_id = ?')
      .get(channelId, threadId)
    return { presented: Boolean(row) }
  }

  /* ---------------------------------------------------------------- *
   * Grok 历史同步
   * ---------------------------------------------------------------- */

  startGrokHistory(): { started: boolean; jobId: string } {
    if (this.grokHistoryJob) {
      throw new AppError('grok_sync_state_invalid', '已有正在进行的 Grok 历史同步任务')
    }
    const jobId = randomUUID()
    const controller = new AbortController()
    this.grokHistoryJob = { cancel: () => controller.abort() }
    void (async () => {
      try {
        const { runSource } = await import('../sources/index')
        await runSource('grok-bot', {
          signal: controller.signal,
          onConversation: (conversation) => {
            this.saveConversation(conversation)
          }
        })
        this.emitChanged('grok-history')
      } catch (error) {
        if ((error as { name?: string })?.name !== 'AbortError') {
          log.warn('Grok 历史同步中断', error)
        }
      } finally {
        this.grokHistoryJob = null
      }
    })()
    return { started: true, jobId }
  }

  cancelGrokHistory(): { cancelled: boolean } {
    const job = this.grokHistoryJob
    if (!job) return { cancelled: false }
    job.cancel()
    this.grokHistoryJob = null
    return { cancelled: true }
  }

  /* ---------------------------------------------------------------- *
   * 采集事件
   * ---------------------------------------------------------------- */

  recordIngestionEvent(event: IngestionEvent): void {
    const db = this.database.handle
    db.prepare(
      `INSERT OR REPLACE INTO ingestion_events
         (channel_id, thread_id, batch_id, accepted_at, message_groups,
          capture_device_id, capture_device_name, ingest_method)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      event.channelId,
      event.threadId,
      event.batchId,
      event.acceptedAt,
      JSON.stringify(event.messageGroups),
      event.captureDeviceId,
      event.captureDeviceName,
      event.ingestMethod
    )
  }

  ingestionEvents(channelId: ChannelId, threadId: string): IngestionEvent[] {
    const db = this.database.handle
    const rows = db
      .prepare(
        `SELECT channel_id, thread_id, batch_id, accepted_at, message_groups,
                capture_device_id, capture_device_name, ingest_method
         FROM ingestion_events WHERE channel_id = ? AND thread_id = ?
         ORDER BY accepted_at ASC, batch_id ASC`
      )
      .all(channelId, threadId) as Array<Record<string, unknown>>
    return rows.map((row) => ({
      channelId: row.channel_id as ChannelId,
      threadId: row.thread_id as string,
      batchId: row.batch_id as string,
      acceptedAt: row.accepted_at as string,
      messageGroups: safeParseArray(row.message_groups),
      captureDeviceId: (row.capture_device_id as string | null) ?? null,
      captureDeviceName: (row.capture_device_name as string | null) ?? null,
      ingestMethod: (row.ingest_method as IngestionEvent['ingestMethod']) ?? null
    }))
  }

  /** 资料库图片目录。 */
  get assetsDirectory(): string {
    return libraryAssetsDir()
  }
}

/* ------------------------------------------------------------------ *
 * 辅助
 * ------------------------------------------------------------------ */

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.trunc(value), min), max)
}

function safeParseArray(value: unknown): unknown[] {
  if (typeof value !== 'string') return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function toConversation(row: Record<string, unknown>): Conversation {
  return {
    channelId: row.channel_id as ChannelId,
    threadId: row.thread_id as string,
    title: String(row.title ?? ''),
    lastActiveAt: String(row.last_active_at ?? ''),
    messageCount: Number(row.message_count ?? 0),
    byteSize: Number(row.byte_size ?? 0),
    text: String(row.text ?? ''),
    titleSearch: String(row.title_search ?? ''),
    textSearch: String(row.text_search ?? ''),
    inputVersion: (row.input_version as string | null) ?? null,
    imageNames: safeParseArray(row.image_names) as string[] | null
  }
}

function toListItem(row: Record<string, unknown>): ConversationListItem {
  const text = String(row.text ?? '')
  return {
    channelId: row.channel_id as ChannelId,
    threadId: row.thread_id as string,
    title: String(row.title ?? ''),
    lastActiveAt: String(row.last_active_at ?? ''),
    messageCount: Number(row.message_count ?? 0),
    byteSize: Number(row.byte_size ?? 0),
    preview: stripSystemInjection(text).slice(0, 200),
    imageNames: safeParseArray(row.image_names) as string[]
  }
}

function decodeTurn(seq: number, time: number, activity: string): Turn {
  const timestamp = Number(time) || 0
  try {
    const parsed = JSON.parse(activity) as Turn
    return { ...parsed, index: parsed.index ?? seq, time: timestamp || Number(parsed.time) || 0 }
  } catch {
    return { index: seq, role: 'assistant', text: activity, time: timestamp }
  }
}

