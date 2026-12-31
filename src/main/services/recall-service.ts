import { createHash, randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import type { DatabaseService } from '../db'
import { AppError } from '../util/errors'
import { createLogger } from '../util/logger'
import type {
  ChannelId,
  RecallActivity,
  RecallActivityDetail,
  RecallCaller,
  RecallContext,
  RecallDelivery,
  Turn
} from '@shared/types'

const log = createLogger('recall')

/**
 * Recall 服务：检索历史对话并按两阶段（prepared → committed）投递。
 */
export class RecallService {
  private readonly events = new EventEmitter()

  constructor(private readonly database: DatabaseService) {
    this.events.setMaxListeners(32)
  }

  onChanged(listener: (payload: { reason: string }) => void): () => void {
    this.events.on('changed', listener)
    return () => this.events.off('changed', listener)
  }

  private emitChanged(reason: string): void {
    this.events.emit('changed', { reason })
  }

  /* ---------------------------------------------------------------- *
   * 调用方 / 上下文
   * ---------------------------------------------------------------- */

  upsertCaller(caller: RecallCaller): void {
    this.database.handle
      .prepare(
        `INSERT INTO recall_callers (caller_id, name, icon_url) VALUES (?, ?, ?)
         ON CONFLICT(caller_id) DO UPDATE SET name = excluded.name, icon_url = excluded.icon_url`
      )
      .run(caller.callerId, caller.name, caller.iconUrl)
  }

  callers(): RecallCaller[] {
    const rows = this.database.handle
      .prepare('SELECT caller_id AS callerId, name, icon_url AS iconUrl FROM recall_callers ORDER BY name')
      .all() as unknown as RecallCaller[]
    return rows
  }

  openContext(processId: string, callerId: string): RecallContext {
    const db = this.database.handle
    db.prepare(
      `INSERT INTO recall_contexts (process_id, caller_id) VALUES (?, ?)
       ON CONFLICT(process_id) DO UPDATE SET caller_id = excluded.caller_id`
    ).run(processId, callerId)
    return { processId, callerId }
  }

  closeContext(processId: string): void {
    this.database.handle.prepare('DELETE FROM recall_contexts WHERE process_id = ?').run(processId)
  }

  /* ---------------------------------------------------------------- *
   * 检索
   * ---------------------------------------------------------------- */

  /** 检索活动列表：按调用方 / 关键词检索已投递的 Recall 证据。 */
  activities(query: { limit?: number; offset?: number; callerId?: string } = {}): RecallActivity[] {
    const db = this.database.handle
    const limit = Math.min(Math.max(query.limit ?? 30, 1), 200)
    const offset = Math.max(query.offset ?? 0, 0)
    const params: Array<string | number> = []
    let where = "WHERE d.status = 'committed'"
    if (query.callerId) {
      where += ' AND c.caller_id = ?'
      params.push(query.callerId)
    }
    const rows = db
      .prepare(
        `SELECT d.prepared_id AS preparedId, d.query, d.finalized_at AS finalizedAt,
                d.evidence_json AS evidenceJson, d.expanded_json AS expandedJson,
                c.caller_id AS callerId, COALESCE(cl.name, c.caller_id) AS callerName
         FROM recall_deliveries d
         JOIN recall_contexts c ON c.process_id = d.process_id
         LEFT JOIN recall_callers cl ON cl.caller_id = c.caller_id
         ${where}
         ORDER BY d.finalized_at DESC, d.prepared_id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as Array<Record<string, unknown>>
    return rows.map((row) => {
      const evidence = safeArray(row.evidenceJson)
      const first = evidence[0] as { channelId?: ChannelId; threadId?: string; title?: string } | undefined
      return {
        activityId: String(row.preparedId),
        channelId: (first?.channelId ?? 'external-ai') as ChannelId,
        threadId: first?.threadId ?? '',
        title: first?.title ?? String(row.query ?? ''),
        excerpt: String(row.query ?? ''),
        createdAt: String(row.finalizedAt ?? ''),
        score: 1,
        callerId: String(row.callerId ?? ''),
        callerName: String(row.callerName ?? '')
      }
    })
  }

  /** 读取单条活动详情。 */
  readActivity(activityId: string): RecallActivityDetail {
    const db = this.database.handle
    const row = db
      .prepare(
        `SELECT d.prepared_id AS preparedId, d.query, d.finalized_at AS finalizedAt,
                d.evidence_json AS evidenceJson, d.expanded_json AS expandedJson,
                d.payload_hash AS payloadHash, c.caller_id AS callerId,
                COALESCE(cl.name, c.caller_id) AS callerName
         FROM recall_deliveries d
         JOIN recall_contexts c ON c.process_id = d.process_id
         LEFT JOIN recall_callers cl ON cl.caller_id = c.caller_id
         WHERE d.prepared_id = ?`
      )
      .get(activityId) as Record<string, unknown> | undefined
    if (!row) {
      throw new AppError('recall_activity_not_found', `Recall 活动不存在：${activityId}`, {
        details: { activityId }
      })
    }
    const evidence = safeArray(row.evidenceJson) as Array<{
      channelId?: ChannelId
      threadId?: string
      title?: string
      turns?: Turn[]
    }>
    const first = evidence[0]
    return {
      activityId: String(row.preparedId),
      channelId: (first?.channelId ?? 'external-ai') as ChannelId,
      threadId: first?.threadId ?? '',
      title: first?.title ?? String(row.query ?? ''),
      excerpt: String(row.query ?? ''),
      createdAt: String(row.finalizedAt ?? ''),
      score: 1,
      callerId: String(row.callerId ?? ''),
      callerName: String(row.callerName ?? ''),
      turns: first?.turns ?? [],
      payloadHash: String(row.payloadHash ?? ''),
      expanded: safeArray(row.expandedJson) as string[],
      evidence: evidence.map((item) =>
        typeof item === 'string'
          ? item
          : [item?.title, item?.channelId ? String(item.channelId) : '', item?.threadId ? '#' + String(item.threadId) : '']
              .filter(Boolean)
              .join(' · ') || JSON.stringify(item)
      )
    }
  }

  /* ---------------------------------------------------------------- *
   * 投递（prepared → committed）
   * ---------------------------------------------------------------- */

  /** 准备一次投递：写入 prepared 记录并返回 payload hash。 */
  prepare(input: {
    processId: string
    requestId: string
    query: string
    expanded: unknown[]
    evidence: unknown[]
  }): { preparedId: string; payloadHash: string } {
    const db = this.database.handle
    if (!input.evidence.length) {
      throw new AppError('recall_activity_invalid', 'Recall 证据不能为空')
    }
    const preparedId = randomUUID()
    const payloadHash = createHash('sha256')
      .update(JSON.stringify({ query: input.query, expanded: input.expanded, evidence: input.evidence }))
      .digest('hex')
    db.prepare(
      `INSERT INTO recall_deliveries
         (prepared_id, process_id, request_id, status, finalized_at, query,
          expanded_json, evidence_json, payload_hash)
       VALUES (?, ?, ?, 'prepared', NULL, ?, ?, ?, ?)`
    ).run(
      preparedId,
      input.processId,
      input.requestId,
      input.query,
      JSON.stringify(input.expanded),
      JSON.stringify(input.evidence),
      payloadHash
    )
    return { preparedId, payloadHash }
  }

  /** 提交投递：prepared → committed。 */
  commit(preparedId: string): RecallDelivery {
    const db = this.database.handle
    const row = db
      .prepare('SELECT status FROM recall_deliveries WHERE prepared_id = ?')
      .get(preparedId) as { status: RecallDelivery['status'] } | undefined
    if (!row) {
      throw new AppError('prepared_not_found', `投递记录不存在：${preparedId}`)
    }
    if (row.status === 'committed') return this.delivery(preparedId)
    if (row.status === 'abandoned') {
      throw new AppError('prepared_abandoned', `投递已废弃：${preparedId}`)
    }
    db.prepare(
      `UPDATE recall_deliveries SET status = 'committed', finalized_at = ? WHERE prepared_id = ?`
    ).run(new Date().toISOString(), preparedId)
    this.emitChanged('committed')
    return this.delivery(preparedId)
  }

  /** 废弃投递。 */
  abandon(preparedId: string): { abandoned: boolean } {
    const db = this.database.handle
    const result = db
      .prepare(
        `UPDATE recall_deliveries SET status = 'abandoned', finalized_at = ? WHERE prepared_id = ?`
      )
      .run(new Date().toISOString(), preparedId)
    if (result.changes > 0) this.emitChanged('abandoned')
    return { abandoned: result.changes > 0 }
  }

  delivery(preparedId: string): RecallDelivery {
    const row = this.database.handle
      .prepare(
        `SELECT prepared_id AS preparedId, process_id AS processId, request_id AS requestId,
                status, finalized_at AS finalizedAt, query,
                expanded_json AS expandedJson, evidence_json AS evidenceJson,
                payload_hash AS payloadHash
         FROM recall_deliveries WHERE prepared_id = ?`
      )
      .get(preparedId) as Record<string, unknown> | undefined
    if (!row) throw new AppError('prepared_not_found', `投递记录不存在：${preparedId}`)
    return {
      preparedId: String(row.preparedId),
      processId: String(row.processId),
      requestId: String(row.requestId),
      status: row.status as RecallDelivery['status'],
      finalizedAt: (row.finalizedAt as string | null) ?? null,
      query: String(row.query ?? ''),
      expanded: safeArray(row.expandedJson),
      evidence: safeArray(row.evidenceJson),
      payloadHash: String(row.payloadHash ?? '')
    }
  }

  /** 统计已提交投递数。 */
  committedCount(): number {
    const row = this.database.handle
      .prepare("SELECT COUNT(*) AS c FROM recall_deliveries WHERE status = 'committed'")
      .get() as { c: number }
    return Number(row.c ?? 0)
  }

  /** 记录一次会话列表事件。 */
  recordConversationListEvent(event: {
    id?: string
    requestId: string
    callerId: string
    finalizedAt: string
    dates: unknown[]
    sources?: unknown[] | null
    timeZone: string
  }): string {
    const id = event.id ?? randomUUID()
    this.database.handle
      .prepare(
        `INSERT INTO conversation_list_events
           (id, request_id, caller_id, finalized_at, dates_json, sources_json, time_zone)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(caller_id, request_id) DO UPDATE SET
           finalized_at = excluded.finalized_at,
           dates_json = excluded.dates_json,
           sources_json = excluded.sources_json,
           time_zone = excluded.time_zone`
      )
      .run(
        id,
        event.requestId,
        event.callerId,
        event.finalizedAt,
        JSON.stringify(event.dates),
        event.sources === null || event.sources === undefined ? null : JSON.stringify(event.sources),
        event.timeZone
      )
    return id
  }
}

function safeArray(value: unknown): unknown[] {
  if (typeof value !== 'string') return Array.isArray(value) ? value : []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    log.warn('解析 Recall JSON 失败')
    return []
  }
}

