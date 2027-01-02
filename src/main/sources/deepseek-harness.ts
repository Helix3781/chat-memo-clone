import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { BaseSource, type SourceConversation, type SourceDescriptor, type SourceRunContext } from './types'
import { decompressSessionLog } from './dsh-zstd'
import type { ChannelId, Turn } from '@shared/types'

/**
 * DeepSeek Harness 采集器。
 *
 * `session.vN.jsonl[.zstd]` 按原版 v1.0.20 解码器规则解析：
 * - 校验 header（version 与文件名代次一致、必填字段类型）；
 * - 子代理会话（origin === 'subagent'）直接跳过；
 * - 严格 seq 连续性 + 62 个已知事件白名单（未标记 ignorable 的未知事件判为不可读）；
 * - 只收 surfaceOp === 'append' 的消息，user 只收 source.kind === 'user'（剔除记忆/时间/运行时上下文注入）；
 * - 标题优先 session/title，回退首条用户消息或工作目录名；assistant 只取 text 块（剔除 reasoning/tool-call）。
 * 非 session*.jsonl(.zstd) 文件（如旧索引夹具）仍走通用解析。
 */
export class DeepSeekHarnessSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'deepseek-harness' as ChannelId,
    label: 'DeepSeek Harness',
    method: 'local',
    relativeDirs: [
      '.dsh/sessions',
      '.dsh/storages/session_projcache/sessions',
      'AppData/Local/DeepSeekHarness',
      'AppData/Roaming/@deepseek-ai'
    ],
    fileSuffixes: ['.json', '.jsonl', '.zstd'],
    incremental: true
  }

  protected async parse(file: string, context: SourceRunContext): Promise<SourceConversation[]> {
    const channelId = this.descriptor.id
    if (generation(basename(file)) === null) return this.parseGeneric(file)

    // mtime + size 缓存：未变化的会话在 5/15/30 分钟自动采集时不再重复解压，避免主进程长时占用 CPU。
    let mtimeMs = 0
    let size = -1
    try {
      const info = await stat(file)
      mtimeMs = info.mtimeMs
      size = info.size
    } catch {
      // stat 失败则按未缓存处理，后续 readFile 会走原逻辑
    }
    const cached = size >= 0 ? sessionLogCache.get(file) : undefined
    if (cached && cached.mtimeMs === mtimeMs && cached.size === size) {
      if (cached.failed) {
        context.unreadableByChannel?.set(channelId, (context.unreadableByChannel.get(channelId) ?? 0) + 1)
      }
      return cached.conversations
    }

    try {
      const raw = await readFile(file)
      const bytes = file.toLowerCase().endsWith('.zstd') ? decompressSessionLog(raw) : raw
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      const conversations = parseDshSessionLog(text, file, channelId)
      if (size >= 0) sessionLogCache.set(file, { mtimeMs, size, failed: false, conversations })
      return conversations
    } catch {
      if (size >= 0) sessionLogCache.set(file, { mtimeMs, size, failed: true, conversations: [] })
      if (context.unreadableByChannel) {
        context.unreadableByChannel.set(channelId, (context.unreadableByChannel.get(channelId) ?? 0) + 1)
      }
      return []
    }
  }
}

const sessionLogCache = new Map<string, { mtimeMs: number; size: number; failed: boolean; conversations: SourceConversation[] }>()

/** 与原版一致的文件名代次识别（session.jsonl → 0，session.v4.jsonl.zstd → 4）。 */
export function generation(name: string): number | null {
  const match = /^session(?:\.v([1-9]\d*))?\.jsonl(?:\.zstd)?$/.exec(name)
  if (!match) return null
  const version = Number(match[1] ?? 0)
  return Number.isSafeInteger(version) ? version : null
}

/** @deepseek-ai/dsh-session KNOWN_SESSION_EVENT_TYPES（与原版 v1.0.20 随包版本一致，62 项）。 */
export const KNOWN_DSH_SESSION_EVENT_TYPES: ReadonlySet<string> = new Set([
  'agent-preset/selected',
  'agent/inbox/spliced',
  'approval/asked',
  'approval/decided',
  'approval/policy',
  'assistant/attempt',
  'assistant/message',
  'command/done',
  'command/run',
  'compaction/end',
  'compaction/prune',
  'compaction/start',
  'compaction/summary',
  'deliverables/presented',
  'developer/message',
  'feedback/message-delete',
  'feedback/message-put',
  'feedback/record',
  'goal/change',
  'hook/invoked',
  'hook/result',
  'image/offload',
  'job/registered',
  'job/settled',
  'llm/retry',
  'llm/retry-started',
  'model/selection',
  'permission/preset',
  'plan/mode',
  'request/context',
  'request/header',
  'sandbox/mode',
  'schedule/change',
  'session-log-deepseek/delivery-accepted',
  'session/end-seed',
  'session/title',
  'session/title-llm-request',
  'step/end',
  'step/start',
  'subagent/catalog',
  'subagent/descriptor',
  'subagent/model-selection-policy',
  'system/message',
  'team/member',
  'team/message/delivered',
  'team/message/queued',
  'team/task',
  'todo/write',
  'tool-workflow/agent-end',
  'tool-workflow/agent-start',
  'tool-workflow/run-end',
  'tool-workflow/run-start',
  'tool/call',
  'tool/ptc-dispatch',
  'tool/ptc-dispatch-start',
  'tool/result',
  'turn/end',
  'turn/start',
  'user/message',
  'web/deepseek-search-llm-request',
  'working-directory/change',
  'workspace/changes'
])

const MAX_VERSION = 4
const CHANNEL_ID = 'deepseek-harness'

function obj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function count(value: unknown): boolean {
  return Number.isSafeInteger(value) && (value as number) >= 0
}

interface DshHeader {
  id: string
  version: number
  createdAt: number
  cwd?: string
  subagent: boolean
}

function headerOf(fileName: string, first: string): DshHeader {
  const row = obj(JSON.parse(first))
  if (
    !row ||
    row.type !== 'session' ||
    typeof row.id !== 'string' ||
    !row.id ||
    !count(row.version) ||
    (row.version as number) > MAX_VERSION ||
    generation(basename(fileName)) !== row.version ||
    !count(row.createdAt) ||
    (row.delegationDepth !== undefined && !count(row.delegationDepth)) ||
    (row.cwd !== undefined && typeof row.cwd !== 'string') ||
    (row.parentSession !== undefined && typeof row.parentSession !== 'string') ||
    (row.origin !== undefined && row.origin !== 'subagent') ||
    ((row.version as number) >= 2 ? typeof row.isSeeded !== 'boolean' : row.seedLength !== undefined && !count(row.seedLength))
  ) {
    throw new Error('invalid_data')
  }
  return {
    id: row.id,
    version: row.version as number,
    createdAt: row.createdAt as number,
    ...(typeof row.cwd === 'string' ? { cwd: row.cwd } : {}),
    subagent: row.origin === 'subagent'
  }
}

function isUserPromptSource(value: unknown): boolean {
  const source = obj(value)
  if (!source || typeof source.kind !== 'string' || !source.kind.trim()) throw new Error('invalid_data')
  return source.kind === 'user'
}

/** 解析解压后的 session.vN.jsonl 事件流（抛错表示该会话不可读；返回 [] 表示正常跳过）。 */
export function parseDshSessionLog(
  text: string,
  file: string,
  channelId: ChannelId = CHANNEL_ID as ChannelId
): SourceConversation[] {
  const lines = text.split('\n')
  const header = headerOf(file, lines[0] ?? '')
  if (header.subagent) return []

  const ids = new Set<string>()
  let nextSeq = 0
  let title: string | undefined
  let firstUser = ''
  let lastActiveAt = header.createdAt
  const turns: Turn[] = []

  for (let index = 1; index < lines.length; index++) {
    const line = lines[index].trim()
    if (!line) continue
    const row = obj(JSON.parse(line))
    const data = obj(row?.data)
    if (!row || !data || typeof row.type !== 'string') throw new Error('invalid_data')

    if (header.version <= 1 && ['text-chunks', 'reasoning-chunks', 'tool-call-chunks'].includes(row.type)) {
      const payload = row.type === 'tool-call-chunks' ? data.args : data.texts
      if (!Array.isArray(payload) || !payload.length || row.seq0 !== nextSeq) throw new Error('invalid_data')
      nextSeq += payload.length
      continue
    }
    if (row.seq !== nextSeq++) throw new Error('invalid_data')
    if (typeof row.time !== 'number' || !Number.isFinite(row.time)) throw new Error('invalid_data')
    const ts = row.time
    if (!KNOWN_DSH_SESSION_EVENT_TYPES.has(row.type) && row.ignorable !== true && !(header.version <= 1 && row.type === 'assistant/chunk')) {
      throw new Error('invalid_data')
    }

    if (row.type === 'session/title') {
      if (typeof data.title !== 'string' || !data.title.trim()) throw new Error('invalid_data')
      title = data.title
      continue
    }
    if (row.type !== 'user/message' && row.type !== 'assistant/message') continue

    if (row.surfaceOp !== 'append') {
      const replacement = obj(row.surfaceOp)
      if (replacement?.op !== 'replace' || !count(replacement.startSeq) || !count(replacement.endSeq)) {
        throw new Error('invalid_data')
      }
      continue
    }

    const role = row.type === 'user/message' ? 'user' : 'assistant'
    const message = role === 'user' ? data : obj(data.message) ?? (header.version === 0 ? data : null)
    if (!message || !Array.isArray(message.content) || (message.role !== role && !(header.version === 0 && message.role === undefined))) {
      throw new Error('invalid_data')
    }
    if (role === 'user' && !isUserPromptSource(message.source)) continue

    const id = typeof message.id === 'string' && message.id ? message.id : header.version === 0 ? `legacy-message:${header.id}:${row.seq}` : null
    if (!id || ids.has(id)) throw new Error('invalid_data')
    ids.add(id)

    const parts: string[] = []
    for (const value of message.content) {
      const block = obj(value)
      if (!block || typeof block.type !== 'string') throw new Error('invalid_data')
      if (block.type === 'text') {
        if (typeof block.text !== 'string') throw new Error('invalid_data')
        parts.push(block.text)
      } else if (block.type !== 'image' && block.type !== 'file' && block.type !== 'reasoning' && block.type !== 'tool-call') {
        throw new Error('invalid_data')
      }
    }
    const visible = parts.join('\n').trim()
    if (!visible) continue
    if (role === 'user' && !firstUser) firstUser = visible
    lastActiveAt = Math.max(lastActiveAt, ts)
    turns.push({ index: turns.length + 1, role, text: visible, time: ts })
  }

  if (!turns.some((turn) => turn.role === 'user')) return []

  const rawTitle = (title || firstUser || (header.cwd ? basename(header.cwd) : null) || header.id).trim().replace(/\s+/g, ' ')
  return [
    {
      channelId,
      threadId: header.id,
      title: rawTitle.length > 80 ? rawTitle.slice(0, 80) : rawTitle,
      lastActiveAt: new Date(lastActiveAt || Date.now()).toISOString(),
      turns,
      ingestMethod: 'local'
    }
  ]
}

export const deepseekHarnessSource = new DeepSeekHarnessSource()
