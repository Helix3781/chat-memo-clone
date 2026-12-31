import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * 通义千问桌面端 采集器。
 *
 * 扫描本地客户端数据目录中的会话文件（JSON / JSONL），
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class QwenSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'qwen' as ChannelId,
    label: '通义千问桌面端',
    method: 'local',
    relativeDirs: [".config/Qwen","AppData/Roaming/Qwen"],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  /** 排除 qwen-work 渠道的文件（okr-sessions 等归 qwen-work）。 */
  protected override selectFile(file: string, _rootDir: string): boolean {
    if (/sessions?[-_.]/i.test(file) || /okr/i.test(file)) return false
    return true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const qwenSource = new QwenSource()

