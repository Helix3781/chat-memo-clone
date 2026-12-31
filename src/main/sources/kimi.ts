import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * Kimi 桌面端 采集器。
 *
 * 扫描本地客户端数据目录中的会话文件（JSON / JSONL），
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class KimiSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'kimi' as ChannelId,
    label: 'Kimi 桌面端',
    method: 'local',
    relativeDirs: [".config/Kimi","AppData/Roaming/Kimi"],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const kimiSource = new KimiSource()
