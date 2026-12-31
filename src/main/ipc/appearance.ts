import { APPEARANCE_CHANNELS } from '@shared/ipc'
import { handle } from './registry'
import type { AppContext } from './context'

/** 外观通道（2 个）。 */
export function registerAppearanceHandlers(context: AppContext): void {
  handle(APPEARANCE_CHANNELS.get, () => context.settings.appearance())

  handle(APPEARANCE_CHANNELS.set, async (_ctx, preference) => {
    const state = await context.settings.setAppearance(String(preference ?? ''))
    // 同步原生窗口主题
    await applyNativeTheme(state.resolved)
    return state
  })
}

/** 把解析后的外观应用到原生窗口。 */
export async function applyNativeTheme(resolved: 'light' | 'dark'): Promise<void> {
  try {
    const { nativeTheme } = await import('electron')
    nativeTheme.themeSource = resolved
  } catch {
    /* 运行在无 Electron 环境的测试里时忽略 */
  }
}
