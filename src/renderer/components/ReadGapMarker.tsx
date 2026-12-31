/** 读段省略标记：折叠/展开中间轮次。 */
import { useState, type ReactNode } from 'react'
import { useI18n } from '../hooks/useI18n'

export interface ReadGapMarkerProps {
  hidden: number
  children: ReactNode
}

export function ReadGapMarker({ hidden, children }: ReadGapMarkerProps) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  return (
    <div>
      <div className="cm-gap">
        <span className="cm-gap__line" />
        <span>{t('conversation.readGap', { n: hidden })}</span>
        <button className="cm-btn cm-btn--ghost cm-btn--sm" onClick={() => setExpanded((v) => !v)}>
          {expanded ? t('conversation.readGap.collapse') : t('conversation.readGap.expand')}
        </button>
        <span className="cm-gap__line" />
      </div>
      {expanded ? children : null}
    </div>
  )
}

export default ReadGapMarker
