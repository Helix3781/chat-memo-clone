import { EventEmitter } from 'node:events'
import { createLogger } from '../util/logger'
import type { AutoSyncState } from '@shared/types'

const log = createLogger('auto-sync')

/** 自适应间隔档位（对齐原版 5 / 15 / 30 分钟）。 */
export const AUTO_SYNC_INTERVALS_MS = [5 * 60_000, 15 * 60_000, 30 * 60_000] as const

export type AutoSyncSnapshot = AutoSyncState

/**
 * 后台自动采集（对齐原版「后台每 5/15/30 分钟自适应频率更新」）。
 *
 * - 启动后立即跑一次，然后按自适应间隔循环。
 * - 每次采集若发现新会话（saved > 0），间隔回到最短档 5 分钟；
 *   连续无变化则逐级退到 15 / 30 分钟。
 * - 外部可随时 `syncNow()` 立即同步（MCP recall 查询前、用户点刷新时）。
 */
export class AutoSyncService {
  private readonly events = new EventEmitter()
  private timer: NodeJS.Timeout | null = null
  private running: Promise<void> | null = null
  private tier = 0
  private state: Omit<AutoSyncState, 'ageMs'> = {
    enabled: false,
    updating: false,
    checkedAt: null,
    nextAt: null,
    intervalMinutes: AUTO_SYNC_INTERVALS_MS[0] / 60_000,
    lastScanned: 0,
    lastSaved: 0
  }
  private syncFn: (() => Promise<{ scanned: number; saved: number }>) | null = null

  constructor() {
    this.events.setMaxListeners(32)
  }

  /** 注入采集函数（通常是 library.resync；禁用渠道由调用方在闭包里过滤）。 */
  attach(sync: () => Promise<{ scanned: number; saved: number }>): void {
    this.syncFn = sync
  }

  onChanged(listener: (state: AutoSyncSnapshot) => void): () => void {
    this.events.on('changed', listener)
    return () => this.events.off('changed', listener)
  }

  snapshot(): AutoSyncSnapshot {
    return {
      ...this.state,
      ageMs: this.state.checkedAt ? Date.now() - new Date(this.state.checkedAt).getTime() : null
    }
  }

  /** 启动后台自动采集（幂等）。 */
  start(): void {
    if (this.state.enabled) return
    this.state.enabled = true
    this.emit()
    log.info('后台自动采集已启动（自适应 5/15/30 分钟）')
    void this.run()
    this.schedule()
  }

  /** 停止后台自动采集。 */
  stop(): void {
    this.state.enabled = false
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.state.nextAt = null
    this.emit()
  }

  /** 立即同步一次（MCP 查询前 / 用户手动刷新）。 */
  async syncNow(): Promise<void> {
    await this.run()
  }

  /** 安排下一次采集。 */
  private schedule(): void {
    if (!this.state.enabled) return
    if (this.timer) clearTimeout(this.timer)
    const interval = AUTO_SYNC_INTERVALS_MS[this.tier] ?? AUTO_SYNC_INTERVALS_MS[0]
    this.state.intervalMinutes = interval / 60_000
    this.state.nextAt = new Date(Date.now() + interval).toISOString()
    this.emit()
    this.timer = setTimeout(() => {
      this.timer = null
      void this.run().finally(() => this.schedule())
    }, interval)
    this.timer.unref?.()
  }

  /** 执行一次采集（并发时复用同一次）。 */
  private run(): Promise<void> {
    if (this.running) return this.running
    if (!this.syncFn) return Promise.resolve()
    this.state.updating = true
    this.emit()
    this.running = this.syncFn()
      .then((result) => {
        this.state.lastScanned = result.scanned
        this.state.lastSaved = result.saved
        this.state.checkedAt = new Date().toISOString()
        // 自适应档位：有新会话则回到最短档，连续无变化则退档。
        if (result.saved > 0) {
          this.tier = 0
        } else if (this.tier < AUTO_SYNC_INTERVALS_MS.length - 1) {
          this.tier += 1
        }
        log.info(`自动采集完成 scanned=${result.scanned} saved=${result.saved} tier=${this.tier}`)
      })
      .catch((error) => {
        log.warn('自动采集失败', error)
      })
      .finally(() => {
        this.state.updating = false
        this.running = null
        this.emit()
      })
    return this.running
  }

  private emit(): void {
    this.events.emit('changed', this.snapshot())
  }
}
