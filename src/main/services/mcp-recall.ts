import { randomUUID } from 'node:crypto'
import type { ChannelId } from '@shared/types'
import { stripSystemInjection } from '@shared/text'
import type { DatabaseService } from '../db'
import type { ListConversationsInput, RecallInput } from './mcp-library'

/** 单条召回片段。 */
export interface RecallExcerpt {
  /** 片段正文（原文）。 */
  text: string
  /** 说话角色：user / assistant。 */
  role: 'user' | 'assistant'
  /** 所属会话。 */
  conversationId: { channelId: ChannelId; threadId: string; title: string }
  /** 消息时间（ISO）。 */
  timestamp: string
}

/** 一次 recall 的结果。 */
export interface RecallResult {
  processId: string
  excerpts: RecallExcerpt[]
  /** 本次实际使用的查询（含 alternatives 命中）。 */
  queries: string[]
  /** 已被先前 process_id 交付过而跳过的片段数。 */
  skippedDelivered: number
}

/** 单个片段最大长度（防止单条超长正文塞爆对方上下文）。 */
const MAX_EXCERPT_LENGTH = 1200
/** 单次 recall 返回的最大片段数。 */
const MAX_EXCERPTS = 20
/** 单次 recall 输出的最大总长度。 */
const MAX_TOTAL_LENGTH = 24000

/** 按 process_id 记录已交付片段（同一 query 续查时跳过）。 */
const DELIVERED = new Map<string, Set<string>>()

/** 片段去重键。 */
function excerptKey(excerpt: RecallExcerpt): string {
  return `${excerpt.conversationId.channelId}/${excerpt.conversationId.threadId}/${excerpt.timestamp}/${excerpt.text.slice(0, 80)}`
}

/** 归一化查询（便于多查询命中同一片段）。 */
function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * 跨来源召回引擎（对齐原版 recall 语义）。
 *
 * - 机械检索：query + alternatives 逐条在 FTS/正文里找命中片段，按相关性排序。
 * - 返回**原文片段 + 出处**（角色 / 渠道 / 会话标题 / 时间），供别的 AI 直接引用。
 * - process_id：同一 process_id 再次调用时，跳转已交付片段（原版语义）。
 * - from / to：按消息时间过滤（YYYY-MM-DD）。
 * - sources：按渠道过滤。
 */
export class McpRecallEngine {
  constructor(private readonly database: DatabaseService) {}

  /** 召回：返回原文片段与出处。 */
  recall(input: RecallInput): RecallResult {
    const queries = [input.query, ...(input.alternatives ?? [])].map((q) => q.trim()).filter(Boolean)
    const from = input.from ? `${input.from}T00:00:00.000Z` : null
    const to = input.to ? `${input.to}T23:59:59.999Z` : null
    const sources = new Set((input.sources ?? []).map((s) => s.trim()).filter(Boolean))

    const processId = input.process_id?.trim() || randomUUID()
    const delivered = DELIVERED.get(processId) ?? new Set<string>()

    const found = new Map<string, RecallExcerpt>()
    const scoreByKey = new Map<string, number>()
    for (const query of queries) {
      const needle = normalize(query)
      if (!needle) continue
      const rows = this.searchRows(needle, sources, from, to)
      for (const { row, score, focus } of rows) {
        const excerpt = toExcerpt(row, focus)
        const key = excerptKey(excerpt)
        if (found.has(key)) {
          scoreByKey.set(key, Math.max(scoreByKey.get(key) ?? 0, score))
          continue
        }
        found.set(key, excerpt)
        scoreByKey.set(key, score)
      }
    }

    // 相关性排序：加权相关度分高的排前，其次时间新的
    const all = [...found.values()]
    all.sort((a, b) => {
      const sa = scoreByKey.get(excerptKey(a)) ?? 0
      const sb = scoreByKey.get(excerptKey(b)) ?? 0
      if (sa !== sb) return sb - sa
      return b.timestamp.localeCompare(a.timestamp)
    })

    // 跳过此前已交付的片段
    const skipped = all.filter((e) => delivered.has(excerptKey(e))).length
    const pending = all.filter((e) => !delivered.has(excerptKey(e)))
    // 控制返回体积：条数上限 + 总长度上限
    const excerpts: RecallExcerpt[] = []
    let total = 0
    for (const excerpt of pending) {
      if (excerpts.length >= MAX_EXCERPTS) break
      const remain = MAX_TOTAL_LENGTH - total
      if (remain <= 0) break
      const clipped = excerpt.text.length > remain ? { ...excerpt, text: excerpt.text.slice(0, remain) } : excerpt
      excerpts.push(clipped)
      total += clipped.text.length
    }

    // 记录本次交付
    const next = new Set(delivered)
    for (const excerpt of excerpts) next.add(excerptKey(excerpt))
    DELIVERED.set(processId, next)

    return { processId, excerpts, queries, skippedDelivered: skipped }
  }

  /** 列出时间范围内的会话（标题 / 平台 / 最早日期 / 范围内有对话的日期）。 */
  listConversations(input: ListConversationsInput): {
    conversations: Array<{
      channelId: ChannelId
      threadId: string
      title: string
      platform: string
      earliestDate: string
      activeDates: string[]
      messageCount: number
    }>
    from: string | null
    to: string | null
  } {
    const from = input.from ? `${input.from}T00:00:00.000Z` : null
    const to = input.to ? `${input.to}T23:59:59.999Z` : null
    const sources = (input.sources ?? []).map((s) => s.trim()).filter(Boolean)

    const clauses: string[] = []
    const params: unknown[] = []
    if (from) {
      clauses.push('last_active_at >= ?')
      params.push(from)
    }
    if (to) {
      clauses.push('last_active_at <= ?')
      params.push(to)
    }
    if (sources.length) {
      clauses.push(`channel_id IN (${sources.map(() => '?').join(',')})`)
      params.push(...sources)
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
    const rows = this.database.handle
      .prepare(
        `SELECT channel_id, thread_id, title, last_active_at, message_count, text
         FROM conversations ${where}
         ORDER BY last_active_at DESC
         LIMIT 50`
      )
      .all(...(params as never[])) as Array<Record<string, unknown>>

    const conversations = rows.slice(0, 50).map((row) => {
      const channelId = String(row.channel_id) as ChannelId
      const dates = extractDates(String(row.text ?? ''))
      return {
        channelId,
        threadId: String(row.thread_id),
        title: String(row.title ?? ''),
        platform: channelId,
        earliestDate: dates[0] ?? String(row.last_active_at).slice(0, 10),
        activeDates: dates.filter((d) => (!from || d >= input.from!) && (!to || d <= input.to!)).slice(0, 30),
        messageCount: Number(row.message_count ?? 0)
      }
    })
    return { conversations, from: input.from ?? null, to: input.to ?? null }
  }

  /** 短语优先 + 关键词分词候选检索，再在 JS 内按命中覆盖度与权重打分。 */
  private searchRows(
    needle: string,
    sources: Set<string>,
    from: string | null,
    to: string | null
  ): Array<{ row: Record<string, unknown>; score: number; focus: string }> {
    const terms = tokenizeTerms(needle)
    const conds: string[] = ['(LOWER(text) LIKE ? OR LOWER(title) LIKE ?)']
    const matchParams: unknown[] = [`%${needle}%`, `%${needle}%`]
    for (const term of terms.slice(0, 12)) {
      if (term === needle) continue
      conds.push('(LOWER(text) LIKE ? OR LOWER(title) LIKE ?)')
      matchParams.push(`%${term}%`, `%${term}%`)
    }

    const params: unknown[] = [...matchParams]
    const clauses = [conds.join(' OR ')]
    if (sources.size) {
      clauses.push(`channel_id IN (${[...sources].map(() => '?').join(',')})`)
      params.push(...sources)
    }
    if (from) {
      clauses.push('last_active_at >= ?')
      params.push(from)
    }
    if (to) {
      clauses.push('last_active_at <= ?')
      params.push(to)
    }
    const rows = this.database.handle
      .prepare(
        `SELECT channel_id, thread_id, title, text, last_active_at
         FROM conversations
         WHERE ${clauses.join(' AND ')}
         ORDER BY last_active_at DESC
         LIMIT 600`
      )
      .all(...(params as never[])) as Array<Record<string, unknown>>

    const scored: Array<{ row: Record<string, unknown>; score: number; focus: string }> = []
    for (const row of rows) {
      const text = String(row.text ?? '').toLowerCase()
      const title = String(row.title ?? '').toLowerCase()
      let score = 0
      let focus = terms[0] ?? needle
      if (needle && text.includes(needle)) {
        score += 200 + Math.min(needle.length, 20) * 3
        focus = needle
      } else if (needle && title.includes(needle)) {
        score += 60
      }
      let matchedTerms = 0
      for (const term of terms) {
        const hits = countOccurrences(text, term, 15)
        const inTitle = title.includes(term)
        if (hits > 0 || inTitle) {
          matchedTerms += 1
          const weight = Math.min(Math.max(term.length, 2), 8)
          score += hits * weight + (inTitle ? weight * 4 : 0)
          if (score < 200 && hits > 0 && term.length >= focus.length) focus = term
        }
      }
      if (score <= 0 || (matchedTerms === 0 && !title.includes(needle))) continue
      scored.push({ row, score, focus })
    }
    scored.sort((a, b) => b.score - a.score || String(b.row.last_active_at).localeCompare(String(a.row.last_active_at)))
    return scored
  }
}

/** 把自然语言查询拆成检索词：英文/数字按词，中文长串补充二字滑窗（短语仍作为高权原词参与）。 */
function tokenizeTerms(needle: string): string[] {
  const out = new Set<string>()
  if (needle.length >= 2) out.add(needle)
  const rawTokens = needle.match(/[一-鿿]+|[a-z0-9][a-z0-9_.-]*/gi) ?? []
  const stop = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'you', 'are', '的', '了', '是', '在', '和'])
  for (const tok of rawTokens) {
    const t = tok.toLowerCase()
    if (t.length < 2 || stop.has(t)) continue
    out.add(t)
    if (/^[一-鿿]+$/.test(t) && t.length >= 5) {
      let added = 0
      for (let i = 0; i < t.length - 1 && added < 8; i += 2, added++) {
        out.add(t.slice(i, i + 2))
      }
    }
  }
  return [...out].sort((a, b) => b.length - a.length).slice(0, 16)
}

function countOccurrences(haystack: string, needle: string, cap: number): number {
  if (!needle) return 0
  let count = 0
  let pos = 0
  while (count < cap) {
    const at = haystack.indexOf(needle, pos)
    if (at < 0) break
    count += 1
    pos = at + Math.max(1, needle.length)
  }
  return count
}

/** 从正文里提取出片段（含角色标注与出处）。 */
function toExcerpt(row: Record<string, unknown>, focusTerm = ''): RecallExcerpt {
  const text = String(row.text ?? '')
  const timestamp = String(row.last_active_at ?? '')
  const cleanedFull = stripSystemInjection(text)
  const lower = cleanedFull.toLowerCase()
  const focus = focusTerm.toLowerCase()
  const at = focus ? lower.indexOf(focus) : -1

  let snippet: string
  let role: 'user' | 'assistant' = 'user'
  if (at >= 0) {
    // 命中窗口：关键词前后各留一些上下文
    const from = Math.max(0, at - 300)
    const to = Math.min(cleanedFull.length, at + focus.length + 900)
    snippet = cleanedFull.slice(from, to).replace(/^(?:User|Assistant)\n/, '').trim()
    // 角色：看窗口起点之前最近的轮次标记
    const before = cleanedFull.slice(from, at)
    const roleMatch = before.match(/(User|Assistant|用户|助手)\s*$/)
    if (roleMatch) role = /^(assistant|助手)$/i.test(roleMatch[1]) ? 'assistant' : 'user'
  } else {
    const segments = cleanedFull.split(/\n(?=(?:User|Assistant|用户|助手)\n)/)
    const first = segments[0] ?? cleanedFull
    role = /^(assistant|助手)/i.test(first.trim()) ? 'assistant' : 'user'
    snippet = first.replace(/^(?:User|Assistant)\n/, '').slice(0, MAX_EXCERPT_LENGTH).trim()
  }

  return {
    text: snippet,
    role,
    conversationId: {
      channelId: String(row.channel_id) as ChannelId,
      threadId: String(row.thread_id),
      title: String(row.title ?? '')
    },
    timestamp
  }
}

/** 从正文里提取出现过的日期（YYYY-MM-DD）。 */
function extractDates(text: string): string[] {
  const matches = text.match(/\d{4}-\d{2}-\d{2}/g)
  return matches ? [...new Set(matches)].sort() : []
}
