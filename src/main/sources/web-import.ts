import { promises as fs } from 'node:fs'
import { basename, extname } from 'node:path'
import { AppError } from '../util/errors'
import { BaseSource, type SourceConversation, type SourceDescriptor, type SourceRunContext } from './types'
import type { ChannelId, Turn } from '@shared/types'

/**
 * Web 导入解析（ChatGPT / DeepSeek 网页版导出）。
 *
 * 支持两种格式：
 * 1. ChatGPT `conversations.json`：顶层数组，每项含 `title` / `mapping` / `create_time`。
 * 2. DeepSeek 导出的 JSON：顶层对象含 `conversations` 数组或直接是消息数组。
 */

export interface ParsedImport {
  conversations: SourceConversation[]
  channelId: ChannelId
}

/** 解析一个导入文件。 */
export async function parseImportFile(
  filePath: string,
  channelId: ChannelId
): Promise<ParsedImport> {
  const extension = extname(filePath).toLowerCase()
  if (extension !== '.json' && extension !== '.jsonl') {
    throw new AppError('import_file_invalid', `不支持的导入格式：${extension}`)
  }
  const raw = await fs.readFile(filePath, 'utf8')
  let payload: unknown
  try {
    payload = extension === '.jsonl'
      ? raw
          .split('\n')
          .filter((line) => line.trim())
          .map((line) => JSON.parse(line) as unknown)
      : JSON.parse(raw)
  } catch (cause) {
    throw new AppError('import_entry_corrupt', `导入文件不是合法 JSON：${basename(filePath)}`, {
      cause
    })
  }
  const conversations = normalizeImportPayload(payload, channelId)
  if (!conversations.length) {
    throw new AppError('import_no_conversations', '导入文件中没有可识别的会话')
  }
  return { conversations, channelId }
}

/** 把任意导入结构归一化为会话列表。 */
export function normalizeImportPayload(payload: unknown, channelId: ChannelId): SourceConversation[] {
  const candidates = collectCandidates(payload)
  const conversations: SourceConversation[] = []
  for (const candidate of candidates) {
    const turns = collectTurns(candidate)
    if (!turns.length) continue
    const title = readTitle(candidate) ?? `导入会话 ${conversations.length + 1}`
    conversations.push({
      channelId,
      threadId: readThreadId(candidate) ?? `${channelId}-import-${conversations.length + 1}`,
      title,
      lastActiveAt: new Date(turns[turns.length - 1].time || Date.now()).toISOString(),
      turns,
      ingestMethod: 'local'
    })
  }
  return conversations
}

function collectCandidates(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    if (Array.isArray(record.conversations)) return record.conversations
    if (Array.isArray(record.items)) return record.items
    if (Array.isArray(record.sessions)) return record.sessions
    return [payload]
  }
  return []
}

function collectTurns(candidate: unknown): Turn[] {
  const turns: Turn[] = []
  const push = (role: 'user' | 'assistant' | 'system' | 'tool', text: string, time: number): void => {
    const trimmed = text.trim()
    if (!trimmed) return
    turns.push({ index: turns.length + 1, role, text: trimmed, time })
  }

  if (candidate && typeof candidate === 'object') {
    const record = candidate as Record<string, unknown>
    // ChatGPT mapping 结构
    if (record.mapping && typeof record.mapping === 'object') {
      const mapping = record.mapping as Record<string, Record<string, unknown>>
      const nodes = Object.values(mapping)
        .map((node) => node?.message)
        .filter(Boolean) as Array<Record<string, unknown>>
      nodes.sort((a, b) => normalizeTime(a.create_time) - normalizeTime(b.create_time))
      for (const node of nodes) {
        const role = node.author && typeof node.author === 'object'
          ? String((node.author as Record<string, unknown>).role ?? '')
          : ''
        const content = node.content
        const parts = content && typeof content === 'object'
          ? ((content as Record<string, unknown>).parts as unknown[] | undefined)
          : undefined
        const text = Array.isArray(parts) ? parts.filter((p) => typeof p === 'string').join('\n') : ''
        if (!text) continue
        push(
          role === 'user' ? 'user' : role === 'assistant' ? 'assistant' : 'system',
          text,
          normalizeTime(node.create_time)
        )
      }
      return turns
    }
    // 通用 messages 数组
    const messages = record.messages ?? record.turns ?? record.history
    if (Array.isArray(messages)) {
      for (const message of messages) {
        if (!message || typeof message !== 'object') continue
        const item = message as Record<string, unknown>
        const role = String(item.role ?? item.sender ?? 'user').toLowerCase()
        const text =
          typeof item.content === 'string'
            ? item.content
            : typeof item.text === 'string'
              ? item.text
              : extractText(item.parts)
        push(
          role === 'user' ? 'user' : role === 'assistant' ? 'assistant' : role === 'tool' ? 'tool' : 'system',
          text,
          normalizeTime(item.create_time ?? item.created_at ?? item.timestamp)
        )
      }
    }
  }
  return turns
}

function extractText(parts: unknown): string {
  if (!Array.isArray(parts)) return ''
  return parts
    .map((part) => {
      if (typeof part === 'string') return part
      if (part && typeof part === 'object') {
        const record = part as Record<string, unknown>
        if (typeof record.text === 'string') return record.text
      }
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

function readTitle(candidate: unknown): string | null {
  if (!candidate || typeof candidate !== 'object') return null
  const record = candidate as Record<string, unknown>
  for (const key of ['title', 'name', 'subject']) {
    if (typeof record[key] === 'string' && record[key].trim()) return (record[key] as string).trim()
  }
  return null
}

function readThreadId(candidate: unknown): string | null {
  if (!candidate || typeof candidate !== 'object') return null
  const record = candidate as Record<string, unknown>
  for (const key of ['id', 'conversation_id', 'conversationId', 'thread_id', 'uuid']) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number') return String(value)
  }
  return null
}

function normalizeTime(value: unknown): number {
  if (typeof value === 'number') return value > 1e12 ? value : value * 1000
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    if (!Number.isNaN(parsed)) return parsed
  }
  return Date.now()
}

/**
 * Web 导入采集器：把网页版导出文件当作一个采集来源。
 */
export class WebImportSource extends BaseSource {
  readonly descriptor: SourceDescriptor

  private readonly downloadsPattern: RegExp

  constructor(channelId: ChannelId = 'chatgpt-web-import') {
    super()
    this.downloadsPattern = channelId === 'deepseek-web-import' ? /deepseek/i : /chatgpt|openai/i
    this.descriptor = {
      id: channelId,
      label: channelId === 'deepseek-web-import' ? 'DeepSeek 网页导出' : 'ChatGPT 网页导出',
      method: 'local',
      relativeDirs: [`.chatmemo-imports/${channelId}`, 'Downloads'],
      fileSuffixes: ['.json', '.jsonl'],
      incremental: false
    }
  }

  /**
   * Downloads 是共享目录：只认与渠道匹配的导出文件名，
   * 避免 ChatGPT 导出被 DeepSeek 渠道重复采集（反之亦然）。
   */
  protected override selectFile(file: string, rootDir: string): boolean {
    if (basename(rootDir).toLowerCase() !== 'downloads') return true
    return this.downloadsPattern.test(basename(file))
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    const parsed = await parseImportFile(file, this.descriptor.id)
    return parsed.conversations
  }
}

export const chatgptWebImportSource = new WebImportSource('chatgpt-web-import')
export const deepseekWebImportSource = new WebImportSource('deepseek-web-import')

export type { SourceRunContext }
