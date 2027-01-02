// 生成 Codex（.jsonl.zst 压缩 rollout、同名去重、子代理排除、thread_history_1.sqlite）与 OpenCode（opencode.db）夹具。
// 用法：node scripts/make-codex-opencode-fixtures.mjs（在 outputs/chatmemo-clone 下运行，Node 24+）
import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'
import { zstdCompressSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'

const projectRoot = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..')
const home = path.join(projectRoot, 'tmp', 'capture-fixtures', 'home')
const sessionsDir = path.join(home, '.codex', 'archived_sessions')
fs.mkdirSync(sessionsDir, { recursive: true })

const rolloutText = (id, userText, extra = {}) => {
  const rows = [
    { timestamp: '2025-06-19T10:00:00.000Z', type: 'session_meta', payload: { id, session_id: id, cwd: 'C:/fixture/codex', source: extra.source ?? 'cli' } },
    { timestamp: '2025-06-19T10:00:01.000Z', type: 'response_item', payload: { id: id + '-u1', type: 'message', role: 'user', content: [{ type: 'input_text', text: userText }] } },
    { timestamp: '2025-06-19T10:00:02.000Z', type: 'response_item', payload: { id: id + '-a1', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '回复：可以按步骤处理。' }] } }
  ]
  return rows.map((r) => JSON.stringify(r)).join('\n') + '\n'
}

// 1. 纯 .zst 压缩归档会话
fs.writeFileSync(
  path.join(sessionsDir, 'rollout-2025-06-19T10-00-00-cx01.jsonl.zst'),
  zstdCompressSync(Buffer.from(rolloutText('codex-zst-sess-1', '归档压缩里的快速排序问题'), 'utf8'))
)

// 2. 同目录同名 .jsonl 与 .jsonl.zst 同时存在 → 只取 .jsonl（2 轮而非重复）
fs.writeFileSync(
  path.join(sessionsDir, 'rollout-2025-06-19T10-01-00-dup1.jsonl'),
  rolloutText('codex-dedup-sess-1', '同名压缩与明文去重测试', 'utf8')
)
fs.writeFileSync(
  path.join(sessionsDir, 'rollout-2025-06-19T10-01-00-dup1.jsonl.zst'),
  zstdCompressSync(Buffer.from(rolloutText('codex-dedup-sess-1', '同名压缩与明文去重测试'), 'utf8'))
)

// 3. 子代理 rollout → 必须跳过且不算不可读
fs.writeFileSync(
  path.join(sessionsDir, 'rollout-2025-06-19T10-02-00-sub1.jsonl'),
  rolloutText('codex-subagent-ignore', '子代理内部消息不应出现在资料库', { source: { subagent: { thread_id: 'parent-1' } } })
)

// 4. Codex thread_history_1.sqlite：含一个磁盘上无 rollout 的独有线程 + 一条非消息项（reasoning 不应入库）
const codexDir = path.join(home, '.codex')
const thDbPath = path.join(codexDir, 'thread_history_1.sqlite')
if (fs.existsSync(thDbPath)) fs.rmSync(thDbPath)
const thDb = new DatabaseSync(thDbPath)
thDb.exec(`CREATE TABLE thread_items (
  thread_id TEXT, item_id TEXT, item_type TEXT, item_json TEXT,
  created_at_ms INTEGER, rollout_ordinal INTEGER, updated_at_ordinal INTEGER
)`)
const insTh = thDb.prepare('INSERT INTO thread_items VALUES (?, ?, ?, ?, ?, ?, ?)')
insTh.run('codex-th-only-1', 'th-u1', 'userMessage', JSON.stringify({ type: 'userMessage', id: 'th-u1', content: [{ type: 'text', text: 'thread_history 独有的记忆检索讨论' }] }), 1790001000000, 1, 1)
insTh.run('codex-th-only-1', 'rs-1', 'reasoning', JSON.stringify({ type: 'reasoning', id: 'rs-1', summary: ['不应入库的思考'] }), 1790001000500, 2, 2)
insTh.run('codex-th-only-1', 'th-a1', 'agentMessage', JSON.stringify({ type: 'agentMessage', id: 'th-a1', text: '可以走 MCP recall 检索历史' }), 1790001001000, 3, 3)
thDb.close()

// 5. OpenCode opencode.db：user.text + assistant.content（含 reasoning 与 text 块）
const ocDir = path.join(home, '.local', 'share', 'opencode')
fs.mkdirSync(ocDir, { recursive: true })
const ocDbPath = path.join(ocDir, 'opencode.db')
if (fs.existsSync(ocDbPath)) fs.rmSync(ocDbPath)
const ocDb = new DatabaseSync(ocDbPath)
ocDb.exec(`
  CREATE TABLE session_v2 (id TEXT PRIMARY KEY, title TEXT, time_created INTEGER, time_updated INTEGER);
  CREATE TABLE session_message (id TEXT, session_id TEXT, type TEXT, seq INTEGER, time_created INTEGER, data TEXT);
`)
ocDb.prepare('INSERT INTO session_v2 VALUES (?, ?, ?, ?)').run('ses_db_1', 'Vite 数据库采集会话', 1790002000000, 1790002002000)
const insOc = ocDb.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)')
insOc.run('om-u1', 'ses_db_1', 'user', 1, 1790002000000, JSON.stringify({ text: 'Vite 数据库会话如何接入？' }))
insOc.run('om-a1', 'ses_db_1', 'assistant', 2, 1790002001000, JSON.stringify({ content: [{ type: 'reasoning', text: '内部推理不应入库' }, { type: 'text', text: 'Vite 可以通过配置插件接入。' }] }))
ocDb.close()

console.log('Codex & OpenCode fixtures written to', home)
