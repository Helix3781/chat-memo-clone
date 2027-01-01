import type { AppContext } from './context'
import { registerLocaleHandlers } from './locale'
import { registerAppearanceHandlers } from './appearance'
import { registerStartupHandlers } from './startup'
import { registerEntitlementHandlers } from './entitlement'
import { registerLibraryHandlers } from './library'
import { registerLocalMcpHandlers } from './local-mcp'
import { registerConversationImportHandlers } from './conversation-import'
import { registerModelConnectionHandlers } from './model-connection'
import { registerRecallHandlers, bindRecallEvents } from './recall'
import { registerConversationListHandlers, bindConversationListEvents } from './conversation-list'
import { registerDesktopHandlers } from './desktop'
import { registerRemoteMcpHandlers } from './remote-mcp'
import { registerAccountHandlers, bindAccountEvents } from './account'
import { registerUserEnvironmentHandlers } from './user-environment'
import { registerBrowserConnectionHandlers, bindBrowserConnectionEvents } from './browser-connection'
import { registerOnboardingHandlers } from './onboarding'
import { registerInteropGuideHandlers } from './interop-guide'
import { registerUpdaterHandlers, bindUpdaterEvents } from './updater'
import { registerTelemetryHandlers } from './telemetry'
import { registerSupportHandlers } from './support'
import { registerCheckoutHandlers } from './checkout'
import { registerProHandlers } from './pro'
import { registerSourcesHandlers } from './sources'
import { registerCloudSyncHandlers } from './cloud-sync'
import { registerAutoSyncHandlers } from './auto-sync'
import { registerDailyHandlers } from './daily'
import { registerOpenVikingHandlers } from './openviking'
import { registeredChannels } from './registry'

/**
 * 统一 IPC 注册入口。
 *
 * 依次注册 26 个通道组（102 个契约条目 / 99 个唯一通道）。
 * 返回实际注册的唯一通道数，供启动日志与校验脚本使用。
 */
export function registerIpc(context: AppContext): { channels: number } {
  registerLocaleHandlers(context)
  registerAppearanceHandlers(context)
  registerStartupHandlers(context)
  registerEntitlementHandlers(context)
  registerLibraryHandlers(context)
  registerLocalMcpHandlers(context)
  registerConversationImportHandlers(context)
  registerModelConnectionHandlers(context)
  registerRecallHandlers(context)
  registerConversationListHandlers(context)
  registerDesktopHandlers(context)
  registerRemoteMcpHandlers(context)
  registerAccountHandlers(context)
  registerUserEnvironmentHandlers(context)
  registerBrowserConnectionHandlers(context)
  registerOnboardingHandlers(context)
  registerInteropGuideHandlers(context)
  registerUpdaterHandlers(context)
  registerTelemetryHandlers(context)
  registerSupportHandlers(context)
  registerCheckoutHandlers(context)
  registerProHandlers(context)
  registerSourcesHandlers(context)
  registerCloudSyncHandlers(context)
  registerAutoSyncHandlers(context)
  registerDailyHandlers(context)
  registerOpenVikingHandlers(context)

  // 变更事件转发
  bindRecallEvents(context)
  bindConversationListEvents(context)
  bindAccountEvents(context)
  bindBrowserConnectionEvents(context)
  bindUpdaterEvents(context)

  return { channels: registeredChannels.size }
}

export { registeredChannels }
export type { AppContext } from './context'
