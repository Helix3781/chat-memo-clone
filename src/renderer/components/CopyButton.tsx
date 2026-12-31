/** 复制按钮：复制到剪贴板并短暂提示。 */
import { useCallback, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { Icon } from './Icon'

export interface CopyButtonProps {
  text: string
  label?: string
  variant?: 'default' | 'ghost' | 'primary'
}

export function CopyButton({ text, label, variant = 'ghost' }: CopyButtonProps) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)

  const copy = useCallback(() => {
    const done = (): void => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    }
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(done).catch(done)
    } else {
      done()
    }
  }, [text])

  return (
    <button className={'cm-btn cm-btn--' + variant + ' cm-btn--sm'} onClick={copy}>
      <Icon name={copied ? 'check' : 'copy'} size={13} />
      {label ?? (copied ? t('common.copied') : t('common.copy'))}
    </button>
  )
}

export default CopyButton
