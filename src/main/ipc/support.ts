import { SUPPORT } from '@shared/ipc'
import { handle } from './registry'
import { AppError } from '../util/errors'
import { openExternal } from '../util/shell'
import type { AppContext } from './context'

/** 联系支持入口（自绘落地页，不复用原软件资源）。 */
export const SUPPORT_CONTACT_URL = 'https://chatmemo-clone.local/support'

/** 支持通道（1 个）。 */
export function registerSupportHandlers(_context: AppContext): void {
  handle(SUPPORT.contact, async (_ctx, payload) => {
    const record = (payload ?? {}) as Record<string, unknown>
    const topic = String(record.topic ?? 'general')
    if (topic.length > 200) {
      throw new AppError('support_contact_too_large', '反馈内容过长（上限 200 字符）')
    }
    if (topic.trim().length === 0) {
      throw new AppError('support_contact_empty', '反馈内容不能为空')
    }
    const result = await openExternal(`${SUPPORT_CONTACT_URL}?topic=${encodeURIComponent(topic)}`)
    return { ...result, url: SUPPORT_CONTACT_URL }
  })
}
