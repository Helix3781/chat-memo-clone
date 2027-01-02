/**
 * 核心数据模型类型。
 *
 * 对应《01-功能清单》M1–M18 的读模型 / 写模型，供主进程服务与 renderer 共用。
 */

/* ------------------------------------------------------------------ *
 * 基础别名
 * ------------------------------------------------------------------ */

/** ISO-8601 时间戳字符串。 */
export type IsoDateTime = string

/** 采集渠道标识（对应功能清单 M1 的 channel_id 全集）。 */
export type ChannelId =
  | 'antigravity'
  | 'chatgpt-web-import'
  | 'codex'
  | 'deepseek-web-import'
  | 'google-ai-mode'
  | 'grok-bot'
  | 'qwen-work'
  | 'workbuddy'
  | 'zcode'
  | 'cursor_user'
  | 'claude'
  | 'claude-code'
  | 'gemini'
  | 'kimi'
  | 'kimi-api'
  | 'kimi-coding'
  | 'qwen'
  | 'yuanbao'
  | 'deepseek'
  | 'deepseek-harness'
  | 'doubao'
  | 'chatgpt'
  | 'opencode'
  | 'external-ai'

export const CHANNEL_IDS: readonly ChannelId[] = [
  'antigravity',
  'chatgpt-web-import',
  'codex',
  'deepseek-web-import',
  'google-ai-mode',
  'grok-bot',
  'qwen-work',
  'workbuddy',
  'zcode',
  'cursor_user',
  'claude',
  'claude-code',
  'gemini',
  'kimi',
  'kimi-api',
  'kimi-coding',
  'qwen',
  'yuanbao',
  'deepseek',
  'deepseek-harness',
  'doubao',
  'chatgpt',
  'opencode',
  'external-ai'
]

/** 采集方式：`local` 为本地目录扫描，`browser-extension` 为浏览器扩展采集。 */
export type IngestMethod = 'local' | 'browser-extension'

/** 界面语言。 */
export type UiLocale = 'zh-CN' | 'en'

export const UI_LOCALES: readonly UiLocale[] = ['zh-CN', 'en']

/* ------------------------------------------------------------------ *
 * M1 / M2 · 采集与资料库
 * ------------------------------------------------------------------ */

/** 一轮对话的最小单元（用户或助手的一次发言）。 */
export interface Turn {
  /** 轮次序号，从 1 开始。 */
  index: number
  /** 发言角色。 */
  role: 'user' | 'assistant' | 'system' | 'tool'
  /** 发言正文（Markdown 原文）。 */
  text: string
  /** 发言时间戳（毫秒）。 */
  time: number
  /** 附属的图片文件名。 */
  imageNames?: string[]
}

/** 会话主记录（对应 `conversations` 表）。 */
export interface Conversation {
  channelId: ChannelId
  threadId: string
  title: string
  lastActiveAt: IsoDateTime
  messageCount: number
  byteSize: number
  /** 归一化后的全文（已折叠为可搜索文本）。 */
  text: string
  /** 标题的检索用规范化文本。 */
  titleSearch: string
  /** 正文的检索用规范化文本。 */
  textSearch: string
  /** 输入结构版本号。 */
  inputVersion: string | null
  /** 图片文件名列表（JSON 数组字符串）。 */
  imageNames: string[] | null
}

/** 会话详情读模型。 */
export interface ConversationDetail extends Conversation {
  turns: Turn[]
}

/** 资料库列表项。 */
export interface ConversationListItem {
  channelId: ChannelId
  threadId: string
  title: string
  lastActiveAt: IsoDateTime
  messageCount: number
  byteSize: number
  preview: string
  imageNames: string[]
}

/** 资料库列表分页参数。 */
export interface ConversationListQuery {
  channelId?: ChannelId
  limit?: number
  offset?: number
  query?: string
}

/** 资料库搜索参数。 */
export interface LibrarySearchQuery {
  query: string
  limit?: number
  offset?: number
  channelId?: ChannelId
}

/** 资料库搜索结果。 */
export interface LibrarySearchResult {
  items: ConversationListItem[]
  total: number
  tookMs: number
  /** 查询被规范化后的形式（trigram 索引要求 ≥3 字符）。 */
  normalizedQuery: string
}

/** 单条会话保存进度事件负载。 */
export interface LibrarySavingProgress {
  channelId: ChannelId
  threadId: string
  phase: 'queued' | 'reading' | 'parsing' | 'indexing' | 'done' | 'failed'
  completed: number
  total: number
  message?: string
}

/** 批量保存进度事件负载。 */
export interface LibrarySavingBatchProgress {
  batchId: string
  phase: 'queued' | 'running' | 'done' | 'failed'
  completed: number
  total: number
  current?: { channelId: ChannelId; threadId: string }
  message?: string
}

/** 采集事件（对应 `ingestion_events` 表）。 */
export interface IngestionEvent {
  channelId: ChannelId
  threadId: string
  batchId: string
  acceptedAt: IsoDateTime
  /** 消息组（JSON 数组）。 */
  messageGroups: unknown[]
  captureDeviceId: string | null
  captureDeviceName: string | null
  ingestMethod: IngestMethod | null
}

/** Recall 活动（一条被检索 / 投递的记忆活动）。 */
export interface RecallActivity {
  activityId: string
  channelId: ChannelId
  threadId: string
  title: string
  excerpt: string
  createdAt: IsoDateTime
  score: number
  callerId: string
  callerName: string
}

/** Recall 活动详情。 */
export interface RecallActivityDetail extends RecallActivity {
  turns: Turn[]
  payloadHash: string
  expanded: string[]
  evidence: string[]
}

/** Recall 投递记录（对应 `recall_deliveries` 表）。 */
export interface RecallDelivery {
  preparedId: string
  processId: string
  requestId: string
  status: 'prepared' | 'committed' | 'abandoned'
  finalizedAt: IsoDateTime | null
  query: string
  expanded: unknown[]
  evidence: unknown[]
  payloadHash: string
}

/** Recall 调用方（对应 `recall_callers` 表）。 */
export interface RecallCaller {
  callerId: string
  name: string
  iconUrl: string | null
}

/** Recall 上下文（对应 `recall_contexts` 表）。 */
export interface RecallContext {
  processId: string
  callerId: string
}

/** 会话列表事件（对应 `conversation_list_events` 表）。 */
export interface ConversationListEvent {
  id: string
  requestId: string
  callerId: string
  finalizedAt: IsoDateTime
  dates: unknown[]
  sources: unknown[] | null
  timeZone: string
}

/* ------------------------------------------------------------------ *
 * M2 · 资料库状态
 * ------------------------------------------------------------------ */

export interface LibraryState {
  ready: boolean
  /** 数据库绝对路径。 */
  databasePath: string
  /** 数据目录绝对路径。 */
  dataDirectory: string
  conversationCount: number
  turnCount: number
  lastSyncAt: IsoDateTime | null
  /** 正在进行的采集任务。 */
  activeJobs: number
  savingEnabled: boolean
  /** 索引字节数。 */
  indexBytes: number
  error: string | null
}

/** 首页读模型。 */
export interface LibraryHomeRead {
  recent: ConversationListItem[]
  totalConversations: number
  totalMessages: number
  channels: Array<{ channelId: ChannelId; count: number }>
  lastSyncAt: IsoDateTime | null
  /** 今日（本地时区 0 点起）新增会话数。 */
  todayConversations: number
  /** 今日消息数（各会话 message_count 按 last_active_at 落在今日求和）。 */
  todayMessages: number
  /** 昨日消息数（用于较昨日 ± 对比）。 */
  yesterdayMessages: number
}

/* ------------------------------------------------------------------ *
 * M3 · 存储
 * ------------------------------------------------------------------ */

export interface DatabaseSnapshot {
  path: string
  sizeBytes: number
  journalMode: string
  schemaVersion: number
}

/* ------------------------------------------------------------------ *
 * M4 · 账号与订阅
 * ------------------------------------------------------------------ */

export type AccountStatus =
  | 'signed-out'
  | 'awaiting-code'
  | 'verifying'
  | 'signed-in'
  | 'revalidating'
  | 'error'

export interface AccountState {
  status: AccountStatus
  email: string | null
  displayName: string | null
  /** 会话令牌是否可用（不返回令牌本身）。 */
  hasSession: boolean
  expiresAt: IsoDateTime | null
  /** 当前作用域是否已打开。 */
  scopeOpen: boolean
  lastError: { code: string; message: string } | null
  updatedAt: IsoDateTime
}

export interface AccountCodeRequest {
  email: string
}

export interface AccountCodeVerification {
  email: string
  code: string
}

export type EntitlementPlan = 'free' | 'pro' | 'team' | 'enterprise'

export interface EntitlementState {
  plan: EntitlementPlan
  entitled: boolean
  /** 已用配额。 */
  used: number
  /** 总配额，-1 表示不限。 */
  limit: number
  /** 剩余配额。 */
  remaining: number
  /** 订阅到期时间。 */
  expiresAt: IsoDateTime | null
  /** 本地缓存是否过期。 */
  stale: boolean
  updatedAt: IsoDateTime
}

export interface EntitlementRedeemResult {
  ok: boolean
  code: string
  plan: EntitlementPlan
  message: string
}

/* ------------------------------------------------------------------ *
 * M5 · 模型接入
 * ------------------------------------------------------------------ */

export type ModelProviderId =
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'moonshot'
  | 'dashscope'
  | 'volcengine'
  | 'zhipu'
  | 'cursor'
  | 'opencode-zen'
  | 'tokendance'

export interface ModelProviderOption {
  id: ModelProviderId
  label: string
  /** 官方文档 / 兼容端点说明。 */
  endpointHint: string
  /** 是否需要凭据。 */
  requiresCredential: boolean
  /** 支持的协议形态。 */
  protocols: Array<'chat-completions' | 'responses' | 'messages' | 'compatible-mode'>
}

export interface ModelConnectionState {
  provider: ModelProviderId | null
  connected: boolean
  models: string[]
  /** 凭据是否存在（不返回明文）。 */
  hasCredential: boolean
  credentialHint: string | null
  baseUrl: string | null
  lastError: { code: string; message: string } | null
  updatedAt: IsoDateTime
}

export interface ModelCredential {
  provider: ModelProviderId
  apiKey: string
  baseUrl?: string
}

/* ------------------------------------------------------------------ *
 * M6 · 本地 MCP
 * ------------------------------------------------------------------ */

export interface LocalMcpState {
  running: boolean
  /** 是否被其它客户端占用。 */
  taken: boolean
  takenBy: string | null
  port: number
  configPath: string
  toolCount: number
  serverName: string
  version: string
  updatedAt: IsoDateTime
  /** 已在「跨 AI 互通」里开启接入的本机 AI 目标 id（如 codex / workbuddy）。 */
  targets?: string[]
  /** 各本机 AI 的一键接入状态：MCP 配置是否已写入配置文件、配套 Skill 是否已安装、提示/问题。 */
  targetDetails?: Record<
    string,
    { mcpReady: boolean | null; skillReady: boolean | null; note?: string; issue?: string }
  >
}

/** 本地 MCP 客户端配置文件（`mcp.json`）。 */
export interface McpClientConfig {
  mcpServers: Record<string, { command: string; args: string[]; env?: Record<string, string> }>
}

/* ------------------------------------------------------------------ *
 * M7 · 远程 MCP
 * ------------------------------------------------------------------ */

export interface RemoteMcpGrant {
  grantId: string
  clientName: string
  scope: string[]
  createdAt: IsoDateTime
  expiresAt: IsoDateTime | null
  revokedAt: IsoDateTime | null
}

export interface RemoteMcpToken {
  tokenId: string
  label: string
  createdAt: IsoDateTime
  expiresAt: IsoDateTime | null
  revokedAt: IsoDateTime | null
  /** 仅在创建时返回一次。 */
  token?: string
}

export interface RemoteMcpState {
  enabled: boolean
  grants: RemoteMcpGrant[]
  tokens: RemoteMcpToken[]
  /** 远程源列表。 */
  sources: Array<{ id: string; label: string; connected: boolean }>
  lastError: { code: string; message: string } | null
  updatedAt: IsoDateTime
}

/* ------------------------------------------------------------------ *
 * M8 · 浏览器连接
 * ------------------------------------------------------------------ */

export type BrowserConnectionStatus =
  | 'disconnected'
  | 'pairing'
  | 'paired'
  | 'expired'
  | 'error'

export interface BrowserConnectionState {
  status: BrowserConnectionStatus
  /** 本地协议服务端口。 */
  port: number
  protocolVersion: number
  /** 配对码（仅 pairing 期间有效）。 */
  pairingCode: string | null
  /** 配对过期时间戳（毫秒）。 */
  pairingExpiresAt: number | null
  /** 已绑定的设备。 */
  deviceId: string | null
  deviceName: string | null
  pluginVersion: string | null
  lastError: { code: string; message: string } | null
  updatedAt: IsoDateTime
}

/* ------------------------------------------------------------------ *
 * M9 / M10 · 导入
 * ------------------------------------------------------------------ */

export type ImportStatus = 'pending' | 'running' | 'done' | 'failed' | 'removed'

export interface ConversationImportEntry {
  id: string
  displayName: string
  sourcePath: string
  channelId: ChannelId
  status: ImportStatus
  conversationCount: number
  importedAt: IsoDateTime | null
  error: string | null
}

export interface ConversationImportProgress {
  requestId: string
  entryId: string | null
  phase: 'queued' | 'reading' | 'parsing' | 'indexing' | 'done' | 'failed'
  completed: number
  total: number
  message?: string
}

/* ------------------------------------------------------------------ *
 * M13 / M14 / M15 · 外观、启动、引导
 * ------------------------------------------------------------------ */

export type AppearancePreference = 'system' | 'light' | 'dark'

export interface AppearanceState {
  preference: AppearancePreference
  resolved: 'light' | 'dark'
  updatedAt: IsoDateTime
}

export interface StartupState {
  enabled: boolean
  /** 平台是否支持开机自启。 */
  supported: boolean
  /** 启动提示是否已被忽略。 */
  dismissed: boolean
  updatedAt: IsoDateTime
}

export type OnboardingStep =
  | 'welcome'
  | 'permissions'
  | 'sources'
  | 'mcp'
  | 'interoperability'
  | 'finish'

export interface OnboardingState {
  step: OnboardingStep
  completed: boolean
  dismissed: boolean
  /** 已完成的步骤集合。 */
  finished: OnboardingStep[]
  firstOpenAt: IsoDateTime | null
  updatedAt: IsoDateTime
}

export type OnboardingAction =
  | 'next'
  | 'back'
  | 'skip'
  | 'finish'
  | 'restart'
  | 'reset'

export interface InteropGuideState {
  visible: boolean
  dismissed: boolean
  /** 图文步骤。 */
  steps: Array<{ id: string; title: string; body: string }>
  updatedAt: IsoDateTime
}

/* ------------------------------------------------------------------ *
 * M14 · 用户环境
 * ------------------------------------------------------------------ */

/** 运行平台（与 `process.platform` 取值域一致，纯字符串联合以便 renderer 无需 Node 类型）。 */
export type PlatformId =
  | 'aix'
  | 'android'
  | 'darwin'
  | 'freebsd'
  | 'haiku'
  | 'linux'
  | 'openbsd'
  | 'sunos'
  | 'win32'
  | 'cygwin'
  | 'netbsd'

/** 采集渠道设置项（采集设置页的一行）。 */
export interface SourceSettingState {
  id: ChannelId
  label: string
  method: IngestMethod
  /** 是否启用采集（关闭后 resync 跳过该渠道）。 */
  enabled: boolean
  /** 本机是否检测到该渠道的数据目录。 */
  detected: boolean
  /** 是否离线：已开启采集但本机读不到数据目录（顶部状态条提示用）。 */
  offline: boolean
  /** 今日该渠道新增消息数（按 last_active_at 今日聚合）。 */
  todayMessages: number
  /** 今日该渠道活跃会话数。 */
  todayConversations: number
  /** 最近一次扫描中发现但无法读取的会话数（真实统计）。 */
  unreadableConversations: number
}

/** 今日记忆里单个会话的摘要。 */
export interface DailyMemoryConversation {
  threadId: string
  title: string
  turns: number
  lastActiveAt: string
  excerpt: string
}

/** 今日记忆里单个渠道的会话分组。 */
export interface DailyMemoryChannel {
  channelId: ChannelId
  conversations: DailyMemoryConversation[]
}

/** 今日记忆（聚合当天所有渠道的对话，生成可被 AI 读取的文本）。 */
export interface DailyMemory {
  date: string
  generatedAt: string
  totalConversations: number
  totalMessages: number
  channels: DailyMemoryChannel[]
  /** 生成的 Markdown 文本（可复制给任意 AI 作为上下文）。 */
  markdown: string
}

/** OpenViking 归档候选（去重检查后的单条结果）。 */
export interface OpenVikingCandidate {
  /** 唯一键。 */
  key: string
  /** 归档 URI。 */
  uri: string
  /** 会话标题。 */
  title: string
  /** 渠道。 */
  channelId: string
  /** 正文（已剥系统注入）。 */
  content: string
  /** 是否已在 openviking 里存在。 */
  duplicate: boolean
  /** 命中的已有条目。 */
  matched?: { uri: string; score: number }
}

/** OpenViking 归档结果统计。 */
export interface OpenVikingArchiveResult {
  endpoint: string
  connected: boolean
  /** 重复而舍弃的条数。 */
  duplicated: number
  /** 新增条数。 */
  added: number
  /** 实际写入条数。 */
  written: number
  /** 失败条数。 */
  failed: number
  error: string | null
}

/** 后台自动采集状态（对齐原版「后台每 5/15/30 分钟自适应更新」）。 */
export interface AutoSyncState {
  /** 是否已启用后台自动采集。 */
  enabled: boolean
  /** 是否正在执行一次采集。 */
  updating: boolean
  /** 上次完成时间（ISO）。 */
  checkedAt: string | null
  /** 下次计划时间（ISO）。 */
  nextAt: string | null
  /** 当前档位（分钟）：5 / 15 / 30。 */
  intervalMinutes: number
  /** 上次扫描到的会话数。 */
  lastScanned: number
  /** 上次新写入的会话数。 */
  lastSaved: number
  /** 距离上次完成的毫秒数。 */
  ageMs: number | null
}

/** 本机已检测到的 AI 智能体（"跨 AI 沟通 / 接着聊"的可选目标）。 */
export interface LocalAgent {
  id: ChannelId
  label: string
  /** 本机是否检测到（数据目录存在）。 */
  detected: boolean
  /** 网页投递入口；本机 CLI 型为 null。 */
  webUrl: string | null
  /** 是否本机 CLI 智能体（上下文复制粘贴给 CLI）。 */
  isCli: boolean
  /** 是否存在可跳转的 CLI 入口或网页入口。 */
  launchable?: boolean
}

export interface UserEnvironmentSnapshot {
  platform: PlatformId
  arch: string
  appVersion: string
  electronVersion: string
  nodeVersion: string
  osVersion: string
  /** 已安装的采集来源。 */
  installedSources: ChannelId[]
  /** 数据目录。 */
  dataDirectory: string
  /** 是否有可用的浏览器扩展。 */
  browserExtensionAvailable: boolean
  capturedAt: IsoDateTime
}

/* ------------------------------------------------------------------ *
 * M16 · 自动更新
 * ------------------------------------------------------------------ */

export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'
  | 'unsupported'

export interface UpdaterState {
  status: UpdaterStatus
  currentVersion: string
  availableVersion: string | null
  releaseNotes: string | null
  releaseDate: IsoDateTime | null
  /** 下载进度 0–1。 */
  progress: number
  /** 是否需要重启。 */
  restartRequired: boolean
  /** 公告是否已确认。 */
  acknowledged: boolean
  noticeDismissed: boolean
  /** 确认弹窗是否需要展示。 */
  acknowledgeDialogRequired: boolean
  lastError: { code: string; message: string } | null
  updatedAt: IsoDateTime
}

/* ------------------------------------------------------------------ *
 * M17 · 支持 / 遥测
 * ------------------------------------------------------------------ */

export interface TelemetryEvent {
  name: string
  properties?: Record<string, string | number | boolean | null>
  timestamp?: number
}

/* ------------------------------------------------------------------ *
 * M18 · 共享
 * ------------------------------------------------------------------ */

export interface DesktopAppInfo {
  name: string
  version: string
  electronVersion: string
  chromeVersion: string
  nodeVersion: string
  platform: string
  arch: string
  locale: UiLocale
  dataDirectory: string
  databasePath: string
  /** 打包模式。 */
  packaged: boolean
}
