import { EventEmitter } from 'node:events'
import { AppError } from '../util/errors'
import { createLogger } from '../util/logger'
import { modelCredentialPath } from '../util/paths'
import { atomicWriteJson, readJsonFile } from '../util/atomic-write'
import type {
  ModelConnectionState,
  ModelCredential,
  ModelProviderId,
  ModelProviderOption
} from '@shared/types'

const log = createLogger('model-connection')

/** 拉取模型列表的超时（毫秒）。 */
const MODEL_REQUEST_TIMEOUT_MS = 15_000

/** 支持的模型端点（对应《01-功能清单》M5）。 */
export const MODEL_PROVIDER_OPTIONS: readonly ModelProviderOption[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    endpointHint: '/v1 · chat-completions · responses',
    requiresCredential: true,
    protocols: ['chat-completions', 'responses']
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    endpointHint: '/v1/messages',
    requiresCredential: true,
    protocols: ['messages']
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    endpointHint: '/v1/chat/completions',
    requiresCredential: true,
    protocols: ['chat-completions']
  },
  {
    id: 'moonshot',
    label: 'Kimi / Moonshot',
    endpointHint: '/v1/chat/completions',
    requiresCredential: true,
    protocols: ['chat-completions']
  },
  {
    id: 'dashscope',
    label: '阿里百炼 DashScope',
    endpointHint: '/compatible-mode · /anthropic',
    requiresCredential: true,
    protocols: ['chat-completions', 'messages']
  },
  {
    id: 'volcengine',
    label: '火山方舟 Ark',
    endpointHint: '/api/v3/chat/completions',
    requiresCredential: true,
    protocols: ['chat-completions']
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    endpointHint: '/v4/chat/completions',
    requiresCredential: true,
    protocols: ['chat-completions']
  },
  {
    id: 'cursor',
    label: 'Cursor',
    endpointHint: 'https://api2.cursor.sh',
    requiresCredential: true,
    protocols: ['chat-completions']
  },
  {
    id: 'opencode-zen',
    label: 'OpenCode Zen',
    endpointHint: '/v1/chat/completions',
    requiresCredential: true,
    protocols: ['chat-completions']
  },
  {
    id: 'tokendance',
    label: 'Tokendance 网关',
    endpointHint: '/v1/chat/completions',
    requiresCredential: true,
    protocols: ['chat-completions']
  }
]

/** 各提供商的 `/models` 端点与鉴权方式。 */
interface ModelEndpoint {
  /** 默认模型列表 URL。 */
  url: string
  /** 鉴权头形态。 */
  auth: 'bearer' | 'x-api-key'
  /** 额外请求头。 */
  headers?: Record<string, string>
}

const MODEL_ENDPOINTS: Record<ModelProviderId, ModelEndpoint> = {
  openai: { url: 'https://api.openai.com/v1/models', auth: 'bearer' },
  anthropic: {
    url: 'https://api.anthropic.com/v1/models',
    auth: 'x-api-key',
    headers: { 'anthropic-version': '2023-06-01' }
  },
  deepseek: { url: 'https://api.deepseek.com/v1/models', auth: 'bearer' },
  moonshot: { url: 'https://api.moonshot.cn/v1/models', auth: 'bearer' },
  dashscope: { url: 'https://dashscope.aliyuncs.com/compatible-mode/v1/models', auth: 'bearer' },
  volcengine: { url: 'https://ark.cn-beijing.volces.com/api/v3/models', auth: 'bearer' },
  zhipu: { url: 'https://open.bigmodel.cn/api/paas/v4/models', auth: 'bearer' },
  cursor: { url: 'https://api2.cursor.sh/v1/models', auth: 'bearer' },
  'opencode-zen': { url: 'https://opencode.ai/zen/v1/models', auth: 'bearer' },
  tokendance: { url: 'https://api.tokendance.com/v1/models', auth: 'bearer' }
}

/** 带版本段的路径（`/v1`、`/api/v3`、`/compatible-mode/v1` 等）。 */
const VERSION_PATH = /\/(?:v\d+[a-z0-9]*|api\/v\d+[a-z0-9]*)$/i

/** 端点后缀（用户可能直接粘贴 chat-completions 地址）。 */
const ENDPOINT_SUFFIX = /\/(?:chat\/completions|completions|responses|messages)$/i

/** 解析某提供商的 `/models` URL（支持 baseUrl 覆盖）。 */
function resolveModelsUrl(provider: ModelProviderId, baseUrl?: string | null): string {
  const override = baseUrl?.trim()
  if (!override) return MODEL_ENDPOINTS[provider].url
  let parsed: URL
  try {
    parsed = new URL(override)
  } catch {
    throw new AppError('model_operation_id_invalid', `Base URL 无效：${override}`, {
      details: { provider, baseUrl: override }
    })
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('model_operation_id_invalid', `Base URL 必须以 http(s):// 开头：${override}`, {
      details: { provider, baseUrl: override }
    })
  }
  const trimmed = override.replace(/\/+$/, '').replace(ENDPOINT_SUFFIX, '')
  if (/\/models$/i.test(trimmed)) return trimmed
  return VERSION_PATH.test(trimmed) ? `${trimmed}/models` : `${trimmed}/v1/models`
}

/** 从远端响应里抽取模型 ID（兼容 `data` / `models` / 纯数组三种形态）。 */
function extractModelIds(payload: unknown): string[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? ((payload as { data?: unknown }).data ?? (payload as { models?: unknown }).models ?? null)
      : null
  if (!Array.isArray(list)) return []
  const ids: string[] = []
  const seen = new Set<string>()
  for (const entry of list) {
    let candidate: unknown = null
    if (typeof entry === 'string') {
      candidate = entry
    } else if (entry && typeof entry === 'object') {
      const record = entry as Record<string, unknown>
      candidate = record.id ?? record.model ?? record.name ?? record.slug ?? null
    }
    if (typeof candidate !== 'string') continue
    const id = candidate.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

/** 读取响应体（截断到 200 字符），用于错误消息。 */
async function readBodySnippet(response: Response): Promise<string> {
  try {
    const text = (await response.text()).replace(/\s+/g, ' ').trim()
    if (!text) return ''
    return text.length > 200 ? `${text.slice(0, 200)}…` : text
  } catch {
    return ''
  }
}

/** 真实请求提供商的 `/models` 端点。失败一律抛 AppError，不静默回退。 */
async function requestModelIds(
  provider: ModelProviderId,
  apiKey: string,
  baseUrl?: string | null
): Promise<string[]> {
  const option = MODEL_PROVIDER_OPTIONS.find((item) => item.id === provider)
  const endpoint = MODEL_ENDPOINTS[provider]
  if (!option || !endpoint) {
    throw new AppError('model_operation_id_invalid', `不支持的模型提供商：${provider}`, {
      details: { provider }
    })
  }
  const url = resolveModelsUrl(provider, baseUrl)
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(endpoint.headers ?? {}),
    ...(endpoint.auth === 'bearer' ? { Authorization: `Bearer ${apiKey}` } : { 'x-api-key': apiKey })
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), MODEL_REQUEST_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(url, { method: 'GET', headers, signal: controller.signal })
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new AppError(
      'network_unavailable',
      `无法从 ${option.label} 拉取模型列表（${url}）：${reason}。请检查网络、Base URL 或代理设置。`,
      { details: { provider, url }, retryable: true, cause: error }
    )
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    const snippet = await readBodySnippet(response)
    const suffix = snippet ? ` 响应：${snippet}` : ''
    if (response.status === 401 || response.status === 403) {
      throw new AppError(
        'authentication_rejected',
        `${option.label} 拒绝了这个 API Key（HTTP ${response.status}）。请检查 Key 是否有效、是否有权限。${suffix}`,
        { details: { provider, url, status: response.status } }
      )
    }
    if (response.status === 429) {
      throw new AppError('rate_limited', `${option.label} 限流（HTTP 429），请稍后重试。${suffix}`, {
        details: { provider, url, status: response.status },
        retryable: true
      })
    }
    throw new AppError(
      'api_rejected',
      `${option.label} 的模型列表接口返回 HTTP ${response.status}（${url}）。${suffix}`,
      {
        details: { provider, url, status: response.status },
        retryable: response.status >= 500
      }
    )
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch (error) {
    throw new AppError('api_rejected', `${option.label} 返回的模型列表不是合法 JSON（${url}）。`, {
      details: { provider, url },
      cause: error
    })
  }
  const models = extractModelIds(payload)
  if (models.length === 0) {
    throw new AppError('api_rejected', `${option.label} 的模型列表为空或无法解析（${url}）。`, {
      details: { provider, url }
    })
  }
  return models
}

/** 模型列表查询结果。 */
export interface ModelListResult {
  provider: ModelProviderId | null
  models: string[]
  /** 数据来源：始终来自远端 `/models`。 */
  source: 'remote'
}

/**
 * 模型接入服务：提供商选项、模型列表、凭据读写与连接状态。
 */
export class ModelConnectionService {
  private readonly events = new EventEmitter()
  private provider: ModelProviderId | null = null
  private connected = false
  private models: string[] = []
  private credential: ModelCredential | null = null
  private baseUrl: string | null = null
  private lastError: { code: string; message: string } | null = null
  private pending: ModelConnectionState | null = null

  constructor() {
    this.events.setMaxListeners(16)
  }

  onChanged(listener: (state: ModelConnectionState) => void): () => void {
    this.events.on('changed', listener)
    return () => this.events.off('changed', listener)
  }

  private emitChanged(): void {
    this.events.emit('changed', this.state())
  }

  state(): ModelConnectionState {
    return {
      provider: this.provider,
      connected: this.connected,
      models: [...this.models],
      hasCredential: Boolean(this.credential?.apiKey),
      credentialHint: this.credential ? maskKey(this.credential.apiKey) : null,
      baseUrl: this.baseUrl,
      lastError: this.lastError,
      updatedAt: new Date().toISOString()
    }
  }

  /** 提供商选项。 */
  options(): ModelProviderOption[] {
    return MODEL_PROVIDER_OPTIONS.map((option) => ({ ...option }))
  }

  /** 已保存的、可用于该提供商的凭据。 */
  private credentialFor(provider: ModelProviderId): ModelCredential | null {
    if (this.credential?.provider === provider && this.credential.apiKey) return this.credential
    if (this.provider === provider && this.credential?.apiKey) return this.credential
    return null
  }

  /**
   * 模型列表：真实请求 `/models`。
   *
   * 没有凭据、没有网络、Key 被拒绝都会抛 AppError（renderer 直接展示消息），
   * 不做静态列表回退。
   */
  async modelList(provider?: ModelProviderId): Promise<ModelListResult> {
    const target = provider ?? this.provider
    if (!target) {
      throw new AppError('model_operation_id_invalid', '缺少模型提供商，无法拉取模型列表', {
        details: { provider: null }
      })
    }
    if (!MODEL_ENDPOINTS[target]) {
      throw new AppError('model_operation_id_invalid', `不支持的模型提供商：${target}`, {
        details: { provider: target }
      })
    }
    const credential = this.credentialFor(target)
    if (!credential) {
      const label = MODEL_PROVIDER_OPTIONS.find((item) => item.id === target)?.label ?? target
      throw new AppError(
        'authentication_rejected',
        `尚未保存 ${label} 的 API Key，请填写并保存后再拉取模型列表。`,
        { details: { provider: target } }
      )
    }
    const models = await requestModelIds(target, credential.apiKey, credential.baseUrl ?? this.baseUrl)
    if (target === this.provider) {
      // 只更新内部快照，不广播：renderer 已经拿到本次 invoke 结果，
      // 广播会在“拉取 → 事件 → 重载 → 拉取”之间形成回环。
      this.models = models
      this.connected = true
      this.lastError = null
    }
    return { provider: target, models, source: 'remote' }
  }

  /** 读取凭据（默认返回掩码结果）。 */
  credentialInfo(includeSecret = false): {
    provider: ModelProviderId | null
    hasCredential: boolean
    apiKey: string | null
    baseUrl: string | null
  } {
    return {
      provider: this.credential?.provider ?? this.provider,
      hasCredential: Boolean(this.credential?.apiKey),
      apiKey: includeSecret ? (this.credential?.apiKey ?? null) : null,
      baseUrl: this.credential?.baseUrl ?? this.baseUrl
    }
  }

  /**
   * 保存凭据并真实拉取模型列表。
   *
   * 凭据先落盘：拉取失败时保留凭据、把错误写进 `lastError`，同时抛出 AppError
   * 让 renderer 明确看到失败原因（不静默标记为已连接）。
   */
  async save(input: ModelCredential): Promise<ModelConnectionState> {
    if (!input.provider) {
      throw new AppError('model_operation_id_invalid', '缺少模型提供商')
    }
    if (!MODEL_ENDPOINTS[input.provider]) {
      throw new AppError('model_operation_id_invalid', `不支持的模型提供商：${input.provider}`, {
        details: { provider: input.provider }
      })
    }
    const apiKey = (input.apiKey ?? '').trim()
    if (!apiKey) {
      throw new AppError('model_operation_id_invalid', 'API Key 不能为空')
    }
    const baseUrl = input.baseUrl?.trim() ? input.baseUrl.trim() : null

    this.credential = { provider: input.provider, apiKey, ...(baseUrl ? { baseUrl } : {}) }
    this.provider = input.provider
    this.baseUrl = baseUrl
    this.pending = null
    await this.persist()

    try {
      const models = await requestModelIds(input.provider, apiKey, baseUrl)
      this.models = models
      this.connected = true
      this.lastError = null
      this.emitChanged()
      return this.state()
    } catch (error) {
      const failure =
        error instanceof AppError
          ? error
          : new AppError('network_failed', error instanceof Error ? error.message : String(error), {
              cause: error
            })
      this.models = []
      this.connected = false
      this.lastError = { code: failure.code, message: failure.message }
      log.warn('保存模型凭据后拉取模型列表失败', failure)
      this.emitChanged()
      throw failure
    }
  }

  /** 取消编辑。 */
  cancel(): { cancelled: boolean } {
    const had = Boolean(this.pending)
    this.pending = null
    this.emitChanged()
    return { cancelled: had }
  }

  /**
   * 从磁盘恢复凭据。
   *
   * 启动阶段不发网络请求；模型列表在面板打开时按需真实拉取。
   */
  async load(): Promise<ModelConnectionState> {
    const stored = await readJsonFile<ModelCredential | null>(modelCredentialPath(), null)
    if (stored && stored.provider && stored.apiKey) {
      this.credential = stored
      this.provider = stored.provider
      this.baseUrl = stored.baseUrl ?? null
      this.models = []
      this.connected = true
    }
    return this.state()
  }

  private async persist(): Promise<void> {
    try {
      await atomicWriteJson(modelCredentialPath(), this.credential)
    } catch (error) {
      log.warn('保存模型凭据失败', error)
      this.lastError = { code: 'io_error', message: '凭据写入失败' }
    }
  }
}

function maskKey(key: string): string {
  if (key.length <= 8) return '••••'
  return `${key.slice(0, 4)}••••${key.slice(-4)}`
}
