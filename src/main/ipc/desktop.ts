import { DESKTOP, TRAY_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import { app } from 'electron'
import { dataRoot, diagnosticsDir, libraryAssetsDir } from '../util/paths'
import { openPath } from '../util/shell'
import type { AppContext } from './context'
import type { DesktopAppInfo } from '@shared/types'

/** 桌面 / 窗口通道（DESKTOP 6 个 + TRAY 5 个）。 */
export function registerDesktopHandlers(context: AppContext): void {
  handle(DESKTOP.appInfo, (): DesktopAppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    electronVersion: process.versions.electron ?? '',
    chromeVersion: process.versions.chrome ?? '',
    nodeVersion: process.versions.node ?? '',
    platform: process.platform,
    arch: process.arch,
    locale: app.getLocale() as DesktopAppInfo['locale'],
    dataDirectory: dataRoot(),
    databasePath: context.database.file,
    packaged: app.isPackaged
  }))

  handle(DESKTOP.ackBrowserConnectionRequest, (_ctx, payload) => {
    const record = (payload ?? {}) as Record<string, unknown>
    return {
      acknowledged: true,
      requestId: String(record.requestId ?? ''),
      deviceId: String(record.deviceId ?? '')
    }
  })

  handle(DESKTOP.revealReferencedFile, async (_ctx, filePath) => {
    const target = String(filePath ?? '')
    const result = await openPath(target, { reveal: true })
    return { revealed: result.ok, path: target }
  })

  handle(DESKTOP.conversationAttachment, async (_ctx, payload) => {
    const record = (payload ?? {}) as Record<string, unknown>
    const fileName = String(record.fileName ?? '')
    if (!fileName) return { opened: false, reason: 'empty' }
    const result = await openPath(libraryAssetsDir())
    return { opened: result.ok, path: libraryAssetsDir(), fileName }
  })

  handle(DESKTOP.openLibraryDirectory, async () => {
    const result = await openPath(dataRoot())
    return { opened: result.ok, path: dataRoot() }
  })

  handle(DESKTOP.openDiagnosticsDirectory, async () => {
    const result = await openPath(diagnosticsDir())
    return { opened: result.ok, path: diagnosticsDir() }
  })

  // ---- 托盘 ----
  handle(TRAY_CHANNELS.showMain, () => {
    const window = context.getMainWindow()
    if (window) {
      if (window.isMinimized()) window.restore()
      window.show()
      window.focus()
      return { shown: true }
    }
    return { shown: false }
  })

  handle(TRAY_CHANNELS.requestQuit, () => {
    context.requestQuit()
    return { quitting: true }
  })

  handle(TRAY_CHANNELS.hide, () => {
    const tray = context.getTrayWindow()
    if (tray) {
      tray.hide()
      send(TRAY_CHANNELS.shown, { visible: false })
      return { hidden: true }
    }
    return { hidden: false }
  })

  handle(TRAY_CHANNELS.resize, (_ctx, height) => {
    const tray = context.getTrayWindow()
    const parsed = Number(height)
    if (!tray) return { resized: false, height: 0 }
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 2000) {
      return { resized: false, reason: 'tray_content_height_invalid' }
    }
    const bounds = tray.getBounds()
    tray.setBounds({ ...bounds, height: Math.round(parsed) })
    return { resized: true, height: Math.round(parsed) }
  })

  handle(TRAY_CHANNELS.shown, () => {
    const tray = context.getTrayWindow()
    return { visible: Boolean(tray?.isVisible()) }
  })
}
