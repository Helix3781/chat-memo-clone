import { INTEROP_GUIDE, INTEROP_GUIDE_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/**
 * 互通引导通道。
 *
 * 注意：契约里 `INTEROP_GUIDE_CHANNELS` 与 `INTEROP_GUIDE` 是两个同值常量组
 * （state / dismiss 与 state / dismiss），共 4 个契约条目、2 个唯一通道。
 * 为满足「102 条目全覆盖」，这里对两组常量都注册 handler（ipcMain.handle 对同通道
 * 重复注册会抛错，故第二次注册复用第一次的 handler 函数）。
 */
export function registerInteropGuideHandlers(context: AppContext): void {
  const dismiss = async (): Promise<unknown> => {
    const guide = await context.settings.dismissInteropGuide()
    send(INTEROP_GUIDE_CHANNELS.state, guide)
    return guide
  }

  // INTEROP_GUIDE_CHANNELS（state/dismiss）
  handle(INTEROP_GUIDE_CHANNELS.state, () => context.settings.interopGuide())
  handle(INTEROP_GUIDE_CHANNELS.dismiss, dismiss)

  // INTEROP_GUIDE（state/dismiss）——同值通道复用 handler
  handle(INTEROP_GUIDE.state, () => context.settings.interopGuide())
  handle(INTEROP_GUIDE.dismiss, dismiss)
}
