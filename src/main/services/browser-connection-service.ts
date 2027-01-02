import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { AppError } from '../util/errors'
import { createLogger } from '../util/logger'
import { browserBindingPath } from '../util/paths'
import { atomicWriteJson, readJsonFile } from '../util/atomic-write'
import type { BrowserConnectionState } from '@shared/types'

const log = createLogger('browser-connection')

/** 本地协议服务常量（对应《01-功能清单》M8）。 */
export const BROWSER_PROTOCOL = 1
export const BROWSER_PORT = 3791
export const BROWSER_PATH = '/browser/v1'
export const BROWSER_PAIR_TTL = 120_000
export const BROWSER_SECRET_BYTES = 32
export const BROWSER_SCHEME = 'chatmemo-desktop://connect/browser'
export const BROWSER_OFFICIAL_URL = 'https://mcp.chatmemo.ai/connect/browser'
export const BROWSER_EXTENSION_IDS = {
  chrome: 'memnnheiikbfdcobfkghhfihnegkfici',
  edge: 'cfmmkmfimmmfikomegalpmgookideojo'
} as const

interface BindingRecord {
  deviceId: string | null
  deviceName: string | null
  secretHash: string | null
  boundAt: string | null
}

interface PendingPairing {
  code: string
  secret: Buffer
  expiresAt: number
}

/**
 * 浏览器连接服务。
 *
 * - 在 `localhost:3791` 上暴露 `/browser/v1` 协议（HTTP/JSON）。
 * - 配对码 TTL 120 秒，配对 secret 为 32 字节随机值。
 * - 绑定信息持久化在 `~/.chatmemo/browser-binding.json`。
 */
export class BrowserConnectionService {
  private readonly events = new EventEmitter()
  private server: Server | null = null
  private port = BROWSER_PORT
  private status: BrowserConnectionState['status'] = 'disconnected'
  private pairing: PendingPairing | null = null
  private binding: BindingRecord = {
    deviceId: null,
    deviceName: null,
    secretHash: null,
    boundAt: null
  }
  private lastError: { code: string; message: string } | null = null
  private pluginVersion: string | null = null

  constructor() {
    this.events.setMaxListeners(32)
  }

  onChanged(listener: (state: BrowserConnectionState) => void): () => void {
    this.events.on('changed', listener)
    return () => this.events.off('changed', listener)
  }

  private emitChanged(): void {
    this.events.emit('changed', this.state())
  }

  /** 读取当前状态。 */
  state(): BrowserConnectionState {
    return {
      status: this.status,
      port: this.port,
      protocolVersion: BROWSER_PROTOCOL,
      pairingCode: this.pairing && this.pairing.expiresAt > Date.now() ? this.pairing.code : null,
      pairingExpiresAt: this.pairing?.expiresAt ?? null,
      deviceId: this.binding.deviceId,
      deviceName: this.binding.deviceName,
      pluginVersion: this.pluginVersion,
      lastError: this.lastError,
      updatedAt: new Date().toISOString()
    }
  }

  /** 启动本地协议服务。 */
  async start(): Promise<BrowserConnectionState> {
    if (this.server) return this.state()
    await this.loadBinding()
    const server = createServer((req, res) => {
      void this.handle(req, res)
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', (error) => {
        const code = (error as NodeJS.ErrnoException).code === 'EADDRINUSE'
          ? 'browser_port_in_use'
          : 'browser_port_unavailable'
        this.lastError = { code, message: error.message }
        this.emitChanged()
        reject(new AppError(code, `浏览器协议服务启动失败：${error.message}`, { cause: error }))
      })
      server.listen(this.port, '127.0.0.1', () => {
        const address = server.address()
        if (address && typeof address === 'object') this.port = address.port
        resolve()
      })
    })
    this.server = server
    this.status = 'disconnected'
    this.lastError = null
    log.info(`浏览器协议服务已监听 http://127.0.0.1:${this.port}${BROWSER_PATH}`)
    this.emitChanged()
    return this.state()
  }

  /** 停止本地协议服务。 */
  async stop(): Promise<void> {
    const server = this.server
    this.server = null
    if (!server) return
    await new Promise<void>((resolve) => server.close(() => resolve()))
    this.status = 'disconnected'
    this.emitChanged()
  }

  /* ---------------------------------------------------------------- *
   * 配对
   * ---------------------------------------------------------------- */

  /** 生成配对码（120 秒 TTL + 32 字节 secret）。 */
  pair(): { code: string; expiresAt: number; secret: Buffer } {
    const secret = randomBytes(BROWSER_SECRET_BYTES)
    const code = randomBytes(4).toString('hex').toUpperCase()
    this.pairing = { code, secret, expiresAt: Date.now() + BROWSER_PAIR_TTL }
    this.status = 'pairing'
    this.lastError = null
    this.emitChanged()
    return { code, expiresAt: this.pairing.expiresAt, secret }
  }

  /** 取消配对。 */
  cancel(): { cancelled: boolean } {
    const had = Boolean(this.pairing)
    this.pairing = null
    if (this.status === 'pairing') this.status = 'disconnected'
    this.emitChanged()
    return { cancelled: had }
  }

  /** 重试：重新生成配对码。 */
  retry(): { code: string; expiresAt: number } {
    const { code, expiresAt } = this.pair()
    return { code, expiresAt }
  }

  /** 使用配对码完成绑定。 */
  async confirmPairing(code: string, deviceName: string): Promise<BrowserConnectionState> {
    const pairing = this.pairing
    if (!pairing) {
      throw new AppError('browser_pair_failed', '当前没有待确认的配对请求')
    }
    if (pairing.expiresAt <= Date.now()) {
      this.pairing = null
      this.status = 'expired'
      this.lastError = { code: 'browser_pair_expired', message: '配对码已过期' }
      this.emitChanged()
      throw new AppError('browser_pair_expired', '配对码已过期')
    }
    if (!safeEqual(code.toUpperCase(), pairing.code)) {
      throw new AppError('browser_pair_failed', '配对码不正确')
    }
    this.binding = {
      deviceId: randomUUID(),
      deviceName,
      secretHash: hashSecret(pairing.secret),
      boundAt: new Date().toISOString()
    }
    this.pairing = null
    this.status = 'paired'
    this.lastError = null
    await this.saveBinding()
    this.emitChanged()
    return this.state()
  }

  /** 解除绑定。 */
  async unlink(): Promise<{ unlinked: boolean }> {
    const had = Boolean(this.binding.deviceId)
    this.binding = { deviceId: null, deviceName: null, secretHash: null, boundAt: null }
    this.status = 'disconnected'
    await this.saveBinding()
    this.emitChanged()
    return { unlinked: had }
  }

  /** 重连：重新建立协议服务连接。 */
  async reconnect(): Promise<BrowserConnectionState> {
    if (!this.binding.deviceId) {
      throw new AppError('browser_binding_unavailable', '尚未绑定任何浏览器设备')
    }
    this.status = 'paired'
    this.lastError = null
    this.emitChanged()
    return this.state()
  }

  /* ---------------------------------------------------------------- *
   * 持久化
   * ---------------------------------------------------------------- */

  private async loadBinding(): Promise<void> {
    this.binding = await readJsonFile<BindingRecord>(browserBindingPath(), this.binding)
  }

  private async saveBinding(): Promise<void> {
    try {
      await atomicWriteJson(browserBindingPath(), this.binding)
    } catch (error) {
      log.warn('保存浏览器绑定失败', error)
      this.lastError = { code: 'browser_binding_not_saved', message: '绑定信息保存失败' }
    }
  }

  /* ---------------------------------------------------------------- *
   * HTTP 协议
   * ---------------------------------------------------------------- */

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${this.port}`)
    if (!url.pathname.startsWith(BROWSER_PATH)) {
      respond(res, 404, { error: 'browser_protocol_failed', message: '未知路径' })
      return
    }
    const route = url.pathname.slice(BROWSER_PATH.length) || '/'
    try {
      switch (route) {
        case '/': {
          respond(res, 200, {
            protocol: BROWSER_PROTOCOL,
            status: this.status,
            paired: Boolean(this.binding.deviceId)
          })
          return
        }
        case '/pair': {
          const body = await readBody(req)
          const payload = JSON.parse(body || '{}') as { code?: string; deviceName?: string }
          if (!payload.code || !payload.deviceName) {
            throw new AppError('browser_binding_invalid', '缺少配对码或设备名')
          }
          const state = await this.confirmPairing(payload.code, payload.deviceName)
          respond(res, 200, { status: state.status, deviceId: state.deviceId })
          return
        }
        case '/snapshot': {
          this.requireAuth(req)
          respond(res, 200, {
            protocol: BROWSER_PROTOCOL,
            conversations: 0,
            pluginVersion: this.pluginVersion
          })
          return
        }
        default: {
          respond(res, 404, { error: 'browser_protocol_failed', message: '未知接口' })
        }
      }
    } catch (error) {
      const appErr = error instanceof AppError ? error : undefined
      respond(res, appErr ? 400 : 500, {
        error: appErr?.code ?? 'browser_request_failed',
        message: error instanceof Error ? error.message : String(error)
      })
    }
  }

  private requireAuth(req: IncomingMessage): void {
    const header = req.headers['x-chatmemo-secret']
    if (typeof header !== 'string' || !this.binding.secretHash) {
      throw new AppError('browser_binding_unavailable', '缺少绑定凭据')
    }
    if (header !== this.binding.secretHash) {
      throw new AppError('browser_binding_revoked', '绑定凭据已失效')
    }
  }
}

/* ------------------------------------------------------------------ *
 * 辅助
 * ------------------------------------------------------------------ */

function hashSecret(secret: Buffer): string {
  return secret.toString('hex')
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8')
  const right = Buffer.from(b, 'utf8')
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

function respond(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body)
  })
  res.end(body)
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}
