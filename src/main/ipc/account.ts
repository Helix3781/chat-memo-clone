import { ACCOUNT_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** 账号通道（7 个）。 */
export function registerAccountHandlers(context: AppContext): void {
  handle(ACCOUNT_CHANNELS.state, () => context.account.state())

  handle(ACCOUNT_CHANNELS.sendCode, async (_ctx, email) => {
    const result = await context.account.sendCode(String(email ?? ''))
    send(ACCOUNT_CHANNELS.changed, context.account.state())
    return result
  })

  handle(ACCOUNT_CHANNELS.verifyCode, async (_ctx, payload) => {
    const record = (payload ?? {}) as Record<string, unknown>
    const state = await context.account.verifyCode(
      String(record.email ?? ''),
      String(record.code ?? '')
    )
    send(ACCOUNT_CHANNELS.changed, state)
    return state
  })

  handle(ACCOUNT_CHANNELS.signOut, async () => {
    const state = await context.account.signOut()
    send(ACCOUNT_CHANNELS.changed, state)
    return state
  })

  handle(ACCOUNT_CHANNELS.retry, async () => {
    const state = await context.account.retry()
    send(ACCOUNT_CHANNELS.changed, state)
    return state
  })

  handle(ACCOUNT_CHANNELS.revalidate, async () => {
    const state = await context.account.revalidate()
    send(ACCOUNT_CHANNELS.changed, state)
    return state
  })

  handle(ACCOUNT_CHANNELS.changed, () => context.account.state())
}

/** 订阅账号变更并推送到 renderer。 */
export function bindAccountEvents(context: AppContext): void {
  context.account.onChanged((state) => {
    send(ACCOUNT_CHANNELS.changed, state)
  })
}
