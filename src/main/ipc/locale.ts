import { UI_LOCALE_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** 界面语言通道（3 个）。 */
export function registerLocaleHandlers(context: AppContext): void {
  handle(UI_LOCALE_CHANNELS.get, () => context.settings.locale())

  handle(UI_LOCALE_CHANNELS.set, async (_ctx, locale) => {
    const result = await context.settings.setLocale(String(locale ?? ''))
    send(UI_LOCALE_CHANNELS.changed, result)
    return result
  })

  handle(UI_LOCALE_CHANNELS.changed, () => context.settings.locale())
}
