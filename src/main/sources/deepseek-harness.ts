import { BaseSource, type SourceConversation, type SourceDescriptor, type SourceRunContext } from './types'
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
    fileSuffixes: ['.json', '.jsonl', '.zstd'],
    incremental: true
  }

  protected async parse(file: string, context: SourceRunContext): Promise<SourceConversation[]> {
    // 对齐原版：无法读取的计数在解析过程中上报（不回头扫描目录，避免阻塞）。
    // session.v4.jsonl.zstd 是多帧 zstd 压缩流，当前解析器不支持整文件读取，
    // 发现即上报为「无法读取的会话」。
    if (file.toLowerCase().endsWith('.zstd')) {
      if (context.unreadableByChannel) {
        const id = this.descriptor.id
        context.unreadableByChannel.set(id, (context.unreadableByChannel.get(id) ?? 0) + 1)
      }
      return []
    }
    return this.parseGeneric(file)
  }
}

export const deepseekHarnessSource = new DeepSeekHarnessSource()
