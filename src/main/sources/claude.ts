import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * Claude 桌面端采集器。
 *
 * 扫描 Claude 桌面端与 Claude Code（~/.claude/projects）的本地会话文件，
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class ClaudeSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'claude' as ChannelId,
    label: 'Claude 桌面端',
    method: 'local',
    relativeDirs: [".config/Claude", "AppData/Roaming/Claude", ".claude/projects"],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  /** 排除 Claude Code 渠道的文件（UUID 命名的会话 jsonl 与 cc-sess 归 claude-code，避免重复入库）。 */
  protected override selectFile(file: string, _rootDir: string): boolean {
    const name = file.toLowerCase()
    if (name.includes('cc-sess')) return false
    if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jsonl?$/.test(name)) return false
    return true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const claudeSource = new ClaudeSource()

