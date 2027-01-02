import { chatgptSource } from './chatgpt'
import { claudeSource } from './claude'
import { geminiSource } from './gemini'
import { codexSource } from './codex'
import { cursorSource } from './cursor'
import { deepseekSource } from './deepseek'
import { kimiSource } from './kimi'
import { qwenSource } from './qwen'
import { doubaoSource } from './doubao'
import { grokSource } from './grok'
import { yuanbaoSource } from './yuanbao'
import { antigravitySource } from './antigravity'
import { workbuddySource } from './workbuddy'
import { zcodeSource } from './zcode'
import { claudeCodeSource } from './claude-code'
import { deepseekHarnessSource } from './deepseek-harness'
import { qwenWorkSource } from './qwen-work'
import { googleAiModeSource } from './google-ai-mode'
import { opencodeSource } from './opencode'
import { chatgptWebImportSource, deepseekWebImportSource } from './web-import'
import { createLogger } from '../util/logger'
import type { BaseSource, SourceConversation, SourceRunContext } from './types'
import type { ChannelId } from '@shared/types'

/** 全部采集器，按 channel_id 索引。 */
export const SOURCES: readonly BaseSource[] = [
  chatgptSource,
  claudeSource,
  geminiSource,
  codexSource,
  cursorSource,
  deepseekSource,
  kimiSource,
  qwenSource,
  doubaoSource,
  grokSource,
  yuanbaoSource,
  antigravitySource,
  workbuddySource,
  zcodeSource,
  opencodeSource,
  claudeCodeSource,
  deepseekHarnessSource,
  qwenWorkSource,
  googleAiModeSource,
  chatgptWebImportSource,
  deepseekWebImportSource
]

const BY_ID = new Map<ChannelId, BaseSource>(SOURCES.map((source) => [source.descriptor.id, source]))

/** 列出全部采集渠道。 */
export function listSources(): Array<{
  id: ChannelId
  label: string
  method: string
  incremental: boolean
}> {
  return SOURCES.map((source) => ({
    id: source.descriptor.id,
    label: source.descriptor.label,
    method: source.descriptor.method,
    incremental: source.descriptor.incremental
  }))
}

/** 运行单个采集源。 */
export async function runSource(
  channelId: ChannelId,
  context: SourceRunContext = {}
): Promise<SourceConversation[]> {
  const source = BY_ID.get(channelId)
  if (!source) return []
  return source.run(context)
}

/** 运行全部采集源。 */
export async function runAllSources(
  context: SourceRunContext = {}
): Promise<{
  scanned: number
  saved: number
  conversations: SourceConversation[]
  unreadableByChannel: Map<ChannelId, number>
}> {
  const conversations: SourceConversation[] = []
  // 对齐原版：无法读取的计数在解析过程中顺带上报，不做额外目录扫描。
  const unreadableByChannel = context.unreadableByChannel ?? new Map<ChannelId, number>()
  const runContext: SourceRunContext = { ...context, unreadableByChannel }
  const skip = new Set(context.skipSourceIds ?? [])
  for (const source of SOURCES) {
    if (context.signal?.aborted) break
    if (skip.has(source.descriptor.id as string)) continue
    try {
      const found = await source.run(runContext)
      conversations.push(...found)
    } catch (error) {
      // 单个来源失败不影响其它来源
      createLogger('sources').warn(`采集源 ${String(source.descriptor.id)} 运行失败`, error)
      continue
    }
  }
  return { scanned: conversations.length, saved: conversations.length, conversations, unreadableByChannel }
}

export type { SourceConversation, SourceRunContext }
export { BaseSource } from './types'
