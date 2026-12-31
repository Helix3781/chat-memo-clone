import { UPDATER_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** 自动更新通道（10 个）。 */
export function registerUpdaterHandlers(context: AppContext): void {
  handle(UPDATER_CHANNELS.snapshot, () => context.updater.snapshot())

  handle(UPDATER_CHANNELS.check, async () => {
    const state = await context.updater.check()
    send(UPDATER_CHANNELS.changed, state)
    return state
  })

  handle(UPDATER_CHANNELS.download, async () => {
    const state = await context.updater.download()
    send(UPDATER_CHANNELS.changed, state)
    return state
  })

  handle(UPDATER_CHANNELS.install, async () => context.updater.install())

  handle(UPDATER_CHANNELS.cancel, () => {
    const result = context.updater.cancel()
    send(UPDATER_CHANNELS.changed, context.updater.state())
    return result
  })

  handle(UPDATER_CHANNELS.acknowledge, async (_ctx, announcementId) => {
    const state = await context.updater.acknowledge(
      typeof announcementId === 'string' ? announcementId : undefined
    )
    send(UPDATER_CHANNELS.changed, state)
    return state
  })

  handle(UPDATER_CHANNELS.acknowledgeDialog, async () => {
    const state = await context.updater.acknowledgeDialog()
    send(UPDATER_CHANNELS.changed, state)
    return state
  })

  handle(UPDATER_CHANNELS.dismissNotice, async () => {
    const state = await context.updater.dismissNotice()
    send(UPDATER_CHANNELS.changed, state)
    return state
  })

  handle(UPDATER_CHANNELS.recover, async () => {
    const state = await context.updater.recover()
    send(UPDATER_CHANNELS.changed, state)
    return state
  })

  handle(UPDATER_CHANNELS.changed, () => context.updater.snapshot())
}

/** 订阅更新服务变更并推送到 renderer。 */
export function bindUpdaterEvents(context: AppContext): void {
  context.updater.onChanged((state) => {
    send(UPDATER_CHANNELS.changed, state)
  })
}
