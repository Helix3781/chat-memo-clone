import { DAILY_CHANNELS } from '@shared/ipc'
import { handle } from './registry'
import type { AppContext } from './context'

/** 今日记忆（daily:memory）：聚合当天对话，生成可被 AI 读取的文本。 */
export function registerDailyHandlers(context: AppContext): void {
  handle(DAILY_CHANNELS.memory, () => context.library.dailyMemory())
}
