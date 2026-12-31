#!/usr/bin/env node
/**
 * SQLite schema 校验脚本。
 *
 * 直接用 node:sqlite 建库并检查：
 * - 8 张表（7 实体表 + 1 个 FTS5 虚拟表）
 * - 3 个同步触发器
 * - recall_deliveries_committed 部分索引
 * - FTS5 trigram 分词可用
 *
 * 用法：node --experimental-sqlite scripts/verify-db-schema.mjs
 */

import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'
import os from 'node:os'

const scriptDir = path.dirname(url.fileURLToPath(import.meta.url))
const projectRoot = path.resolve(scriptDir, '..')

// 从 schema.ts 中提取建表语句（避免在脚本里重复一份 DDL）
const schemaFile = path.join(projectRoot, 'src/main/db/schema.ts')
const schemaSource = fs.readFileSync(schemaFile, 'utf8')

function extractConst(name) {
  const pattern = new RegExp(`export const ${name} = \`([\\s\\S]*?)\``)
  const match = schemaSource.match(pattern)
  if (!match) throw new Error(`schema.ts 中找不到 ${name}`)
  return match[1]
}

const statements = [
  'CREATE_CONVERSATIONS_TABLE',
  'CREATE_TURNS_TABLE',
  'CREATE_CONVERSATION_LIST_EVENTS_TABLE',
  'CREATE_INGESTION_EVENTS_TABLE',
  'CREATE_RECALL_CALLERS_TABLE',
  'CREATE_RECALL_CONTEXTS_TABLE',
  'CREATE_RECALL_DELIVERIES_TABLE',
  'CREATE_CONVERSATION_SEARCH_TABLE',
  'CREATE_CONVERSATIONS_SEARCH_INSERT_TRIGGER',
  'CREATE_CONVERSATIONS_SEARCH_DELETE_TRIGGER',
  'CREATE_CONVERSATIONS_SEARCH_UPDATE_TRIGGER',
  'CREATE_RECALL_DELIVERIES_REQUEST_INDEX',
  'CREATE_RECALL_DELIVERIES_COMMITTED_INDEX'
].map(extractConst)

const tmpFile = path.join(os.tmpdir(), `chatmemo-schema-${process.pid}.sqlite3`)
const db = new DatabaseSync(tmpFile)

for (const statement of statements) {
  db.exec(statement)
}

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all()
  .map((row) => row.name)
const triggers = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name")
  .all()
  .map((row) => row.name)
const indexes = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all()
  .map((row) => row.name)

const EXPECTED_TABLES = [
  'conversation_list_events',
  'conversation_search',
  'conversations',
  'ingestion_events',
  'recall_callers',
  'recall_contexts',
  'recall_deliveries',
  'turns'
]
const EXPECTED_TRIGGERS = [
  'conversations_search_delete',
  'conversations_search_insert',
  'conversations_search_update'
]
const EXPECTED_INDEXES = ['recall_deliveries_committed', 'recall_deliveries_request']

const missingTables = EXPECTED_TABLES.filter((t) => !tables.includes(t))
const missingTriggers = EXPECTED_TRIGGERS.filter((t) => !triggers.includes(t))
const missingIndexes = EXPECTED_INDEXES.filter((t) => !indexes.includes(t))

console.log(`表（${tables.length}）：${tables.join(', ')}`)
console.log(`触发器（${triggers.length}）：${triggers.join(', ')}`)
console.log(`索引（${indexes.length}）：${indexes.join(', ')}`)

// FTS5 trigram 验证
const ftsSql = db
  .prepare("SELECT sql FROM sqlite_master WHERE name = 'conversation_search'")
  .get()?.sql
console.log(`conversation_search DDL：${ftsSql}`)

// 触发器同步验证
db.exec(
  `INSERT INTO conversations (channel_id, thread_id, title, last_active_at, message_count, byte_size, text, title_search, text_search, input_version, image_names)
   VALUES ('chatgpt','t1','测试会话','2026-01-01T00:00:00Z',2,42,'hello trigram world','测试会话','hello trigram world','v1','[]')`
)
const hit = db
  .prepare("SELECT rowid FROM conversation_search WHERE conversation_search MATCH 'trigram'")
  .all()
console.log(`FTS5 trigram 命中：${JSON.stringify(hit)}`)

db.exec("UPDATE conversations SET title_search = '更新后的标题' WHERE thread_id = 't1'")
const afterUpdate = db
  .prepare("SELECT rowid FROM conversation_search WHERE conversation_search MATCH '更新后的标题'")
  .all()
console.log(`触发器 update 同步命中：${JSON.stringify(afterUpdate)}`)

db.exec("DELETE FROM conversations WHERE thread_id = 't1'")
const afterDelete = db
  .prepare("SELECT COUNT(*) AS c FROM conversation_search WHERE conversation_search MATCH '更新后的标题'")
  .get()
console.log(`触发器 delete 同步后剩余：${afterDelete.c}`)

// 部分索引验证
const committedIndexSql = db
  .prepare("SELECT sql FROM sqlite_master WHERE name = 'recall_deliveries_committed'")
  .get()?.sql
console.log(`recall_deliveries_committed DDL：${committedIndexSql}`)

db.close()
fs.rmSync(tmpFile, { force: true })
fs.rmSync(`${tmpFile}-wal`, { force: true })
fs.rmSync(`${tmpFile}-shm`, { force: true })

let failed = false
if (missingTables.length) {
  console.log(`\n❌ 缺少表：${missingTables.join(', ')}`)
  failed = true
}
if (missingTriggers.length) {
  console.log(`\n❌ 缺少触发器：${missingTriggers.join(', ')}`)
  failed = true
}
if (missingIndexes.length) {
  console.log(`\n❌ 缺少索引：${missingIndexes.join(', ')}`)
  failed = true
}
if (hit.length === 0 || afterUpdate.length === 0 || afterDelete.c !== 0) {
  console.log('\n❌ FTS5 触发器同步验证失败')
  failed = true
}
if (!ftsSql?.includes("tokenize = 'trigram'")) {
  console.log('\n❌ conversation_search 未使用 trigram 分词')
  failed = true
}

if (failed) process.exit(1)
console.log('\n✅ Schema 与规格 M3 一致：8 张表 + 3 个触发器 + 2 个索引，FTS5 trigram 正常。')
