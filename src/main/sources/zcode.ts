import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * ZCode 采集器。
 *
 * 扫描本地客户端数据目录中的会话文件（JSON / JSONL），
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class ZcodeSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'zcode' as ChannelId,
    label: 'ZCode',
    method: 'local',
    relativeDirs: [".zcode/sessions",".config/ZCode"],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const zcodeSource = new ZcodeSource()
