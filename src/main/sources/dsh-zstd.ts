/**
 * DeepSeek Harness 会话日志解压（`session.v4.jsonl.zstd`，多帧 zstd 流）。
 *
 * 与原版一致：按 zstd 帧结构逐帧切分（frame walking），每帧独立解压后拼接。
 * 纯 JS 解压（fzstd），不依赖 node:zlib 的 zstd（Electron 主进程 Node 版本不支持）。
 */
import { decompress } from 'fzstd'

/** 标准帧魔数 0xFD2FB528（小端字节 28 B5 2F FD）。 */
const FRAME_MAGIC = 4247762216

/**
 * 按帧结构游走一个 zstd 帧：魔数 + 帧头 + 一串数据块 + 可选校验和。
 * 每次 yield 需要的字节数，调用方喂回对应切片。
 */
function* frameParts(): Generator<number, void, Buffer> {
  const header = yield 5
  if (header.readUInt32LE(0) !== FRAME_MAGIC) throw new Error('invalid zstd frame magic')
  const descriptor = header[4]
  if (descriptor & 24) throw new Error('reserved descriptor bits set')
  const sizeFlag = descriptor >>> 6
  const singleSegment = (descriptor & 32) !== 0
  const dictionaryFlag = descriptor & 3
  const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
  const sizeBytes = sizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << sizeFlag
  const headerBytes = (singleSegment ? 0 : 1) + dictionaryBytes + sizeBytes
  if (headerBytes) yield headerBytes
  for (;;) {
    const block = (yield 3).readUIntLE(0, 3)
    const type = (block >>> 1) & 3
    if (type === 3) throw new Error('reserved zstd block type')
    const size = type === 1 ? 1 : block >>> 3
    if (size) yield size
    if (block & 1) break
  }
  if (descriptor & 4) yield 4
}

/** 把可能由多帧拼接的缓冲切成一帧一片。 */
export function* zstdFrames(buffer: Buffer): Generator<Buffer> {
  if (!buffer.length) throw new Error('empty zstd buffer')
  let offset = 0
  while (offset < buffer.length) {
    const start = offset
    const parts = frameParts()
    let step = parts.next()
    while (!step.done) {
      const end = offset + step.value
      if (end > buffer.length) throw new Error('truncated zstd frame')
      step = parts.next(buffer.subarray(offset, end))
      offset = end
    }
    yield buffer.subarray(start, offset)
  }
}

/** 解压多帧会话日志：逐帧解压后按帧序拼接。 */
export function decompressSessionLog(buffer: Buffer): Buffer {
  return Buffer.concat(Array.from(zstdFrames(buffer), (frame) => Buffer.from(decompress(frame))))
}
