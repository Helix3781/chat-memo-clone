/** 设置面板（M14）：语言、外观、开机自启、目录、运行环境、遥测。 */
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { StartupState, UiLocale, UserEnvironmentSnapshot } from '@shared/types'
import { SegmentedControl } from './SegmentedControl'
import { Badge } from './Badge'
import { Button } from './Button'
import { Icon } from './Icon'
import { CopyButton } from './CopyButton'
import { BrowserConnectionSection } from './BrowserConnectionSection'
import { OpenVikingSection } from './OpenVikingSection'

export interface SettingsPanelProps {
  locale: UiLocale
  onLocaleChange: (next: UiLocale) => void
}

export function SettingsPanel({ locale, onLocaleChange }: SettingsPanelProps) {
  const { t } = useI18n()
  const toast = useToast()

  const startup = useInvoke((api) => api.getStartupState(), [])
  const env = useInvoke((api) => api.getUserEnvironmentSnapshot(), [])

  useSubscribe((events, handler) => events.onUserEnvironmentChanged(handler), () => env.reload(), true)

  const state = startup.data as StartupState | undefined
  const snapshot = env.data as UserEnvironmentSnapshot | undefined

  const toggleStartup = async (): Promise<void> => {
    const next = !(state?.enabled ?? false)
    const ok = await call((api) => api.setStartupEnabled(next))
    if (ok !== undefined) {
      startup.reload()
      toast.push(next ? t('common.enabled') : t('common.disabled'), next ? 'success' : 'info')
    }
  }

  return (
    <div className="cm-stack">
      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 12 }}>
        <span className="cm-section-title">{t('settings.language')}</span>
        <SegmentedControl
          options={[{ value: 'zh-CN', label: t('settings.language.zh-CN') }, { value: 'en', label: t('settings.language.en') }]}
          value={locale}
          onChange={(next) => onLocaleChange(next as UiLocale)}
        />
      </div>

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 12 }}>
        <span className="cm-section-title">{t('settings.appearance')}</span>
        <div className="cm-row" style={{ gap: 8 }}>
          <Icon name="sun" size={14} />
          <span className="cm-muted" style={{ fontSize: 12 }}>{t('settings.appearance.light')}</span>
        </div>
      </div>

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 12 }}>
        <span className="cm-section-title">{t('settings.startup')}</span>
        <div className="cm-row-between">
          <span className="cm-muted" style={{ fontSize: 12 }}>{t('settings.startup.description')}</span>
          <Badge kind={state?.enabled ? 'success' : 'default'}>{state?.enabled ? t('common.enabled') : t('common.disabled')}</Badge>
        </div>
        <div className="cm-row">
          <Button size="sm" onClick={() => void toggleStartup()}>
            <Icon name="settings" size={13} />
            {state?.enabled ? t('common.disabled') : t('common.enabled')}
          </Button>
          {state?.dismissed ? (
            <Button size="sm" onClick={() => void call((api) => api.dismissStartupReminder())}>{t('settings.startup.dismiss')}</Button>
          ) : null}
        </div>
        {state && !state.supported ? <div className="cm-muted" style={{ fontSize: 12 }}>{t('common.unknown')}</div> : null}
      </div>

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 10 }}>
        <span className="cm-section-title">{t('settings.cloudSync')}</span>
        <div className="cm-muted" style={{ fontSize: 12 }}>{t('settings.cloudSync.desc')}</div>
        <div className="cm-row-between">
          <span className="cm-muted" style={{ fontSize: 12 }}>{t('settings.cloudSync.local')}</span>
          <Badge kind="default">{t('common.disabled')}</Badge>
        </div>
      </div>

      <OpenVikingSection />

      <BrowserConnectionSection />

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 12 }}>
        <span className="cm-section-title">{t('settings.directories')}</span>
        <div className="cm-row">
          <Button size="sm" onClick={() => void call((api) => api.openLibraryDirectory())}>{t('settings.directories.library')}</Button>
          <Button size="sm" onClick={() => void call((api) => api.openDiagnosticsDirectory())}>{t('settings.directories.diagnostics')}</Button>
        </div>
      </div>

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 12 }}>
        <span className="cm-section-title">{t('settings.environment')}</span>
        <div className="cm-stack" style={{ gap: 6, fontSize: 13 }}>
          <div className="cm-row-between"><span className="cm-muted">{t('settings.environment.platform')}</span><span className="cm-mono">{snapshot?.platform ?? t('common.unknown')}</span></div>
          <div className="cm-row-between"><span className="cm-muted">{t('settings.environment.version')}</span><span className="cm-mono">{snapshot?.appVersion ?? t('common.unknown')}</span></div>
          <div className="cm-row-between"><span className="cm-muted">{t('settings.environment.electron')}</span><span className="cm-mono">{snapshot?.electronVersion ?? t('common.unknown')}</span></div>
          <div className="cm-row-between"><span className="cm-muted">{t('settings.environment.node')}</span><span className="cm-mono">{snapshot?.nodeVersion ?? t('common.unknown')}</span></div>
          <div className="cm-row-between"><span className="cm-muted">{t('settings.environment.dataDir')}</span><span className="cm-mono cm-truncate" style={{ maxWidth: '60%' }}>{snapshot?.dataDirectory ?? t('common.unknown')}</span></div>
        </div>
        <div className="cm-stack" style={{ gap: 6 }}>
          <span className="cm-muted" style={{ fontSize: 12 }}>{t('settings.environment.sources')}</span>
          <div className="cm-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {(snapshot?.installedSources ?? []).map((source) => (
              <Badge key={source} kind="primary">{source}</Badge>
            ))}
            {(snapshot?.installedSources ?? []).length === 0 ? <span className="cm-muted">{t('common.none')}</span> : null}
          </div>
          <div className="cm-row-between">
            <span className="cm-muted" style={{ fontSize: 12 }}>{t('settings.environment.browserExt')}</span>
            <Badge kind={snapshot?.browserExtensionAvailable ? 'success' : 'default'}>
              {snapshot?.browserExtensionAvailable ? t('common.enabled') : t('common.disabled')}
            </Badge>
          </div>
        </div>
      </div>

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 12 }}>
        <span className="cm-section-title">{t('settings.telemetry')}</span>
        <div className="cm-muted" style={{ fontSize: 12 }}>{t('settings.telemetry.description')}</div>
        <div className="cm-row">
          <Button size="sm" onClick={() => void call((api) => api.trackTelemetry({ name: 'settings_open' }))}>
            <Icon name="info" size={13} />{t('settings.telemetry.on')}
          </Button>
          <CopyButton text={snapshot?.dataDirectory ?? ''} />
        </div>
      </div>
    </div>
  )
}

export default SettingsPanel
