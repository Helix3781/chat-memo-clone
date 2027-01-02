/**
 * 连接页（对齐原版「连接」）：把「本地备份 / 跨 AI 互通 / 导入」三个 tab 合并为一页。
 */
import { useI18n } from '../hooks/useI18n'
import { SourcesPanel } from './SourcesPanel'
import { InteropGuide } from './InteropGuide'
import { ImportPanel } from './ImportPanel'

export type ConnectView = 'local' | 'interop' | 'import'

export interface ConnectPageProps {
  view: ConnectView
  onViewChange: (view: ConnectView) => void
}

const TABS: Array<{ id: ConnectView; key: 'connect.tab.local' | 'connect.tab.interop' | 'connect.tab.import' }> = [
  { id: 'local', key: 'connect.tab.local' },
  { id: 'interop', key: 'connect.tab.interop' },
  { id: 'import', key: 'connect.tab.import' }
]

export function ConnectPage({ view, onViewChange }: ConnectPageProps): JSX.Element {
  const { t } = useI18n()
  return (
    <div className="cm-connect">
      <div className="cm-connect-tabs" role="tablist" aria-label={t('nav.connect')}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={view === tab.id}
            className={view === tab.id ? 'on' : ''}
            onClick={() => onViewChange(tab.id)}
          >
            {t(tab.key)}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {view === 'local' && <SourcesPanel />}
        {view === 'interop' && <InteropGuide />}
        {view === 'import' && <ImportPanel />}
      </div>
    </div>
  )
}

export default ConnectPage
