import { BROWSER_CONNECTION_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import { openExternal } from '../util/shell'
import { BROWSER_OFFICIAL_URL, BROWSER_SCHEME } from '../services/browser-connection-service'
import type { AppContext } from './context'

/** 浏览器连接通道（9 个）。 */
export function registerBrowserConnectionHandlers(context: AppContext): void {
  handle(BROWSER_CONNECTION_CHANNELS.state, () => context.browser.state())

  handle(BROWSER_CONNECTION_CHANNELS.pair, async () => {
    const pairing = context.browser.pair()
    const state = context.browser.state()
    send(BROWSER_CONNECTION_CHANNELS.changed, state)
    return {
      code: pairing.code,
      expiresAt: pairing.expiresAt,
      secretLength: pairing.secret.length,
      state
    }
  })

  handle(BROWSER_CONNECTION_CHANNELS.cancel, () => {
    const result = context.browser.cancel()
    send(BROWSER_CONNECTION_CHANNELS.changed, context.browser.state())
    return result
  })

  handle(BROWSER_CONNECTION_CHANNELS.retry, () => {
    const result = context.browser.retry()
    send(BROWSER_CONNECTION_CHANNELS.changed, context.browser.state())
    return result
  })

  handle(BROWSER_CONNECTION_CHANNELS.unlink, async () => {
    const result = await context.browser.unlink()
    send(BROWSER_CONNECTION_CHANNELS.changed, context.browser.state())
    return result
  })

  handle(BROWSER_CONNECTION_CHANNELS.openPlugin, async () => {
    const result = await openExternal(BROWSER_OFFICIAL_URL)
    return { ...result, url: BROWSER_OFFICIAL_URL }
  })

  handle(BROWSER_CONNECTION_CHANNELS.reconnect, async () => {
    const state = await context.browser.reconnect()
    send(BROWSER_CONNECTION_CHANNELS.changed, state)
    return state
  })

  handle(BROWSER_CONNECTION_CHANNELS.openConnection, async () => {
    const result = await openExternal(BROWSER_SCHEME)
    return { ...result, scheme: BROWSER_SCHEME }
  })

  handle(BROWSER_CONNECTION_CHANNELS.changed, () => context.browser.state())
}

/** 订阅浏览器连接变更并推送到 renderer。 */
export function bindBrowserConnectionEvents(context: AppContext): void {
  context.browser.onChanged((state) => {
    send(BROWSER_CONNECTION_CHANNELS.changed, state)
  })
}
