// 生成 deepseek-harness 的 .zstd 夹具：session.v4 事件流压缩为「两帧拼接」的 zstd 文件。
// 用法：node scripts/make-dsh-zstd-fixture.mjs  （在 outputs/chatmemo-clone 下运行）
import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'
import { zstdCompressSync } from 'node:zlib'

const projectRoot = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..')
const dir = path.join(projectRoot, 'tmp', 'capture-fixtures', 'home', '.dsh', 'sessions', '--fixture-ws--', 'dsh-zstd-sess-1')
fs.mkdirSync(dir, { recursive: true })

const rows = [
  { type: 'session', version: 4, id: 'dsh-zstd-sess-1', createdAt: 1790000000000, cwd: 'C:\\fixture', isSeeded: false },
  { type: 'permission/preset', seq: 0, time: 1790000000100, data: { preset: 'workspace-write' } },
  { type: 'session/title', seq: 1, time: 1790000000200, data: { title: '深度搜索会话标题' } },
  {
    type: 'user/message', seq: 2, time: 1790000000300, surfaceOp: 'append',
    data: { id: 'm0', role: 'user', source: { kind: 'plugin:openviking-memory' }, content: [{ type: 'text', text: '<openviking-context>记忆注入</openviking-context>' }] }
  },
  {
    type: 'user/message', seq: 3, time: 1790000000400, surfaceOp: 'append',
    data: { id: 'm1', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '深度搜索 第一条消息' }] }
  },
  {
    type: 'assistant/message', seq: 4, time: 1790000000500, surfaceOp: 'append',
    data: { message: { id: 'm2', role: 'assistant', content: [{ type: 'reasoning', text: '思考过程不应入库' }, { type: 'text', text: '深度搜索 回复完成' }, { type: 'tool-call', id: 'c1', name: 'pwsh', arguments: '{}' }] } }
  }
]
const text = rows.map((r) => JSON.stringify(r)).join('\n') + '\n'
const lines = text.split('\n')
// 两帧拼接：验证多帧解压（帧 1 前 5 行，帧 2 后 3 行）。
const frame1 = zstdCompressSync(Buffer.from(lines.slice(0, 5).join('\n') + '\n', 'utf8'))
const frame2 = zstdCompressSync(Buffer.from(lines.slice(5).join('\n'), 'utf8'))
const target = path.join(dir, 'session.v4.jsonl.zstd')
fs.writeFileSync(target, Buffer.concat([frame1, frame2]))
console.log('written', target, fs.statSync(target).size, 'bytes')
