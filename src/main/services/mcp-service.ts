import http from 'node:http'
import { EventEmitter } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { AppError } from '../util/errors'
import { createLogger } from '../util/logger'
import { localMcpConfigPath, localMcpTargetsPath } from '../util/paths'
import { atomicWriteJson, readJsonFile } from '../util/atomic-write'
import {
  MCP_TOOLS,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  LOCAL_MCP_PORT,
  GET_CONVERSATION_TOOL_NAME
} from './mcp-library'
import type { McpLibraryAdapter, RecallInput, ListConversationsInput, GetConversationInput } from './mcp-library'
import {
  AUTO_LOCAL_MCP_CLIENTS,
  LocalMcpWiring,
  isAutoLocalMcpClient,
  type ClientWiringStatus
} from './mcp-client-wiring'
import type { LocalMcpState, McpClientConfig } from '@shared/types'

const log = createLogger('mcp')

/** 原版契约常量（HTTP JSON-RPC，端口 3790，工具 recall + list_conversations）。 */
export { MCP_TOOLS, MCP_SERVER_NAME, MCP_SERVER_VERSION, LOCAL_MCP_PORT }

/** 工具调用上下文：caller 来自 HTTP 路径 `/mcp/<caller>`。 */
export interface McpToolContext {
  caller: string
}

export interface McpToolHandler {
  (input: Record<string, unknown>, context?: McpToolContext): Promise<unknown>
}

/** JSON-RPC 请求体。 */
interface JsonRpcRequest {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

/**
 * 本地 MCP 服务（对齐原版契约：HTTP 端口 3790）。
 *
 * - 传输：HTTP JSON-RPC 2.0，POST /mcp/<callerName>（原版 parseLocalMcpPath 契约）。
 * - 工具：`recall`（关键词召回会话）+ `list_conversations`（列出会话）。
 * - 数据通过 McpLibraryAdapter 从资料库读取（bootstrap 注入）。
 */
export class McpService {
  private readonly events = new EventEmitter()
  private server: http.Server | null = null
  private taken = false
  private takenBy: string | null = null
  private tools = new Map<string, McpToolHandler>()
  private library: McpLibraryAdapter | null = null
  /** 已开启「接入」的本机 AI 目标（跨 AI 互通页的开关，持久化到 mcp-targets.json）。 */
  private targets = new Set<string>()
  /** 一键接入：各客户端真实配置文件（MCP 入口 + 配套 Skill）的写入/检查。 */
  private readonly wiring = new LocalMcpWiring()

  constructor() {
    this.events.setMaxListeners(16)
    for (const id of loadTargets()) this.targets.add(id)
    this.tools.set('recall', async (input: Record<string, unknown>, context?: McpToolContext) =>
      this.requireLibrary().recall(toRecallInput(input), context)
    )
    this.tools.set('list_conversations', async (input: Record<string, unknown>, context?: McpToolContext) =>
      this.requireLibrary().listConversations(toListInput(input), context)
    )
    this.tools.set(GET_CONVERSATION_TOOL_NAME, async (input: Record<string, unknown>, context?: McpToolContext) =>
      this.requireLibrary().getConversation(toGetConversationInput(input), context)
    )
  }

  /** 广播状态变化。 */
  private emitChanged(): void {
    this.events.emit('changed', this.state())
  }

  /** 注入资料库读取适配器。 */
  attachLibrary(adapter: McpLibraryAdapter): void {
    this.library = adapter
  }

  private requireLibrary(): McpLibraryAdapter {
    if (!this.library) {
      throw new AppError('mcp_protocol_failed', '资料库尚未就绪，无法执行 MCP 工具')
    }
    return this.library
  }

  onChanged(listener: (state: LocalMcpState) => void): () => void {
    this.events.on('changed', listener)
    return () => this.events.off('changed', listener)
  }

  state(): LocalMcpState {
    const running = this.server !== null
    // 逐个已开启（或曾出错）的本机 AI 核验真实配置文件：MCP 入口是否已写、配套 Skill 是否已装。
    const targetDetails: Record<string, ClientWiringStatus> = {}
    for (const id of AUTO_LOCAL_MCP_CLIENTS) {
      const enabled = this.targets.has(id)
      if (!enabled && !this.wiring.issueOf(id)) continue
      targetDetails[id] = this.wiring.inspect(id, enabled, running)
    }
    return {
      running,
      taken: this.taken,
      takenBy: this.takenBy,
      port: LOCAL_MCP_PORT,
      configPath: localMcpConfigPath(),
      toolCount: MCP_TOOLS.length,
      serverName: MCP_SERVER_NAME,
      version: MCP_SERVER_VERSION,
      targets: [...this.targets],
      targetDetails,
      updatedAt: new Date().toISOString()
    }
  }

  /**
   * 开启 / 关闭某个本机 AI 的互通接入（跨 AI 互通页的开关）。
   *
   * 开启时把 MCP 入口写入该 AI 的真实配置文件并安装配套 Skill；
   * 关闭时移除本机写入的条目（其它已接入客户端共享的 Skill 保留）。
   */
  setTarget(targetId: string, enabled: boolean): { targets: string[]; ok: boolean; error?: string } {
    const id = targetId.trim()
    if (!id) throw new AppError('invalid_input', '目标 AI 不能为空')
    let ok = true
    let error: string | undefined
    if (enabled) this.targets.add(id)
    else this.targets.delete(id)
    saveTargets([...this.targets])
    if (isAutoLocalMcpClient(id)) {
      if (enabled) {
        if (this.server) {
          ok = this.wiring.recordResult(id, this.wiring.connect(id))
        } else {
          ok = false
          error = '本机互通服务尚未就绪，请稍后重试'
          this.wiring.recordResult(id, { mcp: { ok: false, error }, skill: { ok: true } })
        }
      } else {
        const preserveFor = AUTO_LOCAL_MCP_CLIENTS.filter((other) => other !== id && this.targets.has(other))
        ok = this.wiring.recordResult(id, this.wiring.disconnect(id, { preserveFor }))
      }
      if (!ok) error = this.wiring.issueOf(id)
    }
    this.emitChanged()
    return { targets: [...this.targets], ok, ...(error ? { error } : {}) }
  }

  /** 启动后对账：已开启接入的本机 AI 重新确保配置与 Skill 就位（对齐原版 reconcileAccess）。 */
  private reconcileTargets(): void {
    for (const id of AUTO_LOCAL_MCP_CLIENTS) {
      if (!this.targets.has(id)) continue
      this.wiring.recordResult(id, this.wiring.connect(id))
    }
  }

  /** 是否已开启接入。 */
  hasTarget(targetId: string): boolean {
    return this.targets.has(targetId)
  }

  /** 注册工具实现（可覆盖默认）。 */
  registerTool(name: string, handler: McpToolHandler): void {
    this.tools.set(name, handler)
  }

  /** 启动 HTTP MCP 服务（127.0.0.1:3790）。 */
  async start(): Promise<LocalMcpState> {
    if (this.server) return this.state()
    const server = http.createServer((req, res) => {
      void this.handleHttp(req, res)
    })
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(LOCAL_MCP_PORT, '127.0.0.1', () => resolve())
      })
    } catch (error) {
      throw new AppError('mcp_protocol_failed', `本地 MCP 服务启动失败：${String(error)}`, {
        cause: error
      })
    }
    this.server = server
    log.info(`本地 MCP HTTP 服务已监听 http://127.0.0.1:${LOCAL_MCP_PORT}/mcp/<caller>`)
    try {
      await this.writeClientConfig()
    } catch {
      // 配置写失败不阻断服务
    }
    // 已开启接入的本机 AI：启动后对账一次（上次没写成功的在这里补上）。
    try {
      this.reconcileTargets()
    } catch (error) {
      log.warn('本机 AI 接入配置对账失败', error)
    }
    this.emitChanged()
    return this.state()
  }

  /** 停止本地 MCP HTTP 服务。 */
  async stop(): Promise<LocalMcpState> {
    const server = this.server
    this.server = null
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
    this.emitChanged()
    return this.state()
  }

  /** 接管 / 释放（对应 local-mcp:taking）。 */
  take(requester: string | null): { taken: boolean; takenBy: string | null } {
    if (requester) {
      this.taken = true
      this.takenBy = requester
    } else {
      this.taken = false
      this.takenBy = null
    }
    this.emitChanged()
    return { taken: this.taken, takenBy: this.takenBy }
  }

  /** 写出客户端配置 mcp.json（HTTP 端点形态）。 */
  async writeClientConfig(): Promise<McpClientConfig> {
    const config: McpClientConfig = {
      mcpServers: {
        [MCP_SERVER_NAME]: {
          command: 'chatmemo-desktop',
          args: ['mcp'],
          env: { CHATMEMO_MCP_ENDPOINT: `http://127.0.0.1:${LOCAL_MCP_PORT}/mcp/local` }
        }
      }
    }
    try {
      await atomicWriteJson(localMcpConfigPath(), config)
    } catch (error) {
      log.warn('写入 mcp.json 失败', error)
      throw new AppError('mcp_config_write_failed', '写入 mcp.json 失败', { cause: error })
    }
    return config
  }

  /** 读取客户端配置。 */
  async readClientConfig(): Promise<McpClientConfig> {
    return readJsonFile<McpClientConfig>(localMcpConfigPath(), { mcpServers: {} })
  }

  /** 处理一条 HTTP 请求（POST /mcp/<caller>）。 */
  private async handleHttp(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const jsonReply = (status: number, payload: unknown): void => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(payload))
    }
    if (req.method !== 'POST') {
      jsonReply(405, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32000, message: '仅支持 POST（MCP JSON-RPC over HTTP）' }
      })
      return
    }
    // 路径校验：/mcp/<caller>（原版 parseLocalMcpPath 契约）
    if (!/^\/mcp\/[^/]+$/.test(req.url ?? '')) {
      jsonReply(404, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32000, message: '路径无效，应为 /mcp/<callerName>' }
      })
      return
    }
    let body = ''
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8')
    })
    req.on('end', async () => {
      let request: JsonRpcRequest
      try {
        request = JSON.parse(body) as JsonRpcRequest
      } catch {
        jsonReply(400, {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'JSON 解析失败' }
        })
        return
      }
      const reply = await this.handleRpc(request, callerFromPath(req.url ?? ''))
      if (reply) jsonReply(200, reply)
      else jsonReply(204, {})
    })
  }

  /**
   * 处理一条 JSON-RPC 2.0 请求（HTTP 传输）。
   * 返回响应对象；通知（无 id）返回 null。
   */
  async handleRpc(
    request: {
      jsonrpc?: string
      id?: string | number | null
      method?: string
      params?: Record<string, unknown>
    },
    caller?: string
  ): Promise<Record<string, unknown> | null> {
    const { id, method, params } = request
    if (!method) return null
    const isNotification = id === undefined || id === null
    const reply = (result: unknown): Record<string, unknown> | null =>
      isNotification ? null : { jsonrpc: '2.0', id, result }
    const fail = (code: number, message: string): Record<string, unknown> | null =>
      isNotification ? null : { jsonrpc: '2.0', id, error: { code, message } }

    switch (method) {
      case 'initialize': {
        return reply({
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION }
        })
      }
      case 'notifications/initialized': {
        return null
      }
      case 'tools/list': {
        return reply({ tools: MCP_TOOLS })
      }
      case 'tools/call': {
        const name = String(params?.name ?? '')
        const handler = this.tools.get(name)
        if (!handler) {
          return fail(-32601, `未知工具：${name}`)
        }
        try {
          const result = await handler(
            (params?.arguments as Record<string, unknown>) ?? {},
            { caller: caller || 'local' }
          )
          return reply({ content: [{ type: 'text', text: JSON.stringify(result) }] })
        } catch (error) {
          return fail(-32603, error instanceof Error ? error.message : String(error))
        }
      }
      case 'ping': {
        return reply({})
      }
      default: {
        return fail(-32601, `未实现的方法：${method}`)
      }
    }
  }
}

/** 宽松解析 recall 入参（对齐原版 RemoteRecallArgsSchema）。 */
function toRecallInput(input: Record<string, unknown>): RecallInput {
  return {
    query: String(input.query ?? '').trim(),
    alternatives: Array.isArray(input.alternatives)
      ? input.alternatives.filter((v): v is string => typeof v === 'string').slice(0, 8)
      : undefined,
    from: typeof input.from === 'string' ? input.from : undefined,
    to: typeof input.to === 'string' ? input.to : undefined,
    sources: Array.isArray(input.sources)
      ? input.sources.filter((v): v is string => typeof v === 'string')
      : undefined,
    process_id: typeof input.process_id === 'string' ? input.process_id : undefined
  }
}

/** 宽松解析 list_conversations 入参。 */
function toListInput(input: Record<string, unknown>): ListConversationsInput {
  return {
    from: typeof input.from === 'string' ? input.from : undefined,
    to: typeof input.to === 'string' ? input.to : undefined,
    sources: Array.isArray(input.sources)
      ? input.sources.filter((v): v is string => typeof v === 'string')
      : undefined
  }
}

function toGetConversationInput(input: Record<string, unknown>): GetConversationInput {
  return {
    conversation_id: typeof input.conversation_id === 'string' ? input.conversation_id : undefined,
    handoff_id: typeof input.handoff_id === 'string' ? input.handoff_id : undefined,
    from_turn: typeof input.from_turn === 'number' && Number.isFinite(input.from_turn) ? Math.floor(input.from_turn) : undefined,
    max_turns: typeof input.max_turns === 'number' && Number.isFinite(input.max_turns) ? Math.floor(input.max_turns) : undefined
  }
}

/** 从 `/mcp/<caller>` 路径解析调用方名称。 */
function callerFromPath(url: string): string {
  const segment = url.split('?')[0]?.split('/')[2] ?? ''
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/** 读取已接入目标（容忍文件缺失 / 损坏）。 */
function loadTargets(): string[] {
  try {
    const raw = readFileSync(localMcpTargetsPath(), 'utf8')
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

/** 写入已接入目标。 */
function saveTargets(targets: string[]): void {
  const file = localMcpTargetsPath()
  try {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(targets, null, 2), 'utf8')
  } catch (error) {
    log.warn('写入 mcp-targets.json 失败', error)
  }
}
