import { promises as fs } from 'node:fs'
import { basename } from 'node:path'
import { BaseSource, type SourceConversation, type SourceDescriptor, stripSystemInjection } from './types'
import type { ChannelId, Turn } from '@shared/types'

/** 标题最大长度（与 workbuddy 一致）。 */
const TITLE_MAX = 80

/**
 * codex 客户端把 AGENTS.md / 环境上下文以 role=user 的消息注入。
 * 对齐原版 INJECTED_PREFIXES / ENVIRONMENT_TAGS 契约：
 * 以这些前缀开头的用户消息是"信封"（注入），不是真实对话。
 */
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
  // 宿主注入的任务说明（本机实测：Craft Anything 等宿主以该前缀注入 user 消息）
  'You work inside',
  'The message below is your task.'
]

/** 真实用户请求标记（信封内的正文从它之后提取）。 */
const USER_REQUEST_MARKER = /^## My request(?: for Codex)?:/

function isCodexEnvelope(text: string): boolean {
  return INJECTED_PREFIXES.some((prefix) => text.startsWith(prefix))
}

/** 从信封内提取真实请求正文；非信封原样返回，无正文返回 null。 */
function visibleCodexRequest(text: string): string | null {
  if (isCodexEnvelope(text) || USER_REQUEST_MARKER.test(text)) {
    const match = text.match(USER_REQUEST_MARKER)
    if (match && match.index !== undefined) {
      const body = text.slice(match.index + match[0].length).trim()
      return body || null
    }
    // 信封但无标记：信封内的 <INSTRUCTIONS> 之后若有正文属于 agent 说明，丢弃
    return null
  }
  return text
}

/**
 * Codex CLI 采集器。
 *
 * 对齐原版 rollout 事件流处理：
 * - 只处理 `type === "response_item"` 且 `payload.type === "message"` 的行
 *   （session_meta / file-history-snapshot / function_call 等一律跳过）。
 * - `role === "developer"` 的消息是 AGENTS.md 等系统注入，跳过——
 *   否则标题会变成 "# AGENTS.md instructions…"。
 * - 文本仅从 content 块的 input_text / output_text / text 提取；
 *   无文本的消息丢弃。
 * - threadId 取 session_meta 的 payload.session_id；
 *   标题取第一条真实用户消息（剥离系统注入）→ cwd 目录名 → 文件名。
 */
export class CodexSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'codex' as ChannelId,
    label: 'Codex CLI',
    method: 'local',
    relativeDirs: [
      ".codex/sessions",
      ".codex/archived_sessions",
      ".codex/conversations"
    ],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  /** 只收 jsonl；.zst 压缩归档当前无法解压，明确跳过。 */
  protected override selectFile(file: string, _rootDir: string): boolean {
    return /\.jsonl$/i.test(file) && !/\.zst$/i.test(file)
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    let raw: string
    try {
      raw = await fs.readFile(file, 'utf8')
    } catch {
      return []
    }

    let threadId: string | null = null
    let cwd: string | null = null
    let firstUserText: string | null = null
    let lastActiveAt = ''
    const turns: Array<{ role: Turn['role']; text: string; time: number }> = []
    let hasAny = false

    const appendText = (content: unknown): string => {
      if (typeof content === 'string') return content
      if (!Array.isArray(content)) return ''
      const parts: string[] = []
      for (const block of content) {
        if (!block || typeof block !== 'object') continue
        const b = block as Record<string, unknown>
        if (
          typeof b.text === 'string' &&
          (b.type === 'input_text' || b.type === 'output_text' || b.type === 'text')
        ) {
          parts.push(b.text)
        }
      }
      return parts.join('\n')
    }

    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed) continue
      let value: Record<string, unknown>
      try {
        value = JSON.parse(trimmed) as Record<string, unknown>
      } catch {
        continue
      }
      const type = typeof value.type === 'string' ? value.type : ''

      if (type === 'session_meta') {
        const payload = (value.payload ?? {}) as Record<string, unknown>
        // 原版契约用 payload.id；新版本落盘为 payload.session_id，两者兼容
        const sessionId = payload.session_id ?? payload.id
        if (!threadId && typeof sessionId === 'string') threadId = sessionId
        if (!cwd && typeof payload.cwd === 'string') cwd = payload.cwd
        continue
      }

      if (type !== 'response_item') continue
      const payload = (value.payload ?? {}) as Record<string, unknown>
      if (payload.type !== 'message') continue
      const role = payload.role
      if (role !== 'user' && role !== 'assistant') continue // developer 等系统注入跳过

      const ts = typeof value.timestamp === 'string' ? Date.parse(value.timestamp) : NaN
      const time = Number.isFinite(ts) ? ts : 0
      if (time > 0) lastActiveAt = new Date(time).toISOString()

      const rawText = appendText(payload.content).trim()
      if (!rawText) continue
      // 信封注入跳过；真实请求从 "## My request for Codex:" 之后提取
      if (role === 'user') {
        const visible = visibleCodexRequest(rawText)
        if (!visible) continue
        turns.push({ role, text: visible, time })
        hasAny = true
        const stripped = stripSystemInjection(visible)
        if (!firstUserText && stripped.trim()) firstUserText = stripped
        continue
      }
      turns.push({ role, text: rawText, time })
      hasAny = true
    }

    if (!threadId || !hasAny) return []

    const title = (firstUserText ?? (cwd ? basename(cwd) : null) ?? basename(file))
      .replace(/\s+/g, ' ')
      .slice(0, TITLE_MAX)

    turns.sort((a, b) => a.time - b.time || a.text.length - b.text.length)

    return [
      {
        channelId: 'codex',
        threadId,
        title,
        lastActiveAt: lastActiveAt || new Date().toISOString(),
        turns: turns.map((turn, index) => ({ ...turn, index: index + 1 })),
        ingestMethod: 'local'
      }
    ]
  }
}

export const codexSource = new CodexSource()
