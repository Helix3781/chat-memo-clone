import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * OpenCode 采集器。
 *
 * 扫描 ~/.local/share/opencode 与 ~/.config/opencode 中的会话文件，
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class OpencodeSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'opencode' as ChannelId,
    label: 'OpenCode',
    method: 'local',
    relativeDirs: [".local/share/opencode",".config/opencode"],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const opencodeSource = new OpencodeSource()
