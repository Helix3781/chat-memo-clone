#!/usr/bin/env node
/**
 * 给应用数据目录种子化一批真实会话，用于端到端 UI 验证。
 * 用法：node scripts/seed-data.mjs <dataDir>
 * 会在 <dataDir>/chatmemo.sqlite3 建库并插入 4 条跨渠道会话 + 每日活动。
 */
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'

const dataDir = process.argv[2]
if (!dataDir) {
  console.error('用法：node scripts/seed-data.mjs <dataDir>')
  process.exit(1)
}
fs.mkdirSync(dataDir, { recursive: true })
const dbPath = path.join(dataDir, 'chatmemo.sqlite3')

const scriptDir = path.dirname(url.fileURLToPath(import.meta.url))
const projectRoot = path.resolve(scriptDir, '..')
const schemaSource = fs.readFileSync(path.join(projectRoot, 'src/main/db/schema.ts'), 'utf8')
function ddl(name) {
  const m = schemaSource.match(new RegExp('export const ' + name + ' = `([\\s\\S]*?)`'))
  if (!m) throw new Error('missing ' + name)
  return m[1]
}
const db = new DatabaseSync(dbPath)
for (const n of [
  'CREATE_CONVERSATIONS_TABLE','CREATE_TURNS_TABLE','CREATE_CONVERSATION_LIST_EVENTS_TABLE',
  'CREATE_INGESTION_EVENTS_TABLE','CREATE_RECALL_CALLERS_TABLE','CREATE_RECALL_CONTEXTS_TABLE',
  'CREATE_RECALL_DELIVERIES_TABLE','CREATE_CONVERSATION_SEARCH_TABLE',
  'CREATE_CONVERSATIONS_SEARCH_INSERT_TRIGGER','CREATE_CONVERSATIONS_SEARCH_DELETE_TRIGGER',
  'CREATE_CONVERSATIONS_SEARCH_UPDATE_TRIGGER','CREATE_RECALL_DELIVERIES_REQUEST_INDEX',
  'CREATE_RECALL_DELIVERIES_COMMITTED_INDEX'
]) db.exec(ddl(n))

// 用默认 DELETE 日志模式写入：node-sqlite3-wasm 无法打开已处于 WAL 模式的库文件，
// 应用启动时会自行把 journal_mode 切到 WAL（等同全新创建），因此种子阶段保持 DELETE。
db.exec('PRAGMA journal_mode = DELETE')
db.exec('PRAGMA foreign_keys = ON')

function norm(s){ return String(s).normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim() }

const now = Date.now()
const iso = (ms) => new Date(ms).toISOString()
const conv = db.prepare(`
  INSERT INTO conversations (channel_id, thread_id, title, last_active_at, message_count, byte_size,
    text, title_search, text_search, input_version, image_names)
  VALUES (?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(channel_id, thread_id) DO UPDATE SET
    title=excluded.title,last_active_at=excluded.last_active_at,message_count=excluded.message_count,
    byte_size=excluded.byte_size,text=excluded.text,title_search=excluded.title_search,
    text_search=excluded.text_search,input_version=excluded.input_version,image_names=excluded.image_names`)
const turn = db.prepare(`INSERT INTO turns (chat, time, seq, activity) VALUES (?,?,?,?)`)

const seeds = [
  { ch:'claude', th:'s1', title:'React 状态管理选型', ms:6, body:'用户：我们该用 Zustand 还是 Redux 来管全局状态？\n助手：推荐 Zustand，API 简单、无需 Provider 包裹、支持 TypeScript。' },
  { ch:'deepseek', th:'s2', title:'Python 异步爬虫', ms:4, body:'用户：写个 aiohttp 异步爬虫示例。\n助手：用 asyncio.gather 并发抓取，注意限流与异常重试。' },
  { ch:'codex', th:'s3', title:'SQLite FTS5 全文检索', ms:3, body:'用户：SQLite 怎么做全文搜索？\n助手：用 FTS5 trigram 分词器，适合中英文混合短词检索。' },
  { ch:'workbuddy', th:'s4', title:'部署到 Kubernetes', ms:2, body:'用户：怎么把服务打包成容器部署到 K8s？\n助手：Dockerfile 多阶段构建，写 Deployment 与 Service 清单。' }
]
for (const s of seeds) {
  conv.run(s.ch, s.th, s.title, iso(now - Math.floor(Math.random()*86400000)), s.ms,
    Buffer.byteLength(s.body,'utf8'), s.body, norm(s.title), norm(s.body), '1.0', '[]')
  turn.run(`${s.ch}:${s.th}`, now, 1, JSON.stringify({ role:'user', text: s.body.slice(0,30) }))
}

// 种子化召回活动：首页"最近活动"卡片与活动详情弹窗的数据源
db.prepare('INSERT OR IGNORE INTO recall_callers (caller_id, name, icon_url) VALUES (?,?,?)').run('caller-test', 'ChatGPT', null)
db.prepare('INSERT OR IGNORE INTO recall_contexts (process_id, caller_id) VALUES (?,?)').run('proc-test-1', 'caller-test')
db.prepare('INSERT OR IGNORE INTO recall_contexts (process_id, caller_id) VALUES (?,?)').run('proc-test-2', 'caller-test')
const delivery = db.prepare('INSERT OR IGNORE INTO recall_deliveries (prepared_id, process_id, request_id, status, finalized_at, query, expanded_json, evidence_json, payload_hash) VALUES (?,?,?,?,?,?,?,?,?)')
delivery.run('prep-test-1', 'proc-test-1', 'req-test-1', 'committed', iso(now - 3600000), 'React 状态管理怎么选', '[]',
  JSON.stringify([{ channelId: 'claude', threadId: 's1', title: 'React 状态管理怎么选', text: '用户在比较 Zustand 与 Redux 的全局状态管理。', time: iso(now - 7200000) }]), 'hash-test-1')
delivery.run('prep-test-2', 'proc-test-2', 'req-test-2', 'committed', iso(now - 1800000), 'Python 异步编程示例', '[]',
  JSON.stringify([{ channelId: 'deepseek', threadId: 's2', title: 'Python 异步编程示例', text: '用户想写 aiohttp 异步抓取示例脚本。', time: iso(now - 2400000) }]), 'hash-test-2')

db.close()
console.log('已写入', seeds.length, '条会话 →', dbPath)
