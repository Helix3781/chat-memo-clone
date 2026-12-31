/**
 * 渲染层到主进程的统一桥。
 *
 * 非打包 / 纯浏览器下 `window.api` / `window.events` 由 preload 通过
 * contextBridge 暴露（类型见 src/preload.d.ts：`typeof api` / `typeof events`）。
 *
 * 这里只做三件事：
 *   1. 统一的 `call(method, onError?)`：内部自取 `window.api`，异常返回 undefined；
 *   2. 统一的 `onEvent(register, listener)`：内部自取 `window.events`，返回解绑函数；
 *   3. `hasBridge()`：当前环境是否可用 IPC。
 */

import type { ChatMemoApi, ChatMemoEvents } from '@preload/index'

/** 当前环境是否能访问 IPC 桥。 */
export function hasBridge(): boolean {
  return typeof window !== 'undefined' && Boolean(window.api)
}

/** 安全 invoke：内部取 `window.api`，失败返回 undefined 并回调 onError。 */
export async function call<T>(
  method: (api: ChatMemoApi) => Promise<T>,
  onError?: (error: unknown) => void
): Promise<T | undefined> {
  if (!hasBridge()) {
    onError?.(new Error('window.api 不可用（未运行在 Electron 中）'))
    return undefined
  }
  try {
    return await method(window.api)
  } catch (error) {
    onError?.(error)
    return undefined
  }
}

/**
 * 统一订阅：`register(window.events, listener)` 返回解绑函数。
 * 无桥环境返回空解绑。
 */
export function onEvent<T>(
  register: (events: ChatMemoEvents, listener: (payload: T) => void) => () => void,
  listener: (payload: T) => void
): () => void {
  if (!hasBridge()) return () => undefined
  return register(window.events, listener)
}

export type { ChatMemoApi, ChatMemoEvents }
