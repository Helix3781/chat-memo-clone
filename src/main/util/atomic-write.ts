import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * 原子写入工具。
 *
 * 写入策略：同目录临时文件 → fsync → rename（Windows 下 rename 覆盖需先删除目标，
 * 故先尝试 rename，失败则退化为 unlink + rename，尽力保证不出现半截文件）。
 */

export interface AtomicWriteOptions {
  /** 写完后是否 fsync 文件与目录。默认 true。 */
  fsync?: boolean
  /** 文件权限（POSIX）。 */
  mode?: number
}

export async function atomicWriteFile(
  target: string,
  data: string | Uint8Array,
  options: AtomicWriteOptions = {}
): Promise<void> {
  const dir = dirname(target)
  await fs.mkdir(dir, { recursive: true })
  const tmp = join(dir, `.${randomBytes(8).toString('hex')}.tmp`)
  const payload = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data)
  let handle: fs.FileHandle | undefined
  try {
    handle = await fs.open(tmp, 'w', options.mode ?? 0o600)
    await handle.writeFile(payload)
    if (options.fsync !== false) await handle.sync()
    await handle.close()
    handle = undefined
    try {
      await fs.rename(tmp, target)
    } catch (error) {
      // Windows 上 rename 不能覆盖已存在的文件
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' && (error as NodeJS.ErrnoException).code !== 'EPERM') {
        throw error
      }
      await fs.rm(target, { force: true })
      await fs.rename(tmp, target)
    }
  } finally {
    if (handle) await handle.close().catch(() => undefined)
    await fs.rm(tmp, { force: true }).catch(() => undefined)
  }
}

export async function atomicWriteJson(
  target: string,
  value: unknown,
  options: AtomicWriteOptions = {}
): Promise<void> {
  await atomicWriteFile(target, `${JSON.stringify(value, null, 2)}\n`, options)
}

export async function readJsonFile<T>(target: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(target, 'utf8')
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}
