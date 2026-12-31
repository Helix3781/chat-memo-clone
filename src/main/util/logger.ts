import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { diagnosticsDir } from './paths'

/**
 * 轻量日志器：同时写 stdout 与诊断目录下的滚动日志文件。
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }

const MIN_LEVEL: LogLevel = (process.env.CHATMEMO_LOG_LEVEL as LogLevel) || 'info'

let logFile: string | null = null

function logFilePath(): string | null {
  if (logFile) return logFile
  try {
    const dir = diagnosticsDir()
    mkdirSync(dir, { recursive: true })
    logFile = join(dir, 'chatmemo.log')
    return logFile
  } catch {
    return null
  }
}

function write(level: LogLevel, scope: string, message: string, extra?: unknown): void {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[MIN_LEVEL]) return
  const stamp = new Date().toISOString()
  const line = `[${stamp}] ${level.toUpperCase().padEnd(5)} [${scope}] ${message}`
  const sink = level === 'error' || level === 'warn' ? console.error : console.log
  if (extra === undefined) sink(line)
  else sink(line, extra)
  const file = logFilePath()
  if (!file) return
  try {
    appendFileSync(file, extra === undefined ? `${line}\n` : `${line} ${safeStringify(extra)}\n`, 'utf8')
  } catch {
    /* 日志失败不应影响主流程 */
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export interface Logger {
  debug(message: string, extra?: unknown): void
  info(message: string, extra?: unknown): void
  warn(message: string, extra?: unknown): void
  error(message: string, extra?: unknown): void
  child(scope: string): Logger
}

export function createLogger(scope: string): Logger {
  return {
    debug: (message, extra) => write('debug', scope, message, extra),
    info: (message, extra) => write('info', scope, message, extra),
    warn: (message, extra) => write('warn', scope, message, extra),
    error: (message, extra) => write('error', scope, message, extra),
    child: (sub) => createLogger(`${scope}:${sub}`)
  }
}

export const logger = createLogger('chatmemo')
