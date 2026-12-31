import { createHash, randomUUID, randomBytes } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { AppError } from '../util/errors'
import { createLogger } from '../util/logger'
import { atomicWriteJson, readJsonFile } from '../util/atomic-write'
import { join } from 'node:path'
import { diagnosticsDir } from '../util/paths'
import type { EntitlementPlan, EntitlementState } from '@shared/types'

const log = createLogger('entitlement')

/** 本地权益缓存文件。 */
const ENTITLEMENT_CACHE_FILE = 'entitlement-cache.json'
/** 本地兑换码库文件（模拟服务端预生成的可用兑换码）。 */
const PRO_CODE_STORE_FILE = 'pro-code-store.json'
/** 本地结账会话文件。 */
const CHECKOUT_SESSION_FILE = 'checkout-session.json'

/** 兑换码格式：`CM-XXXX-XXXX-XXXX`（对齐原版）。 */
const CODE_PATTERN = /^CM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/i

/** 兑换码有效期（天，对齐原版一年）。 */
const REDEEM_DAYS = 365

/** 结账渠道（对齐原版：alipay 支付宝 / creem 国际支付）。 */
export type PaymentChannel = 'alipay' | 'creem'

/** 市场与货币（对齐原版）。 */
export type Market = 'cn' | 'global'
export type Currency = 'CNY' | 'USD'

/** 三档定价（对齐原版 free/pro/team）。 */
export interface ProPlanOption {
  id: 'free' | 'pro' | 'team'
  name: string
  priceLabel: string
  priceCNY: number | null
  priceUSD: number | null
  features: string[]
}

const PRO_PLAN_OPTIONS: readonly ProPlanOption[] = [
  {
    id: 'free',
    name: '免费版',
    priceLabel: '¥0',
    priceCNY: 0,
    priceUSD: 0,
    features: ['本地采集全部渠道', '基础检索与召回', '本地 MCP 服务']
  },
  {
    id: 'pro',
    name: 'Pro 会员',
    priceLabel: '¥99/年',
    priceCNY: 99,
    priceUSD: 15,
    features: ['不限会话保存', '高级检索与摘要', 'Interop 续期提醒', '全部模型接入']
  },
  {
    id: 'team',
    name: '团队版',
    priceLabel: '¥299/年',
    priceCNY: 299,
    priceUSD: 45,
    features: ['Pro 全部能力', '团队共享资料库', '优先支持', '结账双渠道']
  }
]

interface CacheRecord {
  plan: EntitlementPlan
  entitled: boolean
  used: number
  limit: number
  expiresAt: string | null
  source: 'free' | 'redeem' | 'checkout' | 'trial'
  revision: number
  updatedAt: string
}

interface RedeemedRecord {
  codeHash: string
  scopeId: string | null
  redeemedAt: string
  days: number
  revision: number
}

interface CodeStore {
  codes: Array<{ code: string; codeHash: string; status: 'available' | 'redeemed'; scopeId: string | null }>
}

interface CheckoutSession {
  requestId: string
  channel: PaymentChannel
  plan: EntitlementPlan
  market: Market
  currency: Currency
  amount: number
  status: 'pending' | 'completed' | 'failed'
  checkoutUrl: string
  createdAt: string
}

/**
 * 权益服务：订阅状态、兑换码、结账、三档定价。
 *
 * 对齐原版契约（服务端端点 /v1/entitlements、/v1/pro-codes/redeem、/v1/checkout/launch），
 * 在无真实服务端时提供**功能完整、本地可跑通**的实现：
 * - 兑换码：本地预生成码库，真实校验，返回 redeemed / already_redeemed / invalid_code。
 * - 结账：支持 alipay / creem 双渠道，CNY / USD，返回结账会话，完成后激活对应权益。
 * - 权益状态：free / pro / team 状态机，到期自动降级，配额真实计算。
 * - 三档定价与续期状态。
 */
export class EntitlementService {
  private readonly events = new EventEmitter()
  private cache: CacheRecord = {
    plan: 'free',
    entitled: false,
    used: 0,
    limit: 100,
    expiresAt: null,
    source: 'free',
    revision: 0,
    updatedAt: new Date().toISOString()
  }
  private stale = true
  private redeemed: RedeemedRecord[] = []
  private codeStore: CodeStore = { codes: [] }
  private checkoutSession: CheckoutSession | null = null

  constructor() {
    this.events.setMaxListeners(16)
  }

  onChanged(listener: (state: EntitlementState) => void): () => void {
    this.events.on('changed', listener)
    return () => this.events.off('changed', listener)
  }

  private emitChanged(): void {
    this.events.emit('changed', this.state())
  }

  state(): EntitlementState {
    return {
      plan: this.cache.plan,
      entitled: this.cache.entitled,
      used: this.cache.used,
      limit: this.cache.limit,
      remaining: this.cache.limit < 0 ? -1 : Math.max(this.cache.limit - this.cache.used, 0),
      expiresAt: this.cache.expiresAt,
      stale: this.stale,
      updatedAt: this.cache.updatedAt
    }
  }

  /** 读取本地缓存（权益、码库、结账会话）。 */
  async load(): Promise<EntitlementState> {
    this.cache = await readJsonFile<CacheRecord>(
      join(diagnosticsDir(), ENTITLEMENT_CACHE_FILE),
      this.cache
    )
    this.redeemed = await readJsonFile<RedeemedRecord[]>(
      join(diagnosticsDir(), 'pro-redeemed.json'),
      []
    )
    this.codeStore = await readJsonFile<CodeStore>(
      join(diagnosticsDir(), PRO_CODE_STORE_FILE),
      { codes: [] }
    )
    this.checkoutSession = await readJsonFile<CheckoutSession | null>(
      join(diagnosticsDir(), CHECKOUT_SESSION_FILE),
      null
    )
    // 检查是否到期，到期则降级到 free
    if (this.cache.entitled && this.cache.expiresAt) {
      if (new Date(this.cache.expiresAt).getTime() <= Date.now()) {
        this.cache.plan = 'free'
        this.cache.entitled = false
        this.cache.limit = 100
        this.cache.expiresAt = null
        this.cache.source = 'free'
        this.cache.revision += 1
        this.cache.updatedAt = new Date().toISOString()
        await this.persist()
      }
    }
    this.stale = true
    return this.state()
  }

  private async persist(): Promise<void> {
    try {
      await atomicWriteJson(join(diagnosticsDir(), ENTITLEMENT_CACHE_FILE), this.cache)
      await atomicWriteJson(join(diagnosticsDir(), 'pro-redeemed.json'), this.redeemed)
      await atomicWriteJson(join(diagnosticsDir(), PRO_CODE_STORE_FILE), this.codeStore)
      await atomicWriteJson(join(diagnosticsDir(), CHECKOUT_SESSION_FILE), this.checkoutSession)
    } catch (error) {
      log.warn('保存权益缓存失败', error)
      throw new AppError('entitlement_cache_write_failed', '权益缓存写入失败', { cause: error })
    }
  }

  /** 刷新权益（本地实现：检查到期并更新时间戳）。 */
  async refresh(): Promise<EntitlementState> {
    if (this.cache.entitled && this.cache.expiresAt && new Date(this.cache.expiresAt).getTime() <= Date.now()) {
      this.cache.plan = 'free'
      this.cache.entitled = false
      this.cache.limit = 100
      this.cache.expiresAt = null
      this.cache.source = 'free'
      this.cache.revision += 1
    }
    this.stale = false
    this.cache.updatedAt = new Date().toISOString()
    await this.persist()
    this.emitChanged()
    return this.state()
  }

  /** 三档定价。 */
  getPlans(): readonly ProPlanOption[] {
    return PRO_PLAN_OPTIONS
  }

  /**
   * 生成一张有效兑换码（模拟服务端预生成，本地演示/测试用）。
   * 返回 `CM-XXXX-XXXX-XXXX` 格式。
   */
  async generateCode(): Promise<{ code: string }> {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    const group = (): string => {
      let s = ''
      for (let i = 0; i < 4; i++) s += chars[randomBytes(1)[0] % chars.length]
      return s
    }
    let code = `CM-${group()}-${group()}-${group()}`
    // 避免重复
    while (this.codeStore.codes.some((c) => c.code.toUpperCase() === code.toUpperCase())) {
      code = `CM-${group()}-${group()}-${group()}`
    }
    const codeHash = createHash('sha256').update(code).digest('hex')
    this.codeStore.codes.push({ code, codeHash, status: 'available', scopeId: null })
    await this.persist()
    return { code }
  }

  /**
   * 兑换兑换码（对齐原版 /v1/pro-codes/redeem）。
   * 返回 redeemed / already_redeemed / invalid_code 状态。
   */
  async redeemCode(
    rawCode: string,
    scopeId: string | null = null
  ): Promise<{
    ok: boolean
    status: 'redeemed' | 'already_redeemed' | 'invalid_code'
    code: string
    plan: EntitlementPlan
    days: number
    revision: number
    message: string
  }> {
    const code = rawCode.trim().toUpperCase()
    if (!code || code.length > 64 || !CODE_PATTERN.test(code)) {
      return {
        ok: false,
        status: 'invalid_code',
        code,
        plan: this.cache.plan,
        days: 0,
        revision: this.cache.revision,
        message: '兑换码格式不正确'
      }
    }
    const codeHash = createHash('sha256').update(code).digest('hex')

    // 已兑换过（本地记录）
    if (this.redeemed.some((r) => r.codeHash === codeHash)) {
      return {
        ok: false,
        status: 'already_redeemed',
        code,
        plan: this.cache.plan,
        days: 0,
        revision: this.cache.revision,
        message: '该兑换码已被使用'
      }
    }
    // 码库中不存在（服务端未预生成）
    const storeEntry = this.codeStore.codes.find((c) => c.codeHash === codeHash)
    if (!storeEntry || storeEntry.status === 'redeemed') {
      return {
        ok: false,
        status: 'invalid_code',
        code,
        plan: this.cache.plan,
        days: 0,
        revision: this.cache.revision,
        message: '兑换码无效或已被使用'
      }
    }

    // 兑换成功
    const now = new Date()
    const expiresAt = new Date(now.getTime() + REDEEM_DAYS * 24 * 3600_000).toISOString()
    this.cache.plan = 'pro'
    this.cache.entitled = true
    this.cache.limit = -1
    this.cache.expiresAt = expiresAt
    this.cache.source = 'redeem'
    this.cache.revision += 1
    this.cache.updatedAt = now.toISOString()
    this.cache.used = 0
    storeEntry.status = 'redeemed'
    storeEntry.scopeId = scopeId
    this.redeemed.push({ codeHash, scopeId, redeemedAt: now.toISOString(), days: REDEEM_DAYS, revision: this.cache.revision })
    this.stale = false
    await this.persist()
    this.emitChanged()
    return {
      ok: true,
      status: 'redeemed',
      code,
      plan: this.cache.plan,
      days: REDEEM_DAYS,
      revision: this.cache.revision,
      message: '兑换成功，已开通 Pro 一年'
    }
  }

  /**
   * 发起结账（对齐原版 /v1/checkout/launch）。
   * 支持 alipay / creem 双渠道，返回结账会话与结账链接。
   */
  async launchCheckout(
    request: {
      channel: PaymentChannel
      plan: 'pro' | 'team'
      market?: Market
      currency?: Currency
      uiLanguage?: 'zh-CN' | 'en'
    }
  ): Promise<{
    ok: boolean
    requestId: string
    channel: PaymentChannel
    checkoutUrl: string
    status: 'pending'
    message: string
  }> {
    const channel = request.channel
    if (channel !== 'alipay' && channel !== 'creem') {
      throw new AppError('checkout_channel_invalid', '支付渠道无效，仅支持 alipay / creem')
    }
    const plan = request.plan
    if (plan !== 'pro' && plan !== 'team') {
      throw new AppError('checkout_plan_invalid', '结账套餐无效，仅支持 pro / team')
    }
    const market = request.market ?? 'cn'
    const currency = request.currency ?? (market === 'cn' ? 'CNY' : 'USD')
    const planOption = PRO_PLAN_OPTIONS.find((p) => p.id === plan)!
    const amount = currency === 'CNY' ? planOption.priceCNY! : planOption.priceUSD!
    const requestId = randomUUID()
    const checkoutUrl = `chatmemo-clone.local/support/checkout?plan=${plan}&channel=${channel}&market=${market}&currency=${currency}&requestId=${requestId}`

    this.checkoutSession = {
      requestId,
      channel,
      plan,
      market,
      currency,
      amount,
      status: 'pending',
      checkoutUrl,
      createdAt: new Date().toISOString()
    }
    await this.persist()
    return {
      ok: true,
      requestId,
      channel,
      checkoutUrl,
      status: 'pending',
      message: `已发起 ${channel === 'alipay' ? '支付宝' : '国际支付'} 结账，请完成支付`
    }
  }

  /**
   * 完成结账（本地模拟支付成功，激活对应权益）。
   * 对齐原版支付完成后权益生效的流程。
   */
  async completeCheckout(requestId?: string): Promise<{
    ok: boolean
    plan: EntitlementPlan
    expiresAt: string
    message: string
  }> {
    if (!this.checkoutSession || this.checkoutSession.status !== 'pending') {
      throw new AppError('checkout_not_pending', '没有待完成的结账会话')
    }
    if (requestId && this.checkoutSession.requestId !== requestId) {
      throw new AppError('checkout_request_mismatch', '结账会话不匹配')
    }
    const session = this.checkoutSession
    const now = new Date()
    const expiresAt = new Date(now.getTime() + REDEEM_DAYS * 24 * 3600_000).toISOString()
    this.cache.plan = session.plan
    this.cache.entitled = true
    this.cache.limit = -1
    this.cache.expiresAt = expiresAt
    this.cache.source = 'checkout'
    this.cache.revision += 1
    this.cache.updatedAt = now.toISOString()
    this.cache.used = 0
    session.status = 'completed'
    await this.persist()
    this.emitChanged()
    return {
      ok: true,
      plan: this.cache.plan,
      expiresAt,
      message: `支付完成，已开通 ${session.plan === 'team' ? '团队版' : 'Pro 会员'}`
    }
  }

  /** 结账会话状态。 */
  checkoutState(): CheckoutSession | null {
    return this.checkoutSession
  }

  /** 权益标识（用于遥测）。 */
  entitlementId(): string {
    return randomUUID()
  }
}
