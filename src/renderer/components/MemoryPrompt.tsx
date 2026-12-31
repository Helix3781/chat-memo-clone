/** 记忆提示词块：生成 / 编辑 / 保存。 */
import { useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { call } from '../lib/bridge'
import { Button } from './Button'
import { Icon } from './Icon'
import { Badge } from './Badge'

export interface MemoryPromptProps {
  text: string
  saved: boolean
  onChange: (next: string) => void
  onTrack: (event: string) => void
}

export function MemoryPrompt({ text, saved, onChange, onTrack }: MemoryPromptProps) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)

  const save = async (): Promise<void> => {
    onTrack('memory_prompt_save')
    await call((api) => api.trackTelemetry({ name: 'memory_prompt_save' }))
    onChange(text)
    setEditing(false)
  }

  return (
    <div className="cm-card cm-card-pad cm-stack">
      <div className="cm-row-between">
        <span className="cm-section-title">{t('daily.memoryPrompt')}</span>
        <div className="cm-row">
          {saved ? <Badge kind="success">{t('daily.memoryPrompt.saved')}</Badge> : <Badge kind="warning">{t('daily.memoryPrompt.planned')}</Badge>}
          <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)}>
            <Icon name="edit" size={13} />
            {editing ? t('common.cancel') : t('daily.memoryPrompt.edit')}
          </Button>
        </div>
      </div>
      {editing
        ? (
            <>
              <textarea className="cm-textarea" value={text} onChange={(event) => onChange(event.target.value)} />
              <div className="cm-row">
                <Button variant="primary" size="sm" onClick={() => void save()}>{t('daily.memoryPrompt.save')}</Button>
              </div>
            </>
          )
        : (
            <p className="cm-selectable" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{text || t('daily.empty')}</p>
          )}
      <div className="cm-muted" style={{ fontSize: 12 }}>{t('daily.memoryPrompt.hint')}</div>
    </div>
  )
}

export default MemoryPrompt
