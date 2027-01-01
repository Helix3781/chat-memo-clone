import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createLogger } from '../util/logger'
import type { DailyMemory, OpenVikingCandidate, OpenVikingArchiveResult } from '@shared/types'

const log = createLogger('openviking')

/** 归档目标：openviking 的记忆目录。 */
const ARCHIVE_DIR = 'viking://user/agents/memories/chatmemo'
/** 判定“已归档过”的语义相似度阈值（对齐实测：同类内容命中 0.87+）。 */
const DEDUP_SCORE_THRESHOLD = 0.82

/** openviking 连接配置（读自 ~/.openviking/ovcli.conf）。 */
export interface OpenVikingConfig {
  url: string
  apiKey: string
  account: string
  user: string
}

export type ArchiveCandidate = OpenVikingCandidate
export type ArchiveResult = OpenVikingArchiveResult

/**
 * OpenViking 归档服务（对齐用户需求：
 * 「Chat Memo 总结后汇入 openviking 存档，重复的舍弃，不重复的存档」）。
 */
export class OpenVikingService {
  private config: OpenVikingConfig | null = null
  private loaded = false

  /** 读取 ~/.openviking/ovcli.conf（不存在则视为未配置）。 */
  async loadConfig(): Promise<OpenVikingConfig | null> {
    if (this.loaded) return this.config
    this.loaded = true
    try {
      const raw = await fs.readFile(join(homedir(), '.openviking', 'ovcli.conf'), 'utf8')
      const parsed = JSON.parse(raw) as Record<string, unknown>
      if (typeof parsed.url === 'string' && typeof parsed.api_key === 'string') {
        this.config = {
          url: parsed.url,
          apiKey: parsed.api_key,
          account: typeof parsed.account === 'string' ? parsed.account : '',
          user: typeof parsed.user === 'string' ? parsed.user : ''
        }
      }
    } catch {
      this.config = null
    }
    return this.config
  }

  private headers(config: OpenVikingConfig): Record<string, string> {
    const out: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-API-Key': config.apiKey
    }
    if (config.account) out['X-OpenViking-Account'] = config.account
    if (config.user) out['X-OpenViking-User'] = config.user
    return out
  }

  /** 连接状态（不暴露 apiKey）。 */
  async status(): Promise<{ connected: boolean; endpoint: string; configured: boolean }> {
    const config = await this.loadConfig()
    if (!config) return { connected: false, endpoint: '', configured: false }
    try {
      const res = await fetch(`${config.url}/health`, { signal: AbortSignal.timeout(4000) })
      return { connected: res.ok, endpoint: config.url, configured: true }
    } catch {
      return { connected: false, endpoint: config.url, configured: true }
    }
  }

  /** 语义搜索：在记忆目录里找相似条目（去重依据）。 */
  private async searchSimilar(
    config: OpenVikingConfig,
    query: string,
    limit = 3
  ): Promise<Array<{ uri: string; score: number }>> {
    const res = await fetch(`${config.url}/api/v1/search/search`, {
      method: 'POST',
      headers: this.headers(config),
      body: JSON.stringify({
        query,
        target_uri: 'viking://user/agents/memories',
        limit,
        search_type: 'semantic'
      }),
      signal: AbortSignal.timeout(20_000)
    })
    if (!res.ok) return []
    const json = (await res.json()) as { result?: { memories?: Array<{ uri?: string; score?: number }> } }
    const items = json.result?.memories ?? []
    return items
      .filter((it): it is { uri: string; score: number } => typeof it.uri === 'string' && typeof it.score === 'number')
      .map((it) => ({ uri: it.uri, score: it.score }))
  }

  /**
   * 去重检查：对每条待归档内容做语义搜索，判定是否已存在。
   * 命中相似度 ≥ 阈值即视为重复（舍弃）。
   */
  async check(candidates: Array<{ key: string; title: string; channelId: string; content: string }>): Promise<ArchiveCandidate[]> {
    const config = await this.loadConfig()
    if (!config) {
      return candidates.map((c) => ({ ...c, uri: '', duplicate: false }))
    }
    const out: ArchiveCandidate[] = []
    for (const candidate of candidates) {
      const query = `${candidate.title} ${candidate.content.slice(0, 200)}`.trim()
      let duplicate = false
      let matched: { uri: string; score: number } | undefined
      try {
        const hits = await this.searchSimilar(config, query)
        const best = hits[0]
        if (best && best.score >= DEDUP_SCORE_THRESHOLD) {
          duplicate = true
          matched = best
        }
      } catch (error) {
        log.warn('去重检查失败，按未重复处理', error)
      }
      out.push({
        ...candidate,
        uri: `${ARCHIVE_DIR}/${candidate.key}.md`,
        duplicate,
        matched
      })
    }
    return out
  }

  /**
   * 归档：去重后把未重复的内容写入 openviking。
   * 返回统计（重复舍弃数 / 新增数 / 写入数 / 失败数）。
   */
  async archive(
    candidates: Array<{ key: string; title: string; channelId: string; content: string }>
  ): Promise<ArchiveResult> {
    const config = await this.loadConfig()
    const base: ArchiveResult = {
      endpoint: config?.url ?? '',
      connected: false,
      duplicated: 0,
      added: 0,
      written: 0,
      failed: 0,
      error: null
    }
    if (!config) {
      return { ...base, error: 'not_configured' }
    }
    const status = await this.status()
    if (!status.connected) {
      return { ...base, error: 'unreachable' }
    }

    const checked = await this.check(candidates)
    const fresh = checked.filter((c) => !c.duplicate)
    const result: ArchiveResult = {
      ...base,
      connected: true,
      duplicated: checked.length - fresh.length,
      added: fresh.length
    }

    for (const item of fresh) {
      try {
        const res = await fetch(`${config.url}/api/v1/content/write`, {
          method: 'POST',
          headers: this.headers(config),
          body: JSON.stringify({
            uri: item.uri,
            content: item.content,
            mode: 'replace',
            wait: true
          }),
          signal: AbortSignal.timeout(30_000)
        })
        if (res.ok) {
          result.written += 1
        } else {
          result.failed += 1
          log.warn(`归档失败 ${item.uri}: HTTP ${res.status}`)
        }
      } catch (error) {
        result.failed += 1
        log.warn(`归档异常 ${item.uri}`, error)
      }
    }
    return result
  }

  /** 把每日记忆转成待归档条目（每个会话一条）。 */
  toCandidates(memory: DailyMemory): Array<{ key: string; title: string; channelId: string; content: string }> {
    const out: Array<{ key: string; title: string; channelId: string; content: string }> = []
    for (const channel of memory.channels) {
      for (const conversation of channel.conversations) {
        out.push({
          key: `${memory.date}-${channel.channelId}-${conversation.threadId}`,
          title: conversation.title,
          channelId: channel.channelId,
          content: [
            `# ${conversation.title}`,
            '',
            `- 来源：Chat Memo / ${channel.channelId}`,
            `- 日期：${memory.date}`,
            `- 消息数：${conversation.turns}`,
            '',
            conversation.excerpt
          ].join('\n')
        })
      }
    }
    return out
  }
}
