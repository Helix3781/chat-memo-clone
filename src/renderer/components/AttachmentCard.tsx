/** 附件卡片：图片 / 视频 / 文件。 */
import { useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { call } from '../lib/bridge'
import { Icon, type IconName } from './Icon'
import { Lightbox } from './Lightbox'

export interface AttachmentCardProps {
  channelId: string
  threadId: string
  name: string
  kind: 'image' | 'video' | 'file'
  url?: string
}

export function AttachmentCard({ channelId, threadId, name, kind, url }: AttachmentCardProps) {
  const { t } = useI18n()
  const [lightbox, setLightbox] = useState(false)

  const icon: IconName = kind === 'image' ? 'image' : kind === 'video' ? 'video' : 'file'
  const kindLabel = kind === 'image' ? t('conversation.image') : kind === 'video' ? t('conversation.video') : t('conversation.file')

  const open = (): void => {
    if (kind === 'image' && url) {
      setLightbox(true)
      return
    }
    void call((api) => api.openConversationAttachment({ channelId, threadId, name, kind }))
  }

  return (
    <div className="cm-att">
      {kind === 'image' && url
        ? <img className="cm-file-thumb" src={url} alt={name} onClick={() => setLightbox(true)} />
        : <span className="cm-att__icon"><Icon name={icon} size={16} /></span>}
      <span className="cm-att__meta">
        <span className="cm-att__name cm-truncate">{name}</span>
        <span className="cm-att__sub">{kindLabel}</span>
      </span>
      <button className="cm-btn cm-btn--sm" onClick={open}>{t('conversation.openAttachment')}</button>
      {kind === 'image' && url ? <Lightbox open={lightbox} src={url} alt={name} onClose={() => setLightbox(false)} /> : null}
    </div>
  )
}

export default AttachmentCard
