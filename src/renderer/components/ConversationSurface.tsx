/** \u4F1A\u8BDD\u9605\u8BFB\u5668\uFF08M10\uFF09\uFF1A\u6D88\u606F\u6D41\u3001\u641C\u7D22\u5B9A\u4F4D\u3001\u6807\u6CE8\u3001\u9644\u4EF6\u3002 */
import { useMemo, useState } from 'react'
import type { ConversationDetail, Turn } from '@shared/types'
import { useI18n } from '../hooks/useI18n'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import { truncate } from '../lib/format'
import { MessageRow } from './MessageRow'
import { ReadGapMarker } from './ReadGapMarker'
import { SearchInput } from './SearchInput'
import { Badge } from './Badge'
import { Button } from './Button'
import { Icon } from './Icon'
import { EmptyState } from './EmptyState'
import { RecallExcerpt } from './RecallExcerpt'

export interface ConversationSurfaceProps {
  detail: ConversationDetail | undefined
  loading: boolean
  onOpenList: () => void
}

/** \u9996\u5C4F\u6E32\u67D3\u524D\u82E5\u5E72\u8F6E\uFF0C\u5176\u4F59\u6298\u53E0\u4E3A ReadGapMarker\u3002 */
const INITIAL_TURNS = 20

export function ConversationSurface({ detail, loading, onOpenList }: ConversationSurfaceProps) {
  const { t } = useI18n()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [matchIndex, setMatchIndex] = useState(0)

  const turns: Turn[] = detail?.turns ?? []
  const matches = useMemo(() => {
    if (query.length < 3) return []
    const found: number[] = []
    const needle = query.toLowerCase()
    turns.forEach((turn, index) => {
      const lower = turn.text.toLowerCase()
      let at = lower.indexOf(needle)
      while (at !== -1) {
        found.push(index)
        at = lower.indexOf(needle, at + needle.length)
      }
    })
    return found
  }, [query, turns])

  const visible = turns.slice(0, INITIAL_TURNS)
  const hidden = Math.max(0, turns.length - INITIAL_TURNS)

  const markPresented = async (): Promise<void> => {
    if (!detail) return
    const ok = await call((api) => api.markPresented(detail.channelId, detail.threadId))
    toast.push(ok ? t('common.done') : t('common.error'), ok ? 'success' : 'error')
  }

  if (loading) {
    return (
      <div className="cm-stack">
        <div className="cm-skeleton cm-skeleton-line" style={{ width: '40%', height: 20 }} />
        <div className="cm-skeleton cm-skeleton-line" />
        <div className="cm-skeleton cm-skeleton-line" style={{ width: '70%' }} />
      </div>
    )
  }

  if (!detail) {
    return <EmptyState icon="library" title={t('conversation.empty')} action={<Button variant="primary" onClick={onOpenList}>{t('conversation.list.open')}</Button>} />
  }

  return (
    <div className="cm-stack" style={{ height: '100%' }}>
      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 8 }}>
        <div className="cm-row-between">
          <div className="cm-row" style={{ gap: 8, minWidth: 0 }}>
            <Badge kind="primary">{detail.channelId}</Badge>
            <span className="cm-truncate" style={{ fontWeight: 600 }}>{detail.title}</span>
          </div>
          <div className="cm-row">
            <Button size="sm" onClick={() => void markPresented()}>{t('library.preview')}</Button>
            <Button size="sm" onClick={onOpenList}><Icon name="library" size={13} />{t('conversation.list.title')}</Button>
          </div>
        </div>
        <div className="cm-muted" style={{ fontSize: 12 }}>
          {t('library.detail.turns', { n: turns.length })} - {t('library.messages', { n: detail.messageCount })}
        </div>
        <SearchInput
          value={query}
          onChange={(next) => { setQuery(next); setMatchIndex(0) }}
          placeholder={t('conversation.searchPlaceholder')}
          right={
            matches.length
              ? <Badge kind="warning">{t('conversation.searchCount', { current: matchIndex + 1, total: matches.length })}</Badge>
              : undefined
          }
        />
        <div className="cm-row" style={{ gap: 6 }}>
          <button className="cm-btn cm-btn--sm" disabled={matchIndex <= 0} onClick={() => setMatchIndex((i) => Math.max(0, i - 1))}>
            <Icon name="chevronLeft" size={13} />{t('conversation.searchPrev')}
          </button>
          <button className="cm-btn cm-btn--sm" disabled={matchIndex >= matches.length - 1} onClick={() => setMatchIndex((i) => Math.min(matches.length - 1, i + 1))}>
            {t('conversation.searchNext')}<Icon name="chevronRight" size={13} />
          </button>
        </div>
      </div>

      <div className="cm-selectable" style={{ overflowY: 'auto', flex: '1 1 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {visible.map((turn, index) => (
          <MessageRow key={turn.index} turn={turn} channelId={detail.channelId} threadId={detail.threadId} highlighted={matches[matchIndex] === index} />
        ))}
        {hidden > 0 ? (
          <ReadGapMarker hidden={hidden}>
            {turns.slice(INITIAL_TURNS).map((turn) => (
              <MessageRow key={turn.index} turn={turn} channelId={detail.channelId} threadId={detail.threadId} />
            ))}
          </ReadGapMarker>
        ) : null}
      </div>

      <div className="cm-card cm-card-pad cm-stack">
        <div className="cm-section-title">{t('conversation.annotation')}</div>
        <RecallExcerpt text={truncate(detail.text, 200)} />
      </div>
    </div>
  )
}

export default ConversationSurface
