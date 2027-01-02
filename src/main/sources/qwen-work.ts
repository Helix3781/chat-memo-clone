import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * Qwen Work（通义千问办公）采集器。
 *
 * 扫描 ~/.config/Qwen、AppData/Roaming/Qwen 等本地会话文件。
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class QwenWorkSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'qwen-work' as ChannelId,
    label: 'Qwen Work',
    method: 'local',
    relativeDirs: ['.qwenworkcn/projects', '.config/Qwen', 'AppData/Roaming/Qwen', 'AppData/Local/Qwen'],
    fileSuffixes: ['.json', '.jsonl'],
    incremental: true
  }

  /** 只解析 Qwen Work 的会话文件（okr-sessions 等带 -sessions 的文件），避开 qwen 渠道的 items.json。 */
  protected override selectFile(file: string, _rootDir: string): boolean {
    return /sessions?[-_.]/i.test(file) || /okr/i.test(file)
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const qwenWorkSource = new QwenWorkSource()

