import { CHECKOUT } from '@shared/ipc'
import { handle } from './registry'
import { AppError } from '../util/errors'
import { openExternal } from '../util/shell'
import type { AppContext } from './context'

/** 结账入口（自绘落地页）。 */
export const CHECKOUT_URL = 'https://chatmemo-clone.local/checkout'

/** 结账通道（1 个）。 */
export function registerCheckoutHandlers(context: AppContext): void {
  handle(CHECKOUT.open, async (_ctx, payload) => {
    const record = (payload ?? {}) as Record<string, unknown>
    const plan = String(record.plan ?? 'pro')
    if (!['pro', 'team', 'enterprise'].includes(plan)) {
      throw new AppError('checkout_origin_invalid', `不支持的订阅方案：${plan}`)
    }
    if (!context.entitlement.state()) {
      throw new AppError('checkout_scope_invalid', '权益状态尚未就绪')
    }
    const result = await openExternal(`${CHECKOUT_URL}?plan=${encodeURIComponent(plan)}`)
    return { ...result, url: CHECKOUT_URL, plan }
  })
}
