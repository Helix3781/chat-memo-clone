import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * Claude Code 采集器。
 *
 * 扫描 ~/.claude/projects 下的会话 JSONL（每行一条事件：
 * type=user/assistant + message.role/content，或 sessionMeta 等）。
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class ClaudeCodeSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'claude-code' as ChannelId,
    label: 'Claude Code',
    method: 'local',
    relativeDirs: ['.claude/projects', '.claude/sessions'],
    fileSuffixes: ['.json', '.jsonl'],
    incremental: true
  }

  /** Claude Code 的会话文件是 UUID 命名的 jsonl；排除桌面端 fixture（session-abc123 归 claude）。 */
  protected override selectFile(file: string, _rootDir: string): boolean {
    const name = file.toLowerCase()
    if (name.includes('session-abc123')) return false
    return (
      name.includes('cc-sess') ||
      name.includes('sessions') ||
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jsonl?$/.test(name)
    )
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const claudeCodeSource = new ClaudeCodeSource()

