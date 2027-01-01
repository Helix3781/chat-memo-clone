import { EventEmitter } from 'node:events'
import { AppError } from '../util/errors'
import { createLogger } from '../util/logger'

/** 本软件统一浅色主题：不提供深色外观。 */
const ALWAYS_LIGHT_APPEARANCE = true
import { settingsPath } from '../util/paths'
import { atomicWriteJson, readJsonFile } from '../util/atomic-write'
import type {
  AppearancePreference,
  AppearanceState,
  InteropGuideState,
  OnboardingAction,
  OnboardingState,
  OnboardingStep,
  StartupState,
  UiLocale
} from '@shared/types'

const log = createLogger('settings')

/** 界面语言定义。 */
export const UI_LOCALE_DEFINITIONS: Record<UiLocale, { id: UiLocale; name: string; direction: 'ltr' | 'rtl' }> = {
  'zh-CN': { id: 'zh-CN', name: '简体中文', direction: 'ltr' },
  en: { id: 'en', name: 'English', direction: 'ltr' }
}

interface SettingsRecord {
  locale: UiLocale
  appearance: AppearancePreference
  startupDismissed: boolean
  onboardingFinished: OnboardingStep[]
  onboardingDismissed: boolean
  interopGuideDismissed: boolean
  firstOpenAt: string | null
  /** 被用户关闭的采集渠道 id 列表。 */
  disabledSources: string[]
  /** 跨设备云同步开关（本地闭环：无服务端，仅记录偏好）。 */
  cloudSync: boolean
}

/**
 * 设置服务：语言 / 外观 / 开机自启 / 引导 / 互通引导的持久化。
 */
export class SettingsService {
  private readonly events = new EventEmitter()
  private record: SettingsRecord = {
    locale: 'zh-CN',
    appearance: 'light',
    startupDismissed: false,
    onboardingFinished: [],
    onboardingDismissed: false,
    interopGuideDismissed: false,
    firstOpenAt: null,
    disabledSources: [],
    cloudSync: false
  }
  /** 平台上报的开机自启状态。 */
  private startupEnabled = false
  private startupSupported = process.platform === 'win32' || process.platform === 'darwin'

  constructor() {
    this.events.setMaxListeners(32)
  }

  onChanged(listener: (event: { scope: string; payload: unknown }) => void): () => void {
    this.events.on('changed', listener)
    return () => this.events.off('changed', listener)
  }

  private emit(scope: string, payload: unknown): void {
    this.events.emit('changed', { scope, payload })
  }

  /** 从磁盘加载。 */
  async load(): Promise<void> {
    this.record = await readJsonFile<SettingsRecord>(settingsPath(), this.record)
    await this.refreshStartupState()
  }

  private async persist(): Promise<void> {
    try {
      await atomicWriteJson(settingsPath(), this.record)
    } catch (error) {
      log.warn('保存设置失败', error)
      throw new AppError('appearance_write_failed', '设置写入失败', { cause: error })
    }
  }

  /* ---------------------------------------------------------------- *
   * 语言
   * ---------------------------------------------------------------- */

  locale(): { id: UiLocale; name: string; direction: 'ltr' | 'rtl'; available: Array<{ id: UiLocale; name: string }> } {
    return {
      ...UI_LOCALE_DEFINITIONS[this.record.locale],
      available: Object.values(UI_LOCALE_DEFINITIONS).map((item) => ({ id: item.id, name: item.name }))
    }
  }

  async setLocale(locale: string): Promise<{ id: UiLocale; name: string; direction: 'ltr' | 'rtl' }> {
    if (!(locale in UI_LOCALE_DEFINITIONS)) {
      throw new AppError('ui_locale_invalid', `不支持的界面语言：${locale}`)
    }
    this.record.locale = locale as UiLocale
    await this.persist()
    const value = UI_LOCALE_DEFINITIONS[this.record.locale]
    this.emit('ui-locale', value)
    return value
  }

  /* ---------------------------------------------------------------- *
   * 外观
   * ---------------------------------------------------------------- */

  appearance(): AppearanceState {
    // 本软件统一浅色主题：不解析系统深色偏好。
    const resolved: 'light' | 'dark' = ALWAYS_LIGHT_APPEARANCE
      ? 'light'
      : this.record.appearance === 'system'
        ? 'light'
        : this.record.appearance
    return {
      preference: this.record.appearance,
      resolved,
      updatedAt: new Date().toISOString()
    }
  }

  async setAppearance(preference: string): Promise<AppearanceState> {
    if (!['system', 'light', 'dark'].includes(preference)) {
      throw new AppError('appearance_invalid', `不支持的外观设置：${preference}`)
    }
    // 统一浅色：忽略 dark 请求，强制写 light。
    this.record.appearance = ALWAYS_LIGHT_APPEARANCE ? 'light' : (preference as AppearancePreference)
    await this.persist()
    const state = this.appearance()
    this.emit('appearance', state)
    return state
  }

  /* ---------------------------------------------------------------- *
   * 开机自启
   * ---------------------------------------------------------------- */

  async refreshStartupState(): Promise<StartupState> {
    try {
      const { app } = await import('electron')
      this.startupEnabled = app.getLoginItemSettings().openAtLogin
      this.startupSupported = true
    } catch (error) {
      log.warn('读取开机自启状态失败', error)
      this.startupEnabled = false
      this.startupSupported = false
    }
    return this.startupState()
  }

  startupState(): StartupState {
    return {
      enabled: this.startupEnabled,
      supported: this.startupSupported,
      dismissed: this.record.startupDismissed,
      updatedAt: new Date().toISOString()
    }
  }

  async setStartup(enabled: boolean): Promise<StartupState> {
    try {
      const { app } = await import('electron')
      app.setLoginItemSettings({ openAtLogin: enabled, args: ['--hidden'] })
      this.startupEnabled = enabled
    } catch (error) {
      if (error instanceof AppError) throw error
      throw new AppError('startup_platform_set_failed', '设置开机自启失败', { cause: error })
    }
    await this.persist()
    const state = this.startupState()
    this.emit('startup', state)
    return state
  }

  async dismissStartup(): Promise<StartupState> {
    this.record.startupDismissed = true
    await this.persist()
    const state = this.startupState()
    this.emit('startup', state)
    return state
  }

  /* ---------------------------------------------------------------- *
   * 引导
   * ---------------------------------------------------------------- */

  onboarding(): OnboardingState {
    const finished = [...this.record.onboardingFinished]
    const step = nextOnboardingStep(finished)
    return {
      step,
      completed: finished.length >= ONBOARDING_STEPS.length,
      dismissed: this.record.onboardingDismissed,
      finished,
      firstOpenAt: this.record.firstOpenAt,
      updatedAt: new Date().toISOString()
    }
  }

  async onboardingAction(action: string): Promise<OnboardingState> {
    const valid: OnboardingAction[] = ['next', 'back', 'skip', 'finish', 'restart', 'reset']
    if (!valid.includes(action as OnboardingAction)) {
      throw new AppError('onboarding_action_invalid', `未知的引导动作：${action}`)
    }
    const finished = new Set(this.record.onboardingFinished)
    if (action === 'reset') {
      this.record.onboardingFinished = []
      this.record.onboardingDismissed = false
      this.record.firstOpenAt = null
    } else if (action === 'finish') {
      for (const step of ONBOARDING_STEPS) finished.add(step)
      this.record.onboardingFinished = [...finished]
    } else if (action === 'skip') {
      this.record.onboardingDismissed = true
    } else {
      const current = nextOnboardingStep([...finished])
      finished.add(current)
      this.record.onboardingFinished = [...finished]
    }
    if (!this.record.firstOpenAt) this.record.firstOpenAt = new Date().toISOString()
    await this.persist()
    const state = this.onboarding()
    this.emit('onboarding', state)
    return state
  }

  /* ---------------------------------------------------------------- *
   * 互通引导
   * ---------------------------------------------------------------- */

  /** 跨设备云同步开关状态。 */
  cloudSync(): { enabled: boolean; supported: boolean } {
    return { enabled: this.record.cloudSync === true, supported: false }
  }

  async setCloudSync(enabled: boolean): Promise<{ enabled: boolean; supported: boolean }> {
    this.record.cloudSync = Boolean(enabled)
    await this.persist()
    this.emit('cloud-sync', this.cloudSync())
    return this.cloudSync()
  }

  /** 关闭采集的渠道 id 列表。 */
  disabledSourceIds(): string[] {
    return [...(this.record.disabledSources ?? [])]
  }

  /** 开关某渠道采集。 */
  async setSourceEnabled(id: string, enabled: boolean): Promise<string[]> {
    const current = new Set(this.record.disabledSources ?? [])
    if (enabled) current.delete(id)
    else current.add(id)
    this.record.disabledSources = [...current]
    await this.persist()
    this.emit('sources', { disabled: this.record.disabledSources })
    return [...current]
  }

  interopGuide(): InteropGuideState {
    return {
      visible: !this.record.interopGuideDismissed,
      dismissed: this.record.interopGuideDismissed,
      steps: INTEROP_GUIDE_STEPS,
      updatedAt: new Date().toISOString()
    }
  }

  async dismissInteropGuide(): Promise<InteropGuideState> {
    this.record.interopGuideDismissed = true
    await this.persist()
    const state = this.interopGuide()
    this.emit('interop-guide', state)
    return state
  }
}

/** 引导步骤顺序。 */
export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  'welcome',
  'permissions',
  'sources',
  'mcp',
  'interoperability',
  'finish'
]

/** 互通引导图文步骤。 */
export const INTEROP_GUIDE_STEPS: Array<{ id: string; title: string; body: string }> = [
  { id: 'open', title: '打开连接页', body: '在浏览器扩展中打开 Chat Memo 连接页。' },
  { id: 'pair', title: '输入配对码', body: '将应用内显示的配对码输入到扩展的连接页。' },
  { id: 'done', title: '开始采集', body: '配对成功后，扩展会自动把对话同步到本地资料库。' }
]

function nextOnboardingStep(finished: OnboardingStep[]): OnboardingStep {
  const done = new Set(finished)
  for (const step of ONBOARDING_STEPS) {
    if (!done.has(step)) return step
  }
  return 'finish'
}
