/** 全局搜索弹层（M2）：FTS5 关键词搜索 + 高亮。 */
import { useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { call } from '../lib/bridge'
import { Dialog } from './Dialog'
import { SearchInput } from './SearchInput'
import { Badge } from './Badge'
import { Button } from './Button'
import { EmptyState } from './EmptyState'
import { truncate } from '../lib/format'
import type { ConversationListItem } from '@shared/types'

export interface SearchDialogProps {
  open: boolean
  initial?: string
  onClose: () => void
  onOpen: (item: ConversationListItem) => void
}

/** 转义正则元字符，避免用户输入破坏匹配。 */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** HTML 转义，防止会话标题里的字符被当成标签注入。 */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function highlight(text: string, query: string): string {
  if (query.length < 3) return escapeHtml(text)
  const escapedQuery = escapeHtml(query)
  return escapeHtml(text).replace(
    new RegExp(escapeRegExp(escapedQuery), 'gi'),
    (match) => `<mark class="cm-hit">${match}</mark>`
  )
}

export function SearchDialog({ open, initial = '', onClose, onOpen }: SearchDialogProps) {
  const { t } = useI18n()
  const [query, setQuery] = useState(initial)
  const [results, setResults] = useState<ConversationListItem[]>([])
  const [ran, setRan] = useState(false)
  const [loading, setLoading] = useState(false)

  const run = async (value: string): Promise<void> => {
    if (value.trim().length < 3) {
      setResults([])
      setRan(false)
      return
    }
    setLoading(true)
    const data = await call((api) => api.searchLibrary({ query: value, limit: 30 }))
    setLoading(false)
    setRan(true)
    const items = (data as { items?: ConversationListItem[] } | undefined)?.items
    setResults((items ?? []) as ConversationListItem[])
  }

  return (
    <Dialog open={open} wide title={t('search.title')} onClose={onClose}>
      <SearchInput value={query} onChange={setQuery} placeholder={t('search.placeholder')} onSubmit={() => void run(query)} autoFocus />
      <div className="cm-muted" style={{ fontSize: 12, marginTop: 8 }}>{t('search.hint')}</div>
      {loading ? <div className="cm-muted">{t('common.loading')}</div> : null}
      {ran && !loading && results.length === 0 ? <EmptyState icon="search" title={t('search.noResults')} /> : null}
      {ran && !loading ? <div className="cm-muted" style={{ fontSize: 12 }}>{t('search.results', { n: results.length })}</div> : null}
      <div className="cm-stack" style={{ gap: 6, marginTop: 10 }}>
        {results.map((item) => (
          <button key={item.channelId + item.threadId} className="cm-list-item" onClick={() => { onOpen(item); onClose() }}>
            <div className="cm-row-between">
              <span className="cm-truncate" style={{ fontWeight: 600, fontSize: 13 }} dangerouslySetInnerHTML={{ __html: highlight(item.title, query) }} />
              <Badge kind="primary">{item.channelId}</Badge>
            </div>
            <span className="cm-truncate cm-muted" style={{ fontSize: 12, display: 'block', marginTop: 2 }} dangerouslySetInnerHTML={{ __html: highlight(truncate(item.preview, 110), query) }} />
          </button>
        ))}
      </div>
      <div className="cm-row" style={{ marginTop: 12 }}>
        <Button size="sm" variant="primary" onClick={() => void run(query)}>{t('search.title')}</Button>
      </div>
    </Dialog>
  )
}

export default SearchDialog
