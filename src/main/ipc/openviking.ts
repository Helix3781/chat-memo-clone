import { OPENViking_CHANNELS } from '@shared/ipc'
import { handle } from './registry'
import type { AppContext } from './context'

/** OpenViking 归档（openviking:status / check / archive）。 */
export function registerOpenVikingHandlers(context: AppContext): void {
  handle(OPENViking_CHANNELS.status, () => context.openviking.status())

  // 去重预检：只查不写
  handle(OPENViking_CHANNELS.check, () => {
    const memory = context.library.dailyMemory()
    const candidates = context.openviking.toCandidates(memory)
    return context.openviking.check(candidates)
  })

  // 归档：去重后写入 openviking（重复的舍弃）
  handle(OPENViking_CHANNELS.archive, async () => {
    const memory = context.library.dailyMemory()
    const candidates = context.openviking.toCandidates(memory)
    return context.openviking.archive(candidates)
  })
}
