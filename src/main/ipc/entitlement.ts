import { ENTITLEMENT, ENTITLEMENT_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** 权益通道（3 个：state / changed / redeem-code）。 */
export function registerEntitlementHandlers(context: AppContext): void {
  handle(ENTITLEMENT_CHANNELS.state, async () => {
    await context.entitlement.refresh()
    return context.entitlement.state()
  })

  handle(ENTITLEMENT_CHANNELS.changed, () => context.entitlement.state())

  handle(ENTITLEMENT.redeemCode, async (_ctx, code) => {
    const result = await context.entitlement.redeemCode(String(code ?? ''))
    send(ENTITLEMENT_CHANNELS.changed, context.entitlement.state())
    return result
  })
}
