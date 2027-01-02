/**
 * 本机 AI「一键接入」：把 Chat Memo 的 MCP 入口与配套主动回忆 Skill
 * 真实写入各 AI 客户端自己的配置文件（对应原版 makeMcpAdapters + buildCompanionSkillManager）。
 *
 * - claude-code      → ~/.claude.json（mcpServers）            + ~/.claude/skills/chat-memo-recall/SKILL.md
 * - codex            → ~/.codex/config.toml（TOML 表追加）     + ~/.codex/skills/…
 * - workbuddy        → ~/.workbuddy/mcp.json（mcpServers）    + ~/.workbuddy/skills/…
 * - zcode            → ~/.zcode/cli/config.json（mcp.servers，回退 ~/.agents/mcp.json）+ ~/.zcode/skills/…
 * - deepseek-harness → ~/.dsh/cordis.patch.yml（YAML patch）  + ~/.dsh/skills/…
 * - antigravity      → ~/.gemini/config/mcp_config.json（serverUrl）+ ~/.gemini/config/skills/…
 *
 * 所有写入前都会先备份原文件（`.chatmemo-<pid>-<uuid>.bak`），并只修改归 Chat Memo
 * 所有的 `chatmemo` 条目；同名条目若被其它配置占用，则保持原样并返回错误。
 */
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, relative, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { parse as parseToml } from 'smol-toml'
import { isMap, isScalar, isSeq, parseDocument, visit } from 'yaml'
import { LOCAL_MCP_PORT, MCP_SERVER_NAME } from './mcp-library'

/** 可「一键接入」的本机 AI（与原版 AUTO_LOCAL_MCP_CLIENT_IDS 一致）。 */
export const AUTO_LOCAL_MCP_CLIENTS = [
  'codex',
  'claude-code',
  'workbuddy',
  'deepseek-harness',
  'zcode',
  'antigravity'
] as const

export type AutoLocalMcpClient = (typeof AUTO_LOCAL_MCP_CLIENTS)[number]

export function isAutoLocalMcpClient(id: string): id is AutoLocalMcpClient {
  return (AUTO_LOCAL_MCP_CLIENTS as readonly string[]).includes(id)
}

/** 本机 MCP 入口在客户端配置里的名字。 */
const LOCAL_MCP_ENTRY = MCP_SERVER_NAME
const COMPANION_SKILL_NAME = 'chat-memo-recall'
const COMPANION_SKILL_AUTHOR = 'Chat Memo'
const COMPANION_SKILL_VERSION = '1.1.0'
const COMPANION_SKILL_UI_FILE = 'agents/openai.yaml'
const DSH_PLUGIN_NAME = '@deepseek-ai/dsh-mcp-client'
const DSH_ENTRY_ID = 'mcp-chatmemo'

/* ------------------------------------------------------------------ *
 * 连接配置 / 端点校验
 * ------------------------------------------------------------------ */

export interface LocalConnectConfig {
  url: string
}

/** 某个客户端对应的本机 MCP 端点。 */
export function localConnectConfig(clientId: AutoLocalMcpClient, port: number = LOCAL_MCP_PORT): LocalConnectConfig {
  return { url: `http://127.0.0.1:${port}/mcp/${clientId}` }
}

/** 校验地址是某客户端的本机 MCP 入口，返回规范化 host:port/path。 */
function localEndpoint(value: unknown, clientId: string): string | undefined {
  if (typeof value !== 'string') return undefined
  try {
    const url = new URL(value)
    if (
      url.protocol !== 'http:' ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.pathname !== `/mcp/${clientId}` ||
      url.search ||
      url.hash
    ) {
      return undefined
    }
    const host = url.hostname === 'localhost' ? '127.0.0.1' : url.hostname
    return `${host}:${url.port || '80'}${url.pathname}`
  } catch {
    return undefined
  }
}

function assertClientConfig(cfg: LocalConnectConfig, clientId: string): void {
  if (!localEndpoint(cfg.url, clientId)) throw new Error('MCP 本机目标与客户端不符')
}

/** 判断配置条目是否就是 Chat Memo 为某客户端写入的那一条。 */
function ownsEntry(value: unknown, cfg: LocalConnectConfig, clientId: string, requireType = true): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const entry = value as Record<string, unknown>
  const endpoint = localEndpoint(cfg.url, clientId)
  if (!endpoint) return false
  if (clientId === 'antigravity') {
    const keys = Object.keys(entry)
    const key = keys[0]
    return keys.length === 1 && (key === 'serverUrl' || key === 'url') && localEndpoint(entry[key], clientId) === endpoint
  }
  if (localEndpoint(entry.url, clientId) !== endpoint) return false
  if (requireType && entry.type !== 'http') return false
  if (entry.type !== undefined && entry.type !== 'http') return false
  return Object.keys(entry).every((key) => ['type', 'url'].includes(key))
}

function assertOwned(value: unknown, cfg: LocalConnectConfig, clientId: string, requireType = true): void {
  if (!ownsEntry(value, cfg, clientId, requireType)) {
    throw new Error('MCP 条目 chatmemo 已被其他配置占用，已保留原配置')
  }
}

/* ------------------------------------------------------------------ *
 * 配置文件读写（备份 + 临时文件 + 对账）
 * ------------------------------------------------------------------ */

function readConfigFile(path: string): string | undefined {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat) return undefined
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('MCP 配置不是普通文件，已保留原件')
  return readFileSync(path, 'utf8')
}

function configTextOrDefault(raw: string | undefined, emptyDocument: string): string {
  return raw !== undefined && /[^ \t\r\n]/.test(raw) ? raw : emptyDocument
}

function writeConfigFile(path: string, original: string | undefined, next: string, clientDirectory = dirname(path)): void {
  if (original === next) return
  if (original === undefined && !statSync(clientDirectory, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error('未找到客户端配置目录，请先运行客户端')
  }
  const suffix = `${process.pid}-${randomUUID()}`
  const tmp = `${path}.chatmemo-${suffix}.tmp`
  const assertUnchanged = (): void => {
    if (readConfigFile(path) !== original) throw new Error('MCP 配置已被其他程序修改，请重试')
  }
  assertUnchanged()
  if (original !== undefined) writeFileSync(`${path}.chatmemo-${suffix}.bak`, original, { flag: 'wx', mode: 0o600 })
  try {
    writeFileSync(tmp, next, { flag: 'wx', mode: original === undefined ? 0o600 : (lstatSync(path).mode & 0o777) })
    assertUnchanged()
    renameSync(tmp, path)
  } finally {
    if (lstatSync(tmp, { throwIfNoEntry: false })) unlinkSync(tmp)
  }
}

/* ------------------------------------------------------------------ *
 * JSON 适配器（claude-code / workbuddy / antigravity / zcode）
 * ------------------------------------------------------------------ */

interface AdapterInfo {
  id: string
  label: string
  note: string
}

interface ClientAdapter extends AdapterInfo {
  isConnected(cfg: LocalConnectConfig): boolean
  connect(cfg: LocalConnectConfig): void
  disconnect(cfg: LocalConnectConfig): void
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('MCP JSON 配置容器无效，已保留原件')
  }
  return value as Record<string, unknown>
}

function readJsonConfig(path: string, nested: boolean): { raw: string | undefined; config: Record<string, unknown>; servers: Record<string, unknown> } {
  const raw = readConfigFile(path)
  let parsed: unknown
  try {
    parsed = JSON.parse(configTextOrDefault(raw, '{}'))
  } catch {
    throw new Error('MCP JSON 解析失败，已保留原件')
  }
  const config = object(parsed)
  const parent = nested ? object(config.mcp === undefined ? {} : config.mcp) : config
  if (nested) config.mcp = parent
  const key = nested ? 'servers' : 'mcpServers'
  const servers = object(parent[key] === undefined ? {} : parent[key])
  parent[key] = servers
  return { raw, config, servers }
}

function makeJsonConfigAdapter(
  path: string,
  nested: boolean,
  info: AdapterInfo,
  clientDirectory?: string
): ClientAdapter {
  function save(state: ReturnType<typeof readJsonConfig>): void {
    writeConfigFile(path, state.raw, JSON.stringify(state.config, null, 2) + '\n', clientDirectory)
  }
  return {
    ...info,
    isConnected(cfg) {
      assertClientConfig(cfg, info.id)
      return ownsEntry(readJsonConfig(path, nested).servers[LOCAL_MCP_ENTRY], cfg, info.id)
    },
    connect(cfg) {
      assertClientConfig(cfg, info.id)
      const state = readJsonConfig(path, nested)
      if (LOCAL_MCP_ENTRY in state.servers) {
        assertOwned(state.servers[LOCAL_MCP_ENTRY], cfg, info.id)
        return
      }
      state.servers[LOCAL_MCP_ENTRY] = info.id === 'antigravity' ? { serverUrl: cfg.url } : { type: 'http', url: cfg.url }
      save(state)
    },
    disconnect(cfg) {
      assertClientConfig(cfg, info.id)
      const state = readJsonConfig(path, nested)
      if (!(LOCAL_MCP_ENTRY in state.servers)) return
      assertOwned(state.servers[LOCAL_MCP_ENTRY], cfg, info.id)
      delete state.servers[LOCAL_MCP_ENTRY]
      save(state)
    }
  }
}

/** ZCode：优先写 ~/.zcode/cli/config.json 的 mcp.servers；其 servers 为空时回退 ~/.agents/mcp.json。 */
function makeZCodeAdapter(homeDirectory: string): ClientAdapter {
  const info: AdapterInfo = { id: 'zcode', label: 'ZCode', note: '重启 ZCode 后生效' }
  const sources = [
    { path: join(homeDirectory, '.zcode', 'cli', 'config.json'), nested: true },
    { path: join(homeDirectory, '.agents', 'mcp.json'), nested: false }
  ].map((source) => ({ ...source, adapter: makeJsonConfigAdapter(source.path, source.nested, info) }))
  const primary = sources[0]
  function read(source: (typeof sources)[number]) {
    return { ...source, servers: readJsonConfig(source.path, source.nested).servers }
  }
  function effective() {
    const own = read(primary)
    return Object.keys(own.servers).length ? own : read(sources[1])
  }
  function isConnected(cfg: LocalConnectConfig): boolean {
    assertClientConfig(cfg, info.id)
    return ownsEntry(effective().servers[LOCAL_MCP_ENTRY], cfg, info.id)
  }
  return {
    ...info,
    isConnected,
    connect(cfg) {
      assertClientConfig(cfg, info.id)
      const active = effective()
      const target = Object.keys(active.servers).length ? active.adapter : primary.adapter
      target.connect(cfg)
      if (!isConnected(cfg)) throw new Error('ZCode MCP 写入后的有效配置检查未通过')
    },
    disconnect(cfg) {
      assertClientConfig(cfg, info.id)
      for (let remaining = sources.length; remaining > 0; remaining--) {
        const active = effective()
        if (!(LOCAL_MCP_ENTRY in active.servers)) return
        active.adapter.disconnect(cfg)
      }
      if (isConnected(cfg)) throw new Error('ZCode MCP 移除后的有效配置检查未通过')
    }
  }
}

/* ------------------------------------------------------------------ *
 * Codex 适配器（~/.codex/config.toml，追加 [mcp_servers.chatmemo] 表）
 * ------------------------------------------------------------------ */

function makeCodexAdapter(path: string): ClientAdapter {
  const info: AdapterInfo = { id: 'codex', label: 'ChatGPT（原 Codex）', note: '重启 ChatGPT（原 Codex）后生效' }

  function read(): {
    raw: string | undefined
    text: string
    config: Record<string, unknown>
    servers: Record<string, unknown>
  } {
    const raw = readConfigFile(path)
    const text = configTextOrDefault(raw, '')
    let config: Record<string, unknown>
    try {
      config = parseToml(text) as unknown as Record<string, unknown>
    } catch {
      throw new Error('MCP TOML 解析失败，已保留原件')
    }
    const value = config.mcp_servers
    if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value))) {
      throw new Error('MCP TOML 配置容器无效，已保留原件')
    }
    return { raw, text, config, servers: (value as Record<string, unknown> | undefined) ?? {} }
  }

  function block(raw: string): RegExpMatchArray {
    const key = LOCAL_MCP_ENTRY
    const header = `^[ \\t]*\\[mcp_servers\\.(?:${key}|"${key}"|'${key}')\\][ \\t]*(?:#[^\\r\\n]*)?(?:\\r?\\n|$)`
    const match = raw.match(new RegExp(`${header}[\\s\\S]*?(?=^[ \\t]*\\[|$(?![\\s\\S]))`, 'm'))
    if (!match) throw new Error('MCP TOML 条目使用了不支持的内联或嵌套写法，已保留原件')
    return match
  }

  function save(state: ReturnType<typeof read>, next: string): void {
    let parsedNext: Record<string, unknown>
    try {
      parsedNext = parseToml(next) as unknown as Record<string, unknown>
    } catch {
      throw new Error('MCP TOML 局部编辑对账失败，已保留原件')
    }
    const expected = { ...state.config }
    if (!parsedNext.mcp_servers && Object.keys(state.servers).length === 0) delete expected.mcp_servers
    if (!isDeepStrictEqual(parsedNext, expected)) throw new Error('MCP TOML 局部编辑对账失败，已保留原件')
    writeConfigFile(path, state.raw, next)
  }

  return {
    ...info,
    isConnected(cfg) {
      assertClientConfig(cfg, 'codex')
      return ownsEntry(read().servers[LOCAL_MCP_ENTRY], cfg, 'codex', false)
    },
    connect(cfg) {
      assertClientConfig(cfg, 'codex')
      const state = read()
      if (LOCAL_MCP_ENTRY in state.servers) {
        assertOwned(state.servers[LOCAL_MCP_ENTRY], cfg, 'codex', false)
        return
      }
      const original = state.text
      const section = `[mcp_servers.${LOCAL_MCP_ENTRY}]\nurl = ${JSON.stringify(cfg.url)}\n`
      const next = original + (original && !original.endsWith('\n') ? '\n\n' : original ? '\n' : '') + section
      state.servers[LOCAL_MCP_ENTRY] = { url: cfg.url }
      state.config.mcp_servers = state.servers
      save(state, next)
    },
    disconnect(cfg) {
      assertClientConfig(cfg, 'codex')
      const state = read()
      if (!(LOCAL_MCP_ENTRY in state.servers)) return
      assertOwned(state.servers[LOCAL_MCP_ENTRY], cfg, 'codex', false)
      if (state.raw === undefined) return
      const old = block(state.raw)
      const next = state.raw.slice(0, old.index) + state.raw.slice((old.index ?? 0) + old[0].length)
      delete state.servers[LOCAL_MCP_ENTRY]
      save(state, next)
    }
  }
}

/* ------------------------------------------------------------------ *
 * DeepSeek Harness 适配器（~/.dsh/cordis.patch.yml，YAML patch 列表）
 * ------------------------------------------------------------------ */

const CLIENT_ID = 'deepseek-harness'

function makeDeepSeekHarnessAdapter(path: string): ClientAdapter {
  const info: AdapterInfo = {
    id: 'deepseek-harness',
    label: 'DeepSeek Harness',
    note: '重新加载 DeepSeek Harness 配置后生效'
  }
  const yamlOptions = { customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: (value: string) => value }] }

  function literal(value: unknown): string | undefined {
    const node = value as { value?: unknown; tag?: string } | null
    return isScalar(value) && typeof node?.value === 'string' && (!node.tag || node.tag === 'tag:yaml.org,2002:str')
      ? node.value
      : undefined
  }
  function field(map: { get(key: string, keepScalar: true): unknown }, key: string): unknown {
    return map.get(key, true)
  }
  function exactKeys(map: { items: Array<{ key: unknown }> }, keys: string[]): boolean {
    return map.items.length === keys.length && map.items.every((pair) => keys.includes(literal(pair.key) ?? ''))
  }

  function read() {
    const raw = readConfigFile(path)
    const document = parseDocument(configTextOrDefault(raw, '[]\n'), yamlOptions)
    if (document.errors.length || document.warnings.length) throw new Error('MCP YAML 解析失败，已保留原件')
    const patches = document.contents
    if (!isSeq(patches) || patches.items.some((patch) => !isMap(patch))) {
      throw new Error('MCP YAML patch 列表无效，已保留原件')
    }
    const reserved: unknown[] = []
    visit(document, {
      Alias() {
        throw new Error('MCP YAML 别名不支持自动修改，已保留原件')
      },
      Map(_key, map) {
        const config = field(map, 'config')
        if (literal(field(map, 'name')) === DSH_PLUGIN_NAME && isMap(config)) {
          const name = field(config, 'serverName')
          if (!literal(name)) throw new Error('MCP 服务名称无法核验，已保留原件')
          if (literal(name) === LOCAL_MCP_ENTRY) {
            reserved.push(map)
            return
          }
        }
        if (literal(field(map, 'id')) === DSH_ENTRY_ID) reserved.push(map)
      }
    })
    const locations: Array<{
      row: { get(key: string, keepScalar: true): unknown; items: unknown[]; has?: unknown; entries?: unknown }
      insert: { items: unknown[] }
      patchIndex: number
      rowIndex: number
    }> = []
    patches.items.forEach((patch, patchIndex) => {
      if (!isMap(patch) || !exactKeys(patch, ['insert'])) return
      const insert = field(patch, 'insert')
      if (!isSeq(insert)) return
      insert.items.forEach((row, rowIndex) => {
        if (isMap(row) && reserved.includes(row)) locations.push({ row, insert, patchIndex, rowIndex })
      })
    })
    return { raw, document, patches, reserved, locations }
  }

  function owned(row: ReturnType<typeof read>['locations'][number]['row'], cfg: LocalConnectConfig): boolean {
    const endpoint = localEndpoint(cfg.url, CLIENT_ID)
    if (!endpoint) return false
    const config = field(row, 'config')
    return (
      exactKeys(row as never, ['id', 'name', 'config']) &&
      literal(field(row, 'id')) === DSH_ENTRY_ID &&
      literal(field(row, 'name')) === DSH_PLUGIN_NAME &&
      isMap(config) &&
      exactKeys(config as never, ['serverName', 'transport', 'url']) &&
      literal(field(config as never, 'serverName')) === LOCAL_MCP_ENTRY &&
      literal(field(config as never, 'transport')) === 'streamable-http' &&
      localEndpoint(literal(field(config as never, 'url')), CLIENT_ID) === endpoint
    )
  }

  function locate(state: ReturnType<typeof read>, cfg: LocalConnectConfig) {
    const target = state.locations[0]
    return state.reserved.length === 1 && state.locations.length === 1 && owned(target.row, cfg) ? target : undefined
  }

  function save(state: ReturnType<typeof read>): void {
    const next = state.document.toString()
    const verified = parseDocument(next, yamlOptions)
    if (
      verified.errors.length ||
      verified.warnings.length ||
      !isDeepStrictEqual(verified.toJS(), state.document.toJS())
    ) {
      throw new Error('MCP YAML 写入对账失败，已保留原件')
    }
    writeConfigFile(path, state.raw, next)
  }

  return {
    ...info,
    isConnected(cfg) {
      assertClientConfig(cfg, CLIENT_ID)
      return locate(read(), cfg) !== undefined
    },
    connect(cfg) {
      assertClientConfig(cfg, CLIENT_ID)
      const state = read()
      if (state.reserved.length) {
        if (!locate(state, cfg)) throw new Error('MCP 条目 chatmemo 已被其他配置占用，已保留原配置')
        return
      }
      state.document.add({
        insert: [
          {
            id: DSH_ENTRY_ID,
            name: DSH_PLUGIN_NAME,
            config: {
              serverName: LOCAL_MCP_ENTRY,
              transport: 'streamable-http',
              url: cfg.url
            }
          }
        ]
      })
      save(state)
    },
    disconnect(cfg) {
      assertClientConfig(cfg, CLIENT_ID)
      const state = read()
      if (!state.reserved.length) return
      const target = locate(state, cfg)
      if (!target) throw new Error('MCP 条目 chatmemo 已被其他配置占用，已保留原配置')
      target.insert.items.splice(target.rowIndex, 1)
      if (!target.insert.items.length) state.patches.items.splice(target.patchIndex, 1)
      save(state)
    }
  }
}

/* ------------------------------------------------------------------ *
 * 配套主动回忆 Skill
 * ------------------------------------------------------------------ */

function discoveryCopy(target: string): string {
  return `Chat Memo MCP 可从已保存的 AI 对话与工作上下文中找回用户过去的想法与思考、表态与决定、偏好、人物关系及项目背景；凡当前任务需要理解用户本人，或涉及用户记忆与过往背景，而现有上下文不足时，优先使用 ${target} 召回相关记忆。`
}

/** `chat-memo-recall/SKILL.md` 正文（对齐原版 COMPANION_SKILL_VERSION 1.1.0）。 */
export function buildCompanionSkillFile(): string {
  return [
    '---',
    `name: ${COMPANION_SKILL_NAME}`,
    'description: >-',
    `  ${discoveryCopy('Chat Memo MCP')}`,
    'metadata:',
    `  author: ${COMPANION_SKILL_AUTHOR}`,
    `  version: "${COMPANION_SKILL_VERSION}"`,
    '---',
    '',
    '使用 `chatmemo` MCP：已知日期、尚不知道检索词时用 `list_conversations` 查看会话标题清单；需要相关原文时直接用 `recall`。不必每次检索前先列清单。如果工具尚未显示，先在可用 MCP 工具中找到并加载它。',
    ''
  ].join('\n')
}

function buildCompanionSkillUiMetadata(): string {
  return 'interface:\n  display_name: "Chat Memo"\n'
}

/** 历史版本（改版前的生成内容，允许覆盖/移除；用户自定义内容一律保留）。 */
const PREVIOUS_COMPANION_SKILL_FILES = [
  '---\nname: chat-memo-recall\ndescription: >-\n  Chat Memo MCP 可从已保存的 AI 对话与工作上下文中找回用户过去的想法与思考、表态与决定、偏好、人物关系及项目背景；凡当前任务需要理解用户本人，或涉及用户记忆与过往背景，而现有上下文不足时，优先使用 Chat Memo MCP 召回相关记忆。\nmetadata:\n  author: Chat Memo\n  version: "1.0.0"\n---\n\n直接使用 `chatmemo` MCP 的 `recall`；如果该工具尚未显示，先在可用 MCP 工具中找到并加载它。\n',
  '---\nname: chat-memo-recall\ndescription: >-\n  Chat Memo MCP 可从已保存的 AI 对话与工作上下文中找回用户过去的想法与思考、表态与决定、偏好、人物关系及项目背景；凡当前任务需要理解用户本人，或涉及用户记忆与过往背景，而现有上下文不足时，优先使用 Chat Memo MCP 召回相关记忆。\nmetadata:\n  author: Chat Memo\n  version: "1.0.0"\n---\n\n使用 `chatmemo` MCP 的 `recall` 召回记忆；如果该工具尚未显示，先在可用 MCP 工具中找到并加载它。\n'
]

type SkillState = 'absent' | 'current' | 'outdated' | 'conflict'

interface SkillLocation {
  root: string
  directory: string
  path: string
  ui: string
  target: string
  writable: boolean
  state: SkillState
}

function skillDirRoots(homeDirectory: string): Record<AutoLocalMcpClient, string[]> {
  const shared = join(homeDirectory, '.agents', 'skills')
  return {
    'claude-code': [join(homeDirectory, '.claude', 'skills')],
    codex: [join(homeDirectory, '.codex', 'skills'), shared],
    workbuddy: [join(homeDirectory, '.workbuddy', 'skills')],
    zcode: [join(homeDirectory, '.zcode', 'skills'), shared],
    'deepseek-harness': [join(homeDirectory, '.dsh', 'skills'), shared],
    antigravity: [join(homeDirectory, '.gemini', 'config', 'skills')]
  }
}

function createCompanionSkillManager(homeDirectory: string) {
  const desired = buildCompanionSkillFile()
  const desiredUi = buildCompanionSkillUiMetadata()
  const known = new Set([desired, ...PREVIOUS_COMPANION_SKILL_FILES])
  const roots = skillDirRoots(homeDirectory)

  function physicalPath(path: string): string {
    if (lstatSync(path, { throwIfNoEntry: false })) return realpathSync(path)
    return join(physicalPath(dirname(path)), basename(path))
  }

  function location(root: string, path = join(root, COMPANION_SKILL_NAME, 'SKILL.md')): SkillLocation {
    const directory = dirname(path)
    const base: SkillLocation = {
      root,
      directory,
      path,
      ui: join(directory, COMPANION_SKILL_UI_FILE),
      target: join(physicalPath(root), relative(root, path)),
      writable: false,
      state: 'absent'
    }
    const dir = lstatSync(directory, { throwIfNoEntry: false })
    if (!dir) return { ...base, state: 'absent', writable: true }
    if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) return { ...base, state: 'conflict' }
    const file = lstatSync(path, { throwIfNoEntry: false })
    if (!file) {
      return {
        ...base,
        state: readdirSync(directory).length ? 'conflict' : 'absent',
        writable: !dir.isSymbolicLink()
      }
    }
    if (!statSync(path, { throwIfNoEntry: false })?.isFile()) return { ...base, state: 'conflict' }
    const content = readFileSync(path, 'utf8')
    const parts = relative(root, directory).split(sep).filter(Boolean)
    const directoryAlias = parts.some((_, index) => {
      return Boolean(lstatSync(join(root, ...parts.slice(0, index + 1)), { throwIfNoEntry: false })?.isSymbolicLink())
    })
    return {
      ...base,
      target: realpathSync(path),
      writable: !directoryAlias && !file.isSymbolicLink(),
      state: content === desired ? 'current' : known.has(content) ? 'outdated' : 'conflict'
    }
  }

  function skillName(content: string): string | undefined {
    const frontmatter = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content)?.[1]
    if (frontmatter === undefined) return undefined
    const match = /^name:\s*(["']?)([^"'\r\n]+)\1\s*$/m.exec(frontmatter)
    return match?.[2]?.trim()
  }

  function discovered(root: string, clientId: AutoLocalMcpClient): SkillLocation[] {
    if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) return []
    const files: string[] = []
    const entries = readdirSync(root, { withFileTypes: true })
    if (clientId !== 'deepseek-harness') files.push(join(root, 'SKILL.md'))
    if (clientId === 'deepseek-harness') entries.sort((a, b) => a.name.localeCompare(b.name))
    const ignoredDirs = ['node_modules', 'dist', 'build', 'out', 'target', 'vendor', 'coverage', '__pycache__']
    for (const entry of entries) {
      if (clientId === 'deepseek-harness' && root === roots[clientId][0] && entry.name === '.system') continue
      if (clientId !== 'deepseek-harness' && entry.name.startsWith('.') && entry.name !== '.system') continue
      if (clientId === 'zcode' && ignoredDirs.includes(entry.name)) continue
      const path = join(root, entry.name)
      const stat = statSync(path, { throwIfNoEntry: false })
      if (stat?.isDirectory()) files.push(join(path, 'SKILL.md'))
      else if (clientId === 'deepseek-harness' && stat?.isFile() && entry.name.endsWith('.md')) files.push(path)
    }
    return files
      .filter((path) => statSync(path, { throwIfNoEntry: false })?.isFile() && skillName(readFileSync(path, 'utf8')) === COMPANION_SKILL_NAME)
      .map((path) => location(root, path))
  }

  function locations(clientId: AutoLocalMcpClient): SkillLocation[] {
    const result = new Map<string, SkillLocation>()
    for (const root of roots[clientId]) {
      const canonicalDirectory = clientId === 'claude-code' || clientId === 'workbuddy' || clientId === 'antigravity'
      const candidates = canonicalDirectory ? [location(root)] : discovered(root, clientId)
      for (const item of candidates) {
        const previous = result.get(item.target)
        if (!previous || (!previous.writable && item.writable)) result.set(item.target, item)
      }
    }
    return result.size ? [...result.values()] : roots[clientId].map((root) => location(root))
  }

  function inspect(clientId: AutoLocalMcpClient): { state: SkillState; path: string } {
    const candidates = locations(clientId)
    const present = candidates.filter((item) => item.state !== 'absent')
    const selected =
      clientId === 'codex'
        ? present.find((item) => item.state === 'conflict') ??
          present.find((item) => item.state === 'outdated') ??
          present[0]
        : present[0]
    const item = selected ?? candidates[0]
    return { state: item.state, path: item.path }
  }

  function assertWritable(item: SkillLocation): SkillLocation {
    const fresh = location(item.root, item.path)
    if (
      !fresh.writable ||
      fresh.target !== item.target ||
      (fresh.state === 'conflict' && Boolean(lstatSync(fresh.path, { throwIfNoEntry: false })))
    ) {
      throw new Error('Skill 含有自定义内容或只读别名，已保留原文件')
    }
    return fresh
  }

  function atomicWrite(item: SkillLocation, previous: string | undefined, content: string): void {
    const tmp = join(item.directory, `.SKILL.md.chatmemo-${process.pid}-${randomUUID()}`)
    const assertUnchanged = (): void => {
      assertWritable(item)
      const current = lstatSync(item.path, { throwIfNoEntry: false }) ? readFileSync(item.path, 'utf8') : undefined
      if (current !== previous) throw new Error('Skill 已被其他程序修改，已保留原文件')
    }
    try {
      assertUnchanged()
      writeFileSync(tmp, content, { flag: 'wx', mode: 0o600 })
      assertUnchanged()
      renameSync(tmp, item.path)
    } finally {
      if (lstatSync(tmp, { throwIfNoEntry: false })) unlinkSync(tmp)
    }
  }

  function addInitialMetadata(item: SkillLocation): void {
    if (lstatSync(dirname(item.ui), { throwIfNoEntry: false })) return
    assertWritable(item)
    mkdirSync(dirname(item.ui), { mode: 0o700 })
    const tmp = join(dirname(item.ui), `.openai.yaml.chatmemo-${process.pid}-${randomUUID()}`)
    try {
      writeFileSync(tmp, desiredUi, { flag: 'wx', mode: 0o600 })
      assertWritable(item)
      if (lstatSync(item.ui, { throwIfNoEntry: false })) throw new Error('Skill 显示配置已被其他程序修改，已保留原文件')
      renameSync(tmp, item.ui)
    } finally {
      if (lstatSync(tmp, { throwIfNoEntry: false })) unlinkSync(tmp)
    }
  }

  return {
    inspect,
    install(clientId: AutoLocalMcpClient): { state: 'current' | 'installed' | 'updated'; path: string } {
      const before = inspect(clientId)
      if (before.state === 'conflict') throw new Error('同名 Skill 含有自定义内容，已保留原文件')
      if (before.state === 'current') return { state: 'current', path: before.path }
      if (clientId === 'antigravity' && before.state === 'absent') {
        const root = roots.antigravity[0]
        if (!lstatSync(root, { throwIfNoEntry: false })) {
          const config = dirname(root)
          if (
            !lstatSync(config, { throwIfNoEntry: false })?.isDirectory() ||
            !lstatSync(dirname(config), { throwIfNoEntry: false })?.isDirectory()
          ) {
            throw new Error('未找到客户端配置目录')
          }
        }
      }
      const candidates = locations(clientId)
      const selected =
        before.state === 'outdated'
          ? candidates.filter((item) => item.state === 'outdated' && (clientId === 'codex' || item.path === before.path))
          : [
              roots[clientId]
                .filter((root) => statSync(root, { throwIfNoEntry: false })?.isDirectory())
                .map((root) => location(root))[0]
            ]
      if (!selected[0]) throw new Error('未找到客户端 Skill 目录')
      for (const item of selected) {
        if (!item) continue
        if (item.state === 'conflict') throw new Error('Skill 安装目录已有自定义内容，已保留原文件')
        assertWritable(item)
        if (!lstatSync(item.directory, { throwIfNoEntry: false })) mkdirSync(item.directory, { mode: 0o700, recursive: true })
        const previous = lstatSync(item.path, { throwIfNoEntry: false }) ? readFileSync(item.path, 'utf8') : undefined
        atomicWrite(item, previous, desired)
        if (previous === undefined) addInitialMetadata(item)
      }
      if (inspect(clientId).state !== 'current') throw new Error('Skill 写入后的检查未通过')
      return { state: before.state === 'absent' ? 'installed' : 'updated', path: selected[0].path }
    },
    uninstall(clientId: AutoLocalMcpClient, options: { preserveFor?: readonly string[] } = {}): { state: string; path: string } {
      const candidates = locations(clientId)
      const preserved = new Set(
        (options.preserveFor ?? [])
          .filter(isAutoLocalMcpClient)
          .flatMap((other) => locations(other).map((item) => item.target))
      )
      let removed = false
      let retained = false
      let conflict = false
      for (const item of candidates) {
        if (!lstatSync(item.path, { throwIfNoEntry: false })) continue
        if (preserved.has(item.target)) {
          retained = true
          continue
        }
        if (item.state === 'conflict' || !item.writable) {
          conflict = true
          continue
        }
        assertWritable(item)
        if (!known.has(readFileSync(item.path, 'utf8'))) throw new Error('Skill 已被其他程序修改，已保留原文件')
        unlinkSync(item.path)
        removed = true
        assertWritable(item)
        const uiParent = lstatSync(dirname(item.ui), { throwIfNoEntry: false })
        const ui = lstatSync(item.ui, { throwIfNoEntry: false })
        if (
          basename(item.path) === 'SKILL.md' &&
          uiParent?.isDirectory() &&
          !uiParent.isSymbolicLink() &&
          ui?.isFile() &&
          !ui.isSymbolicLink() &&
          readFileSync(item.ui, 'utf8') === desiredUi
        ) {
          unlinkSync(item.ui)
          if (readdirSync(dirname(item.ui)).length === 0) rmdirSync(dirname(item.ui))
        }
        if (item.directory !== item.root && readdirSync(item.directory).length === 0) rmdirSync(item.directory)
      }
      if (conflict) throw new Error('Skill 含有自定义内容或只读别名，已保留原文件')
      return {
        state: retained ? 'retained' : removed ? 'removed' : 'absent',
        path: candidates[0].path
      }
    }
  }
}

/* ------------------------------------------------------------------ *
 * 对外：接入 / 移除 / 状态检查
 * ------------------------------------------------------------------ */

export interface WiringPartResult {
  ok: boolean
  error?: string
}

export interface ClientWiringResult {
  mcp: WiringPartResult
  skill: WiringPartResult
}

export interface ClientWiringStatus {
  mcpReady: boolean | null
  skillReady: boolean | null
  note: string
  issue?: string
}

/**
 * 本机 AI 接入管理器：负责把 MCP 配置与 Skill 写入/移出各客户端配置文件，
 * 并在检查时报告 `mcpReady` / `skillReady`。
 */
export class LocalMcpWiring {
  private readonly adapters: Record<AutoLocalMcpClient, ClientAdapter>
  private readonly skills: ReturnType<typeof createCompanionSkillManager>
  /** 每个客户端最近一次接入/移除失败的提示。 */
  private readonly clientIssues = new Map<string, string>()
  port: number

  constructor(homeDirectory: string = homedir(), port: number = LOCAL_MCP_PORT) {
    this.port = port
    this.adapters = {
      'claude-code': makeJsonConfigAdapter(
        join(homeDirectory, '.claude.json'),
        false,
        { id: 'claude-code', label: 'Claude Code', note: '在 Claude Code 里输入 /mcp 启用' },
        join(homeDirectory, '.claude')
      ),
      codex: makeCodexAdapter(join(homeDirectory, '.codex', 'config.toml')),
      workbuddy: makeJsonConfigAdapter(join(homeDirectory, '.workbuddy', 'mcp.json'), false, {
        id: 'workbuddy',
        label: 'WorkBuddy',
        note: '重启 WorkBuddy 后生效'
      }),
      zcode: makeZCodeAdapter(homeDirectory),
      'deepseek-harness': makeDeepSeekHarnessAdapter(join(homeDirectory, '.dsh', 'cordis.patch.yml')),
      antigravity: makeJsonConfigAdapter(join(homeDirectory, '.gemini', 'config', 'mcp_config.json'), false, {
        id: 'antigravity',
        label: 'Antigravity',
        note: '可在 Antigravity 的 Customizations 中查看 MCP 服务'
      })
    }
    this.skills = createCompanionSkillManager(homeDirectory)
  }

  note(clientId: AutoLocalMcpClient): string {
    return this.adapters[clientId].note
  }

  /** 客户端配置里是否已有 Chat Memo 的 MCP 入口。 */
  isConnected(clientId: AutoLocalMcpClient): boolean {
    try {
      return this.adapters[clientId].isConnected(localConnectConfig(clientId, this.port))
    } catch {
      return false
    }
  }

  /** 接入：写入 MCP 配置 + 安装配套 Skill（幂等）。 */
  connect(clientId: AutoLocalMcpClient, options: { serverRunning?: boolean } = {}): ClientWiringResult {
    const cfg = localConnectConfig(clientId, this.port)
    let mcp: WiringPartResult
    let skill: WiringPartResult
    try {
      this.adapters[clientId].connect(cfg)
      if (!this.adapters[clientId].isConnected(cfg)) throw new Error('verify failed')
      mcp = { ok: true }
    } catch (error) {
      // 同名条目被其它配置占用时把具体原因透出，其余失败给通用提示（对齐原版）。
      const conflict = error instanceof Error && error.message.includes('占用')
      mcp = {
        ok: false,
        error: conflict
          ? (error as Error).message
          : options.serverRunning === false
            ? '本机互通服务尚未就绪，请稍后重试'
            : 'MCP 配置未能更新，请检查客户端配置后重试'
      }
    }
    try {
      this.skills.install(clientId)
      if (this.skills.inspect(clientId).state !== 'current') throw new Error('verify failed')
      skill = { ok: true }
    } catch (error) {
      const conflict = error instanceof Error && error.message.includes('自定义内容')
      skill = { ok: false, error: conflict ? '同名 Skill 含有自定义内容，已保留原文件' : 'Skill 未能更新，请检查目录或同名文件后重试' }
    }
    return { mcp, skill }
  }

  /** 关闭接入：移除 MCP 配置 + 卸载配套 Skill（其它已接入客户端共享的 Skill 保留）。 */
  disconnect(clientId: AutoLocalMcpClient, options: { preserveFor?: readonly string[] } = {}): ClientWiringResult {
    const cfg = localConnectConfig(clientId, this.port)
    let mcp: WiringPartResult
    let skill: WiringPartResult
    try {
      if (!options.preserveFor?.includes(clientId)) {
        this.adapters[clientId].disconnect(cfg)
        if (this.adapters[clientId].isConnected(cfg)) throw new Error('verify failed')
      }
      mcp = { ok: true }
    } catch (error) {
      const conflict = error instanceof Error && error.message.includes('占用')
      mcp = { ok: false, error: conflict ? (error as Error).message : 'MCP 配置未能移除，原配置已保留' }
    }
    try {
      this.skills.uninstall(clientId, { preserveFor: options.preserveFor })
      skill = { ok: true }
    } catch {
      skill = { ok: false, error: 'Skill 未能移除，自定义内容已保留' }
    }
    return { mcp, skill }
  }

  /** 记录一次接入/移除结果；全部成功则清除该客户端的问题提示。 */
  recordResult(clientId: string, result: ClientWiringResult): boolean {
    const errors = [!result.mcp.ok && result.mcp.error, !result.skill.ok && result.skill.error].filter(
      (item): item is string => Boolean(item)
    )
    if (errors.length) this.clientIssues.set(clientId, errors.join('；'))
    else this.clientIssues.delete(clientId)
    return errors.length === 0
  }

  issueOf(clientId: string): string | undefined {
    return this.clientIssues.get(clientId)
  }

  /** 检查某客户端当前是否已就绪（mcpReady / skillReady）并给出提示。 */
  inspect(clientId: AutoLocalMcpClient, enabled: boolean, serverRunning: boolean): ClientWiringStatus {
    const adapter = this.adapters[clientId]
    let mcpReady: boolean | null = null
    let skillReady: boolean | null = null
    let issue = this.clientIssues.get(clientId)
    const cfg = localConnectConfig(clientId, this.port)
    try {
      mcpReady = adapter.isConnected(cfg)
    } catch {
      issue = '查询入口暂时无法核验，请检查配置后重试。'
    }
    try {
      const skill = this.skills.inspect(clientId)
      skillReady = skill.state === 'current'
      if (skill.state === 'conflict') issue = '同名 Skill 含有其它内容，已保留，请处理后再试。'
    } catch {
      issue = '主动回忆 Skill 暂时无法核验，请重试。'
    }
    if (enabled && serverRunning && !issue) {
      if (mcpReady === false) issue = '查询入口尚未配置，请重新打开或重试。'
      else if (skillReady === false) issue = '查询入口已配置，主动回忆 Skill 尚未安装，请重试。'
    }
    if (enabled && mcpReady && skillReady && serverRunning) {
      this.clientIssues.delete(clientId)
      issue = undefined
    }
    return {
      mcpReady,
      skillReady,
      note: adapter.note,
      ...(issue ? { issue } : {})
    }
  }
}
