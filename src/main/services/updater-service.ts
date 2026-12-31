import { EventEmitter } from 'node:events'
import { AppError } from '../util/errors'
import { createLogger } from '../util/logger'
import { atomicWriteJson, readJsonFile } from '../util/atomic-write'
import { join } from 'node:path'
import { diagnosticsDir } from '../util/paths'
import type { UpdaterState } from '@shared/types'

const log = createLogger('updater')

/** 更新公告与确认状态持久化文件。 */
const NOTICE_FILE = 'updater-notice.json'

interface NoticeRecord {
  acknowledged: boolean
  noticeDismissed: boolean
  acknowledgeDialogRequired: boolean
  announcementId: string | null
}

/**
 * 自动更新服务。
 *
 * 真实实现会通过 `electron-updater` 拉取 `https://chatmemo.ai/desktop/updates/`；
 * 本项目在开发环境（未打包）下走降级路径，仍返回结构完整的状态快照。
 */
export class UpdaterService {
  private readonly events = new EventEmitter()
  private status: UpdaterState['status'] = 'idle'
  private availableVersion: string | null = null
  private releaseNotes: string | null = null
  private releaseDate: string | null = null
  private progress = 0
  private restartRequired = false
  private lastError: { code: string; message: string } | null = null
  private notice: NoticeRecord = {
    acknowledged: false,
    noticeDismissed: false,
    acknowledgeDialogRequired: false,
    announcementId: null
  }

  constructor(private readonly currentVersion: string) {}

  onChanged(listener: (state: UpdaterState) => void): () => void {
    this.events.on('changed', listener)
    return () => this.events.off('changed', listener)
  }

  private emitChanged(): void {
    this.events.emit('changed', this.state())
  }

  state(): UpdaterState {
    return {
      status: this.status,
      currentVersion: this.currentVersion,
      availableVersion: this.availableVersion,
      releaseNotes: this.releaseNotes,
      releaseDate: this.releaseDate,
      progress: this.progress,
      restartRequired: this.restartRequired,
      acknowledged: this.notice.acknowledged,
      noticeDismissed: this.notice.noticeDismissed,
      acknowledgeDialogRequired: this.notice.acknowledgeDialogRequired,
      lastError: this.lastError,
      updatedAt: new Date().toISOString()
    }
  }

  /** 读取持久化的公告状态。 */
  async loadNotice(): Promise<NoticeRecord> {
    this.notice = await readJsonFile<NoticeRecord>(
      join(diagnosticsDir(), NOTICE_FILE),
      this.notice
    )
    return this.notice
  }

  private async persistNotice(): Promise<void> {
    try {
      await atomicWriteJson(join(diagnosticsDir(), NOTICE_FILE), this.notice)
    } catch (error) {
      log.warn('保存更新公告状态失败', error)
      this.lastError = { code: 'updater_ack_write_failed', message: '公告状态写入失败' }
    }
  }

  /** 检查更新。 */
  async check(): Promise<UpdaterState> {
    this.status = 'checking'
    this.lastError = null
    this.emitChanged()
    try {
      const { autoUpdater } = await import('electron-updater')
      autoUpdater.autoDownload = false
      const result = await autoUpdater.checkForUpdates()
      const version = result?.updateInfo?.version ?? null
      this.availableVersion = version
      this.releaseNotes =
        typeof result?.updateInfo?.releaseNotes === 'string'
          ? (result.updateInfo?.releaseNotes as string)
          : Array.isArray(result?.updateInfo?.releaseNotes)
            ? (result.updateInfo?.releaseNotes as Array<{ note?: string }>).map((r) => r.note ?? '').join('\n')
            : null
      this.releaseDate = result?.updateInfo?.releaseDate ?? null
      this.status = version ? 'available' : 'not-available'
      this.notice.acknowledgeDialogRequired = Boolean(version)
      await this.persistNotice()
    } catch (error) {
      this.status = 'error'
      this.lastError = { code: 'updater_check_failed', message: describe(error) }
      log.warn('检查更新失败', error)
    }
    this.emitChanged()
    return this.state()
  }

  /** 下载更新。 */
  async download(): Promise<UpdaterState> {
    this.status = 'downloading'
    this.progress = 0
    this.emitChanged()
    try {
      const { autoUpdater } = await import('electron-updater')
      autoUpdater.on('download-progress', (progress: { percent?: number }) => {
        this.progress = Math.min(Math.max((progress.percent ?? 0) / 100, 0), 1)
        this.emitChanged()
      })
      await autoUpdater.downloadUpdate()
      this.status = 'downloaded'
      this.progress = 1
    } catch (error) {
      this.status = 'error'
      this.lastError = { code: 'updater_download_failed', message: describe(error) }
      log.warn('下载更新失败', error)
    }
    this.emitChanged()
    return this.state()
  }

  /** 安装更新并重启。 */
  async install(): Promise<{ restartRequired: boolean }> {
    try {
      const { autoUpdater } = await import('electron-updater')
      this.restartRequired = true
      this.emitChanged()
      setImmediate(() => autoUpdater.quitAndInstall(false, true))
      return { restartRequired: true }
    } catch (error) {
      this.status = 'error'
      this.lastError = { code: 'updater_install_failed', message: describe(error) }
      this.emitChanged()
      throw new AppError('updater_install_failed', describe(error), { cause: error })
    }
  }

  /** 取消更新。 */
  cancel(): { cancelled: boolean } {
    this.status = 'idle'
    this.progress = 0
    this.emitChanged()
    return { cancelled: true }
  }

  /** 确认公告。 */
  async acknowledge(announcementId?: string): Promise<UpdaterState> {
    if (announcementId && this.notice.announcementId && announcementId !== this.notice.announcementId) {
      throw new AppError('updater_announcement_id_invalid', '公告 ID 与当前公告不一致')
    }
    this.notice.acknowledged = true
    this.notice.acknowledgeDialogRequired = false
    await this.persistNotice()
    this.emitChanged()
    return this.state()
  }

  /** 确认弹窗（显式确认关闭）。 */
  async acknowledgeDialog(): Promise<UpdaterState> {
    this.notice.acknowledged = true
    this.notice.acknowledgeDialogRequired = false
    await this.persistNotice()
    this.emitChanged()
    return this.state()
  }

  /** 关闭更新公告。 */
  async dismissNotice(): Promise<UpdaterState> {
    this.notice.noticeDismissed = true
    await this.persistNotice()
    this.emitChanged()
    return this.state()
  }

  /** 故障恢复：重置状态并重新检查。 */
  async recover(): Promise<UpdaterState> {
    this.status = 'idle'
    this.progress = 0
    this.restartRequired = false
    this.lastError = null
    this.emitChanged()
    return this.check()
  }

  /** 状态快照。 */
  snapshot(): UpdaterState {
    return this.state()
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
