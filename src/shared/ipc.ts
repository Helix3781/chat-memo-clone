/**
 * IPC 通道契约层（机读来源：work/ipc-contract.json，26 组 / 102 条目 / 99 个唯一通道）。
 *
 * 本文件由 `scripts/generate-ipc.mjs` 从契约 JSON 生成，请勿手工编辑通道字面量。
 * 通道名必须与原软件一字不差；主进程注册、preload 包装、校验脚本三处共用本文件。
 */

/* ------------------------------------------------------------------ *
 * 通道常量组
 * ------------------------------------------------------------------ */

export const UI_LOCALE_CHANNELS = {
  get: 'ui-locale:get',
  set: 'ui-locale:set',
  changed: 'ui-locale:changed'
} as const

export const APPEARANCE_CHANNELS = {
  get: 'appearance:get',
  set: 'appearance:set'
} as const

export const STARTUP_CHANNELS = {
  get: 'startup:get',
  set: 'startup:set',
  dismiss: 'startup:dismiss'
} as const

export const ENTITLEMENT_CHANNELS = {
  state: 'entitlement:state',
  changed: 'entitlement:changed'
} as const

export const LIBRARY_CHANNELS = {
  state: 'library:state',
  list: 'library:list',
  read: 'library:read',
  search: 'library:search',
  resync: 'library:resync',
  grokHistoryStart: 'library:grok-history-start',
  grokHistoryCancel: 'library:grok-history-cancel',
  presented: 'library:presented',
  homeRead: 'library:home-read',
  saving: 'library:saving',
  savingBatch: 'library:saving-batch',
  refresh: 'library:refresh',
  changed: 'library:changed'
} as const

export const LOCAL_MCP_CHANNELS = {
  state: 'local-mcp:state',
  taking: 'local-mcp:taking',
  changed: 'local-mcp:changed'
} as const

export const CONVERSATION_IMPORT_CHANNELS = {
  add: 'conversation-import:add',
  choose: 'conversation-import:choose',
  list: 'conversation-import:list',
  remove: 'conversation-import:remove',
  progress: 'conversation-import:progress'
} as const

export const MODEL_CONNECTION_CHANNELS = {
  state: 'model-connection:state',
  options: 'model-connection:options',
  models: 'model-connection:models',
  credential: 'model-connection:credential',
  save: 'model-connection:save',
  cancel: 'model-connection:cancel',
  changed: 'model-connection:changed'
} as const

export const RECALL_CHANNELS = {
  list: 'recall:activities',
  read: 'recall:read-activity',
  changed: 'recall:changed'
} as const

export const CONVERSATION_LIST_CHANNELS = {
  list: 'conversation-list:activities',
  read: 'conversation-list:read-activity',
  changed: 'conversation-list:changed'
} as const

export const TRAY_CHANNELS = {
  showMain: 'desktop:show-main-window',
  requestQuit: 'desktop:request-quit',
  hide: 'desktop:hide-tray',
  resize: 'desktop:resize-tray',
  shown: 'desktop:tray-shown'
} as const

export const REMOTE_MCP_CHANNELS = {
  state: 'remote-mcp:state',
  refresh: 'remote-mcp:refresh',
  createToken: 'remote-mcp:create-token',
  revokeGrant: 'remote-mcp:revoke-grant',
  revokeToken: 'remote-mcp:revoke-token',
  changed: 'remote-mcp:changed'
} as const

export const ACCOUNT_CHANNELS = {
  state: 'account:state',
  sendCode: 'account:send-code',
  verifyCode: 'account:verify-code',
  signOut: 'account:sign-out',
  retry: 'account:retry',
  revalidate: 'account:revalidate',
  changed: 'account:changed'
} as const

export const OPENViking_CHANNELS = {
  status: 'openviking:status',
  check: 'openviking:check',
  archive: 'openviking:archive'
} as const

export const DAILY_CHANNELS = {
  memory: 'daily:memory'
} as const

export const AUTO_SYNC_CHANNELS = {
  state: 'auto-sync:state',
  sync: 'auto-sync:sync',
  changed: 'auto-sync:changed'
} as const

export const CLOUD_SYNC_CHANNELS = {
  get: 'cloud-sync:get',
  set: 'cloud-sync:set'
} as const

export const SOURCES_CHANNELS = {
  state: 'sources:state',
  toggle: 'sources:toggle',
  changed: 'sources:changed'
} as const

export const USER_ENVIRONMENT_CHANNELS = {
  snapshot: 'user-environment:snapshot',
  changed: 'user-environment:changed',
  localAgents: 'user-environment:local-agents'
} as const

export const BROWSER_CONNECTION_CHANNELS = {
  state: 'browser-connection:state',
  pair: 'browser-connection:pair',
  cancel: 'browser-connection:cancel',
  retry: 'browser-connection:retry',
  unlink: 'browser-connection:unlink',
  openPlugin: 'browser-connection:open-plugin',
  reconnect: 'browser-connection:reconnect',
  changed: 'browser-connection:changed',
  openConnection: 'browser-connection:open-connection'
} as const

export const ONBOARDING_CHANNELS = {
  state: 'onboarding:state',
  action: 'onboarding:action',
  changed: 'onboarding:changed'
} as const

export const INTEROP_GUIDE_CHANNELS = {
  state: 'interop-guide:state',
  dismiss: 'interop-guide:dismiss'
} as const

export const UPDATER_CHANNELS = {
  snapshot: 'updater:snapshot',
  changed: 'updater:changed',
  check: 'updater:check',
  download: 'updater:download',
  cancel: 'updater:cancel',
  install: 'updater:install',
  acknowledge: 'updater:acknowledge',
  dismissNotice: 'updater:dismiss-notice',
  recover: 'updater:recover',
  acknowledgeDialog: 'updater:acknowledge-dialog'
} as const

export const DESKTOP = {
  appInfo: 'desktop:app-info',
  ackBrowserConnectionRequest: 'desktop:ack-browser-connection-request',
  revealReferencedFile: 'desktop:reveal-referenced-file',
  conversationAttachment: 'desktop:conversation-attachment',
  openLibraryDirectory: 'desktop:open-library-directory',
  openDiagnosticsDirectory: 'desktop:open-diagnostics-directory'
} as const

export const SUPPORT = {
  contact: 'support:contact'
} as const

export const TELEMETRY = {
  track: 'telemetry:track'
} as const

export const CHECKOUT = {
  open: 'checkout:open'
} as const

export const ENTITLEMENT = {
  redeemCode: 'entitlement:redeem-code'
} as const

export const PRO = {
  presentation: 'pro:presentation',
  plans: 'pro:plans',
  checkoutLaunch: 'pro:checkout-launch',
  checkoutComplete: 'pro:checkout-complete',
  checkoutState: 'pro:checkout-state',
  generateCode: 'pro:generate-code'
} as const

export const INTEROP_GUIDE = {
  state: 'interop-guide:state',
  dismiss: 'interop-guide:dismiss'
} as const

export const USER_ENVIRONMENT = {
  snapshot: 'user-environment:snapshot'
} as const

/* ------------------------------------------------------------------ *
 * 通道字面量类型
 * ------------------------------------------------------------------ */

export type UiLocaleChannel = (typeof UI_LOCALE_CHANNELS)[keyof typeof UI_LOCALE_CHANNELS]
export type AppearanceChannel = (typeof APPEARANCE_CHANNELS)[keyof typeof APPEARANCE_CHANNELS]
export type StartupChannel = (typeof STARTUP_CHANNELS)[keyof typeof STARTUP_CHANNELS]
export type EntitlementChannel = (typeof ENTITLEMENT_CHANNELS)[keyof typeof ENTITLEMENT_CHANNELS]
export type LibraryChannel = (typeof LIBRARY_CHANNELS)[keyof typeof LIBRARY_CHANNELS]
export type LocalMcpChannel = (typeof LOCAL_MCP_CHANNELS)[keyof typeof LOCAL_MCP_CHANNELS]
export type ConversationImportChannel =
  (typeof CONVERSATION_IMPORT_CHANNELS)[keyof typeof CONVERSATION_IMPORT_CHANNELS]
export type ModelConnectionChannel =
  (typeof MODEL_CONNECTION_CHANNELS)[keyof typeof MODEL_CONNECTION_CHANNELS]
export type RecallChannel = (typeof RECALL_CHANNELS)[keyof typeof RECALL_CHANNELS]
export type ConversationListChannel =
  (typeof CONVERSATION_LIST_CHANNELS)[keyof typeof CONVERSATION_LIST_CHANNELS]
export type TrayChannel = (typeof TRAY_CHANNELS)[keyof typeof TRAY_CHANNELS]
export type RemoteMcpChannel = (typeof REMOTE_MCP_CHANNELS)[keyof typeof REMOTE_MCP_CHANNELS]
export type AccountChannel = (typeof ACCOUNT_CHANNELS)[keyof typeof ACCOUNT_CHANNELS]
export type SourcesChannel = (typeof SOURCES_CHANNELS)[keyof typeof SOURCES_CHANNELS]
export type CloudSyncChannel = (typeof CLOUD_SYNC_CHANNELS)[keyof typeof CLOUD_SYNC_CHANNELS]
export type AutoSyncChannel = (typeof AUTO_SYNC_CHANNELS)[keyof typeof AUTO_SYNC_CHANNELS]
export type DailyChannel = (typeof DAILY_CHANNELS)[keyof typeof DAILY_CHANNELS]
export type OpenVikingChannel = (typeof OPENViking_CHANNELS)[keyof typeof OPENViking_CHANNELS]
export type UserEnvironmentChannel =
  (typeof USER_ENVIRONMENT_CHANNELS)[keyof typeof USER_ENVIRONMENT_CHANNELS]
export type BrowserConnectionChannel =
  (typeof BROWSER_CONNECTION_CHANNELS)[keyof typeof BROWSER_CONNECTION_CHANNELS]
export type OnboardingChannel = (typeof ONBOARDING_CHANNELS)[keyof typeof ONBOARDING_CHANNELS]
export type InteropGuideChannel = (typeof INTEROP_GUIDE_CHANNELS)[keyof typeof INTEROP_GUIDE_CHANNELS]
export type UpdaterChannel = (typeof UPDATER_CHANNELS)[keyof typeof UPDATER_CHANNELS]
export type DesktopChannel = (typeof DESKTOP)[keyof typeof DESKTOP]
export type SupportChannel = (typeof SUPPORT)[keyof typeof SUPPORT]
export type TelemetryChannel = (typeof TELEMETRY)[keyof typeof TELEMETRY]
export type CheckoutChannel = (typeof CHECKOUT)[keyof typeof CHECKOUT]
export type ProChannel = (typeof PRO)[keyof typeof PRO]
/** `entitlement:redeem-code`（契约组 ENTITLEMENT）。 */
export type EntitlementRedeemChannel = (typeof ENTITLEMENT)[keyof typeof ENTITLEMENT]
/** USER_ENVIRONMENT 组的快照通道（与 USER_ENVIRONMENT_CHANNELS.snapshot 同值）。 */
export type UserEnvironmentSnapshotAlias = (typeof USER_ENVIRONMENT)[keyof typeof USER_ENVIRONMENT]
/** INTEROP_GUIDE 组（与 INTEROP_GUIDE_CHANNELS 同值）。 */
export type InteropGuideAlias = (typeof INTEROP_GUIDE)[keyof typeof INTEROP_GUIDE]

/** 全部通道的联合类型。 */
export type IpcChannel =
  | UiLocaleChannel
  | AppearanceChannel
  | StartupChannel
  | EntitlementChannel
  | LibraryChannel
  | LocalMcpChannel
  | ConversationImportChannel
  | ModelConnectionChannel
  | RecallChannel
  | ConversationListChannel
  | TrayChannel
  | RemoteMcpChannel
  | AccountChannel
  | UserEnvironmentChannel
  | BrowserConnectionChannel
  | OnboardingChannel
  | InteropGuideChannel
  | UpdaterChannel
  | DesktopChannel
  | SupportChannel
  | TelemetryChannel
  | CheckoutChannel
  | ProChannel
  | EntitlementRedeemChannel
  | SourcesChannel
  | CloudSyncChannel
  | AutoSyncChannel
  | DailyChannel
  | OpenVikingChannel

/** 契约中的全部通道常量组，键名与 work/ipc-contract.json 一致。 */
export const CHANNEL_GROUPS = {
  OPENViking_CHANNELS,
  DAILY_CHANNELS,
  AUTO_SYNC_CHANNELS,
  CLOUD_SYNC_CHANNELS,
  SOURCES_CHANNELS,
  UI_LOCALE_CHANNELS,
  APPEARANCE_CHANNELS,
  STARTUP_CHANNELS,
  ENTITLEMENT_CHANNELS,
  LIBRARY_CHANNELS,
  LOCAL_MCP_CHANNELS,
  CONVERSATION_IMPORT_CHANNELS,
  MODEL_CONNECTION_CHANNELS,
  RECALL_CHANNELS,
  CONVERSATION_LIST_CHANNELS,
  TRAY_CHANNELS,
  REMOTE_MCP_CHANNELS,
  ACCOUNT_CHANNELS,
  USER_ENVIRONMENT_CHANNELS,
  BROWSER_CONNECTION_CHANNELS,
  ONBOARDING_CHANNELS,
  INTEROP_GUIDE_CHANNELS,
  UPDATER_CHANNELS,
  DESKTOP,
  SUPPORT,
  TELEMETRY,
  CHECKOUT,
  ENTITLEMENT,
  PRO,
  INTEROP_GUIDE,
  USER_ENVIRONMENT
} as const

export type ChannelGroupName = keyof typeof CHANNEL_GROUPS

/** 展平后的全部唯一通道字符串。 */
export const ALL_CHANNELS: readonly IpcChannel[] = Object.freeze(
  Array.from(
    new Set<string>(
      Object.values(CHANNEL_GROUPS).flatMap((group) => Object.values(group as Record<string, string>))
    )
  ) as IpcChannel[]
)

/** 展平通道 → 所属常量组名（便于校验脚本定位来源）。 */
export const CHANNEL_OWNER: Readonly<Record<string, ChannelGroupName>> = Object.freeze(
  Object.fromEntries(
    Object.entries(CHANNEL_GROUPS).flatMap(([groupName, group]) =>
      (Object.values(group as Record<string, string>) as string[]).map(
        (channel) => [channel, groupName as ChannelGroupName] as [string, ChannelGroupName]
      )
    )
  )
)

/** 契约里唯一通道名的集合，供主进程注册时做「白名单校验」。 */
export const CHANNEL_SET: ReadonlySet<string> = new Set(ALL_CHANNELS)

export function isKnownChannel(channel: string): channel is IpcChannel {
  return CHANNEL_SET.has(channel)
}
