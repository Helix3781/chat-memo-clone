import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * DeepSeek Harness 采集器。
 *
 * 扫描 ~/.dsh/storages/session_projcache/sessions 下的会话 JSON，
 * 以及 AppData/Local/DeepSeekHarness 的本地数据。
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class DeepSeekHarnessSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'deepseek-harness' as ChannelId,
    label: 'DeepSeek Harness',
    method: 'local',
    relativeDirs: [
      '.dsh/sessions',
      '.dsh/storages/session_projcache/sessions',
      'AppData/Local/DeepSeekHarness',
      'AppData/Roaming/@deepseek-ai'
    ],
    fileSuffixes: ['.json', '.jsonl'],
    incremental: true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const deepseekHarnessSource = new DeepSeekHarnessSource()
