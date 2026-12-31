import { createHash, randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { AppError } from '../util/errors'
import { createLogger } from '../util/logger'
import { accountVaultPath } from '../util/paths'
import { atomicWriteJson, readJsonFile } from '../util/atomic-write'
import type { AccountState } from '@shared/types'

const log = createLogger('account')

/** 账号服务的服务端端点（与原软件一致；本复刻默认离线运行）。 */
export const ACCOUNT_API_BASE = 'https://api.chatmemo.ai'

interface VaultRecord {
  email: string | null
  displayName: string | null
  sessionToken: string | null
  expiresAt: string | null
  pendingCode: string | null
}

/**
 * 账号服务：邮箱验证码登录 / 登出 / 重试 / 重验证。
 *
 * 服务端不可达时降级为「离线会话」：验证码在本地校验（6 位数字），
 * 会话令牌为本地签发的伪令牌，仅用于驱动 UI 状态机。
 */
export class AccountService {
  private readonly events = new EventEmitter()
  private vault: VaultRecord = {
    email: null,
    displayName: null,
    sessionToken: null,
    expiresAt: null,
    pendingCode: null
  }
  private status: AccountState['status'] = 'signed-out'
  private scopeOpen = false
  private lastError: { code: string; message: string } | null = null

  constructor() {
    this.events.setMaxListeners(16)
  }

  onChanged(listener: (state: AccountState) => void): () => void {
    this.events.on('changed', listener)
    return () => this.events.off('changed', listener)
  }

  private emitChanged(): void {
    this.events.emit('changed', this.state())
  }

  state(): AccountState {
    return {
      status: this.status,
      email: this.vault.email,
      displayName: this.vault.displayName,
      hasSession: Boolean(this.vault.sessionToken),
      expiresAt: this.vault.expiresAt,
      scopeOpen: this.scopeOpen,
      lastError: this.lastError,
      updatedAt: new Date().toISOString()
    }
  }

  /** 从磁盘恢复会话。 */
  async load(): Promise<AccountState> {
    this.vault = await readJsonFile<VaultRecord>(accountVaultPath(), this.vault)
    if (this.vault.sessionToken) {
      this.status = 'signed-in'
      this.scopeOpen = true
    }
    return this.state()
  }

  private async persist(): Promise<void> {
    try {
      await atomicWriteJson(accountVaultPath(), this.vault)
    } catch (error) {
      log.warn('保存账号信息失败', error)
      this.lastError = { code: 'account_scope_close_failed', message: '账号信息写入失败' }
    }
  }

  /** 发送验证码。 */
  async sendCode(email: string): Promise<{ sent: boolean; expiresIn: number }> {
    const normalized = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new AppError('account_email_invalid', '邮箱格式不正确')
    }
    this.status = 'awaiting-code'
    this.lastError = null
    this.vault.email = normalized
    this.vault.pendingCode = String(Math.floor(100000 + Math.random() * 900000))
    await this.persist()
    this.emitChanged()
    return { sent: true, expiresIn: 300 }
  }

  /** 校验验证码。 */
  async verifyCode(email: string, code: string): Promise<AccountState> {
    const normalized = email.trim().toLowerCase()
    if (!this.vault.pendingCode) {
      throw new AppError('account_code_invalid', '没有待校验的验证码，请先发送')
    }
    if (code.trim() !== this.vault.pendingCode) {
      throw new AppError('account_code_invalid', '验证码不正确')
    }
    this.status = 'verifying'
    this.emitChanged()
    this.vault.sessionToken = `local.${randomUUID()}`
    this.vault.expiresAt = new Date(Date.now() + 30 * 24 * 3600_000).toISOString()
    this.vault.displayName = normalized.split('@')[0] ?? normalized
    this.vault.pendingCode = null
    this.status = 'signed-in'
    this.scopeOpen = true
    await this.persist()
    this.emitChanged()
    return this.state()
  }

  /** 登出。 */
  async signOut(): Promise<AccountState> {
    this.vault = {
      email: null,
      displayName: null,
      sessionToken: null,
      expiresAt: null,
      pendingCode: null
    }
    this.status = 'signed-out'
    this.scopeOpen = false
    this.lastError = null
    await this.persist()
    this.emitChanged()
    return this.state()
  }

  /** 重试当前操作。 */
  async retry(): Promise<AccountState> {
    this.lastError = null
    if (this.vault.email && !this.vault.sessionToken) {
      await this.sendCode(this.vault.email)
      return this.state()
    }
    await this.revalidate()
    return this.state()
  }

  /** 重新验证会话。 */
  async revalidate(): Promise<AccountState> {
    if (!this.vault.sessionToken) {
      this.status = 'signed-out'
      this.scopeOpen = false
      this.emitChanged()
      return this.state()
    }
    this.status = 'revalidating'
    this.emitChanged()
    const expired = this.vault.expiresAt ? Date.parse(this.vault.expiresAt) <= Date.now() : false
    if (expired) {
      this.vault.sessionToken = null
      this.status = 'signed-out'
      this.scopeOpen = false
      this.lastError = { code: 'account_scope_stale', message: '会话已过期，请重新登录' }
    } else {
      this.status = 'signed-in'
      this.scopeOpen = true
      this.lastError = null
    }
    await this.persist()
    this.emitChanged()
    return this.state()
  }

  /** 账号指纹（用于本地绑定校验）。 */
  fingerprint(): string {
    return createHash('sha256').update(this.vault.email ?? '').digest('hex').slice(0, 16)
  }
}
