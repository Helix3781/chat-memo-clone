/**
 * 外部客户端 SQLite 只读读取器（原生支持 WAL 模式库）。
 *
 * 优先级：node:sqlite（Node 24 测试环境原生内置）→ better-sqlite3（Electron 33 原生预编译二进制）。
 * 两者都是官方 SQLite C 实现，支持原生 WAL 文件锁，直接 `{ readonly: true }` 打开源库即可，
 * 不会修改源库、不留 `.lock` 目录、不需要复制大文件。
 * 不使用 node-sqlite3-wasm：其自定义 VFS 不支持 WAL 共享内存，打开 WAL 库会报 CANTOPEN。
 */
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import type { SqliteDatabase } from '../db/sqlite-driver'
import { createLogger } from '../util/logger'

const require = createRequire(import.meta.url)
const log = createLogger('sources')

let cachedBetterSqlite3: unknown = undefined

function openWithBetterSqlite3(file: string): SqliteDatabase {
  if (cachedBetterSqlite3 === undefined) {
    cachedBetterSqlite3 = require('better-sqlite3')
  }
  const Database = cachedBetterSqlite3 as new (path: string, opts?: { readonly?: boolean; fileMustExist?: boolean; timeout?: number }) => {
    pragma(sql: string): unknown
    prepare(sql: string): { all(...args: unknown[]): unknown[]; get(...args: unknown[]): unknown; run(...args: unknown[]): unknown }
    close(): void
  }
  const db = new Database(file, { readonly: true, fileMustExist: true, timeout: 3000 })
  try {
    db.pragma('query_only = ON')
    return {
      exec: () => {
        throw new Error('read-only connection')
      },
      prepare: (sql: string) => {
        const stmt = db.prepare(sql)
        return {
          run: () => {
            throw new Error('read-only statement')
          },
          all: (...params: unknown[]) => stmt.all(...params),
          get: (...params: unknown[]) => stmt.get(...params),
          close: () => {}
        }
      },
      close: () => db.close()
    }
  } catch (err) {
    db.close()
    throw err
  }
}

function openWithNodeSqlite(file: string): SqliteDatabase | undefined {
  try {
    const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string, opts?: { readOnly?: boolean }) => { prepare(sql: string): { all(...args: unknown[]): unknown[]; get(...args: unknown[]): unknown; close?: () => void }; close(): void } }
    const db = new DatabaseSync(file, { readOnly: true })
    return {
      exec: () => {
        throw new Error('read-only connection')
      },
      prepare: (sql: string) => {
        const stmt = db.prepare(sql)
        return {
          run: () => {
            throw new Error('read-only statement')
          },
          all: (...params: unknown[]) => stmt.all(...params),
          get: (...params: unknown[]) => stmt.get(...params),
          close: () => stmt.close?.()
        }
      },
      close: () => db.close()
    }
  } catch {
    return undefined
  }
}

export function withReadOnlySqlite<T>(dbPath: string, fn: (db: SqliteDatabase) => T): T | undefined {
  if (!existsSync(dbPath)) return undefined
  let db: SqliteDatabase | undefined
  try {
    db = openWithNodeSqlite(dbPath) ?? openWithBetterSqlite3(dbPath)
    return fn(db)
  } catch (error) {
    log.warn(`读取外部 SQLite 数据源失败：${dbPath}`, error)
    return undefined
  } finally {
    if (db) {
      try {
        db.close()
      } catch {
        // 忽略关闭异常
      }
    }
  }
}
