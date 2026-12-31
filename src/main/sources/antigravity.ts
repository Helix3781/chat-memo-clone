import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * Antigravity 采集器。
 *
 * 扫描 ~/.antigravity/sessions 等目录中的会话文件（JSON / JSONL），
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class AntigravitySource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'antigravity' as ChannelId,
    label: 'Antigravity',
    method: 'local',
    relativeDirs: [".antigravity/sessions",".config/Antigravity"],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const antigravitySource = new AntigravitySource()
