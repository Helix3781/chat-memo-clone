/**
 * 精准跨 AI 接续（handoff）：
 * 把「某一条具体会话记录 + 锚点轮次」绑定到 handoff_id，
 * 由目标 Agent 通过 chatmemo MCP 的 `get_conversation` 精确读取该记录并接着最后一轮继续，
 * 同时支持直接跳转到本机 CLI / 网页 AI。
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { stripSystemInjection } from '@shared/text'
import { ensureDir, handoffsDir, handoffsStorePath } from '../util/paths'
import type { ConversationDetail, Turn } from '@shared/types'

export interface HandoffRecord {
  id: string
  channelId: string
  threadId: string
  /** `channelId:threadId`，与 MCP list_conversations 的会话 ID 一致。 */
  conversationId: string
  title: string
  platform: string
  /** 锚点：该记录当前最后一轮的序号，目标 AI 从这一轮之后接着聊。 */
  anchorTurn: number
  lastActiveAt: string
  targetId: string
  prompt: string
  createdAt: string
}

export interface HandoffLaunchResult {
  ok: boolean
  handoffId: string
  conversationId: string
  targetLabel: string
  prompt: string
  method: 'cli' | 'web' | 'clipboard'
  command?: string
  webUrl?: string
  error?: string
}

/** 各本机 CLI 的候选可执行名与已知安装位置（仅白名单，不接受用户任意命令）。 */
const CLI_CANDIDATES: Record<string, { names: string[]; knownPaths?: string[] }> = {
  'claude-code': {
    names: ['claude.cmd', 'claude.exe', 'claude'],
    knownPaths: [
      join(homedir(), '.claude', 'local', 'claude.cmd'),
      join(homedir(), 'AppData', 'Roaming', 'npm', 'claude.cmd')
    ]
  },
  codex: {
    names: ['codex.cmd', 'codex.exe', 'codex'],
    knownPaths: [join(homedir(), 'AppData', 'Roaming', 'npm', 'codex.cmd')]
  },
  workbuddy: {
    names: ['workbuddy.cmd', 'workbuddy.exe', 'workbuddy'],
    knownPaths: [join(homedir(), '.local', 'bin', 'workbuddy.cmd')]
  },
  'deepseek-harness': { names: ['dsh.cmd', 'dsh.exe', 'dsh'] },
  zcode: { names: ['zcode.cmd', 'zcode.exe', 'zcode'] },
  antigravity: {
    names: ['agy.cmd', 'agy.exe', 'agy'],
    knownPaths: [join(homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.cmd')]
  },
  'qwen-work': { names: ['qwen.cmd', 'qwen.exe', 'qwen'] }
}

/** 网页型 AI 的直达入口（跳转后用剪贴板投递精准接续提示词）。 */
const WEB_URLS: Record<string, string> = {
  chatgpt: 'https://chatgpt.com/',
  claude: 'https://claude.ai/',
  gemini: 'https://gemini.google.com/app',
  'grok-bot': 'https://grok.com/'
}

function safeSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]/g, '_')
}

function clip(value: string, max: number): string {
  const clean = stripSystemInjection(value).replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

/** 从 PATH 与已知位置解析本机 CLI 可执行文件。 */
export function resolveCliExecutable(targetId: string): string | null {
  const candidate = CLI_CANDIDATES[targetId]
  if (!candidate) return null
  for (const known of candidate.knownPaths ?? []) {
    if (known && existsSync(known)) return known
  }
  const pathEntries = (process.env['PATH'] ?? '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean)
  for (const dir of pathEntries) {
    for (const name of candidate.names) {
      const full = join(dir, name)
      if (!existsSync(full)) continue
      // Windows PATH 中可能出现相对片段，只接受带盘符/根路径的可执行文件。
      if (process.platform === 'win32' && !/^[A-Za-z]:[\\/]/.test(full)) continue
      return full
    }
  }
  return null
}

function loadStore(): Record<string, HandoffRecord> {
  try {
    const raw = JSON.parse(readFileSync(handoffsStorePath(), 'utf8')) as unknown
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, HandoffRecord>
  } catch {
    // 首次创建或文件损坏时重建
  }
  return {}
}

function saveStore(store: Record<string, HandoffRecord>): void {
  const target = handoffsStorePath()
  const tmp = `${target}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify(store, null, 2)}\n`, 'utf8')
  renameSync(tmp, target)
}

export function getHandoff(id: string): HandoffRecord | null {
  return loadStore()[id] ?? null
}

/** 生成精准接续提示词：显式给出 conversation_id 与锚点轮次，要求走 MCP 精确读取而非关键词模糊召回。 */
export function buildHandoffPrompt(record: Omit<HandoffRecord, 'prompt' | 'createdAt'>, lastTurn?: Turn): string {
  const anchorExcerpt = lastTurn ? clip(lastTurn.text, 240) : ''
  return [
    '接续 Chat Memo 中的指定会话记录（精准定位，不要用关键词模糊搜索）：',
    '',
    '1. 先调用 `chatmemo` MCP 的 `get_conversation`：',
    `   {"conversation_id": "${record.conversationId}", "from_turn": 1}`,
    `   或使用本次接续标识 {"handoff_id": "${record.id}"}（会自动定位到同一条记录）。`,
    `2. 返回的是该记录的完整原文共 ${record.anchorTurn} 轮；请从最后一轮（第 ${record.anchorTurn} 轮，${record.lastActiveAt}）之后接着聊，保持原有主题与上下文，不要另起话题。`,
    `3. 需要回看上下文时用 from_turn 指定起点（如 from_turn=${Math.max(1, record.anchorTurn - 9)}）；只有需要核对其它记忆时才调用 recall。`,
    '',
    `会话标题：${record.title}`,
    `平台：${record.platform}`,
    `会话 ID：${record.conversationId}`,
    `锚点轮次：第 ${record.anchorTurn} 轮 / ${record.lastActiveAt}`,
    ...(anchorExcerpt ? [`最后一轮原文：${anchorExcerpt}`] : [])
  ].join('\n')
}

/** 把提示词复制到剪贴板（PowerShell，避免命令行引号注入）。 */
function copyToClipboard(promptFile: string): void {
  const ps = `try { Get-Content -Raw -Encoding UTF8 -LiteralPath '${promptFile}' | Set-Clipboard } catch { }`
  const child = spawn('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: 'ignore', windowsHide: true })
  child.on('error', () => {})
}

/**
 * 创建接续记录并写入提示词文件。
 * 返回 handoff_id（用于 MCP `get_conversation` 精确解析）与完整提示词。
 */
export function createHandoff(
  detail: ConversationDetail,
  platform: string,
  targetId: string
): HandoffRecord {
  const turns = detail.turns.filter((t) => t.role !== 'system')
  const channelId = detail.channelId as string
  const threadId = detail.threadId
  const base = {
    id: randomUUID(),
    channelId,
    threadId,
    conversationId: `${channelId}:${threadId}`,
    title: detail.title,
    platform,
    anchorTurn: turns.length,
    lastActiveAt: detail.lastActiveAt,
    targetId
  }
  const prompt = buildHandoffPrompt(base, turns.at(-1))
  const record: HandoffRecord = { ...base, prompt, createdAt: new Date().toISOString() }

  const dir = ensureDir(handoffsDir())
  writeFileSync(join(dir, `${record.id}.md`), prompt, 'utf8')
  const store = loadStore()
  store[record.id] = record
  // 只保留最近 50 条接续记录
  const oldest = Object.values(store).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  for (const old of oldest.slice(0, Math.max(0, oldest.length - 50))) delete store[old.id]
  saveStore(store)
  return record
}

/** 读取指定会话的完整原文（供 MCP `get_conversation` 使用）。 */
export function formatConversationForMcp(
  detail: ConversationDetail,
  input: { from_turn?: number; max_turns?: number },
  handoffId?: string
): string {
  const turns = detail.turns.filter((t) => t.role !== 'system')
  const maxTurns = Math.min(Math.max(1, (input.max_turns ?? turns.length) || 1), 500)
  const fromTurn = Math.min(Math.max(1, input.from_turn ?? 1), Math.max(1, turns.length))
  const slice = turns.slice(fromTurn - 1, fromTurn - 1 + maxTurns)
  const lines = slice.map((turn) => {
    const role = turn.role === 'user' ? '用户' : turn.role === 'assistant' ? 'AI' : turn.role
    const text = stripSystemInjection(turn.text).trim()
    const time = Number.isFinite(turn.time) && turn.time > 0 ? new Date(turn.time).toISOString() : '时间未知'
    return `[#${turn.index}][${role}][${time}]\n${text}`
  })
  return [
    `会话 ID：${detail.channelId}:${detail.threadId}`,
    `标题：${detail.title}`,
    `平台：${detail.channelId}`,
    `最后活跃：${detail.lastActiveAt}`,
    `总轮次：${turns.length}；本次返回：第 ${fromTurn}–${fromTurn + slice.length - 1} 轮`,
    ...(handoffId ? [`接续标识：${handoffId}`] : []),
    '',
    ...lines,
    '',
    slice.length < turns.length
      ? `（后文还有 ${turns.length - (fromTurn - 1 + slice.length)} 轮，用 from_turn=${fromTurn + slice.length} 继续读取；从最后一轮之后接着聊。）`
      : '（以上为该记录的完整原文，请从最后一轮之后接着聊。）'
  ].join('\n')
}

/**
 * 跳转到目标 AI：
 * - 本机 CLI：新开终端窗口，把精准接续提示词作为首条输入启动对应 CLI（同时复制到剪贴板兜底）。
 * - 网页 AI：打开目标网页并复制提示词。
 * - 未识别 CLI：仅复制精准提示词，不编造跳转。
 */
export function launchHandoff(
  record: HandoffRecord,
  platform: string,
  targetLabel: string
): HandoffLaunchResult {
  const promptFile = join(handoffsDir(), `${record.id}.md`)
  if (!existsSync(promptFile)) writeFileSync(promptFile, record.prompt, 'utf8')
  copyToClipboard(promptFile)

  const webUrl = WEB_URLS[record.targetId]
  if (webUrl) {
    return { ok: true, handoffId: record.id, conversationId: record.conversationId, targetLabel, prompt: record.prompt, method: 'web', webUrl }
  }

  const executable = resolveCliExecutable(record.targetId)
  if (!executable) {
    return {
      ok: true,
      handoffId: record.id,
      conversationId: record.conversationId,
      targetLabel,
      prompt: record.prompt,
      method: 'clipboard',
      error: `未在本机找到 ${platform} 的可执行入口，精准接续提示词已复制，请粘贴到该 AI 继续`
    }
  }

  // 启动脚本与提示词均由本服务生成，路径不含用户输入，避免命令注入。
  const scriptFile = join(handoffsDir(), `${safeSegment(record.id)}-launch.ps1`)
  const script = [
    `$ErrorActionPreference = 'Stop'`,
    `$prompt = Get-Content -Raw -Encoding UTF8 -LiteralPath '${promptFile}'`,
    `try { Set-Clipboard -Value $prompt } catch { }`,
    `Write-Host 'Chat Memo 精准接续：' ${record.conversationId} -ForegroundColor Cyan`,
    `Write-Host '正在启动 ${targetLabel}，接续提示词已填入首条输入…'`,
    `& '${executable}' $prompt`
  ].join('\r\n')
  writeFileSync(scriptFile, script, 'utf8')

  try {
    // cmd /c start 创建独立可见终端窗口，避免阻塞 Electron 主进程。
    const child = spawn(
      'cmd.exe',
      ['/c', 'start', '', 'powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptFile],
      { detached: true, stdio: 'ignore', windowsHide: false }
    )
    child.on('error', () => {})
    child.unref()
    return {
      ok: true,
      handoffId: record.id,
      conversationId: record.conversationId,
      targetLabel,
      prompt: record.prompt,
      method: 'cli',
      command: `${basename(executable)} (${dirname(executable)})`
    }
  } catch (error) {
    return {
      ok: true,
      handoffId: record.id,
      conversationId: record.conversationId,
      targetLabel,
      prompt: record.prompt,
      method: 'clipboard',
      error: `启动 ${platform} 失败，精准接续提示词已复制：${String(error)}`
    }
  }
}
