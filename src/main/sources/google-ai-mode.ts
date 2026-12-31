import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * Google AI Mode 采集器。
 *
 * 扫描 ~/.gemini 与 AppData 下的 Google AI 相关本地会话文件。
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class GoogleAiModeSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'google-ai-mode' as ChannelId,
    label: 'Google AI Mode',
    method: 'local',
    relativeDirs: ['.gemini', '.config/google-ai-mode', 'AppData/Roaming/google-ai-mode'],
    fileSuffixes: ['.json', '.jsonl'],
    incremental: true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const googleAiModeSource = new GoogleAiModeSource()
