/** Pro 面板（M4）：三档定价 + 兑换码 + 双渠道结账。 */
import { useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { EntitlementState } from '@shared/types'
import { Sheet } from './Sheet'
import { Button } from './Button'
import { Badge } from './Badge'
import { Icon } from './Icon'

export interface ProSheetProps {
  open: boolean
  onClose: () => void
}

/** 结账渠道选项。 */
const CHANNEL_OPTIONS = [
  { key: 'alipay', label: 'pro.checkout.alipay' },
  { key: 'creem', label: 'pro.checkout.creem' }
] as const

export function ProSheet({ open, onClose }: ProSheetProps) {
  const { t } = useI18n()
  const toast = useToast()
  const [code, setCode] = useState('')
  const [checkoutChannel, setCheckoutChannel] = useState<'alipay' | 'creem'>('alipay')
  const [checkoutPlan, setCheckoutPlan] = useState<'pro' | 'team'>('pro')

  const ent = useInvoke((api) => api.getEntitlementState(), [])
  const pres = useInvoke((api) => api.getProPresentation(), [])
  const plans = useInvoke((api) => api.getProPlans(), [])
  const checkoutState = useInvoke((api) => api.getCheckoutState(), [])

  useSubscribe((events, handler) => events.onEntitlementChanged(handler), () => {
    ent.reload()
    pres.reload()
    plans.reload()
  }, true)

  const state = ent.data as EntitlementState | undefined
  const presentation = pres.data as { entitled?: boolean; plan?: string } | undefined
  const planData = plans.data as
    | {
        plans: Array<{ id: 'free' | 'pro' | 'team'; name: string; priceLabel: string; priceCNY: number | null; priceUSD: number | null; features: string[] }>
        currentPlan: string
        entitled: boolean
        expiresAt: string | null
      }
    | undefined

  const redeem = async (): Promise<void> => {
    if (!code.trim()) return
    const result = await call((api) => api.redeemEntitlementCode(code.trim()))
    const res = result as { ok?: boolean; message?: string } | undefined
    toast.push(
      res?.ok ? (res.message ?? t('pro.redeem.success')) : (res?.message ?? t('pro.redeem.failed')),
      res?.ok ? 'success' : 'error'
    )
    if (res?.ok) ent.reload()
  }

  const generateCode = async (): Promise<void> => {
    const result = await call((api) => api.generateProCode())
    const res = result as { code?: string } | undefined
    if (res?.code) {
      setCode(res.code)
      toast.push(t('pro.generate.success'), 'success')
    } else {
      toast.push(t('common.error'), 'error')
    }
  }

  const checkout = async (): Promise<void> => {
    const result = await call((api) => api.launchCheckout({ channel: checkoutChannel, plan: checkoutPlan }))
    const res = result as { ok?: boolean; message?: string; checkoutUrl?: string } | undefined
    if (res?.ok) {
      toast.push(res.message ?? t('pro.checkout.success'), 'success')
      checkoutState.reload()
    } else {
      toast.push(res?.message ?? t('common.error'), 'error')
    }
  }

  const completeCheckout = async (): Promise<void> => {
    const result = await call((api) => api.completeCheckout())
    const res = result as { ok?: boolean; message?: string } | undefined
    toast.push(res?.message ?? t('pro.checkout.complete'), res?.ok ? 'success' : 'error')
    if (res?.ok) {
      ent.reload()
      pres.reload()
      checkoutState.reload()
    }
  }

  return (
    <Sheet open={open} title={t('pro.title')} onClose={onClose} width={560}>
      <div className="cm-stack" style={{ gap: 16 }}>
        <div className="cm-muted" style={{ fontSize: 12 }}>{t('pro.subtitle')}</div>
        <div className="cm-row" style={{ gap: 8 }}>
          <Badge kind={state?.entitled ? 'success' : 'default'}>{state?.entitled ? t('pro.entitled') : t('pro.currentPlan', { plan: state?.plan ?? t('pro.plans.free') })}</Badge>
          {state && state.expiresAt ? (
            <span className="cm-muted" style={{ fontSize: 12 }}>{t('pro.expiresAt', { date: state.expiresAt.slice(0, 10) })}</span>
          ) : null}
        </div>

        {planData?.plans ? (
          <div className="cm-row" style={{ gap: 10, alignItems: 'stretch' }}>
            {planData.plans.map((plan) => (
              <div
                key={plan.id}
                className={'cm-plan' + (plan.id === checkoutPlan ? ' cm-plan--featured' : '')}
                style={{ flex: '1 1 0', cursor: plan.id !== 'free' ? 'pointer' : 'default' }}
                onClick={() => {
                  if (plan.id === 'pro' || plan.id === 'team') setCheckoutPlan(plan.id as 'pro' | 'team')
                }}
              >
                <div className="cm-section-title">{plan.name}</div>
                <div className="cm-plan__price">{plan.priceLabel}</div>
                <div className="cm-plan__desc">{plan.features.join('、')}</div>
                {plan.id !== 'free' ? (
                  <Button size="sm" variant={plan.id === checkoutPlan ? 'primary' : 'default'} onClick={() => setCheckoutPlan(plan.id as 'pro' | 'team')}>
                    {t('pro.select')}
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        <div className="cm-card cm-card-pad cm-stack" style={{ gap: 10 }}>
          <span className="cm-section-title">{t('pro.checkout')}</span>
          <div className="cm-row">
            <select className="cm-input" value={checkoutChannel} onChange={(event) => setCheckoutChannel(event.target.value as 'alipay' | 'creem')}>
              {CHANNEL_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>{t(opt.label as never)}</option>
              ))}
            </select>
            <Button size="sm" variant="primary" onClick={() => void checkout()}>
              <Icon name="pro" size={13} />{t('pro.checkout.launch')}
            </Button>
          </div>
          {checkoutState.data ? (
            <div className="cm-muted" style={{ fontSize: 12 }}>
              {checkoutState.data.status === 'pending' ? t('pro.checkout.pending') : null}
            </div>
          ) : null}
          {checkoutState.data?.status === 'pending' ? (
            <Button size="sm" variant="primary" onClick={() => void completeCheckout()}>
              {t('pro.checkout.complete')}
            </Button>
          ) : null}
        </div>

        <div className="cm-card cm-card-pad cm-stack" style={{ gap: 10 }}>
          <span className="cm-section-title">{t('pro.redeem')}</span>
          <div className="cm-row">
            <input className="cm-input" value={code} placeholder={t('pro.redeem.placeholder')} onChange={(event) => setCode(event.target.value)} />
            <Button size="sm" variant="primary" onClick={() => void redeem()}><Icon name="check" size={13} />{t('pro.redeem.submit')}</Button>
          </div>
          <Button size="sm" variant="ghost" onClick={() => void generateCode()}>{t('pro.generate.button')}</Button>
        </div>

        {presentation?.entitled ? (
          <div className="cm-card cm-card-pad">
            <div className="cm-section-title">{t('pro.entitled')}</div>
            <div className="cm-muted" style={{ fontSize: 12, marginTop: 6 }}>{t('pro.currentPlan', { plan: presentation.plan ?? '' })}</div>
          </div>
        ) : null}
      </div>
    </Sheet>
  )
}

export default ProSheet
