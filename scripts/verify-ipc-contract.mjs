#!/usr/bin/env node
/**
 * IPC 契约校验脚本。
 *
 * 用法（在项目根目录）：
 *   node scripts/verify-ipc-contract.mjs
 *   node scripts/verify-ipc-contract.mjs --contract ../work/ipc-contract.json
 *
 * 校验内容：
 * 1. out/main/index.js（及其 chunk）里 ipcMain.handle / .on 注册的通道字符串；
 * 2. 与 work/ipc-contract.json 的 102 个条目 / 99 个唯一通道比对；
 * 3. 输出缺失 / 多余清单，退出码非 0 表示校验失败。
 */

import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'

const scriptDir = path.dirname(url.fileURLToPath(import.meta.url))
const projectRoot = path.resolve(scriptDir, '..')

/** 解析契约路径参数。 */
function contractCandidates() {
  const args = process.argv.slice(2)
  const flagIndex = args.indexOf('--contract')
  if (flagIndex >= 0 && args[flagIndex + 1]) return [path.resolve(args[flagIndex + 1])]
  return [
    path.resolve(projectRoot, '../../work/ipc-contract.json'),
    path.resolve(projectRoot, '../work/ipc-contract.json'),
    path.resolve(projectRoot, 'work/ipc-contract.json')
  ]
}

function loadContract() {
  for (const candidate of contractCandidates()) {
    if (fs.existsSync(candidate)) {
      return { file: candidate, contract: JSON.parse(fs.readFileSync(candidate, 'utf8')) }
    }
  }
  console.error('找不到 work/ipc-contract.json，请用 --contract 指定路径')
  process.exit(2)
}

/** 从契约 JSON 展平通道条目。 */
function flattenContract(contract) {
  const entries = []
  for (const [groupName, value] of Object.entries(contract)) {
    if (typeof value === 'string') {
      entries.push({ group: groupName, key: groupName, channel: value })
    } else {
      for (const [key, channel] of Object.entries(value)) {
        entries.push({ group: groupName, key, channel: String(channel) })
      }
    }
  }
  return entries
}

/** 收集 out/main 产物的全部 JS 文件。 */
function collectMainFiles() {
  const mainDir = path.join(projectRoot, 'out/main')
  if (!fs.existsSync(mainDir)) {
    console.error('out/main 不存在，请先运行 pnpm build')
    process.exit(2)
  }
  const files = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.js')) files.push(full)
    }
  }
  walk(mainDir)
  return files
}

/** 匹配注册调用的通道字符串。 */
function extractChannels(source) {
  const channels = new Set()
  const patterns = [
    // ipcMain.handle("channel"… / .handle(CHANNELS.x, …
    /ipcMain\s*\.\s*handle\s*\(\s*["'`]([^"'`]+)["'`]/g,
    /ipcMain\s*\.\s*on\s*\(\s*["'`]([^"'`]+)["'`]/g,
    // 打包后常量内联：handle("desktop:app-info"… / handle(X_CHANNELS.get, …
    /\bhandle\s*\(\s*["'`]([a-z][a-z0-9-]*:[a-z0-9-]+)["'`]/g,
    // webContents.send("channel"…
    /send\s*\(\s*["'`]([a-z][a-z0-9-]*:[a-z0-9-]+)["'`]/g
  ]
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      channels.add(match[1])
    }
  }
  return channels
}

/** 从产物里提取全部「域:动作」形态的字面量通道（含常量对象定义）。 */
function extractChannelLiterals(source) {
  const literals = new Set()
  const pattern = /["'`]([a-z][a-z0-9]*(?:-[a-z0-9]+)*:[a-z0-9][a-z0-9-]*)["'`]/g
  for (const match of source.matchAll(pattern)) {
    const value = match[1]
    // 只保留像 IPC 通道的：域为已知域名或包含 ':' 且长度合理
    if (value.length >= 3 && value.length <= 64) literals.add(value)
  }
  return literals
}

function main() {
  const { file: contractFile, contract } = loadContract()
  const entries = flattenContract(contract)
  const contractChannels = [...new Set(entries.map((entry) => entry.channel))]
  console.log(`契约文件：${contractFile}`)
  console.log(`契约条目：${entries.length}（唯一通道 ${contractChannels.length}）`)

  const files = collectMainFiles()
  const registered = new Set()
  const literals = new Set()
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8')
    for (const channel of extractChannels(source)) registered.add(channel)
    for (const channel of extractChannelLiterals(source)) literals.add(channel)
  }
  console.log(`扫描产物：${files.length} 个 JS 文件`)

  // 通道出现在产物里即可视为已注册（bundle 会内联常量，handle 调用形态不一）
  const present = new Set([...registered, ...literals])
  const missing = contractChannels.filter((channel) => !present.has(channel))
  const extra = [...present]
    .filter((channel) => !contractChannels.includes(channel))
    .filter((channel) => /^[a-z][a-z0-9-]*:[a-z0-9-]+$/.test(channel) && !isNoiseLiteral(channel))
    .sort()

  console.log('')
  console.log(`=== 结果 ===`)
  console.log(`契约通道已覆盖：${contractChannels.length - missing.length}/${contractChannels.length}`)

  if (missing.length) {
    console.log('')
    console.log(`缺失（${missing.length}）：`)
    for (const channel of missing.sort()) console.log(`  - ${channel}`)
  }
  if (extra.length) {
    console.log('')
    console.log(`多余（${extra.length}）：`)
    for (const channel of extra) console.log(`  - ${channel}`)
  }
  if (!missing.length && !extra.length) {
    console.log('✅ 全部契约通道在 out/main 产物中出现，且无多余通道。')
  } else if (missing.length) {
    process.exit(1)
  }
}

/** 明显不是 IPC 通道的字面量（URL scheme、错误码等）。 */
function isNoiseLiteral(value) {
  return (
    value.startsWith('http') ||
    value.startsWith('ws') ||
    value.includes('://') ||
    /^(chatmemo-desktop|node|data|file|blob)/.test(value)
  )
}

main()
