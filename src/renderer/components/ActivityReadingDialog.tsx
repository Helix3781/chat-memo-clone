/** 活动详情弹层（M9 / M11）。 */
import { useInvoke } from '../hooks/useBridge'
import { useI18n } from '../hooks/useI18n'
import { Dialog } from './Dialog'
import { RecallExcerpt } from './RecallExcerpt'
import { Badge } from './Badge'
import { Button } from './Button'
import { Skeleton } from './Skeleton'
import { EmptyState } from './EmptyState'
import { CopyButton } from './CopyButton'

export interface ActivityReadingDialogProps {
  open: boolean
  activityId: string | null
  onClose: () => void
}

export function ActivityReadingDialog({ open, activityId, onClose }: ActivityReadingDialogProps) {
  const { t } = useI18n()
  const read = useInvoke(
    (api) => (activityId ? api.readRecallActivity(activityId) : Promise.resolve(undefined)),
    [activityId],
    false
  )

  const detail = read.data as {
    activityId?: string
    channelId?: string
    title?: string
    excerpt?: string
    createdAt?: string
    evidence?: string[]
  } | undefined

  return (
    <Dialog
      open={open}
      wide
      title={detail?.title ?? t('activity.title')}
      onClose={onClose}
      footer={
        <>
          <CopyButton text={detail?.excerpt ?? ''} />
          <Button onClick={onClose}>{t('activity.detail.close')}</Button>
        </>
      }
    >
      {!activityId ? (
        <EmptyState icon="info" title={t('activity.empty')} />
      ) : read.loading && !detail ? (
        <Skeleton height={60} />
      ) : (
        <div className="cm-stack">
          <div className="cm-row" style={{ gap: 8 }}>
            {detail?.channelId ? <Badge kind="primary">{detail.channelId}</Badge> : null}
            <span className="cm-muted" style={{ fontSize: 12 }}>{detail?.createdAt}</span>
          </div>
          <RecallExcerpt text={detail?.excerpt ?? ''} />
          <div className="cm-card cm-card-pad">
            <div className="cm-section-title">{t('activity.detail.evidence')}</div>
            <ul style={{ margin: '8px 0 0', paddingLeft: 20, fontSize: 13 }}>
              {(detail?.evidence ?? []).map((item, index) => (
                <li key={index} className="cm-muted">{item}</li>
              ))}
              {(detail?.evidence ?? []).length === 0 ? <li className="cm-muted">{t('common.none')}</li> : null}
            </ul>
          </div>
        </div>
      )}
    </Dialog>
  )
}

export default ActivityReadingDialog
