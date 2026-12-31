/** 引导流程（M15）：步骤式引导。 */
import { useEffect, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { call } from '../lib/bridge'
import type { OnboardingState, OnboardingStep } from '@shared/types'
import type { Messages } from '../i18n'
import { Dialog } from './Dialog'
import { Button } from './Button'
import { Icon } from './Icon'

export interface OnboardingFlowProps {
  open: boolean
  onClose: () => void
}

const STEPS: OnboardingStep[] = ['welcome', 'permissions', 'sources', 'mcp', 'interoperability', 'finish']

const STEP_KEYS: Record<OnboardingStep, Messages> = {
  welcome: 'onboarding.step.welcome',
  permissions: 'onboarding.step.permissions',
  sources: 'onboarding.step.sources',
  mcp: 'onboarding.step.mcp',
  interoperability: 'onboarding.step.interoperability',
  finish: 'onboarding.step.finish'
}

const STEP_BODY_KEYS: Record<OnboardingStep, Messages> = {
  welcome: 'onboarding.step.welcome.body',
  permissions: 'onboarding.step.permissions.body',
  sources: 'onboarding.step.sources.body',
  mcp: 'onboarding.step.mcp.body',
  interoperability: 'onboarding.step.interoperability.body',
  finish: 'onboarding.step.finish.body'
}

export function OnboardingFlow({ open, onClose }: OnboardingFlowProps) {
  const { t } = useI18n()
  const [step, setStep] = useState<OnboardingStep>('welcome')
  const [state, setState] = useState<OnboardingState | null>(null)

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    const sync = async (): Promise<void> => {
      const data = await call((api) => api.getOnboardingState())
      if (!cancelled && data) setState(data as OnboardingState)
    }
    void sync()
    return () => { cancelled = true }
  }, [open])

  const go = async (action: 'next' | 'back' | 'skip' | 'finish'): Promise<void> => {
    if (action === 'next') {
      const index = STEPS.indexOf(step)
      if (index >= 0 && index < STEPS.length - 1) setStep(STEPS[index + 1])
    } else if (action === 'back') {
      const index = STEPS.indexOf(step)
      if (index > 0) setStep(STEPS[index - 1])
    } else if (action === 'skip' || action === 'finish') {
      setStep('finish')
    }
    await call((api) => api.sendOnboardingAction(action))
  }

  const index = STEPS.indexOf(step)

  return (
    <Dialog
      open={open}
      title={t('onboarding.title')}
      onClose={() => { void go('skip'); onClose() }}
      footer={
        <>
          <Button onClick={() => void go('skip')}>{t('onboarding.dismiss')}</Button>
          {index > 0 ? <Button onClick={() => void go('back')}><Icon name="chevronLeft" size={13} />{t('common.back')}</Button> : null}
          <Button variant="primary" onClick={() => void go(step === 'finish' ? 'finish' : 'next')}>
            {step === 'finish' ? t('common.done') : t('common.next')}<Icon name="chevronRight" size={13} />
          </Button>
        </>
      }
    >
      <div className="cm-steps">
        {STEPS.map((item, i) => (
          <span key={item} className={'cm-steps__dot' + (i < index ? ' cm-steps__dot--done' : i === index ? ' cm-steps__dot--active' : '')} />
        ))}
      </div>
      <div className="cm-stack" style={{ marginTop: 14, gap: 10 }}>
        <div className="cm-section-title">{t(STEP_KEYS[step])}</div>
        <p className="cm-selectable">{t(STEP_BODY_KEYS[step])}</p>
        <div className="cm-muted" style={{ fontSize: 12 }}>
          {state?.completed ? t('common.done') : t('common.loading')}
        </div>
      </div>
    </Dialog>
  )
}

export default OnboardingFlow
