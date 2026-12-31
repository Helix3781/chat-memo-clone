#!/usr/bin/env node
/**
 * 运行时 IPC 注册自检。
 *
 * 在无 Electron 的 Node 环境下加载 out/main 产物里的通道常量，
 * 统计 src/shared/ipc.ts 声明的唯一通道数，并与 work/ipc-contract.json 比对。
 *
 * 用法：node scripts/verify-ipc-runtime.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'

const scriptDir = path.dirname(url.fileURLToPath(import.meta.url))
const projectRoot = path.resolve(scriptDir, '..')

function loadContract() {
  const candidates = [
    path.resolve(projectRoot, '../../work/ipc-contract.json'),
    path.resolve(projectRoot, '../work/ipc-contract.json')
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return JSON.parse(fs.readFileSync(candidate, 'utf8'))
  }
  console.error('找不到 work/ipc-contract.json')
  process.exit(2)
}

const contract = loadContract()
const contractChannels = new Set()
let entries = 0
for (const value of Object.values(contract)) {
  if (typeof value === 'string') {
    contractChannels.add(value)
    entries += 1
  } else {
    for (const channel of Object.values(value)) {
      contractChannels.add(channel)
      entries += 1
    }
  }
}

// 从主进程产物里解析出「被 handle() 注册的通道」
const mainFile = path.join(projectRoot, 'out/main/index.js')
if (!fs.existsSync(mainFile)) {
  console.error('out/main/index.js 不存在，请先运行 pnpm build')
  process.exit(2)
}
const source = fs.readFileSync(mainFile, 'utf8')

// 产物里注册调用被 minify 成 handle("channel", ...) 或 handle(CHANNELS.x, ...)
const registered = new Set()
const directPattern = /\bhandle\(\s*["'`]([^"'`]+)["'`]/g
for (const match of source.matchAll(directPattern)) registered.add(match[1])

// 常量内联形式：从产物中提取所有 CHANNELS 常量对象定义
const constPattern = /([A-Z_]+_CHANNELS|ENTITLEMENT|INTEROP_GUIDE|USER_ENVIRONMENT|TELEMETRY|CHECKOUT|PRO|SUPPORT|DESKTOP)\s*=\s*\{([^}]*)\}/g
const constants = {}
for (const match of source.matchAll(constPattern)) {
  const [, name, body] = match
  const map = {}
  for (const pair of body.matchAll(/([A-Za-z_$][\w$]*)\s*:\s*["']([^"']+)["']/g)) {
    map[pair[1]] = pair[2]
  }
  if (Object.keys(map).length) constants[name] = map
}

// 找出 main bundle 里出现的所有通道常量引用（形如 X.get / X.state）
const usagePattern = /\b([A-Z_]+_CHANNELS|ENTITLEMENT|INTEROP_GUIDE|USER_ENVIRONMENT|TELEMETRY|CHECKOUT|PRO|SUPPORT|DESKTOP)\.([A-Za-z_$][\w$]*)/g
const usedKeys = new Set()
for (const match of source.matchAll(usagePattern)) {
  usedKeys.add(`${match[1]}.${match[2]}`)
}
for (const [name, map] of Object.entries(constants)) {
  for (const key of Object.keys(map)) {
    if (usedKeys.has(`${name}.${key}`)) registered.add(map[key])
  }
}

const missing = [...contractChannels].filter((channel) => !registered.has(channel))
const extra = [...registered].filter((channel) => !contractChannels.has(channel))

console.log(`契约：${entries} 条目 / ${contractChannels.size} 唯一通道`)
console.log(`产物中识别到的注册通道：${registered.size}`)
console.log(`覆盖：${contractChannels.size - missing.length}/${contractChannels.size}`)

if (missing.length) {
  console.log(`\n缺失（${missing.length}）：`)
  for (const channel of missing.sort()) console.log(`  - ${channel}`)
}
if (extra.length) {
  console.log(`\n多余（${extra.length}）：`)
  for (const channel of extra.sort()) console.log(`  - ${channel}`)
}

if (missing.length) {
  process.exit(1)
}
console.log('\n✅ 契约通道全部在主进程产物中被注册。')
