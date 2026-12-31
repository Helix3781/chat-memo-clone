import { promises as fs } from 'node:fs'
import { basename } from 'node:path'
import { BaseSource, type SourceConversation, type SourceDescriptor, stripSystemInjection } from './types'
import type { ChannelId, Turn } from '@shared/types'

/** 标题最大长度（对齐原版 TITLE_MAX）。 */
const TITLE_MAX = 80

/**
 * WorkBuddy 采集器。
 *
 * 对齐原版 `readWorkBuddyConversation` 逻辑：
 * - 只处理 `type === "message"` 的行（function_call / function_call_result /
 *   reasoning / session-meta 等一律跳过，否则工具名会被当成标题、轮次膨胀）。
 * - 跳过 `isSidechain === true` 的分支消息。
 * - 仅保留 user / assistant 角色，且正文从 content 块的
 *   input_text / output_text / text 提取；无文本且无附件的整条消息丢弃。
 * - 会话按 `sessionId` 分组；标题取 custom-title → ai-title → 首条用户文本
 *   → cwd 目录名 → 文件名，截断到 TITLE_MAX。
 */
export class WorkbuddySource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'workbuddy' as ChannelId,
    label: 'WorkBuddy',
    method: 'local',
    relativeDirs: [
      ".workbuddy/projects",
      ".workbuddy/sessions",
      ".workbuddy-cli",
      "AppData/Roaming/WorkBuddy",
      ".config/WorkBuddy"
    ],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  protected override selectFile(file: string, _rootDir: string): boolean {
    // WorkBuddy 会话是 projects 下的 jsonl；跳过 agent- 前缀与 threads.json 等元数据文件
    if (/\/projects\//i.test(file) && /\.jsonl$/i.test(file)) return true
    return /\.jsonl$/i.test(file) && !/threads\.json/i.test(file)
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    let raw: string
    try {
      raw = await fs.readFile(file, 'utf8')
    } catch {
      return []
    }
    const lines = raw.split(/\r?\n/)

    let threadId: string | null = null
    let cwd: string | null = null
    let customTitle: string | null = null
    let aiTitle: string | null = null
    let firstUserText: string | null = null
    const turns: Array<{ role: Turn['role']; text: string; time: number }> = []
    let lastActiveAt = ''
    let hasAny = false

    const tsOf = (v: unknown): number | null => {
      if (v === undefined || v === null) return null
      const n = typeof v === 'string' ? Number(v) : v
      if (typeof n !== 'number' || !Number.isFinite(n)) return null
      return n
    }

    const appendText = (content: unknown): string => {
      if (typeof content === 'string') return content
      if (!Array.isArray(content)) return ''
      const parts: string[] = []
      for (const block of content) {
        if (!block || typeof block !== 'object') continue
        const b = block as Record<string, unknown>
        if (typeof b.text === 'string' && (b.type === 'input_text' || b.type === 'output_text' || b.type === 'text')) {
          parts.push(b.text)
        }
      }
      return parts.join('\n')
    }

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue
      let value: Record<string, unknown>
      try {
        value = JSON.parse(trimmed) as Record<string, unknown>
      } catch {
        continue
      }
      const type = typeof value.type === 'string' ? value.type : ''

      if (value.sessionId && typeof value.sessionId === 'string') {
        if (!threadId) threadId = value.sessionId
      }
      if (!cwd && typeof value.cwd === 'string') cwd = value.cwd
      if (type === 'custom-title') {
        const t = value.customTitle ?? value.title
        if (typeof t === 'string' && t.trim()) customTitle = t
      }
      if (type === 'ai-title' && typeof value.aiTitle === 'string') {
        aiTitle = value.aiTitle
      }

      // 只处理 message 行
      if (type !== 'message') continue
      const ts = tsOf(value.timestamp)
      if (ts !== null) {
        if (lastActiveAt) lastActiveAt = new Date(ts).toISOString()
        else lastActiveAt = new Date(ts).toISOString()
      }
      if (value.isSidechain === true) continue
      const role = value.role
      if (role !== 'user' && role !== 'assistant') continue
      const text = appendText(value.content).trim()
      if (!text) continue // 无文本且无附件的整条消息丢弃（附件对正文无影响）
      turns.push({ role, text, time: ts ?? 0 })
      hasAny = true
      if (role === 'user' && !firstUserText) {
        const stripped = stripSystemInjection(text)
        if (stripped.trim()) firstUserText = stripped
        else firstUserText = text
      }
    }

    if (!threadId || !hasAny) return []

    const title = (
      customTitle ??
      aiTitle ??
      firstUserText ??
      (cwd ? basename(cwd) : null) ??
      basename(file)
    )
      .replace(/\s+/g, ' ')
      .slice(0, TITLE_MAX)

    turns.sort((a, b) => (a.time || b.time) - (b.time || a.time) || a.text.length - b.text.length)

    return [
      {
        channelId: 'workbuddy',
        threadId,
        title,
        lastActiveAt: lastActiveAt || new Date().toISOString(),
        turns: turns.map((turn, index) => ({ ...turn, index: index + 1 })),
        ingestMethod: 'local'
      }
    ]
  }
}

export const workbuddySource = new WorkbuddySource()

