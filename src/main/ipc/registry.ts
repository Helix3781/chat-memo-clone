import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { isKnownChannel, type IpcChannel } from '@shared/ipc'
import { toErrorPayload } from '../util/errors'
import { createLogger } from '../util/logger'

const log = createLogger('ipc')

/** 所有已注册通道（供校验脚本与运行时自检使用）。 */
export const registeredChannels = new Set<string>()

/** handler 上下文。 */
export interface IpcContext {
  /** 发送方窗口 ID（无窗口时为 undefined）。 */
  senderId: number | undefined
  event: IpcMainInvokeEvent
}

/** handler 签名。 */
export type IpcHandler = (context: IpcContext, ...args: unknown[]) => unknown | Promise<unknown>

/** 注册一个 invoke 通道。 */
export function handle(channel: IpcChannel, handler: IpcHandler): void {
  if (!isKnownChannel(channel)) {
    throw new Error(`拒绝注册未在契约中的通道：${channel}`)
  }
  if (registeredChannels.has(channel)) {
    // 契约里同值常量组（如 INTEROP_GUIDE / INTEROP_GUIDE_CHANNELS）会重复出现，
    // 此时保留首个 handler，仅记录一次注册。
    log.debug(`通道重复注册被忽略（同值常量组）：${channel}`)
    return
  }
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      const result = await handler({ senderId: event.sender.id, event }, ...args)
      return result === undefined ? null : result
    } catch (error) {
      const payload = toErrorPayload(error)
      log.warn(`通道 ${channel} 处理失败：${payload.code} ${payload.message}`)
      // 以结构化错误回传，而不是抛出，避免 renderer 侧拿到不可读的异常
      return { __error: true, ...payload }
    }
  })
  registeredChannels.add(channel)
}

/** 批量注册。 */
export function handleAll(entries: Record<string, IpcHandler>): void {
  for (const [channel, handler] of Object.entries(entries)) {
    handle(channel as IpcChannel, handler)
  }
}

/** 向某个窗口推送事件。 */
export function send(channel: IpcChannel, payload: unknown): void {
  if (!isKnownChannel(channel)) {
    log.warn(`拒绝推送未在契约中的通道：${channel}`)
    return
  }
  const { BrowserWindow } = require('electron') as typeof import('electron')
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload)
  }
}

/** 向指定窗口推送事件。 */
export function sendTo(windowId: number, channel: IpcChannel, payload: unknown): void {
  if (!isKnownChannel(channel)) {
    log.warn(`拒绝推送未在契约中的通道：${channel}`)
    return
  }
  const { BrowserWindow } = require('electron') as typeof import('electron')
  const window = BrowserWindow.fromId(windowId)
  if (window && !window.isDestroyed()) window.webContents.send(channel, payload)
}

/** 清理所有注册（测试用）。 */
export function resetRegistry(): void {
  for (const channel of registeredChannels) ipcMain.removeHandler(channel)
  registeredChannels.clear()
}
