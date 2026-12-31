import { BaseSource, type SourceConversation, type SourceDescriptor } from './types'
import type { ChannelId } from '@shared/types'

/**
 * Cursor 采集器。
 *
 * 扫描 ~/.cursor/chats 与 Cursor 用户数据目录中的会话文件，
 * 轮次抽取与归一化由 BaseSource.parseGeneric 统一实现。
 */
export class CursorSource extends BaseSource {
  readonly descriptor: SourceDescriptor = {
    id: 'cursor_user' as ChannelId,
    label: 'Cursor',
    method: 'local',
    relativeDirs: [".cursor/chats","AppData/Roaming/Cursor/User/workspaceStorage"],
    fileSuffixes: [".json",".jsonl"],
    incremental: true
  }

  protected async parse(file: string): Promise<SourceConversation[]> {
    return this.parseGeneric(file)
  }
}

export const cursorSource = new CursorSource()
