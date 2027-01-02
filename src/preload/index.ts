import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  ACCOUNT_CHANNELS,
  APPEARANCE_CHANNELS,
  BROWSER_CONNECTION_CHANNELS,
  CHECKOUT,
  CONVERSATION_IMPORT_CHANNELS,
  CONVERSATION_LIST_CHANNELS,
  DESKTOP,
  ENTITLEMENT,
  ENTITLEMENT_CHANNELS,
  INTEROP_GUIDE_CHANNELS,
  LIBRARY_CHANNELS,
  LOCAL_MCP_CHANNELS,
  MODEL_CONNECTION_CHANNELS,
  ONBOARDING_CHANNELS,
  PRO,
  RECALL_CHANNELS,
  REMOTE_MCP_CHANNELS,
  STARTUP_CHANNELS,
  SUPPORT,
  TELEMETRY,
  TRAY_CHANNELS,
  UI_LOCALE_CHANNELS,
  UPDATER_CHANNELS,
  USER_ENVIRONMENT_CHANNELS,
  SOURCES_CHANNELS,
  CLOUD_SYNC_CHANNELS,
  AUTO_SYNC_CHANNELS,
  DAILY_CHANNELS,
  OPENViking_CHANNELS
} from '@shared/ipc'

/**
 * Preload 桥。
 *
 * 对齐原软件实测：2 个 context bridge API（`window.api` invoke 类 / `window.events`
 * 订阅类），约 18 个按域分组的暴露成员。通道名全部从 `@shared/ipc` 导入。
 */

type Listener = (payload: unknown) => void

function subscribe(channel: string, listener: Listener): () => void {
  const wrapped = (_event: IpcRendererEvent, payload: unknown): void => listener(payload)
  ipcRenderer.on(channel, wrapped)
  return () => {
    ipcRenderer.removeListener(channel, wrapped)
  }
}

/** invoke 类 API（`window.api`）。 */
const api = {
  // ---- 通用设置（外观 / 自启 / 语言）----
  getUiLocale: () => ipcRenderer.invoke(UI_LOCALE_CHANNELS.get),
  setUiLocale: (locale: string) => ipcRenderer.invoke(UI_LOCALE_CHANNELS.set, locale),
  getAppearancePreference: () => ipcRenderer.invoke(APPEARANCE_CHANNELS.get),
  setAppearancePreference: (preference: string) =>
    ipcRenderer.invoke(APPEARANCE_CHANNELS.set, preference),
  getStartupState: () => ipcRenderer.invoke(STARTUP_CHANNELS.get),
  setStartupEnabled: (enabled: boolean) => ipcRenderer.invoke(STARTUP_CHANNELS.set, enabled),
  dismissStartupReminder: () => ipcRenderer.invoke(STARTUP_CHANNELS.dismiss),

  // ---- 账号 / 权益 ----
  getAccountState: () => ipcRenderer.invoke(ACCOUNT_CHANNELS.state),
  sendAccountCode: (email: string) => ipcRenderer.invoke(ACCOUNT_CHANNELS.sendCode, email),
  verifyAccountCode: (email: string, code: string) =>
    ipcRenderer.invoke(ACCOUNT_CHANNELS.verifyCode, { email, code }),
  signOutAccount: () => ipcRenderer.invoke(ACCOUNT_CHANNELS.signOut),
  retryAccount: () => ipcRenderer.invoke(ACCOUNT_CHANNELS.retry),
  revalidateAccount: () => ipcRenderer.invoke(ACCOUNT_CHANNELS.revalidate),
  getEntitlementState: () => ipcRenderer.invoke(ENTITLEMENT_CHANNELS.state),
  redeemEntitlementCode: (code: string) => ipcRenderer.invoke(ENTITLEMENT.redeemCode, code),
  openCheckout: (plan: string) => ipcRenderer.invoke(CHECKOUT.open, { plan }),
  getProPresentation: () => ipcRenderer.invoke(PRO.presentation),
  getProPlans: () => ipcRenderer.invoke(PRO.plans),
  generateProCode: () => ipcRenderer.invoke(PRO.generateCode),
  launchCheckout: (request: {
    channel: string
    plan: string
    market?: string
    currency?: string
  }) => ipcRenderer.invoke(PRO.checkoutLaunch, request),
  completeCheckout: (requestId?: string) => ipcRenderer.invoke(PRO.checkoutComplete, requestId),
  getCheckoutState: () => ipcRenderer.invoke(PRO.checkoutState),

  // ---- 资料库 ----
  getLibraryState: () => ipcRenderer.invoke(LIBRARY_CHANNELS.state),
  listConversations: (query?: unknown) => ipcRenderer.invoke(LIBRARY_CHANNELS.list, query),
  readConversation: (channelId: string, threadId: string) =>
    ipcRenderer.invoke(LIBRARY_CHANNELS.read, channelId, threadId),
  searchLibrary: (query: unknown) => ipcRenderer.invoke(LIBRARY_CHANNELS.search, query),
  resyncLibrary: () => ipcRenderer.invoke(LIBRARY_CHANNELS.resync),
  startGrokHistory: () => ipcRenderer.invoke(LIBRARY_CHANNELS.grokHistoryStart),
  cancelGrokHistory: () => ipcRenderer.invoke(LIBRARY_CHANNELS.grokHistoryCancel),
  markPresented: (channelId: string, threadId: string) =>
    ipcRenderer.invoke(LIBRARY_CHANNELS.presented, channelId, threadId),
  homeRead: (limit?: number) => ipcRenderer.invoke(LIBRARY_CHANNELS.homeRead, limit),
  refreshLibrary: () => ipcRenderer.invoke(LIBRARY_CHANNELS.refresh),

  // ---- 采集活动 ----
  listRecallActivities: (query?: unknown) => ipcRenderer.invoke(RECALL_CHANNELS.list, query),
  readRecallActivity: (activityId: string) => ipcRenderer.invoke(RECALL_CHANNELS.read, activityId),
  listConversationListActivities: (query?: unknown) =>
    ipcRenderer.invoke(CONVERSATION_LIST_CHANNELS.list, query),
  readConversationListActivity: (activityId: string) =>
    ipcRenderer.invoke(CONVERSATION_LIST_CHANNELS.read, activityId),

  // ---- 导入 ----
  addConversationImport: (input: unknown) =>
    ipcRenderer.invoke(CONVERSATION_IMPORT_CHANNELS.add, input),
  chooseConversationImport: () => ipcRenderer.invoke(CONVERSATION_IMPORT_CHANNELS.choose),
  listConversationImports: () => ipcRenderer.invoke(CONVERSATION_IMPORT_CHANNELS.list),
  removeConversationImport: (id: string) =>
    ipcRenderer.invoke(CONVERSATION_IMPORT_CHANNELS.remove, id),

  // ---- 模型接入 ----
  getModelConnectionState: () => ipcRenderer.invoke(MODEL_CONNECTION_CHANNELS.state),
  getModelProviderOptions: () => ipcRenderer.invoke(MODEL_CONNECTION_CHANNELS.options),
  getModelList: (provider?: string) => ipcRenderer.invoke(MODEL_CONNECTION_CHANNELS.models, provider),
  getModelCredential: (includeSecret?: boolean) =>
    ipcRenderer.invoke(MODEL_CONNECTION_CHANNELS.credential, includeSecret),
  saveModelConnection: (input: unknown) => ipcRenderer.invoke(MODEL_CONNECTION_CHANNELS.save, input),
  cancelModelConnection: () => ipcRenderer.invoke(MODEL_CONNECTION_CHANNELS.cancel),

  // ---- MCP ----
  getLocalMcpState: () => ipcRenderer.invoke(LOCAL_MCP_CHANNELS.state),
  takeLocalMcp: (requester?: string | { targetId: string; enabled: boolean }) =>
    ipcRenderer.invoke(LOCAL_MCP_CHANNELS.taking, requester),
  handoffToAi: (input: { channelId: string; threadId: string; targetId: string }) =>
    ipcRenderer.invoke(LOCAL_MCP_CHANNELS.handoff, input),
  getRemoteMcpState: () => ipcRenderer.invoke(REMOTE_MCP_CHANNELS.state),
  refreshRemoteMcp: () => ipcRenderer.invoke(REMOTE_MCP_CHANNELS.refresh),
  reconnectRemoteMcp: () => ipcRenderer.invoke(REMOTE_MCP_CHANNELS.reconnect),
  createRemoteMcpToken: (label: string) =>
    ipcRenderer.invoke(REMOTE_MCP_CHANNELS.createToken, { label }),
  revokeRemoteMcpGrant: (grantId: string) =>
    ipcRenderer.invoke(REMOTE_MCP_CHANNELS.revokeGrant, grantId),
  revokeRemoteMcpToken: (tokenId: string) =>
    ipcRenderer.invoke(REMOTE_MCP_CHANNELS.revokeToken, tokenId),

  // ---- 浏览器连接 ----
  getBrowserConnectionState: () => ipcRenderer.invoke(BROWSER_CONNECTION_CHANNELS.state),
  pairBrowser: () => ipcRenderer.invoke(BROWSER_CONNECTION_CHANNELS.pair),
  cancelBrowserPairing: () => ipcRenderer.invoke(BROWSER_CONNECTION_CHANNELS.cancel),
  retryBrowserPairing: () => ipcRenderer.invoke(BROWSER_CONNECTION_CHANNELS.retry),
  unlinkBrowser: () => ipcRenderer.invoke(BROWSER_CONNECTION_CHANNELS.unlink),
  openBrowserPlugin: () => ipcRenderer.invoke(BROWSER_CONNECTION_CHANNELS.openPlugin),
  reconnectBrowser: () => ipcRenderer.invoke(BROWSER_CONNECTION_CHANNELS.reconnect),
  openBrowserConnection: () => ipcRenderer.invoke(BROWSER_CONNECTION_CHANNELS.openConnection),

  // ---- 设置 / 引导 / 环境 ----
  getOnboardingState: () => ipcRenderer.invoke(ONBOARDING_CHANNELS.state),
  sendOnboardingAction: (action: string) => ipcRenderer.invoke(ONBOARDING_CHANNELS.action, action),
  getInteropGuideState: () => ipcRenderer.invoke(INTEROP_GUIDE_CHANNELS.state),
  dismissInteropGuide: () => ipcRenderer.invoke(INTEROP_GUIDE_CHANNELS.dismiss),
  getUserEnvironmentSnapshot: () => ipcRenderer.invoke(USER_ENVIRONMENT_CHANNELS.snapshot),
  getLocalAgents: () => ipcRenderer.invoke(USER_ENVIRONMENT_CHANNELS.localAgents),
  getSourcesState: () => ipcRenderer.invoke(SOURCES_CHANNELS.state),
  getDailyMemory: () => ipcRenderer.invoke(DAILY_CHANNELS.memory),
  getOpenVikingStatus: () => ipcRenderer.invoke(OPENViking_CHANNELS.status),
  checkOpenViking: () => ipcRenderer.invoke(OPENViking_CHANNELS.check),
  archiveToOpenViking: () => ipcRenderer.invoke(OPENViking_CHANNELS.archive),
  getAutoSyncState: () => ipcRenderer.invoke(AUTO_SYNC_CHANNELS.state),
  runAutoSync: () => ipcRenderer.invoke(AUTO_SYNC_CHANNELS.sync),
  getCloudSync: () => ipcRenderer.invoke(CLOUD_SYNC_CHANNELS.get),
  setCloudSync: (enabled: boolean) => ipcRenderer.invoke(CLOUD_SYNC_CHANNELS.set, enabled),
  toggleSource: (id: string, enabled: boolean) => ipcRenderer.invoke(SOURCES_CHANNELS.toggle, id, enabled),

  // ---- 更新 ----
  getUpdaterSnapshot: () => ipcRenderer.invoke(UPDATER_CHANNELS.snapshot),
  checkForUpdates: () => ipcRenderer.invoke(UPDATER_CHANNELS.check),
  downloadUpdate: () => ipcRenderer.invoke(UPDATER_CHANNELS.download),
  installUpdate: () => ipcRenderer.invoke(UPDATER_CHANNELS.install),
  cancelUpdate: () => ipcRenderer.invoke(UPDATER_CHANNELS.cancel),
  acknowledgeUpdate: (announcementId?: string) =>
    ipcRenderer.invoke(UPDATER_CHANNELS.acknowledge, announcementId),
  acknowledgeUpdateDialog: () => ipcRenderer.invoke(UPDATER_CHANNELS.acknowledgeDialog),
  dismissUpdateNotice: () => ipcRenderer.invoke(UPDATER_CHANNELS.dismissNotice),
  recoverUpdater: () => ipcRenderer.invoke(UPDATER_CHANNELS.recover),

  // ---- 桌面 / 窗口 / 托盘 ----
  getAppInfo: () => ipcRenderer.invoke(DESKTOP.appInfo),
  ackBrowserConnectionRequest: (payload: unknown) =>
    ipcRenderer.invoke(DESKTOP.ackBrowserConnectionRequest, payload),
  revealReferencedFile: (filePath: string) =>
    ipcRenderer.invoke(DESKTOP.revealReferencedFile, filePath),
  openConversationAttachment: (payload: unknown) =>
    ipcRenderer.invoke(DESKTOP.conversationAttachment, payload),
  openLibraryDirectory: () => ipcRenderer.invoke(DESKTOP.openLibraryDirectory),
  openDiagnosticsDirectory: () => ipcRenderer.invoke(DESKTOP.openDiagnosticsDirectory),
  showMainWindow: () => ipcRenderer.invoke(TRAY_CHANNELS.showMain),
  requestQuit: () => ipcRenderer.invoke(TRAY_CHANNELS.requestQuit),
  hideTray: () => ipcRenderer.invoke(TRAY_CHANNELS.hide),
  resizeTray: (height: number) => ipcRenderer.invoke(TRAY_CHANNELS.resize, height),
  isTrayShown: () => ipcRenderer.invoke(TRAY_CHANNELS.shown),

  // ---- 支持 / 遥测 ----
  contactSupport: (payload: unknown) => ipcRenderer.invoke(SUPPORT.contact, payload),
  trackTelemetry: (event: unknown) => ipcRenderer.invoke(TELEMETRY.track, event)
}

/** 订阅类 API（`window.events`）。 */
const events = {
  onUiLocaleChanged: (listener: Listener) => subscribe(UI_LOCALE_CHANNELS.changed, listener),
  onLibraryChanged: (listener: Listener) => subscribe(LIBRARY_CHANNELS.changed, listener),
  onLibrarySaving: (listener: Listener) => subscribe(LIBRARY_CHANNELS.saving, listener),
  onLibrarySavingBatch: (listener: Listener) => subscribe(LIBRARY_CHANNELS.savingBatch, listener),
  onRecallChanged: (listener: Listener) => subscribe(RECALL_CHANNELS.changed, listener),
  onConversationListChanged: (listener: Listener) =>
    subscribe(CONVERSATION_LIST_CHANNELS.changed, listener),
  onImportProgress: (listener: Listener) =>
    subscribe(CONVERSATION_IMPORT_CHANNELS.progress, listener),
  onModelConnectionChanged: (listener: Listener) =>
    subscribe(MODEL_CONNECTION_CHANNELS.changed, listener),
  onLocalMcpChanged: (listener: Listener) => subscribe(LOCAL_MCP_CHANNELS.changed, listener),
  onSourcesChanged: (listener: Listener) => subscribe(SOURCES_CHANNELS.changed, listener),
  onAutoSyncChanged: (listener: Listener) => subscribe(AUTO_SYNC_CHANNELS.changed, listener),
  onRemoteMcpChanged: (listener: Listener) => subscribe(REMOTE_MCP_CHANNELS.changed, listener),
  onBrowserConnectionChanged: (listener: Listener) =>
    subscribe(BROWSER_CONNECTION_CHANNELS.changed, listener),
  onAccountChanged: (listener: Listener) => subscribe(ACCOUNT_CHANNELS.changed, listener),
  onEntitlementChanged: (listener: Listener) => subscribe(ENTITLEMENT_CHANNELS.changed, listener),
  onUserEnvironmentChanged: (listener: Listener) =>
    subscribe(USER_ENVIRONMENT_CHANNELS.changed, listener),
  onOnboardingChanged: (listener: Listener) => subscribe(ONBOARDING_CHANNELS.changed, listener),
  onUpdaterChanged: (listener: Listener) => subscribe(UPDATER_CHANNELS.changed, listener),
  onTrayShown: (listener: Listener) => subscribe(TRAY_CHANNELS.shown, listener)
}

contextBridge.exposeInMainWorld('api', api)
contextBridge.exposeInMainWorld('events', events)

export type ChatMemoApi = typeof api
export type ChatMemoEvents = typeof events
