/** 本地文件卡片：定位原文件。 */
import { useI18n } from '../hooks/useI18n'
import { call } from '../lib/bridge'
import { Icon } from './Icon'

export interface FileCardProps {
  path: string
  name?: string
  hint?: string
}

export function FileCard({ path, name, hint }: FileCardProps) {
  const { t } = useI18n()
  const display = name ?? path.split(/[\\/]/).pop() ?? path
  return (
    <div className="cm-att">
      <span className="cm-att__icon"><Icon name="file" size={16} /></span>
      <span className="cm-att__meta">
        <span className="cm-att__name">{display}</span>
        <span className="cm-att__sub cm-truncate">{hint ?? path}</span>
      </span>
      <button
        className="cm-btn cm-btn--sm"
        onClick={() => { void call((api) => api.revealReferencedFile(path)) }}
      >
        <Icon name="reveal" size={13} />
        {t('conversation.reveal')}
      </button>
    </div>
  )
}

export default FileCard
