import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { SOURCES, listSources } from '../sources'
import { resolveCliExecutable } from './mcp-handoff'
import type { ChannelId, LocalAgent } from '@shared/types'

/** 网页型 AI 投递入口（其余渠道视为本机 CLI，上下文走复制粘贴）。 */
const WEB_URLS: Record<string, string | null> = {
  chatgpt: 'https://chatgpt.com/',
  claude: 'https://claude.ai/',
  gemini: 'https://gemini.google.com/app',
  'grok-bot': 'https://grok.com/'
}

/** 把相对数据目录解析到本机绝对路径（AppData 走 %APPDATA%）。 */
function resolveRoot(rel: string): string {
  if (rel.startsWith('AppData/')) {
    const sub = rel.replace('AppData/', '')
    return join(process.env['APPDATA'] ?? '', sub)
  }
  return join(homedir(), rel)
}

/** 本机已检测到的 AI 智能体（数据目录存在即视为已装）。 */
export function detectLocalAgents(): LocalAgent[] {
  const byId = new Map<ChannelId, (typeof SOURCES)[number]>(SOURCES.map((s) => [s.descriptor.id, s]))
  return listSources()
    .map((meta) => {
      const source = byId.get(meta.id)
      const dirs = source?.descriptor.relativeDirs ?? []
      const detected = dirs.some((dir) => {
        try {
          return existsSync(resolveRoot(dir))
        } catch {
          return false
        }
      })
      const webUrl = meta.id in WEB_URLS ? (WEB_URLS[meta.id] as string | null) : null
      const isCli = webUrl === null && meta.method === 'local'
      return {
        id: meta.id,
        label: meta.label,
        detected,
        webUrl,
        isCli,
        launchable: webUrl !== null || (isCli && resolveCliExecutable(meta.id) !== null)
      }
    })
    // 本机已检测到的 CLI 智能体排前，网页型其次
    .sort((a, b) => Number(b.detected) - Number(a.detected))
}
