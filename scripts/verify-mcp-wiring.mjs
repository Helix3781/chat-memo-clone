#!/usr/bin/env node
/**
 * 本机 AI「一键接入」验证：在临时 HOME 里构造各客户端真实配置文件，
 * 验证 connect（写 MCP 配置 + 安装 Skill）、inspect（mcpReady/skillReady）、
 * disconnect（清理且保留其它配置）、冲突保护（同名条目 / 自定义 Skill）。
 *
 * 用法：node scripts/verify-mcp-wiring.mjs
 */
import { register } from 'node:module'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

if (!process.execArgv.includes('--experimental-transform-types')) {
  const rerun = spawnSync(process.execPath, ['--experimental-transform-types', ...process.argv.slice(1)], {
    stdio: 'inherit',
    env: process.env
  })
  process.exit(rerun.status ?? rerun.code ?? 0)
}

register('./capture-hooks.mjs', import.meta.url)

const { parse: parseToml } = await import('smol-toml')
const { parseDocument } = await import('yaml')
const { LocalMcpWiring, AUTO_LOCAL_MCP_CLIENTS, buildCompanionSkillFile, localConnectConfig } = await import(
  '../src/main/services/mcp-client-wiring.ts'
)

let pass = 0
let fail = 0
function check(name, condition, detail = '') {
  if (condition) {
    pass++
  } else {
    fail++
    console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`)
  }
}
const read = (p) => fs.readFileSync(p, 'utf8')
const write = (p, text) => {
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, text, 'utf8')
}

/* ---------- 夹具 ---------- */
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'chatmemo-wiring-'))
const claudeJson = path.join(home, '.claude.json')
const codexToml = path.join(home, '.codex', 'config.toml')
const workbuddyJson = path.join(home, '.workbuddy', 'mcp.json')
const zcodeJson = path.join(home, '.zcode', 'cli', 'config.json')
const agentsMcp = path.join(home, '.agents', 'mcp.json')
const dshYaml = path.join(home, '.dsh', 'cordis.patch.yml')
const geminiJson = path.join(home, '.gemini', 'config', 'mcp_config.json')

const originalClaude = JSON.stringify(
  { userID: 'u', mcpServers: { magpie: { type: 'http', url: 'http://127.0.0.1:3425/mcp/magpie/hub/claude' } } },
  null,
  2
)
const originalCodex =
  'model = "x"\n\n[mcp_servers]\n\n[mcp_servers.magpie]\nurl = "http://127.0.0.1:3425/mcp/magpie/hub/codex"\nstartup_timeout_sec = 50\n'
const originalWorkbuddy = JSON.stringify(
  {
    mcpServers: {
      magpie: { type: 'http', url: 'http://127.0.0.1:3425/mcp/magpie/hub/workbuddy' },
      openviking: { type: 'http', url: 'http://192.168.31.61:1933/mcp', headers: { 'X-API-Key': 'k' } }
    }
  },
  null,
  2
)
const originalZcode = JSON.stringify(
  { mcp: { servers: { magpie: { type: 'http', url: 'http://127.0.0.1:3425/mcp/magpie/hub/zcode' } } }, hooks: { enabled: true } },
  null,
  2
)
const originalDsh = `- insert:
    - id: rea-mcp
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: rea
        transport: stdio
        command: node
        args:
          - rea.mjs
    - id: bitbrowser-mcp
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: bitbrowser
        transport: streamable-http
        url: http://127.0.0.1:54345/mcp
`
const originalGemini = JSON.stringify(
  { mcpServers: { magpie: { serverUrl: 'http://127.0.0.1:3425/mcp/magpie/hub/agy' } } },
  null,
  2
)

write(claudeJson, originalClaude)
fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
write(codexToml, originalCodex)
write(workbuddyJson, originalWorkbuddy)
write(zcodeJson, originalZcode)
write(dshYaml, originalDsh)
write(geminiJson, originalGemini)
for (const dir of [
  '.claude/skills',
  '.codex/skills',
  '.workbuddy/skills',
  '.zcode/skills',
  '.dsh/skills',
  '.gemini/config/skills',
  '.agents/skills'
]) {
  fs.mkdirSync(path.join(home, dir), { recursive: true })
}

const wiring = new LocalMcpWiring(home)
const skillFile = buildCompanionSkillFile()
const skillRel = {
  'claude-code': '.claude/skills/chat-memo-recall/SKILL.md',
  codex: '.codex/skills/chat-memo-recall/SKILL.md',
  workbuddy: '.workbuddy/skills/chat-memo-recall/SKILL.md',
  'deepseek-harness': '.dsh/skills/chat-memo-recall/SKILL.md',
  zcode: '.zcode/skills/chat-memo-recall/SKILL.md',
  antigravity: '.gemini/config/skills/chat-memo-recall/SKILL.md'
}

/* ---------- 1. 初始：全部未接入 ---------- */
for (const id of AUTO_LOCAL_MCP_CLIENTS) {
  const st = wiring.inspect(id, false, true)
  check(`初始 ${id} mcpReady=false`, st.mcpReady === false)
  check(`初始 ${id} skillReady=false`, st.skillReady === false)
}

/* ---------- 2. 逐个 connect ---------- */
for (const id of AUTO_LOCAL_MCP_CLIENTS) {
  const result = wiring.connect(id)
  check(`${id} connect 成功`, result.mcp.ok && result.skill.ok, JSON.stringify(result))
  check(`${id} 记录结果无 issue`, wiring.recordResult(id, result) === true)
  const st = wiring.inspect(id, true, true)
  check(`${id} inspect 后 mcpReady=true`, st.mcpReady === true, JSON.stringify(st))
  check(`${id} inspect 后 skillReady=true`, st.skillReady === true, JSON.stringify(st))
  check(`${id} inspect 后无 issue`, st.issue === undefined, JSON.stringify(st))
  check(`${id} Skill 已写入`, fs.existsSync(path.join(home, skillRel[id])) && read(path.join(home, skillRel[id])) === skillFile)
  check(`${id} Skill UI 元数据已写入`, read(path.join(home, path.dirname(skillRel[id]), 'agents', 'openai.yaml')).includes('Chat Memo'))
}

/* ---------- 3. 各配置文件内容校验 ---------- */
{
  const cfg = JSON.parse(read(claudeJson))
  check('claude.json 写入 chatmemo 条目', JSON.stringify(cfg.mcpServers.chatmemo) === JSON.stringify({ type: 'http', url: 'http://127.0.0.1:3790/mcp/claude-code' }), JSON.stringify(cfg.mcpServers.chatmemo))
  check('claude.json 保留原条目与字段', cfg.userID === 'u' && cfg.mcpServers.magpie.url.includes('magpie'))
  const toml = parseToml(read(codexToml))
  check('codex config.toml 写入 mcp_servers.chatmemo', toml.mcp_servers.chatmemo.url === 'http://127.0.0.1:3790/mcp/codex', JSON.stringify(toml.mcp_servers.chatmemo))
  check('codex config.toml 保留 magpie 与其它 key', toml.mcp_servers.magpie.url.includes('magpie') && toml.model === 'x')
  const wb = JSON.parse(read(workbuddyJson))
  check('workbuddy mcp.json 写入 chatmemo', wb.mcpServers.chatmemo.url === 'http://127.0.0.1:3790/mcp/workbuddy')
  check('workbuddy mcp.json 保留 openviking', wb.mcpServers.openviking.headers['X-API-Key'] === 'k')
  const zc = JSON.parse(read(zcodeJson))
  check('zcode config.json 写入 mcp.servers.chatmemo', zc.mcp.servers.chatmemo.url === 'http://127.0.0.1:3790/mcp/zcode')
  check('zcode config.json 保留 hooks 与 magpie', zc.hooks.enabled === true && zc.mcp.servers.magpie.url.includes('magpie'))
  const dsh = parseDocument(read(dshYaml)).toJS()
  const rows = dsh.flatMap((patch) => patch.insert ?? [])
  check('dsh cordis.patch.yml 追加 mcp-chatmemo 条目', rows.some((row) => row.id === 'mcp-chatmemo' && row.name === '@deepseek-ai/dsh-mcp-client' && row.config.serverName === 'chatmemo' && row.config.transport === 'streamable-http' && row.config.url === 'http://127.0.0.1:3790/mcp/deepseek-harness'))
  check('dsh cordis.patch.yml 保留 rea-mcp 与 bitbrowser-mcp', rows.some((row) => row.id === 'rea-mcp') && rows.some((row) => row.id === 'bitbrowser-mcp'))
  const gm = JSON.parse(read(geminiJson))
  check('gemini mcp_config.json 写入 serverUrl 形态 chatmemo', JSON.stringify(gm.mcpServers.chatmemo) === JSON.stringify({ serverUrl: 'http://127.0.0.1:3790/mcp/antigravity' }), JSON.stringify(gm.mcpServers.chatmemo))
  check('gemini mcp_config.json 保留 magpie', gm.mcpServers.magpie.serverUrl.includes('magpie'))
  for (const id of AUTO_LOCAL_MCP_CLIENTS) {
    check(`${id} 备份文件已生成`, fs.readdirSync(path.dirname(id === 'claude-code' ? claudeJson : id === 'codex' ? codexToml : id === 'workbuddy' ? workbuddyJson : id === 'zcode' ? zcodeJson : id === 'deepseek-harness' ? dshYaml : geminiJson)).some((f) => f.includes('.chatmemo-') && f.endsWith('.bak')))
  }
}

/* ---------- 4. 幂等：再次 connect 不变 ---------- */
{
  const before = read(codexToml)
  const r = wiring.connect('codex')
  check('codex 重复 connect 仍成功且文件不变', r.mcp.ok && r.skill.ok && read(codexToml) === before)
  check('codex 重复 connect skill 状态 current', wiring.inspect('codex', true, true).skillReady === true)
}

/* ---------- 5. 逐个 disconnect，清理干净 ---------- */
for (const id of [...AUTO_LOCAL_MCP_CLIENTS].reverse()) {
  const result = wiring.disconnect(id)
  check(`${id} disconnect 成功`, result.mcp.ok && result.skill.ok, JSON.stringify(result))
  wiring.recordResult(id, result)
  const st = wiring.inspect(id, false, true)
  check(`${id} disconnect 后 mcpReady=false`, st.mcpReady === false)
  check(`${id} disconnect 后 skillReady=false`, st.skillReady === false)
  check(`${id} Skill 目录已移除`, !fs.existsSync(path.join(home, skillRel[id].replace(/\/SKILL\.md$/, ''))))
}
{
  const cfg = JSON.parse(read(claudeJson))
  check('claude.json 清理后保留原条目', !('chatmemo' in cfg.mcpServers) && cfg.mcpServers.magpie.url.includes('magpie') && cfg.userID === 'u')
  const toml = parseToml(read(codexToml))
  check('codex 清理后保留原条目', !('chatmemo' in toml.mcp_servers) && toml.mcp_servers.magpie.url.includes('magpie') && toml.model === 'x')
  const wb = JSON.parse(read(workbuddyJson))
  check('workbuddy 清理后保留原条目', !('chatmemo' in wb.mcpServers) && wb.mcpServers.openviking.headers['X-API-Key'] === 'k')
  const zc = JSON.parse(read(zcodeJson))
  check('zcode 清理后保留原条目', !('chatmemo' in zc.mcp.servers) && zc.mcp.servers.magpie.url.includes('magpie') && zc.hooks.enabled === true)
  const dsh = parseDocument(read(dshYaml)).toJS()
  const rows = dsh.flatMap((patch) => patch.insert ?? [])
  check('dsh 清理后恢复原内容（无 mcp-chatmemo，保留 rea/bitbrowser）', !rows.some((row) => row.id === 'mcp-chatmemo') && rows.some((row) => row.id === 'rea-mcp') && rows.some((row) => row.id === 'bitbrowser-mcp'))
  const gm = JSON.parse(read(geminiJson))
  check('gemini 清理后保留原条目', !('chatmemo' in gm.mcpServers) && gm.mcpServers.magpie.serverUrl.includes('magpie'))
}

/* ---------- 6. 冲突保护（独立夹具） ---------- */
{
  const home2 = fs.mkdtempSync(path.join(os.tmpdir(), 'chatmemo-wiring-conflict-'))
  // codex 同名条目指向别的地址 → 不得覆盖
  const foreign = '[mcp_servers.chatmemo]\nurl = "http://127.0.0.1:9999/other"\n'
  write(path.join(home2, '.codex', 'config.toml'), foreign)
  // dsh 同名 serverName 指向别的地址 → 不得覆盖
  const foreignDsh = `- insert:\n    - id: other\n      name: "@deepseek-ai/dsh-mcp-client"\n      config:\n        serverName: chatmemo\n        transport: streamable-http\n        url: http://127.0.0.1:3790/mcp/other\n`
  write(path.join(home2, '.dsh', 'cordis.patch.yml'), foreignDsh)
  // workbuddy 自定义 Skill → 保留原文件
  const customSkill = '---\nname: chat-memo-recall\ndescription: my own skill\n---\n\ncustom content\n'
  write(path.join(home2, '.workbuddy', 'skills', 'chat-memo-recall', 'SKILL.md'), customSkill)
  write(path.join(home2, '.workbuddy', 'mcp.json'), '{"mcpServers":{}}\n')
  fs.mkdirSync(path.join(home2, '.claude'), { recursive: true })
  write(path.join(home2, '.claude.json'), '{"mcpServers":{}}\n')
  write(path.join(home2, '.zcode', 'cli', 'config.json'), '{"mcp":{"servers":{}}}\n')
  write(path.join(home2, '.agents', 'mcp.json'), '{"mcpServers":{"someone":{}}}\n')
  write(path.join(home2, '.gemini', 'config', 'mcp_config.json'), '{"mcpServers":{}}\n')
  for (const dir of ['.claude/skills', '.codex/skills', '.workbuddy/skills', '.zcode/skills', '.dsh/skills', '.gemini/config/skills']) {
    fs.mkdirSync(path.join(home2, dir), { recursive: true })
  }

  const w2 = new LocalMcpWiring(home2)
  const codexResult = w2.connect('codex')
  check('codex 同名条目被占用：mcp 失败并提示', codexResult.mcp.ok === false && /占用/.test(codexResult.mcp.error ?? ''), JSON.stringify(codexResult))
  check('codex 同名条目被占用：原文件未改动', read(path.join(home2, '.codex', 'config.toml')) === foreign)
  check('codex 被占用：Skill 仍正常安装', codexResult.skill.ok === true)

  const dshResult = w2.connect('deepseek-harness')
  check('dsh 同名 serverName 被占用：mcp 失败', dshResult.mcp.ok === false && /占用/.test(dshResult.mcp.error ?? ''), JSON.stringify(dshResult))
  check('dsh 同名 serverName 被占用：原文件未改动', read(path.join(home2, '.dsh', 'cordis.patch.yml')) === foreignDsh)

  const wbResult = w2.connect('workbuddy')
  check('workbuddy 自定义 Skill：mcp 成功', wbResult.mcp.ok === true)
  check('workbuddy 自定义 Skill：skill 失败并保留原文件', wbResult.skill.ok === false && read(path.join(home2, '.workbuddy', 'skills', 'chat-memo-recall', 'SKILL.md')) === customSkill)

  // zcode：primary 的 servers 为空 → 回退写入 ~/.agents/mcp.json
  const zcResult = w2.connect('zcode')
  check('zcode 回退 ~/.agents/mcp.json 成功', zcResult.mcp.ok === true && zcResult.skill.ok === true, JSON.stringify(zcResult))
  const zcPrimary = JSON.parse(read(path.join(home2, '.zcode', 'cli', 'config.json')))
  const zcFallback = JSON.parse(read(path.join(home2, '.agents', 'mcp.json')))
  check('zcode 回退：primary 未写入，fallback 写入 chatmemo', !('chatmemo' in zcPrimary.mcp.servers) && zcFallback.mcpServers.chatmemo.url === 'http://127.0.0.1:3790/mcp/zcode', JSON.stringify(zcFallback))
  check('zcode 回退：fallback 保留原有条目', Boolean(zcFallback.mcpServers.someone))
  const zcOff = w2.disconnect('zcode')
  check('zcode 回退：断开后清理干净', zcOff.mcp.ok && zcOff.skill.ok && !('chatmemo' in JSON.parse(read(path.join(home2, '.agents', 'mcp.json'))).mcpServers))

  // 关闭前先把 codex 的“占用”解除：才能验证 remove 对共享 skill 的保留（略）
  const claudeResult = w2.connect('claude-code')
  check('claude-code 正常接入（无冲突夹具）', claudeResult.mcp.ok && claudeResult.skill.ok)
  const gm = w2.connect('antigravity')
  check('antigravity 正常接入', gm.mcp.ok && gm.skill.ok)
  check('antigravity chatmemo 条目形态', JSON.stringify(JSON.parse(read(path.join(home2, '.gemini', 'config', 'mcp_config.json'))).mcpServers.chatmemo) === JSON.stringify({ serverUrl: 'http://127.0.0.1:3790/mcp/antigravity' }))
}

console.log(`\n一键接入验证：${pass} 通过 / ${fail} 失败`)
process.exit(fail === 0 ? 0 : 1)
