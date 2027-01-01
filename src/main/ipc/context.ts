import type { DatabaseService } from '../db'
import type { AccountService } from '../services/account-service'
import type { BrowserConnectionService } from '../services/browser-connection-service'
import type { EntitlementService } from '../services/entitlement-service'
import type { ImportService } from '../services/import-service'
import type { LibraryService } from '../services/library-service'
import type { McpService } from '../services/mcp-service'
import type { OpenVikingService } from '../services/openviking-service'
import type { AutoSyncService } from '../services/auto-sync-service'
import type { ModelConnectionService } from '../services/model-connection-service'
import type { RecallService } from '../services/recall-service'
import type { SettingsService } from '../services/settings-service'
import type { UpdaterService } from '../services/updater-service'

/**
 * 主进程共享上下文：各 IPC 域模块通过它访问服务。
 */
export interface AppContext {
  database: DatabaseService
  library: LibraryService
  recall: RecallService
  imports: ImportService
  browser: BrowserConnectionService
  model: ModelConnectionService
  autoSync: AutoSyncService
  openviking: OpenVikingService
  mcp: McpService
  updater: UpdaterService
  account: AccountService
  entitlement: EntitlementService
  settings: SettingsService
  /** 主窗口（用于 focus / show）。 */
  getMainWindow(): Electron.BrowserWindow | null
  /** 托盘窗口。 */
  getTrayWindow(): Electron.BrowserWindow | null
  /** 请求退出。 */
  requestQuit(): void
}
