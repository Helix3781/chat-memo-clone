import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * Codex CLI 采集器。
 *
 * 扫描 ~/.codex/sessions 下的 rollout JSONL（事件流，按会话聚合），
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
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

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const codexSource = new CodexSource()
