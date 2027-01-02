#!/usr/bin/env node
/**
 * 采集链路真实验证：各 AI 渠道 抓取 → 归一化 → 落库 → 检索。
 *
 * - 不依赖 Electron：直接 import src 下的 TS 采集器（node 24 原生 type stripping
 *   + scripts/capture-hooks.mjs 解析钩子）。
 * - 不依赖本机真实 AI 客户端：数据根指向 tmp/capture-fixtures/home（合成数据，
 *   格式仿照各家客户端真实落盘结构）。
 * - 落库 / 检索走真实的 library-service（node:sqlite + FTS5 trigram）。
 *
 * 用法：node scripts/verify-capture.mjs
 */

import { register } from 'node:module'
import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// library-service 等模块用了 TS 参数属性（strip-only 模式不支持），需要 transform-types。
// 若当前进程没带该 flag，则带 flag 重启自身。
if (!process.execArgv.includes('--experimental-transform-types')) {
  const rerun = spawnSync(
    process.execPath,
    ['--experimental-transform-types', ...process.argv.slice(1)],
    { stdio: 'inherit', env: process.env }
  )
  process.exit(rerun.status ?? rerun.code ?? 0)
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(scriptDir, '..')

const fixtureRoot = path.join(projectRoot, 'tmp', 'capture-fixtures', 'home')
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatmemo-capture-'))
const dbFile = path.join(dataDir, 'chatmemo.sqlite3')

// 必须在动态 import 采集器之前设置（roots()/paths() 在调用时读取）
process.env.CHATMEMO_SOURCE_ROOT = fixtureRoot
process.env.CHATMEMO_DATA_DIR = dataDir

register('./capture-hooks.mjs', import.meta.url)

const { runSource, runAllSources, listSources } = await import('../src/main/sources/index.ts')
const { LibraryService } = await import('../src/main/services/library-service.ts')
const schema = await import('../src/main/db/schema.ts')

const db = new DatabaseSync(dbFile)
for (const name of [
  'CREATE_CONVERSATIONS_TABLE', 'CREATE_TURNS_TABLE', 'CREATE_CONVERSATION_LIST_EVENTS_TABLE',
  'CREATE_INGESTION_EVENTS_TABLE', 'CREATE_RECALL_CALLERS_TABLE', 'CREATE_RECALL_CONTEXTS_TABLE',
  'CREATE_RECALL_DELIVERIES_TABLE', 'CREATE_CONVERSATION_SEARCH_TABLE',
  'CREATE_CONVERSATIONS_SEARCH_INSERT_TRIGGER', 'CREATE_CONVERSATIONS_SEARCH_DELETE_TRIGGER',
  'CREATE_CONVERSATIONS_SEARCH_UPDATE_TRIGGER', 'CREATE_RECALL_DELIVERIES_REQUEST_INDEX',
  'CREATE_RECALL_DELIVERIES_COMMITTED_INDEX'
]) {
  db.exec(schema[name])
}

/** 用与 DatabaseService 相同的最小接口包住 node:sqlite 句柄。 */
const library = new LibraryService({
  handle: db,
  transaction: (fn) => fn()
})

/** 每个渠道的期望：会话数、threadId 集合、每个会话的轮次数、检索关键词。 */
const EXPECTATIONS = {
  chatgpt: {
    threadIds: ['chatgpt-conv-1', 'chatgpt-conv-2', 'chatgpt-conv-3'],
    turnCounts: { 'chatgpt-conv-1': 2, 'chatgpt-conv-2': 2, 'chatgpt-conv-3': 2 },
    keyword: '量子纠缠',
    searchableThreadIds: ['chatgpt-conv-1']
  },
  claude: {
    threadIds: ['claude-conv-1', 'abc-123'],
    turnCounts: { 'claude-conv-1': 2, 'abc-123': 2 },
    keyword: 'CrashLoopBackOff',
    searchableThreadIds: ['claude-conv-1']
  },
  gemini: {
    threadIds: ['gemini-conv-1'],
    turnCounts: { 'gemini-conv-1': 2 },
    keyword: '叶绿体'
  },
  codex: {
    threadIds: ['rollout-a1b2c3', 'codex-zst-sess-1', 'codex-dedup-sess-1', 'codex-th-only-1'],
    turnCounts: { 'rollout-a1b2c3': 2, 'codex-zst-sess-1': 2, 'codex-dedup-sess-1': 2, 'codex-th-only-1': 2 },
    keyword: '快速排序',
    searchableThreadIds: ['rollout-a1b2c3', 'codex-zst-sess-1'],
    forbiddenThreadIds: ['codex-subagent-ignore']
  },
  cursor_user: {
    threadIds: ['composer-9'],
    turnCounts: { 'composer-9': 2 },
    keyword: 'async'
  },
  deepseek: {
    threadIds: ['deepseek-conv-1'],
    turnCounts: { 'deepseek-conv-1': 2 },
    keyword: '斐波那契'
  },
  kimi: {
    threadIds: ['kimi-conv-1', 'kimi-conv-2'],
    turnCounts: { 'kimi-conv-1': 2, 'kimi-conv-2': 2 },
    keyword: '氦-3',
    searchableThreadIds: ['kimi-conv-1']
  },
  qwen: {
    threadIds: ['qwen-conv-1'],
    turnCounts: { 'qwen-conv-1': 2 },
    keyword: '周报邮件'
  },
  doubao: {
    threadIds: ['chats'],
    turnCounts: { chats: 2 },
    keyword: '戚风蛋糕'
  },
  'grok-bot': {
    threadIds: ['grok-conv-1'],
    turnCounts: { 'grok-conv-1': 2 },
    keyword: '移居火星'
  },
  yuanbao: {
    threadIds: ['yuanbao-conv-1'],
    turnCounts: { 'yuanbao-conv-1': 2 },
    keyword: '七言绝句'
  },
  antigravity: {
    threadIds: ['session-1'],
    turnCounts: { 'session-1': 2 },
    keyword: '构建失败'
  },
  workbuddy: {
    threadIds: ['workbuddy-conv-1'],
    turnCounts: { 'workbuddy-conv-1': 2 },
    keyword: '会议纪要'
  },
  zcode: {
    threadIds: ['zcode-sess-1'],
    turnCounts: { 'zcode-sess-1': 2 },
    keyword: 'rebase'
  },
  opencode: {
    threadIds: ['ses_1', 'ses_db_1'],
    turnCounts: { 'ses_1': 2, 'ses_db_1': 2 },
    keyword: 'Vite'
  },
  'claude-code': {
    threadIds: ['cc-sess-1'],
    turnCounts: { 'cc-sess-1': 2 },
    keyword: '验证码'
  },
  'deepseek-harness': {
    threadIds: ['dsh-sess-1', 'dsh-zstd-sess-1'],
    turnCounts: { "dsh-sess-1": 2, "dsh-zstd-sess-1": 2 },
    keyword: '深度搜索'
  },
  'qwen-work': {
    threadIds: ['qw-1'],
    turnCounts: { 'qw-1': 2 },
    keyword: 'OKR'
  },
  'google-ai-mode': {
    threadIds: ['gaim-1'],
    turnCounts: { 'gaim-1': 2 },
    keyword: '光谱'
  },
  'chatgpt-web-import': {
    threadIds: ['web-chatgpt-1', 'web-chatgpt-2'],
    turnCounts: { 'web-chatgpt-1': 2, 'web-chatgpt-2': 2 },
    keyword: 'mapping',
    searchableThreadIds: ['web-chatgpt-1'],
    /** 这些 threadId 属于其他渠道的 Downloads 文件，绝不能被本渠道抓走。 */
    forbiddenThreadIds: ['web-deepseek-x']
  },
  'deepseek-web-import': {
    threadIds: ['web-deepseek-1', 'web-deepseek-2', 'web-deepseek-x'],
    turnCounts: { 'web-deepseek-1': 2, 'web-deepseek-2': 2, 'web-deepseek-x': 2 },
    keyword: '网页导出',
    searchableThreadIds: ['web-deepseek-1'],
    forbiddenThreadIds: ['web-chatgpt-1', 'web-chatgpt-2']
  }
}

let pass = 0
let fail = 0
const failures = []
const results = []

function check(label, condition, detail = '') {
  if (condition) {
    pass += 1
  } else {
    fail += 1
    failures.push(`${label}${detail ? ` — ${detail}` : ''}`)
  }
}

const allChannelIds = listSources().map((s) => s.id)
check('渠道数量与 EXPECTATIONS 一致', allChannelIds.length === Object.keys(EXPECTATIONS).length,
  `listSources=${allChannelIds.length} expectations=${Object.keys(EXPECTATIONS).length}`)
for (const id of allChannelIds) {
  check(`EXPECTATIONS 覆盖渠道 ${id}`, Boolean(EXPECTATIONS[id]))
}

for (const channel of allChannelIds) {
  const expect = EXPECTATIONS[channel]
  const label = `[${channel}]`
  let conversations = []
  let ok = true
  try {
    conversations = await runSource(channel)
  } catch (error) {
    ok = false
    check(`${label} runSource 不抛异常`, false, String(error?.message ?? error))
    results.push({ channel, scanned: 0, saved: 0, listed: 0, searched: false, ok: false })
    continue
  }

  check(`${label} 扫描并解析出会话`, conversations.length === expect.threadIds.length,
    `期望 ${expect.threadIds.length}，实际 ${conversations.length}`)

  const convByThread = new Map(conversations.map((c) => [c.threadId, c]))
  for (const threadId of expect.threadIds) {
    const conv = convByThread.get(threadId)
    check(`${label} threadId ${threadId} 存在`, Boolean(conv))
    if (!conv) continue
    check(`${label} ${threadId} channelId 归一化`, conv.channelId === channel, conv.channelId)
    check(`${label} ${threadId} 轮次数`, conv.turns.length === expect.turnCounts[threadId],
      `期望 ${expect.turnCounts[threadId]}，实际 ${conv.turns.length}`)
    check(`${label} ${threadId} 轮次序号连续`, conv.turns.every((t, i) => t.index === i + 1))
    check(`${label} ${threadId} 轮次非空文本`, conv.turns.every((t) => typeof t.text === 'string' && t.text.trim().length > 0))
    check(`${label} ${threadId} 轮次角色合法`, conv.turns.every((t) => ['user', 'assistant', 'system', 'tool'].includes(t.role)))
    check(`${label} ${threadId} 首轮为用户`, conv.turns[0]?.role === 'user', conv.turns[0]?.role)
    check(`${label} ${threadId} 有非空标题`, typeof conv.title === 'string' && conv.title.trim().length > 0, conv.title)
    check(`${label} ${threadId} lastActiveAt 是 ISO`, !Number.isNaN(Date.parse(conv.lastActiveAt)), conv.lastActiveAt)
  }
  for (const banned of expect.forbiddenThreadIds ?? []) {
    check(`${label} 不串渠道抓到 ${banned}`, !convByThread.has(banned))
  }

  // 落库（library-service.saveConversation 真实路径）
  let saved = 0
  for (const conv of conversations) {
    try {
      library.saveConversation({
        channelId: conv.channelId,
        threadId: conv.threadId,
        title: conv.title,
        lastActiveAt: conv.lastActiveAt,
        turns: conv.turns
      })
      saved += 1
    } catch (error) {
      check(`${label} saveConversation ${conv.threadId}`, false, String(error?.message ?? error))
    }
  }

  // library:list 能查到
  const listed = library.list({ channelId: channel, limit: 100 })
  check(`${label} library:list 条数`, listed.length === expect.threadIds.length,
    `期望 ${expect.threadIds.length}，实际 ${listed.length}`)

  // library:search 能搜到（FTS5 trigram 关键词需 ≥3 字符）
  const searched = library.search({ query: expect.keyword, channelId: channel, limit: 50 })
  const searchHits = new Set(searched.items.map((item) => item.threadId))
  const mustHit = expect.searchableThreadIds ?? expect.threadIds
  const allFound = mustHit.every((threadId) => searchHits.has(threadId))
  check(`${label} library:search "${expect.keyword}" 命中全部会话`, allFound,
    `命中 [${[...searchHits].join(', ')}]`)

  results.push({ channel, scanned: conversations.length, saved, listed: listed.length, searched: allFound, ok })
  if (ok) pass += 1
  else fail += 1
}

// 全渠道重扫（真实 resync 路径：runAllSources + saveConversation）
const resync = await library.resync()
const totalExpected = Object.values(EXPECTATIONS).reduce((sum, e) => sum + e.threadIds.length, 0)
check('library:resync 全量重建后总数', library.list({ limit: 500 }).length === totalExpected,
  `期望 ${totalExpected}，实际 ${resync.saved}/${library.list({ limit: 500 }).length}`)

// 跨渠道检索：FTS5 全库搜索
const cross = library.search({ query: '量子纠缠', limit: 100 })
check('跨渠道检索命中 ChatGPT 会话', cross.items.some((item) => item.channelId === 'chatgpt' && item.threadId === 'chatgpt-conv-1'))

console.log('\n=== 采集链路验证结果 ===')
console.log('渠道                    抓取会话  落库  list  search  结果')
for (const r of results) {
  const name = r.channel.padEnd(22)
  const row = [
    name,
    String(r.scanned).padStart(4),
    String(r.saved).padStart(6),
    String(r.listed).padStart(6),
    String(r.searched).padStart(7),
    r.ok ? '✅ 通过' : '❌ 失败'
  ].join('  ')
  console.log(row)
}
console.log(`\nresync 重建: scanned=${resync.scanned} saved=${resync.saved}`)
console.log(`断言: ${pass} 通过, ${fail} 失败`)
if (failures.length) {
  console.log('\n失败明细:')
  for (const f of failures) console.log(`  - ${f}`)
}
console.log(`\n临时数据库: ${dbFile}`)

process.exitCode = fail > 0 ? 1 : 0
