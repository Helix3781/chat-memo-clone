import { shell } from 'electron'
import { createLogger } from './logger'

const log = createLogger('shell')

/** 打开路径 / 文件（可选用系统文件管理器定位）。 */
export async function openPath(
  target: string,
  options: { reveal?: boolean } = {}
): Promise<{ ok: boolean; error?: string }> {
  if (!target) return { ok: false, error: 'empty' }
  try {
    if (options.reveal) {
      await shell.showItemInFolder(target)
      return { ok: true }
    }
    const result = await shell.openPath(target)
    if (result) return { ok: false, error: result }
    return { ok: true }
  } catch (error) {
    log.warn(`打开路径失败：${target}`, error)
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** 使用默认浏览器打开外部 URL。 */
export async function openExternal(url: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await shell.openExternal(url)
    return { ok: true }
  } catch (error) {
    log.warn(`打开外部链接失败：${url}`, error)
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
