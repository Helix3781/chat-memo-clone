/**
 * SQLite 驱动适配层。
 *
 * 原软件使用 `node:sqlite`（Node 22.5+ 内置的 `DatabaseSync`）。但
 * Electron 33 内置的 Node 20.x **不暴露** `node:sqlite`，静态 `import` 会在
 * 模块加载期直接抛 `ERR_UNKNOWN_BUILTIN_MODULE`，导致应用启动失败。
 *
 * 这里用 `createRequire` 同步探测：
 *   - Node 24 / 原生环境：`node:sqlite` 存在 → 用原生 `DatabaseSync`；
 *   - Electron 33 等环境：`node:sqlite` 缺失 → 回退到 `node-sqlite3-wasm`。
 *
 * 两套后端都暴露 `exec / prepare / run / all / get / close`，接口一致，
 * 差异仅在：wasm 的 `Statement.run/all/get` 只接受**单个** `values`
 * （数组或单值），而原生 `node:sqlite` 接受变长参数。Facade 把变长调用
 * 归一化为单个数组，对两种后端都安全。
 */

import { createRequire } from 'node:module'
import { rmSync } from 'node:fs'

const require = createRequire(import.meta.url)

/** 原生 node:sqlite 的 DatabaseSync（存在时的类型）。 */
interface NativeDatabase {
  exec(sql: string): void
  prepare(sql: string): NativeStatement
  close(): void
}
interface NativeStatement {
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint }
  all(...params: unknown[]): unknown[]
  get(...params: unknown[]): unknown
  close(): void
}

/** 驱动探测结果。 */
export interface SqliteDriver {
  /** 实际使用的后端名，用于日志。 */
  name: 'node:sqlite' | 'node-sqlite3-wasm'
  /** 打开一个数据库，返回统一 facade。 */
  open(file: string): SqliteDatabase
}

/** 统一数据库 facade 的语句接口。 */
export interface SqliteStatement {
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint }
  all(...params: unknown[]): unknown[]
  get(...params: unknown[]): unknown
  close(): void
}

/** 统一数据库 facade。 */
export interface SqliteDatabase {
  exec(sql: string): void
  prepare(sql: string): SqliteStatement
  close(): void
}

/** 把变长参数归一化为 wasm 能接受的单个 values。 */
function normalize(params: unknown[]): unknown[] | undefined {
  if (params.length === 0) return undefined
  if (params.length === 1) {
    // 单个值：若已是数组则透传，否则保持单值（wasm 两种都接受）
    return params[0] as unknown[]
  }
  return params
}

let cached: SqliteDriver | null = null

/** 探测并缓存驱动。同步执行，结果稳定。 */
export function getSqliteDriver(): SqliteDriver {
  if (cached) return cached

  // 优先原生 node:sqlite
  try {
    const native = require('node:sqlite') as { DatabaseSync: new (file: string) => NativeDatabase }
    if (native && typeof native.DatabaseSync === 'function') {
      cached = {
        name: 'node:sqlite',
        open(file: string): SqliteDatabase {
          const db = new native.DatabaseSync(file)
          return {
            exec: (sql: string) => db.exec(sql),
            prepare: (sql: string) => {
              const stmt = db.prepare(sql)
              return {
                run: (...params: unknown[]) => stmt.run(...params),
                all: (...params: unknown[]) => stmt.all(...params),
                get: (...params: unknown[]) => stmt.get(...params),
                close: () => stmt.close()
              }
            },
            close: () => db.close()
          }
        }
      }
      return cached
    }
  } catch {
    /* 原生不可用，落到 wasm */
  }

  // 回退 node-sqlite3-wasm
  const wasm = require('node-sqlite3-wasm') as {
    Database: new (file: string, options?: { readOnly?: boolean }) => WasmDatabase
  }
  if (!wasm || typeof wasm.Database !== 'function') {
    throw new Error('无可用 SQLite 驱动：node:sqlite 与 node-sqlite3-wasm 均不可用')
  }
  cached = {
    name: 'node-sqlite3-wasm',
    open(file: string): SqliteDatabase {
      // node-sqlite3-wasm 用 `<db>.lock` 目录实现跨进程文件锁。进程被强杀或异常
      // 退出后会残留过期锁目录，导致下次启动 "unable to open database file"。
      // 主进程已持有 Electron 单实例锁，此处若仍有锁目录，必然是过期的，清除之。
      try {
        rmSync(`${file}.lock`, { recursive: true, force: true })
      } catch {
        /* 锁目录不存在或无权限，交给驱动自身处理 */
      }
      const db = new wasm.Database(file)
      return {
        exec: (sql: string) => db.exec(sql),
        prepare: (sql: string) => {
          const stmt = db.prepare(sql)
          return {
            run: (...params: unknown[]) => {
              const values = normalize(params)
              const result = (values === undefined ? stmt.run() : stmt.run(values as never))
              return {
                changes: result.changes,
                lastInsertRowid: result.lastInsertRowid
              }
            },
            all: (...params: unknown[]) => {
              const values = normalize(params)
              return (values === undefined ? stmt.all() : stmt.all(values as never)) as unknown[]
            },
            get: (...params: unknown[]) => {
              const values = normalize(params)
              return (values === undefined ? stmt.get() : stmt.get(values as never)) ?? undefined
            },
            close: () => stmt.finalize()
          }
        },
        close: () => db.close()
      }
    }
  }
  return cached
}

/** wasm 后端的数据库/语句类型（仅用于内部类型标注）。 */
interface WasmDatabase {
  exec(sql: string): void
  prepare(sql: string): {
    run(values?: unknown): { changes: number; lastInsertRowid: number | bigint }
    all(values?: unknown): unknown[]
    get(values?: unknown): unknown
    finalize(): void
  }
  close(): void
}
