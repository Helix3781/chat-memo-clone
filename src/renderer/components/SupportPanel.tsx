/** \u652F\u6301\u4E0E\u5173\u4E8E\uFF08M17\uFF09\u3002 */
import { useI18n } from '../hooks/useI18n'
import { useInvoke } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import type { DesktopAppInfo } from '@shared/types'
import { Button } from './Button'
import { Icon, type IconName } from './Icon'
import { Badge } from './Badge'

export interface SupportPanelProps {
  onOpenPro: () => void
}

const LINKS: Array<{ icon: IconName; label: string; desc: string }> = [
  { icon: 'support', label: 'support.contact', desc: 'support.contact.desc' },
  { icon: 'edit', label: 'support.feedback', desc: 'support.feedback.desc' },
  { icon: 'info', label: 'support.privacy', desc: 'support.privacy' },
  { icon: 'mcp', label: 'support.terms', desc: 'support.terms' }
]

export function SupportPanel({ onOpenPro }: SupportPanelProps) {
  const { t } = useI18n()
  const app = useInvoke((api) => api.getAppInfo(), [])
  const info = app.data as DesktopAppInfo | undefined

  return (
    <div className="cm-stack">
      <div className="cm-stack" style={{ gap: 8 }}>
        {LINKS.map((link) => (
          <button
            key={link.label}
            className="cm-card cm-card-pad cm-row"
            style={{ width: '100%', justifyContent: 'flex-start', gap: 12 }}
            onClick={() => void call((api) => api.contactSupport({ item: link.label }))}
          >
            <span className="cm-att__icon"><Icon name={link.icon} size={16} /></span>
            <span className="cm-att__meta">
              <span className="cm-att__name">{t(link.label as never)}</span>
              <span className="cm-att__sub">{t(link.desc as never)}</span>
            </span>
            <Icon name="external" size={14} className="cm-muted" />
          </button>
        ))}
      </div>

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 10 }}>
        <span className="cm-section-title">{t('support.version')}</span>
        <div className="cm-stack" style={{ gap: 6, fontSize: 13 }}>
          <div className="cm-row-between"><span className="cm-muted">{t('support.version.app')}</span><span className="cm-mono">{info?.version ?? t('common.unknown')}</span></div>
          <div className="cm-row-between"><span className="cm-muted">{t('support.version.electron')}</span><span className="cm-mono">{info?.electronVersion ?? t('common.unknown')}</span></div>
          <div className="cm-row-between"><span className="cm-muted">{t('support.version.node')}</span><span className="cm-mono">{info?.nodeVersion ?? t('common.unknown')}</span></div>
          <div className="cm-row-between"><span className="cm-muted">{t('support.version.platform')}</span><span className="cm-mono">{info?.platform ?? t('common.unknown')}</span></div>
          <div className="cm-row-between"><span className="cm-muted">{t('support.version.dataDir')}</span><span className="cm-mono cm-truncate" style={{ maxWidth: '60%' }}>{info?.dataDirectory ?? t('common.unknown')}</span></div>
        </div>
        <div className="cm-row">
          <Badge kind="primary">{info?.name ?? t('app.name')}</Badge>
          {info?.packaged ? <Badge kind="success">{t('common.enabled')}</Badge> : null}
        </div>
      </div>

      <div className="cm-row" style={{ justifyContent: 'center' }}>
        <Button size="sm" onClick={onOpenPro}><Icon name="pro" size={13} />{t('nav.pro')}</Button>
      </div>
    </div>
  )
}

export default SupportPanel
