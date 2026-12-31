import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * ChatGPT 桌面端 采集器。
 *
 * 扫描本地客户端数据目录中的会话文件（JSON / JSONL），
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class ChatgptSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'chatgpt' as ChannelId,
    label: 'ChatGPT 桌面端',
    method: 'local',
    relativeDirs: [".config/ChatGPT","AppData/Roaming/ChatGPT"],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const chatgptSource = new ChatgptSource()
