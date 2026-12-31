import { STARTUP_CHANNELS } from '@shared/ipc'
import { handle } from './registry'
import type { AppContext } from './context'

/** 开机自启通道（3 个）。 */
export function registerStartupHandlers(context: AppContext): void {
  handle(STARTUP_CHANNELS.get, async () => context.settings.refreshStartupState())

  handle(STARTUP_CHANNELS.set, async (_ctx, enabled) => {
    const state = await context.settings.setStartup(Boolean(enabled))
    return state
  })

  handle(STARTUP_CHANNELS.dismiss, async () => {
    const state = await context.settings.dismissStartup()
    return state
  })
}
