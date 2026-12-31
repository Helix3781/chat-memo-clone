/** 会话列表弹层（M10）。 */
import { useInvoke } from '../hooks/useBridge'
import { useI18n } from '../hooks/useI18n'
import type { ConversationListItem } from '@shared/types'
import { Dialog } from './Dialog'
import { truncate, relativeTime } from '../lib/format'
import { Badge } from './Badge'
import { Button } from './Button'
import { Skeleton } from './Skeleton'
import { EmptyState } from './EmptyState'

export interface ConversationListDialogProps {
  open: boolean
  onClose: () => void
  onOpen: (item: ConversationListItem) => void
}

export function ConversationListDialog({ open, onClose, onOpen }: ConversationListDialogProps) {
  const { t, locale } = useI18n()
  const list = useInvoke((api) => api.listConversations({ limit: 30 }), [], false)

  const run = (): void => {
    if (open) list.reload()
  }

  return (
    <Dialog open={open} title={t('conversation.list.title')} onClose={onClose} footer={<Button onClick={onClose}>{t('common.close')}</Button>}>
      <div className="cm-stack" style={{ gap: 6 }}>
        {list.loading && !list.data ? <Skeleton height={40} /> : null}
        {(list.data ?? []).length === 0 && !list.loading ? <EmptyState icon="library" title={t('library.empty')} /> : null}
        {((list.data ?? []) as ConversationListItem[]).map((item) => (
          <button key={item.channelId + item.threadId} className="cm-list-item" onClick={() => { onOpen(item); onClose() }}>
            <div className="cm-row-between">
              <span className="cm-truncate" style={{ fontWeight: 600, fontSize: 13 }}>{truncate(item.title, 46)}</span>
              <Badge kind="primary">{item.channelId}</Badge>
            </div>
            <div className="cm-truncate cm-muted" style={{ fontSize: 12 }}>{truncate(item.preview, 80)}</div>
            <div className="cm-muted" style={{ fontSize: 11 }}>{t('library.lastActive', { time: relativeTime(item.lastActiveAt, locale) })}</div>
          </button>
        ))}
      </div>
      <div className="cm-row" style={{ marginTop: 12 }}>
        <Button size="sm" variant="primary" onClick={run}>{t('library.refresh')}</Button>
      </div>
    </Dialog>
  )
}

export default ConversationListDialog
