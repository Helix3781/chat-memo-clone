// 生成 deepseek-harness 的 .zstd 夹具：session.v4 事件流压缩为「两帧拼接」的 zstd 文件。
// 用法：node scripts/make-dsh-zstd-fixture.mjs  （在 outputs/chatmemo-clone 下运行）
import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'
import { zstdCompressSync } from 'node:zlib'

const projectRoot = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..')
const dir = path.join(projectRoot, 'tmp', 'capture-fixtures', 'home', '.dsh', 'sessions', '--fixture-ws--', 'dsh-zstd-sess-1')
fs.mkdirSync(dir, { recursive: true })

const line1 = JSON.stringify({
  type: 'session',
  version: 4,
  id: 'dsh-zstd-sess-1',
  createdAt: 1790000000000,
  cwd: 'C:\\fixture'
}) + '\n'
const line2 = JSON.stringify({
  type: 'agent/inbox/spliced',
  seq: 1,
  time: 1790000000500,
  data: {
    inserted: [
      { role: 'user', id: 'm1', content: [{ type: 'text', text: '<openviking-context source="profile">\n# 注入的上下文\n</openviking-context>\n深度搜索 第一条消息' }] },
      { role: 'user', id: 'm2', content: [{ type: 'text', text: '深度搜索 追问第二条' }] }
    ]
  }
}) + '\n'
const line3 = JSON.stringify({
  type: 'agent/inbox/spliced',
  seq: 2,
  time: 1790000000900,
  data: {
    inserted: [
      { role: 'assistant', id: 'm3', content: [{ type: 'text', text: '深度搜索 回复完成' }] }
    ]
  }
}) + '\n'

// 两帧拼接：帧 1 = 会话头 + 第一条 spliced；帧 2 = 第二条 spliced（验证多帧解压）。
const frame1 = zstdCompressSync(Buffer.from(line1 + line2, 'utf8'))
const frame2 = zstdCompressSync(Buffer.from(line3, 'utf8'))
const target = path.join(dir, 'session.v4.jsonl.zstd')
fs.writeFileSync(target, Buffer.concat([frame1, frame2]))
console.log('written', target, fs.statSync(target).size, 'bytes')
