import { readFile } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { BaseSource, type SourceConversation, type SourceDescriptor, type SourceRunContext } from './types'
import { decompressSessionLog } from './dsh-zstd'
import { stripSystemInjection } from '@shared/text'
import type { ChannelId, Turn } from '@shared/types'

/**
 * DeepSeek Harness 采集器。
 *
 * 扫描 ~/.dsh/sessions（session.v4.jsonl.zstd 多帧压缩事件流，解压后专用解析）
 * 与 ~/.dsh/storages/session_projcache/sessions（会话 JSON）、AppData 本地数据。
 * 除 .zstd 事件流外，轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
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
    if (!file.toLowerCase().endsWith('.zstd')) return this.parseGeneric(file)
    // session.v4.jsonl.zstd：多帧 zstd 压缩的事件流，解压后按 dsh 事件结构解析。
    try {
      const buffer = await readFile(file)
      const text = decompressSessionLog(buffer).toString('utf8')
      return parseDshSessionLog(text, file, this.descriptor.id)
    } catch {
      // 解不开 = 该文件计为 1 个「无法读取的会话」（对齐原版：解析时顺带上报，不做目录扫描）。
      if (context.unreadableByChannel) {
        const id = this.descriptor.id
        context.unreadableByChannel.set(id, (context.unreadableByChannel.get(id) ?? 0) + 1)
      }
      return []
    }
  }
}

/* ------------------------------------------------------------------ *
 * session.v4.jsonl 事件流解析
 * ------------------------------------------------------------------ */

interface DshEventRecord {
  type?: string
  id?: string
  createdAt?: number
  time?: number
  data?: {
    inserted?: Array<{ role?: string; content?: unknown; id?: string }>
  }
}

/** 事件流里的用户/助手消息以 `agent/inbox/spliced` 记录的 inserted 列表出现。 */
function parseDshSessionLog(text: string, file: string, channelId: ChannelId): SourceConversation[] {
  const records: DshEventRecord[] = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        records.push(parsed as DshEventRecord)
      }
    } catch {
      continue
    }
  }

  const session = records.find((record) => record.type === 'session')
  const threadId =
    (typeof session?.id === 'string' && session.id) || basename(dirname(file))

  const turns: Turn[] = []
  for (const record of records) {
    if (record.type !== 'agent/inbox/spliced') continue
    const inserted = Array.isArray(record.data?.inserted) ? record.data?.inserted ?? [] : []
    const time = typeof record.time === 'number' && Number.isFinite(record.time) ? record.time : 0
    for (const item of inserted) {
      const role = item.role === 'assistant' ? 'assistant' : item.role === 'tool' ? 'tool' : 'user'
      const text = dshItemText(item.content)
      if (!text) continue
      turns.push({
        index: turns.length + 1,
        role,
        text,
        time: time || Date.now()
      })
    }
  }
  if (!turns.length) return []

  const sessionCreatedAt = typeof session?.createdAt === 'number' ? session.createdAt : 0
  const lastTime = Math.max(...turns.map((turn) => turn.time), sessionCreatedAt)

  return [
    {
      channelId,
      threadId,
      title: titleFromTurns(turns),
      lastActiveAt: new Date(lastTime || Date.now()).toISOString(),
      turns,
      ingestMethod: 'local'
    }
  ]
}

/** inserted 项的 content：字符串直取；数组取其中 text 片段拼接。 */
function dshItemText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts: string[] = []
  for (const part of content) {
    if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
      parts.push((part as { text: string }).text)
    }
  }
  return parts.join('\n').trim()
}

/** 标题：第一条用户消息的首行（剥掉系统注入，与通用解析器 titleFromTurns 同规则）。 */
function titleFromTurns(turns: Turn[]): string {
  const firstUser = turns.find((turn) => turn.role === 'user')
  const text = stripSystemInjection(firstUser?.text ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return 'DeepSeek Harness 会话'
  return text.length > 60 ? `${text.slice(0, 60)}…` : text
}

export const deepseekHarnessSource = new DeepSeekHarnessSource()
