import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * 腾讯元宝桌面端 采集器。
 *
 * 扫描本地客户端数据目录中的会话文件（JSON / JSONL），
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class YuanbaoSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'yuanbao' as ChannelId,
    label: '腾讯元宝桌面端',
    method: 'local',
    relativeDirs: [".config/Yuanbao","AppData/Roaming/Yuanbao"],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const yuanbaoSource = new YuanbaoSource()
