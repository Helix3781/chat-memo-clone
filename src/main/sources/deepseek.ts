import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * DeepSeek 桌面端 采集器。
 *
 * 扫描本地客户端数据目录中的会话文件（JSON / JSONL），
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class DeepseekSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'deepseek' as ChannelId,
    label: 'DeepSeek 桌面端',
    method: 'local',
    relativeDirs: [".config/DeepSeek","AppData/Roaming/DeepSeek"],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const deepseekSource = new DeepseekSource()
