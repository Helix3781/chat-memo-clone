import { promises as fs, type Dirent } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { AppError } from '../util/errors'
import type { ChannelId, IngestMethod, Turn } from '@shared/types'

/**
 * 采集器公共类型与工具。
 */

/** 采集器发现到的一条会话。 */
export interface SourceConversation {
  channelId: ChannelId
  threadId: string
  title: string
  lastActiveAt: string
  turns: Turn[]
  inputVersion?: string | null
  imageNames?: string[]
  /** 采集设备标识。 */
  captureDeviceId?: string | null
  captureDeviceName?: string | null
  ingestMethod?: IngestMethod | null
}

export interface SourceRunContext {
  signal?: AbortSignal
  onConversation?: (conversation: SourceConversation) => void | Promise<void>
  /** 覆盖候选根目录（测试用）。 */
  roots?: string[]
}

export interface SourceDescriptor {
  id: ChannelId
  /** 展示名称（自绘，不复用原软件品牌资源）。 */
  label: string
  /** 采集方式。 */
  method: IngestMethod
  /** 相对用户主目录的候选目录。 */
  relativeDirs: string[]
  /** 候选文件名（glob 风格简化为后缀匹配）。 */
  fileSuffixes: string[]
  /** 是否支持增量同步。 */
  incremental: boolean
}

/** 扫描递归深度上限（真实客户端会话文件常嵌套在日期/项目子目录里）。 */
const MAX_SCAN_DEPTH = 6

/** 单个采集源最多采的文件数，防止目录失控。 */
const MAX_FILES_PER_SOURCE = 1000

/** 递归扫描时跳过的目录。 */
const SKIPPED_SCAN_DIRS = new Set(['node_modules', '.git', 'Cache', 'Caches', 'Code Cache', 'GPUCache'])

/** 会话容器字段：出现这些字段（数组或对象映射）即认为一条记录本身是完整会话。 */
const CONVERSATION_KEYS = [
  'conversations',
  'messages',
  'mapping',
  'turns',
  'history',
  'chats',
  'items',
  'sessions',
  'entries',
  'records'
] as const

/** 会话记录外层包装字段：轮次抽取时逐层下钻。 */
const DESCEND_KEYS = [
  'conversation',
  'chat',
  'thread',
  'session',
  'payload',
  'data',
  'result',
  'response',
  'message',
  'node',
  'children',
  'value',
  ...CONVERSATION_KEYS
] as const

/** 会话 id 候选字段。 */
const THREAD_ID_KEYS = [
  'id',
  'uuid',
  'threadId',
  'thread_id',
  'conversationId',
  'conversation_id',
  'sessionId',
  'session_id',
  'chatId',
  'chat_id'
] as const

/** 标题候选字段。 */
const TITLE_KEYS = ['title', 'name', 'subject', 'summary'] as const

/** JSONL 事件流里可作会话分组的字段。 */
const STREAM_GROUP_KEYS = [
  'sessionId',
  'session_id',
  'conversationId',
  'conversation_id',
  'threadId',
  'thread_id',
  'chatId',
  'chat_id'
] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readStringField(record: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  }
  return null
}

/**
 * 采集器骨架实现。
 *
 * 扫描候选目录（递归）→ 找到符合后缀的 JSON/JSONL 文件 →
 * 通过 parseGeneric 按各家客户端真实落盘结构（messages 数组、ChatGPT mapping 树、
 * Claude/Codex JSONL 事件流等）抽取轮次并归一化为统一会话模型。
 */
export abstract class BaseSource {
  abstract readonly descriptor: SourceDescriptor

  /** 候选根目录（可被环境变量覆盖）。 */
  protected roots(context: SourceRunContext): string[] {
    if (context.roots?.length) return context.roots
    const override = process.env.CHATMEMO_SOURCE_ROOT
    const base = override ? [override] : [homedir()]
    return this.descriptor.relativeDirs.map((dir) => join(base[0], dir))
  }

  /** 扫描候选文件（递归子目录）。 */
  protected async scan(context: SourceRunContext): Promise<string[]> {
    const found: string[] = []
    const suffixes = this.descriptor.fileSuffixes.map((suffix) => suffix.toLowerCase())
    const matches = (name: string): boolean =>
      suffixes.some((suffix) => name.toLowerCase().endsWith(suffix))

    const visit = async (dir: string, depth: number): Promise<void> => {
      if (depth > MAX_SCAN_DEPTH || found.length >= MAX_FILES_PER_SOURCE) return
      let entries: Dirent[]
      try {
        entries = await fs.readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue
        const full = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (SKIPPED_SCAN_DIRS.has(entry.name)) continue
          await visit(full, depth + 1)
        } else if (entry.isFile() && matches(entry.name)) {
          if (this.selectFile(full, dir)) found.push(full)
        }
        if (found.length >= MAX_FILES_PER_SOURCE) return
      }
    }

    for (const root of this.roots(context)) {
      await visit(root, 0)
    }
    return found
  }

  /** 单文件是否纳入解析（子类可覆写，用于在同一目录里区分渠道）。 */
  protected selectFile(_file: string, _rootDir: string): boolean {
    return true
  }

  /** 采集入口。 */
  async run(context: SourceRunContext): Promise<SourceConversation[]> {
    const files = await this.scan(context)
    const conversations: SourceConversation[] = []
    for (const file of files) {
      if (context.signal?.aborted) break
      try {
        const parsed = await this.parse(file, context)
        for (const conversation of parsed) {
          await context.onConversation?.(conversation)
          conversations.push(conversation)
        }
      } catch (error) {
        if (error instanceof AppError) throw error
        // 单文件解析失败不阻断整体扫描
        continue
      }
    }
    return conversations
  }

  /** 解析单个文件（子类覆写）。 */
  protected abstract parse(file: string, context: SourceRunContext): Promise<SourceConversation[]>

  /**
   * 通用文件解析：JSON（整文件）或 JSONL（逐行）都支持，
   * 完整会话记录与事件流记录都能归一化。子类直接委托即可。
   */
  protected async parseGeneric(file: string): Promise<SourceConversation[]> {
    return parseSourceFile(file, this.descriptor)
  }
}

/** 解析一个采集文件为归一化会话列表（容错：坏文件/坏行跳过，不抛异常）。 */
async function parseSourceFile(
  file: string,
  descriptor: SourceDescriptor
): Promise<SourceConversation[]> {
  let raw: string
  try {
    raw = await fs.readFile(file, 'utf8')
  } catch {
    return []
  }
  const { whole, records } = parseRecords(raw)
  if (!records.length) return []

  const stem = basename(file).replace(/\.(json|jsonl)$/i, '')
  const conversations: SourceConversation[] = []

  if (whole) {
    const candidates = conversationCandidates(records[0])
    candidates.forEach((candidate, index) => {
      if (!isRecord(candidate)) return
      const conversation = conversationFromRecord(candidate, descriptor, {
        fallbackThreadId:
          candidates.length > 1 ? `${stem}#${index + 1}` : stem
      })
      if (conversation) conversations.push(conversation)
    })
    return conversations
  }

  // JSONL：先看每行是不是完整会话记录；否则按事件流聚合成会话。
  const fullRecords = records.filter(isFullConversationRecord)
  if (fullRecords.length) {
    fullRecords.forEach((candidate, index) => {
      const conversation = conversationFromRecord(candidate, descriptor, {
        fallbackThreadId: `${stem}#${index + 1}`
      })
      if (conversation) conversations.push(conversation)
    })
    return conversations
  }

  for (const group of groupStreamRecords(records)) {
    const turns: Turn[] = []
    for (const record of group.records) {
      turns.push(...extractTurns(record))
    }
    if (!turns.length) continue
    const title = group.records
      .map((record) => readStringField(record, TITLE_KEYS))
      .find((value): value is string => Boolean(value))
    conversations.push({
      channelId: descriptor.id,
      threadId: group.key ?? stem,
      title: title ?? titleFromTurns(turns, `${descriptor.label} 会话`),
      lastActiveAt: new Date(lastTurnTime(turns)).toISOString(),
      turns: turns.map((turn, index) => ({ ...turn, index: index + 1 })),
      ingestMethod: 'local'
    })
  }
  return conversations
}

/** 把整文件 JSON 拆成会话候选列表。 */
function conversationCandidates(doc: unknown): unknown[] {
  if (Array.isArray(doc)) return doc
  if (!isRecord(doc)) return []
  for (const key of ['conversations', 'items', 'sessions', 'chats', 'records', 'entries']) {
    if (Array.isArray(doc[key])) return doc[key] as unknown[]
  }
  return [doc]
}

/** 一条 JSONL 记录本身是否是完整会话（带会话容器字段）。 */
function isFullConversationRecord(record: unknown): record is Record<string, unknown> {
  if (!isRecord(record)) return false
  return CONVERSATION_KEYS.some((key) => Array.isArray(record[key]) || isRecord(record[key]))
}

/** 把 JSONL 事件流按会话键分组；无键记录并入唯一键组或文件级组。 */
function groupStreamRecords(records: unknown[]): Array<{ key: string | null; records: Record<string, unknown>[] }> {
  const keyed = new Map<string, Record<string, unknown>[]>()
  const unkeyed: Record<string, unknown>[] = []
  for (const record of records) {
    if (!isRecord(record)) continue
    const key = streamGroupKey(record)
    if (key) {
      const bucket = keyed.get(key)
      if (bucket) bucket.push(record)
      else keyed.set(key, [record])
    } else {
      unkeyed.push(record)
    }
  }
  if (keyed.size === 1) {
    const [key, bucket] = [...keyed.entries()][0]
    return [{ key, records: [...bucket, ...unkeyed] }]
  }
  const groups: Array<{ key: string | null; records: Record<string, unknown>[] }> =
    [...keyed.entries()].map(([key, bucket]) => ({ key, records: bucket }))
  if (unkeyed.length) groups.push({ key: null, records: unkeyed })
  return groups
}

function streamGroupKey(record: Record<string, unknown>): string | null {
  const direct = readStringField(record, STREAM_GROUP_KEYS)
  if (direct) return direct
  // Codex rollout：只有 session_meta 行带 id，其余行无键。
  if (typeof record.type === 'string' && /^(session|rollout)/i.test(record.type)) {
    const payload = isRecord(record.payload) ? record.payload : record
    return readStringField(payload, ['id', 'uuid'])
  }
  return null
}

/** 从一条完整会话记录构建归一化会话；抽不到轮次返回 null。 */
function conversationFromRecord(
  record: Record<string, unknown>,
  descriptor: SourceDescriptor,
  options: { fallbackThreadId: string }
): SourceConversation | null {
  const turns = extractTurns(record)
  if (!turns.length) return null
  const threadId =
    readStringField(record, THREAD_ID_KEYS) ?? options.fallbackThreadId
  const title = readStringField(record, TITLE_KEYS) ?? titleFromTurns(turns, descriptor.label)
  return {
    channelId: descriptor.id,
    threadId,
    title,
    lastActiveAt: new Date(lastTurnTime(turns)).toISOString(),
    turns: turns.map((turn, index) => ({ ...turn, index: index + 1 })),
    ingestMethod: 'local'
  }
}

function titleFromTurns(turns: Turn[], fallback: string): string {
  const firstUser = turns.find((turn) => turn.role === 'user')
  if (firstUser) {
    const text = stripSystemInjection(firstUser.text).replace(/\s+/g, ' ').trim()
    if (text) return text.length > 60 ? `${text.slice(0, 60)}…` : text
  }
  return fallback
}

/**
 * 剥离消息里常见的系统注入包装，避免标题取到系统提示而非真实对话。
 * - <system-reminder>/<CRON_TASK>/<user_info>/<environment> 等纯系统注入：整段移除。
 * - <teammate-message> 是真实协作消息：只剥离外层标签，保留正文。
 */
export function stripSystemInjection(raw: string): string {
  let text = raw
  // 纯系统注入：整段移除
  text = text.replace(/<system-reminder[^>]*>[\s\S]*?<\/system-reminder>/gi, '')
  text = text.replace(/<CRON_TASK[^>]*>[\s\S]*?<\/CRON_TASK>/gi, '')
  text = text.replace(/<(user_info|environment|cron|system)[^>]*>[\s\S]*?<\/\1>/gi, '')
  // teammate-message：剥离外层标签，保留内部正文
  text = text.replace(/<teammate-message[^>]*>/gi, '')
  text = text.replace(/<\/teammate-message>/gi, '')
  return text
}

function lastTurnTime(turns: Turn[]): number {
  const last = turns[turns.length - 1]?.time ?? 0
  return last > 0 ? last : Date.now()
}

/** 整文件 JSON 优先，失败后退回 JSONL 逐行（坏行跳过）。 */
function parseRecords(raw: string): { whole: boolean; records: unknown[] } {
  const trimmed = raw.trim()
  if (!trimmed) return { whole: false, records: [] }
  try {
    return { whole: true, records: [JSON.parse(trimmed) as unknown] }
  } catch {
    // 不是整文件 JSON，按 JSONL 处理
  }
  const records: unknown[] = []
  for (const line of trimmed.split('\n')) {
    const text = line.trim()
    if (!text) continue
    try {
      records.push(JSON.parse(text) as unknown)
    } catch {
      // 坏行跳过
    }
  }
  return { whole: false, records }
}

/** 通用 JSON 会话结构探测。 */
export function looksLikeConversationCollection(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        ('mapping' in (item as object) || 'messages' in (item as object) || 'conversation' in (item as object))
    )
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>
    return 'conversations' in record || 'mapping' in record || 'items' in record
  }
  return false
}

/** 轮次抽取的中间结构。 */
interface RawTurn {
  role: Turn['role']
  text: string
  time: number
}

/** 从任意结构里抽取轮次（支持 messages 数组、mapping 树、事件流包装等）。 */
export function extractTurns(value: unknown): Turn[] {
  const turns: RawTurn[] = []
  const seen = new Set<unknown>()

  const visit = (node: unknown, depth: number): number => {
    if (depth > 12) return 0
    if (Array.isArray(node)) {
      let total = 0
      for (const child of node) total += visit(child, depth + 1)
      return total
    }
    if (!isRecord(node)) return 0
    if (seen.has(node)) return 0
    seen.add(node)

    if (tryEmitTurn(node, turns)) return 1
    if (isMappingShape(node)) return visitMapping(node, visit, depth)
    let total = 0
    for (const key of DESCEND_KEYS) {
      const child = node[key]
      if (child === undefined || child === null) continue
      const before = turns.length
      visit(child, depth + 1)
      // 第一个产出轮次的容器胜出，避免同一会话被多个同义字段重复抽取
      if (turns.length > before) {
        total += turns.length - before
        break
      }
    }
    return total
  }

  visit(value, 0)
  return turns.map((turn, index) => ({ ...turn, index: index + 1 }))
}

/** 判断记录能否直接产出一条轮次；能则写入 turns。 */
function tryEmitTurn(record: Record<string, unknown>, turns: RawTurn[]): boolean {
  const role = roleOf(record)
  if (!role) return false
  const text = textOf(record).trim()
  if (!text) return false
  turns.push({ role, text, time: timeOf(record) })
  return true
}

function roleOf(record: Record<string, unknown>): Turn['role'] | null {
  const author = record.author
  const candidates = [
    record.role,
    isRecord(author) ? author.role : author,
    record.sender,
    record.from,
    record.roleName,
    typeof record.type === 'string' ? record.type : null
  ]
  for (const candidate of candidates) {
    const role = normalizeRole(candidate)
    if (role) return role
  }
  return null
}

function normalizeRole(value: unknown): Turn['role'] | null {
  if (typeof value !== 'string') return null
  const lower = value.toLowerCase()
  if (lower === 'user' || lower === 'human' || lower === 'you') return 'user'
  if (lower === 'assistant' || lower === 'model' || lower === 'ai' || lower === 'bot') return 'assistant'
  if (lower === 'system') return 'system'
  if (lower === 'tool' || lower === 'function') return 'tool'
  return null
}

function textOf(record: Record<string, unknown>): string {
  const body = typeof record.body === 'string' ? record.body : ''
  return (
    extractContent(record.content) ||
    extractContent(record.text) ||
    extractContent(record.parts) ||
    body
  )
}

function timeOf(record: Record<string, unknown>): number {
  return normalizeTime(
    record.create_time ?? record.created_at ?? record.timestamp ?? record.time ?? record.update_time
  )
}

function normalizeTime(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? value : value > 0 ? value * 1000 : 0
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value)
    if (!Number.isNaN(parsed)) return parsed
  }
  return 0
}

/** ChatGPT 式 mapping 节点形状：值里带 message 对象。 */
function isMappingShape(node: Record<string, unknown>): boolean {
  for (const value of Object.values(node)) {
    if (isRecord(value) && isRecord(value.message)) return true
  }
  return false
}

/** 按 parent/children 树序（回退按时间）遍历 mapping 节点。 */
function visitMapping(
  node: Record<string, unknown>,
  visit: (target: unknown, depth: number) => number,
  depth: number
): number {
  const entries = Object.values(node).filter(
    (value): value is Record<string, unknown> => isRecord(value) && isRecord(value.message)
  )
  if (!entries.length) return 0
  const ordered = orderMappingEntries(entries)
  let count = 0
  for (const entry of ordered) {
    if (visit(entry.message, depth + 1) > 0) count += 1
  }
  return count
}

function orderMappingEntries(
  entries: Record<string, unknown>[]
): Record<string, unknown>[] {
  const hasTree = entries.some((entry) => 'parent' in entry || 'children' in entry)
  if (!hasTree) {
    const times = entries.map((entry) => timeOf(isRecord(entry.message) ? entry.message : entry))
    if (times.every((time) => time > 0)) {
      return entries
        .map((entry, index) => ({ entry, time: times[index] }))
        .sort((a, b) => a.time - b.time)
        .map((item) => item.entry)
    }
    return entries
  }
  const byId = new Map<string, Record<string, unknown>>()
  entries.forEach((entry, index) => byId.set(readStringField(entry, ['id']) ?? `#${index}`, entry))
  const roots = entries.filter((entry) => {
    const parent = entry.parent
    if (parent === undefined || parent === null || parent === '') return true
    return !byId.has(String(parent))
  })
  const order: Record<string, unknown>[] = []
  const queued = new Set<Record<string, unknown>>()
  const queue = [...roots]
  while (queue.length) {
    const entry = queue.shift() as Record<string, unknown>
    if (queued.has(entry)) continue
    queued.add(entry)
    order.push(entry)
    const children = Array.isArray(entry.children) ? entry.children : []
    for (const childId of children) {
      const child = byId.get(String(childId))
      if (child && !queued.has(child)) queue.push(child)
    }
  }
  for (const entry of entries) {
    if (!queued.has(entry)) order.push(entry)
  }
  return order
}

function extractContent(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item
        if (isRecord(item)) {
          if (typeof item.text === 'string') return item.text
          if (typeof item.content === 'string') return item.content
          if (Array.isArray(item.parts)) return extractContent(item.parts)
        }
        return ''
      })
      .filter((part) => part.trim())
      .join('\n')
      .trim()
  }
  if (isRecord(value)) {
    if (typeof value.text === 'string') return value.text
    if (typeof value.content === 'string') return value.content
    if (Array.isArray(value.parts)) return extractContent(value.parts)
  }
  return ''
}
