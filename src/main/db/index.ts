import { mkdirSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { databasePath } from '../util/paths'
import { createLogger } from '../util/logger'
import { AppError } from '../util/errors'
import { SCHEMA_STATEMENTS, SCHEMA_VERSION } from './schema'
import { getSqliteDriver, type SqliteDatabase } from './sqlite-driver'

const log = createLogger('db')

/**
 * 数据库服务（SQLite，WAL 模式，数据目录 `~/.chatmemo`）。
 *
 * 后端由 `sqlite-driver` 适配层动态探测：Node 24 用原生 `node:sqlite`；
 * Electron 33 内置 Node 20.x 不暴露 `node:sqlite`，自动回退 `node-sqlite3-wasm`。
 */

export type { SqliteDatabase }

export interface DatabaseServiceOptions {
  /** 数据库文件路径，缺省为 `~/.chatmemo/chatmemo.sqlite3`。 */
  file?: string
  /** 只读打开。 */
  readonly?: boolean
}

export class DatabaseService {
  readonly file: string
  private db: SqliteDatabase | null = null

  constructor(options: DatabaseServiceOptions = {}) {
    this.file = options.file ?? databasePath()
  }

  /** 打开（幂等）。 */
  open(): SqliteDatabase {
    if (this.db) return this.db
    mkdirSync(dirname(this.file), { recursive: true })
    const driver = getSqliteDriver()
    const db = driver.open(this.file)
    // 日志模式：原生 node:sqlite 用 WAL；node-sqlite3-wasm 无法可靠地重开已是
    // WAL 模式的库（第二次启动会 SQLite3Error），故 wasm 一律用默认 DELETE，
    // 保证应用可反复重启、数据跨启动持久。
    const journalMode = driver.name === 'node:sqlite' ? 'WAL' : 'DELETE'
    db.exec(`PRAGMA journal_mode = ${journalMode}`)
    db.exec('PRAGMA foreign_keys = ON')
    db.exec('PRAGMA synchronous = NORMAL')
    db.exec('PRAGMA busy_timeout = 5000')
    this.db = db
    this.initialize()
    log.info(`数据库已打开：${this.file}（驱动 ${driver.name}）`)
    return db
  }

  /** 取得连接（未打开则先打开）。 */
  get handle(): SqliteDatabase {
    return this.db ?? this.open()
  }

  /** 建表 / 建索引 / 建触发器。 */
  initialize(): void {
    const db = this.handle
    for (const statement of SCHEMA_STATEMENTS) {
      try {
        db.exec(statement)
      } catch (error) {
        throw new AppError('storage_failed', `数据库结构初始化失败：${statement.slice(0, 40)}…`, {
          cause: error
        })
      }
    }
    this.ensureColumns()
  }

  /** 兼容旧库：补齐后加的列。 */
  private ensureColumns(): void {
    const db = this.handle
    const columns = new Set(
      (db.prepare('PRAGMA table_info(conversations)').all() as Array<{ name: string }>).map((c) => c.name)
    )
    if (!columns.has('input_version')) db.exec('ALTER TABLE conversations ADD COLUMN input_version TEXT')
    if (!columns.has('image_names')) db.exec('ALTER TABLE conversations ADD COLUMN image_names TEXT')
    for (const column of ['text', 'title_search', 'text_search']) {
      if (!columns.has(column)) {
        db.exec(`ALTER TABLE conversations ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`)
      }
    }
  }

  /** 执行一条不返回结果的语句。 */
  exec(sql: string): void {
    this.handle.exec(sql)
  }

  /** 事务包装。 */
  transaction<T>(fn: (db: SqliteDatabase) => T): T {
    const db = this.handle
    db.exec('BEGIN')
    try {
      const result = fn(db)
      db.exec('COMMIT')
      return result
    } catch (error) {
      try {
        db.exec('ROLLBACK')
      } catch {
        /* 回滚失败时保留原始异常 */
      }
      throw error
    }
  }

  /** 当前 schema 版本。 */
  schemaVersion(): number {
    return SCHEMA_VERSION
  }

  /** 数据库文件大小（字节）。 */
  sizeBytes(): number {
    try {
      return statSync(this.file).size
    } catch {
      return 0
    }
  }

  /** 关闭连接。 */
  close(): void {
    if (!this.db) return
    try {
      this.db.close()
    } catch (error) {
      log.warn('关闭数据库失败', error)
    }
    this.db = null
  }
}

/** 进程级单例。 */
let singleton: DatabaseService | null = null

export function getDatabase(): DatabaseService {
  if (!singleton) singleton = new DatabaseService()
  return singleton
}

export function closeDatabase(): void {
  singleton?.close()
  singleton = null
}
