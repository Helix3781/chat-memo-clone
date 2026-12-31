/** Recall 引用段落：展示召回摘录并支持复制。 */
import { useI18n } from '../hooks/useI18n'
import { CopyButton } from './CopyButton'
import { MarkdownRenderer } from './MarkdownRenderer'
import { Icon } from './Icon'

export interface RecallExcerptProps {
  text: string
  query?: string
}

export function RecallExcerpt({ text }: RecallExcerptProps) {
  const { t } = useI18n()
  return (
    <div className="cm-stack" style={{ gap: 6 }}>
      <div className="cm-row-between">
        <span className="cm-section-title">{t('activity.detail.excerpt')}</span>
        <CopyButton text={text} />
      </div>
      <MarkdownRenderer source={text} />
      <div className="cm-row" style={{ gap: 6, fontSize: 12, color: 'var(--cm-text-muted)' }}>
        <Icon name="brain" size={13} />
        <span>{t('conversation.actions.recall')}</span>
      </div>
    </div>
  )
}

export default RecallExcerpt
