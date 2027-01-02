import { INTEROP_GUIDE_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** 互通引导通道（state / dismiss）。 */
export function registerInteropGuideHandlers(context: AppContext): void {
  const dismiss = async (): Promise<unknown> => {
    const guide = await context.settings.dismissInteropGuide()
    send(INTEROP_GUIDE_CHANNELS.state, guide)
    return guide
  }

  handle(INTEROP_GUIDE_CHANNELS.state, () => context.settings.interopGuide())
  handle(INTEROP_GUIDE_CHANNELS.dismiss, dismiss)
}
