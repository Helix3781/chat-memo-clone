import type { ChatMemoApi, ChatMemoEvents } from './preload/index'

/**
 * renderer 侧的 `window.api` / `window.events` 类型声明。
 *
 * 通过 contextBridge 暴露的两个对象（89 个 invoke + 17 个订阅），
 * 由 src/preload/index.ts 里的 `api` / `events` 对象定义，类型直接取自 `typeof`。
 *
 * 用法：
 *   const state = await window.api.getLibraryState()
 *   window.events.onLibraryChanged((payload) => { … })
 */

declare global {
  interface Window {
    api: ChatMemoApi
    events: ChatMemoEvents
  }
}

export {}
