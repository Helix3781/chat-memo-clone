#!/usr/bin/env node
/** 直接实测 search 的 LIKE 回退是否命中种子数据。用法：node scripts/test-like.mjs <db> */
import { DatabaseSync } from 'node:sqlite'
const dbPath = process.argv[2]
if (!dbPath) { console.error('用法: node scripts/test-like.mjs <db>'); process.exit(1) }
const db = new DatabaseSync(dbPath)

const run = (sql, params) => db.prepare(sql).all(...params)

// 1. FTS5 路径（4 字词）
const fts = run(
  `SELECT rowid, channel_id, thread_id, title FROM conversations
   WHERE rowid IN (SELECT rowid FROM conversation_search WHERE conversation_search MATCH ?)
   ORDER BY last_active_at DESC LIMIT 30 OFFSET 0`,
  ['"异步编程"']
)
console.log('FTS5 "异步编程" 命中:', fts.length, JSON.stringify(fts.map(r => r.title)))

// 2. LIKE 回退路径（2 字词），与 library-service.search 里的 SQL 一致
const like = '%异步%'
const likeWhere = `(c.title LIKE ? ESCAPE '\\' OR c.text LIKE ? ESCAPE '\\')`
const rows = run(
  `SELECT c.channel_id, c.thread_id, c.title FROM conversations c WHERE ${likeWhere}
   ORDER BY c.last_active_at DESC LIMIT 30 OFFSET 0`,
  [like, like]
)
console.log('LIKE "异步" 命中:', rows.length, JSON.stringify(rows.map(r => r.title)))

// 3. LIKE 用 seed 正文里另一个词
const like2 = '%SQLite%'
const rows2 = run(
  `SELECT c.channel_id, c.thread_id, c.title FROM conversations c WHERE ${likeWhere}`,
  [like2, like2]
)
console.log('LIKE "SQLite" 命中:', rows2.length, JSON.stringify(rows2.map(r => r.title)))

db.close()
