import { join } from 'node:path'
import { BaseSource, type SourceConversation, type SourceDescriptor, type SourceRunContext } from './types'
import { withReadOnlySqlite } from './sqlite-snapshot'
import type { SqliteDatabase } from '../db/sqlite-driver'
import type { ChannelId, Turn } from '@shared/types'

/**
 * OpenCode 采集器。
 *
 * 真实客户端数据在 SQLite `~/.local/share/opencode/opencode.db`（`session_v2` + `session_message`），
 * 不扫描 `~/.config/opencode` 下成千上万的插件配置 JSON。
 * 兼容旧版 JSON 会话文件（夹具 / 旧安装）。
 */
export class OpencodeSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'opencode' as ChannelId,
    label: 'OpenCode',
    method: 'local',
    relativeDirs: ['.local/share/opencode'],
    fileSuffixes: ['.json', '.jsonl'],
    incremental: true
  }

  protected override selectFile(file: string): boolean {
    const p = file.toLowerCase().replace(/\\/g, '/')
    return p.includes('/session') || p.includes('/storage/')
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }

  override async run(context: SourceRunContext): Promise<SourceConversation[]> {
    const byThread = new Map<string, SourceConversation>()

    const files = await this.scan(context)
    for (const file of files) {
      if (context.signal?.aborted) break
      try {
        for (const conv of await this.parse(file)) {
          if (!byThread.has(conv.threadId)) byThread.set(conv.threadId, conv)
        }
      } catch {
        // 单个文件失败不影响其余
      }
    }

    for (const root of this.roots(context)) {
      const dbPath = join(root, 'opencode.db')
      const convs = withReadOnlySqlite(dbPath, (db) => readOpenCodeDb(db)) ?? []
      for (const conv of convs) {
        if (!byThread.has(conv.threadId)) byThread.set(conv.threadId, conv)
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

function readOpenCodeDb(db: SqliteDatabase): SourceConversation[] {
  const sessions = db
    .prepare('SELECT id, title, time_created, time_updated FROM session_v2')
    .all() as Array<{ id: string; title: string | null; time_created?: number; time_updated?: number }>
  const titleBySession = new Map(sessions.map((s) => [s.id, { title: s.title, updated: Number(s.time_updated ?? 0), created: Number(s.time_created ?? 0) }]))

  const rows = db
    .prepare("SELECT id, session_id, type, seq, time_created, data FROM session_message WHERE type IN ('user', 'assistant') ORDER BY session_id, time_created ASC, seq ASC")
    .all() as Array<{ id: string; session_id: string; type: string; seq: number; time_created: number; data: string }>

  const perSession = new Map<string, { seen: Set<string>; turns: Turn[]; lastTime: number }>()
  for (const row of rows) {
    let data: Record<string, unknown> | null = null
    try {
      data = JSON.parse(String(row.data ?? '{}')) as Record<string, unknown>
    } catch {
      continue
    }
    let text = ''
    if (row.type === 'user') {
      text = (typeof data.text === 'string' ? data.text : '').trim()
      if (!text) {
        const meta = data.metadata as { displayText?: unknown } | undefined
        if (typeof meta?.displayText === 'string') text = meta.displayText.trim()
      }
      if (!text && Array.isArray(data.content)) {
        text = data.content
          .map((b) => (b && typeof b === 'object' && typeof (b as { text?: unknown }).text === 'string' ? (b as { text: string }).text : ''))
          .filter(Boolean)
          .join('\n')
          .trim()
      }
    } else {
      const content = Array.isArray(data.content) ? data.content : []
      text = content
        .map((b) =>
          b && typeof b === 'object' && (b as { type?: string }).type === 'text' && typeof (b as { text?: unknown }).text === 'string'
            ? (b as { text: string }).text
            : ''
        )
        .filter(Boolean)
        .join('\n')
        .trim()
    }
    if (!text) continue

    let entry = perSession.get(row.session_id)
    if (!entry) {
      entry = { seen: new Set(), turns: [], lastTime: 0 }
      perSession.set(row.session_id, entry)
    }
    if (entry.seen.has(row.id)) continue
    entry.seen.add(row.id)
    const time = Number(row.time_created) || Date.now()
    entry.turns.push({ index: entry.turns.length + 1, role: row.type === 'user' ? 'user' : 'assistant', text, time })
    if (time > entry.lastTime) entry.lastTime = time
  }

  const out: SourceConversation[] = []
  for (const [sessionId, entry] of perSession) {
    if (!entry.turns.some((t) => t.role === 'user')) continue
    const meta = titleBySession.get(sessionId)
    const firstUser = entry.turns.find((t) => t.role === 'user')!.text.replace(/\s+/g, ' ').trim()
    const rawTitle = (meta?.title && meta.title.trim()) || firstUser || sessionId
    const lastMs = Math.max(entry.lastTime, meta?.updated ?? 0)
    out.push({
      channelId: 'opencode' as ChannelId,
      threadId: sessionId,
      title: rawTitle.length > 80 ? rawTitle.slice(0, 80) : rawTitle,
      lastActiveAt: new Date(lastMs || Date.now()).toISOString(),
      turns: entry.turns,
      ingestMethod: 'local'
    })
  }
  return out
}

export const opencodeSource = new OpencodeSource()
