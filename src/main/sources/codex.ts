import { promises as fs } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { Dirent } from 'node:fs'
import { BaseSource, type SourceConversation, type SourceDescriptor, type SourceRunContext, stripSystemInjection } from './types'
import { decompressSessionLog } from './dsh-zstd'
import { withReadOnlySqlite } from './sqlite-snapshot'
import type { SqliteDatabase } from '../db/sqlite-driver'
import type { ChannelId, Turn } from '@shared/types'

const TITLE_MAX = 80

const ENVIRONMENT_TAGS = [
  'in-app-browser-context',
  'recommended_plugins',
  'environment_context',
  'user_instructions',
  'subagent_notification',
  'INSTRUCTIONS',
  'turn_aborted'
]

const INJECTED_PREFIXES = [
  '# AGENTS.md',
  '# Files mentioned by the user:',
  '# Response annotations:',
  ...ENVIRONMENT_TAGS.map((tag) => `<${tag}`),
  'The following is the Codex agent history',
  '# Context from my IDE setup',
  'You work inside',
  'The message below is your task.'
]

const USER_REQUEST_MARKER = /^## My request(?: for Codex)?:/m

function isCodexEnvelope(text: string): boolean {
  const t = text.trimStart()
  return INJECTED_PREFIXES.some((prefix) => t.startsWith(prefix))
}

/** 从信封内提取真实请求正文（支持 `## My request:` / `## My request for Codex:` 多行匹配），非信封原样返回。 */
export function visibleCodexRequest(text: string): string | null {
  if (isCodexEnvelope(text)) {
    const match = text.match(USER_REQUEST_MARKER)
    if (match && match.index !== undefined) {
      const body = text.slice(match.index + match[0].length).trim()
      return body || null
    }
    return null
  }
  return text.trim() || null
}

interface RawCodexTurn {
  role: 'user' | 'assistant'
  text: string
  time: number
}

interface ThreadHistoryConversation {
  turns: RawCodexTurn[]
  lastActiveMs: number
}

/**
 * Codex 采集器（对齐原版 v1.0.20 并补齐本机新存储格式）：
 * - 扫描 `.codex/sessions` 与 `.codex/archived_sessions`（及旧版 `.codex/conversations`）；
 * - 支持未压缩 `.jsonl` 与压缩 `.jsonl.zst` rollout（多帧 zstd 解压），同目录同名优先 `.jsonl`；
 * - 跳过子代理 rollout（`session_meta.payload.source` 含 `subagent` 键），解析失败计入 unreadable；
 * - 合并 `thread_history_1.sqlite` 的投影消息（`userMessage` / `agentMessage`），补上磁盘上已无 rollout 的线程；
 * - 标题优先 `.codex/session_index.jsonl` 的 `thread_name`，回退首条真实用户请求 / 工作目录名。
 */
export class CodexSource extends BaseSource {
  private lastSubagentIds = new Set<string>()

  readonly descriptor: SourceDescriptor = {
    id: 'codex' as ChannelId,
    label: 'ChatGPT（Codex）',
    method: 'local',
    relativeDirs: ['.codex/sessions', '.codex/archived_sessions', '.codex/conversations'],
    fileSuffixes: ['.jsonl', '.zst'],
    incremental: true
  }

  /** 原版 discoverCodex：只收 rollout-*.jsonl / .jsonl.zst；同目录存在未压缩 .jsonl 时跳过同名 .zst。 */
  protected override async scan(context: SourceRunContext): Promise<string[]> {
    const found: string[] = []
    const visit = async (dir: string, depth: number): Promise<void> => {
      if (depth > 10) return
      let entries: Dirent[]
      try {
        entries = await fs.readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      const names = new Set(entries.filter((e) => e.isFile()).map((e) => e.name))
      const sorted = [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      for (const entry of sorted) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) {
          await visit(full, depth + 1)
          continue
        }
        if (!entry.isFile() || !entry.name.startsWith('rollout-') || !/\.jsonl(?:\.zst)?$/i.test(entry.name)) continue
        const plain = entry.name.toLowerCase().endsWith('.zst') ? entry.name.slice(0, -4) : entry.name
        if (plain !== entry.name && names.has(plain)) continue
        found.push(full)
      }
    }
    for (const root of this.roots(context)) {
      await visit(root, 0)
    }
    return found.sort()
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    const raw = await fs.readFile(file)
    const bytes = file.toLowerCase().endsWith('.zst') ? decompressSessionLog(raw) : raw
    const text = bytes.toString('utf8')

    let threadId: string | null = null
    let cwd: string | null = null
    let firstUserText: string | null = null
    let lastActiveMs = 0
    let isSubagent = false
    const items: Array<{ role: Turn['role']; text: string; time: number }> = []

    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed) continue
      let value: Record<string, unknown>
      try {
        value = JSON.parse(trimmed) as Record<string, unknown>
      } catch {
        continue
      }
      if (!value || typeof value !== 'object') continue
      const payload = value.payload && typeof value.payload === 'object' ? (value.payload as Record<string, unknown>) : null
      const ts = parseCodexTimestamp(value.timestamp)

      if (value.type === 'session_meta' && payload) {
        const id = payload.id ?? payload.session_id
        if (typeof id === 'string' && id) threadId ??= id
        if (typeof payload.cwd === 'string' && !cwd) cwd = payload.cwd
        const src = payload.source
        if (src && typeof src === 'object' && !Array.isArray(src) && 'subagent' in (src as Record<string, unknown>)) {
          isSubagent = true
        }
        continue
      }

      if (value.type !== 'response_item' || !payload || payload.type !== 'message') continue
      if (ts > 0) lastActiveMs = Math.max(lastActiveMs, ts)
      const role = payload.role
      if (role !== 'user' && role !== 'assistant') continue

      const rawText = extractCodexContentText(payload.content).trim()
      if (!rawText) continue
      if (role === 'user') {
        const visible = visibleCodexRequest(rawText)
        if (!visible) continue
        items.push({ role, text: visible, time: ts })
        if (!firstUserText) firstUserText = visible
      } else {
        items.push({ role, text: rawText, time: ts })
      }
    }

    if (isSubagent) {
      if (threadId) this.lastSubagentIds.add(threadId)
      return []
    }
    if (!threadId || !items.some((t) => t.role === 'user')) return []

    const time = lastActiveMs || items[items.length - 1]?.time || Date.now()
    return [
      {
        channelId: this.descriptor.id,
        threadId,
        title: formatTitle(firstUserText || (cwd ? basename(cwd) : '') || threadId),
        lastActiveAt: new Date(time).toISOString(),
        turns: items.map((t, i) => ({ index: i + 1, role: t.role, text: t.text, time: t.time || time })),
        ingestMethod: 'local'
      }
    ]
  }

  override async run(context: SourceRunContext): Promise<SourceConversation[]> {
    this.lastSubagentIds = new Set()
    const files = await this.scan(context)
    const byThread = new Map<string, SourceConversation>()

    for (const file of files) {
      if (context.signal?.aborted) break
      try {
        const parsed = await this.parse(file)
        for (const conv of parsed) {
          const prev = byThread.get(conv.threadId)
          byThread.set(conv.threadId, prev ? mergeConversations(prev, conv) : conv)
        }
      } catch {
        const id = this.descriptor.id
        context.unreadableByChannel?.set(id, (context.unreadableByChannel.get(id) ?? 0) + 1)
      }
    }

    const historyByThread = new Map<string, ThreadHistoryConversation>()
    const stateTitles = new Map<string, string>()
    const seenCodexHomes = new Set<string>()
    for (const root of this.roots(context)) {
      const codexHome = dirname(root)
      if (seenCodexHomes.has(codexHome)) continue
      seenCodexHomes.add(codexHome)

      try {
        const indexRaw = await fs.readFile(join(codexHome, 'session_index.jsonl'), 'utf8')
        for (const line of indexRaw.split('\n')) {
          if (!line.trim()) continue
          try {
            const row = JSON.parse(line) as { id?: unknown; thread_name?: unknown }
            if (typeof row.id === 'string' && typeof row.thread_name === 'string' && row.thread_name.trim()) {
              stateTitles.set(row.id, formatTitle(row.thread_name))
            }
          } catch {
            continue
          }
        }
      } catch {
        // session_index.jsonl 可选
      }

      withReadOnlySqlite(join(codexHome, 'state_5.sqlite'), (db) => {
        try {
          const rows = db.prepare('SELECT id, title FROM threads').all() as Array<{ id?: unknown; title?: unknown }>
          for (const r of rows) {
            if (typeof r.id !== 'string' || typeof r.title !== 'string' || !r.title.trim()) continue
            if (stateTitles.has(r.id)) continue
            const cleaned = visibleCodexRequest(r.title) ?? ''
            if (cleaned) stateTitles.set(r.id, formatTitle(cleaned))
          }
        } catch {
          // 表结构缺失时忽略
        }
      })

      const hist = withReadOnlySqlite(join(codexHome, 'thread_history_1.sqlite'), (db) => readThreadHistoryDb(db))
      if (hist) {
        for (const [threadId, data] of hist) {
          if (this.lastSubagentIds.has(threadId)) continue
          const prev = historyByThread.get(threadId)
          historyByThread.set(
            threadId,
            prev ? { turns: mergeRawTurns(prev.turns, data.turns), lastActiveMs: Math.max(prev.lastActiveMs, data.lastActiveMs) } : data
          )
        }
      }
    }

    for (const [threadId, data] of historyByThread) {
      if (this.lastSubagentIds.has(threadId)) continue
      const existing = byThread.get(threadId)
      if (existing) {
        const mergedTurns = mergeTurnArrays(existing.turns, data.turns.map((t, i) => ({ index: i + 1, role: t.role, text: t.text, time: t.time })))
        if (!mergedTurns.some((t) => t.role === 'user')) continue
        byThread.set(threadId, {
          ...existing,
          turns: mergedTurns.map((t, i) => ({ ...t, index: i + 1 })),
          lastActiveAt: new Date(Math.max(Date.parse(existing.lastActiveAt) || 0, data.lastActiveMs)).toISOString(),
          title: stateTitles.get(threadId) || existing.title
        })
      } else {
        if (!data.turns.some((t) => t.role === 'user') || !data.turns.length) continue
        const firstUser = data.turns.find((t) => t.role === 'user')?.text ?? ''
        byThread.set(threadId, {
          channelId: this.descriptor.id,
          threadId,
          title: stateTitles.get(threadId) || formatTitle(firstUser) || threadId,
          lastActiveAt: new Date(data.lastActiveMs || Date.now()).toISOString(),
          turns: data.turns.map((t, i) => ({ index: i + 1, role: t.role, text: t.text, time: t.time || Date.now() })),
          ingestMethod: 'local'
        })
      }
    }

    const result = [...byThread.values()].sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt))
    for (const conv of result) {
      if (context.signal?.aborted) break
      await context.onConversation?.(conv)
    }
    return result
  }
}

function parseCodexTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e11 ? Math.round(value * 1000) : Math.round(value)
  }
  if (typeof value === 'string') {
    const t = Date.parse(value)
    return Number.isFinite(t) ? t : 0
  }
  return 0
}

function extractCodexContentText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts: string[] = []
  for (const block of content) {
    if (!block || typeof block !== 'object') continue
    const b = block as Record<string, unknown>
    if (typeof b.text === 'string' && (b.type === 'input_text' || b.type === 'output_text' || b.type === 'text' || b.type === undefined)) {
      parts.push(b.text)
    }
  }
  return parts.join('\n')
}

function formatTitle(raw: string): string {
  const clean = stripSystemInjection(raw).replace(/\s+/g, ' ').trim()
  return clean.length > TITLE_MAX ? clean.slice(0, TITLE_MAX) : clean
}

function mergeRawTurns<T extends { role: string; text: string; time: number }>(a: T[], b: T[]): T[] {
  const out = [...a]
  const keys = new Set(a.map((t) => `${t.role}|${t.text}`))
  for (const t of b) {
    const k = `${t.role}|${t.text}`
    if (keys.has(k)) continue
    keys.add(k)
    out.push(t)
  }
  return out.sort((x, y) => x.time - y.time)
}

function mergeTurnArrays(a: Turn[], b: Turn[]): Turn[] {
  return mergeRawTurns(a, b).map((t, i) => ({ index: i + 1, role: t.role, text: t.text, time: t.time }))
}

function mergeConversations(a: SourceConversation, b: SourceConversation): SourceConversation {
  const turns = mergeTurnArrays(a.turns, b.turns)
  const lastActiveAt = (Date.parse(a.lastActiveAt) || 0) >= (Date.parse(b.lastActiveAt) || 0) ? a.lastActiveAt : b.lastActiveAt
  const title = a.title.length >= b.title.length ? a.title : b.title
  return { ...a, turns, lastActiveAt, title: title || a.title }
}

function readThreadHistoryDb(db: SqliteDatabase): Map<string, ThreadHistoryConversation> {
  const rows = db
    .prepare(
      "SELECT thread_id, item_id, item_type, item_json, created_at_ms, rollout_ordinal, updated_at_ordinal FROM thread_items WHERE item_type IN ('userMessage', 'agentMessage') ORDER BY thread_id, created_at_ms ASC, rollout_ordinal ASC, updated_at_ordinal DESC"
    )
    .all() as Array<Record<string, unknown>>

  const perThread = new Map<string, { byItem: Map<string, RawCodexTurn & { ord: number }>; lastActiveMs: number }>()
  for (const row of rows) {
    const threadId = typeof row.thread_id === 'string' ? row.thread_id : ''
    if (!threadId) continue
    let item: Record<string, unknown> | null = null
    try {
      item = JSON.parse(String(row.item_json ?? '{}')) as Record<string, unknown>
    } catch {
      continue
    }
    const isUser = row.item_type === 'userMessage'
    const role: 'user' | 'assistant' = isUser ? 'user' : 'assistant'
    let rawText = ''
    if (isUser) {
      rawText = extractCodexContentText(item.content).trim() || (typeof item.text === 'string' ? item.text : '').trim()
    } else {
      rawText = (typeof item.text === 'string' ? item.text : '').trim() || extractCodexContentText(item.content).trim()
    }
    if (!rawText) continue
    const text = role === 'user' ? visibleCodexRequest(rawText) : rawText
    if (!text) continue

    const itemId = typeof row.item_id === 'string' && row.item_id ? row.item_id : `${role}:${row.rollout_ordinal}:${text.slice(0, 40)}`
    const time = typeof row.created_at_ms === 'number' && Number.isFinite(row.created_at_ms) ? row.created_at_ms : Date.now()
    let entry = perThread.get(threadId)
    if (!entry) {
      entry = { byItem: new Map(), lastActiveMs: 0 }
      perThread.set(threadId, entry)
    }
    entry.byItem.set(itemId, { role, text, time, ord: Number(row.rollout_ordinal ?? 0) })
    if (time > entry.lastActiveMs) entry.lastActiveMs = time
  }

  const out = new Map<string, ThreadHistoryConversation>()
  for (const [threadId, entry] of perThread) {
    const turns = [...entry.byItem.values()]
      .sort((a, b) => a.time - b.time || a.ord - b.ord)
      .map(({ role, text, time }) => ({ role, text, time }))
    out.set(threadId, { turns, lastActiveMs: entry.lastActiveMs })
  }
  return out
}

export const codexSource = new CodexSource()
