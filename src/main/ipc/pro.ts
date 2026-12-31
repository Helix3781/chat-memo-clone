import { PRO } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'
import type { EntitlementPlan } from '@shared/types'

/** Pro 功能介绍数据（对齐原版 pro_presentation，共享功能置顶）。 */
const PRO_PRESENTATION = {
  version: 1,
  features: [
    {
      id: 'recall',
      title: 'Recall 记忆召回',
      body: '让任意 AI 客户端通过 MCP 检索你的历史对话。',
      shared: true
    },
    {
      id: 'browser-capture',
      title: '浏览器采集',
      body: '通过浏览器扩展自动采集网页版对话。',
      shared: true
    },
    {
      id: 'unlimited-library',
      title: '不限量资料库',
      body: '免费版保存 100 段对话，Pro 不设上限。',
      shared: false
    },
    {
      id: 'remote-mcp',
      title: '远程 MCP',
      body: '在 Manus / ChatGPT / Claude 等远程 AI 中调用你的记忆。',
      shared: false
    },
    {
      id: 'daily-memory',
      title: '每日记忆',
      body: '每天生成一份记忆摘要与回顾。',
      shared: false
    }
  ],
  /** 共享功能必须排在最前（对齐原软件 pro_presentation_shared_features_must_lead）。 */
  sharedFirst: true
}

/** Pro 展示与权益通道。 */
export function registerProHandlers(context: AppContext): void {
  handle(PRO.presentation, () => {
    const entitlement = context.entitlement.state()
    return {
      ...PRO_PRESENTATION,
      entitled: entitlement.entitled,
      plan: entitlement.plan,
      deliveredAt: new Date().toISOString()
    }
  })

  // 三档定价
  handle(PRO.plans, () => {
    const plans = context.entitlement.getPlans()
    const current = context.entitlement.state()
    return {
      plans,
      currentPlan: current.plan,
      entitled: current.entitled,
      expiresAt: current.expiresAt
    }
  })

  // 生成兑换码（模拟服务端预生成，本地演示/测试用）
  handle(PRO.generateCode, async () => {
    return context.entitlement.generateCode()
  })

  // 发起结账（alipay / creem 双渠道）
  handle(PRO.checkoutLaunch, async (_ctx, request) => {
    const req = (request ?? {}) as { channel?: string; plan?: string; market?: string; currency?: string }
    const result = await context.entitlement.launchCheckout({
      channel: req.channel as 'alipay' | 'creem',
      plan: req.plan as 'pro' | 'team',
      market: req.market as 'cn' | 'global',
      currency: req.currency as 'CNY' | 'USD'
    })
    send(PRO.checkoutState, context.entitlement.checkoutState())
    return result
  })

  // 完成结账（支付完成，激活权益）
  handle(PRO.checkoutComplete, async (_ctx, requestId?) => {
    const id = typeof requestId === 'string' ? requestId : undefined
    const result = await context.entitlement.completeCheckout(id)
    send(PRO.checkoutState, null)
    send(PRO.presentation, { ...PRO_PRESENTATION, entitled: true, plan: result.plan })
    return result
  })

  // 结账会话状态
  handle(PRO.checkoutState, () => context.entitlement.checkoutState())
}

export type { EntitlementPlan }


