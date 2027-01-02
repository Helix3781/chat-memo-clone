import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { mkdirSync } from 'node:fs'

/**
 * 数据目录与路径工具。
 *
 * 数据目录固定为 `~/.chatmemo`（与原软件一致），可由 `CHATMEMO_DATA_DIR` 覆盖，
 * 便于测试与多实例隔离。
 */

export const APP_DATA_DIR_NAME = '.chatmemo'

/** 解析数据目录根路径。 */
export function dataRoot(): string {
  const override = process.env.CHATMEMO_DATA_DIR
  if (override && override.trim()) return resolve(override.trim())
  return join(homedir(), APP_DATA_DIR_NAME)
}

/** 数据库文件路径。 */
export function databasePath(): string {
  return join(dataRoot(), 'chatmemo.sqlite3')
}

/** 资料库附件（图片等）目录。 */
export function libraryAssetsDir(): string {
  return join(dataRoot(), 'library')
}

/** 导入文件暂存目录。 */
export function importStagingDir(): string {
  return join(dataRoot(), 'imports')
}

/** 诊断日志目录。 */
export function diagnosticsDir(): string {
  return join(dataRoot(), 'diagnostics')
}

/** 设置持久化文件。 */
export function settingsPath(): string {
  return join(dataRoot(), 'settings.json')
}

/** 账号凭据存储路径。 */
export function accountVaultPath(): string {
  return join(dataRoot(), 'account.json')
}

/** 浏览器连接绑定存储路径。 */
export function browserBindingPath(): string {
  return join(dataRoot(), 'browser-binding.json')
}

/** 模型连接凭据存储路径。 */
export function modelCredentialPath(): string {
  return join(dataRoot(), 'model-credentials.json')
}

/** 启动项状态文件。 */
export function startupStatePath(): string {
  return join(dataRoot(), 'startup.json')
}

/** 引导状态文件。 */
export function onboardingStatePath(): string {
  return join(dataRoot(), 'onboarding.json')
}

/** 远程 MCP 令牌存储路径。 */
export function remoteMcpStorePath(): string {
  return join(dataRoot(), 'remote-mcp.json')
}

/** 本地 MCP 客户端配置文件路径（`mcp.json`）。 */
export function localMcpConfigPath(): string {
  return join(dataRoot(), 'mcp.json')
}

/** 本地 MCP 已接入的本机 AI 目标（互通开关状态）。 */
export function localMcpTargetsPath(): string {
  return join(dataRoot(), 'mcp-targets.json')
}

/** 跨 AI 精准接续（handoff）记录目录。 */
export function handoffsDir(): string {
  return join(dataRoot(), 'handoffs')
}

export function handoffsStorePath(): string {
  return join(handoffsDir(), 'handoffs.json')
}

/** 采集来源扫描缓存目录。 */
export function sourceScanCacheDir(): string {
  return join(dataRoot(), 'source-scan-cache')
}

/** 采集来源历史同步状态目录。 */
export function sourceSyncStateDir(): string {
  return join(dataRoot(), 'source-sync')
}

/** 遥测日志目录。 */
export function telemetryDir(): string {
  return join(dataRoot(), 'telemetry')
}

/** 确保目录存在（幂等）。 */
export function ensureDir(dir: string): string {
  mkdirSync(dir, { recursive: true })
  return dir
}

/** 确保数据目录下的一组子目录存在。 */
export function ensureDataDirs(): void {
  ensureDir(dataRoot())
  ensureDir(libraryAssetsDir())
  ensureDir(importStagingDir())
  ensureDir(diagnosticsDir())
  ensureDir(handoffsDir())
  ensureDir(sourceScanCacheDir())
  ensureDir(sourceSyncStateDir())
  ensureDir(telemetryDir())
}
