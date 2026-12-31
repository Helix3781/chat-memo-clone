import { ONBOARDING_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** 引导通道（3 个）。 */
export function registerOnboardingHandlers(context: AppContext): void {
  handle(ONBOARDING_CHANNELS.state, () => context.settings.onboarding())

  handle(ONBOARDING_CHANNELS.action, async (_ctx, action) => {
    const state = await context.settings.onboardingAction(String(action ?? ''))
    send(ONBOARDING_CHANNELS.changed, state)
    return state
  })

  handle(ONBOARDING_CHANNELS.changed, () => context.settings.onboarding())
}
