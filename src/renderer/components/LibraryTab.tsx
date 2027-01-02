/** 资料库页：服务端分页列表 + 全库检索 + 详情阅读器（对齐原版「记录」页）。 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChannelId, ConversationDetail, ConversationListItem } from '@shared/types'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { LibrarySidebar } from './LibrarySidebar'
import { ConversationSurface } from './ConversationSurface'
import { ConversationListDialog } from './ConversationListDialog'
import { Icon } from './Icon'

export interface LibraryTabProps {
  onOpenSearch: () => void
  /** 外部（搜索结果 / 首页最近会话）请求打开的会话；本组件消费后回调清空 */
  openRequest?: ConversationListItem | null
  onOpenRequestHandled?: () => void
}

const PAGE_SIZE = 100

export function LibraryTab({ onOpenSearch, openRequest, onOpenRequestHandled }: LibraryTabProps) {
  const { t } = useI18n()
  const [current, setCurrent] = useState<ConversationListItem | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const [items, setItems] = useState<ConversationListItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [queryInput, setQueryInput] = useState('')
  const [query, setQuery] = useState('')
  const [channel, setChannel] = useState<ChannelId | ''>('')
  const requestSeq = useRef(0)

  // 搜索输入防抖（200ms）。
  useEffect(() => {
    const timer = setTimeout(() => setQuery(queryInput), 200)
    return () => clearTimeout(timer)
  }, [queryInput])

  const load = useCallback(
    async (offset: number, append: boolean): Promise<void> => {
      const seq = ++requestSeq.current
      setLoading(true)
      const trimmed = query.trim()
      const limit = trimmed || channel ? 500 : PAGE_SIZE
      const rows = (await call((api) =>
        api.listConversations({
          limit,
          offset,
          channelId: channel || undefined,
          query: trimmed.length >= 3 ? trimmed : undefined
        })
      )) as ConversationListItem[] | undefined
      const state = (await call((api) => api.getLibraryState())) as { conversationCount?: number } | undefined
      if (seq !== requestSeq.current) return
      const list = Array.isArray(rows) ? rows : []
      setItems((prev) => (append ? [...prev, ...list.filter((r) => !prev.some((p) => p.channelId === r.channelId && p.threadId === r.threadId))] : list))
      setTotal(trimmed || channel ? list.length : Number(state?.conversationCount ?? list.length))
      setLoading(false)
    },
    [channel, query]
  )

  useEffect(() => {
    void load(0, false)
  }, [load])

  const read = useInvokeDetail(current)

  // 后台自动采集 / 导入 / 同步落库后自动刷新左栏列表与右栏详情（与首页同步）。
  useSubscribe((events, handler) => events.onLibraryChanged(handler), () => {
    void load(0, false)
    read.reload()
  }, true)

  // 打开记录页时默认选中列表第一条，右栏直接显示会话详情。
  useEffect(() => {
    if (!current && items.length) setCurrent(items[0])
  }, [current, items])

  const open = (item: ConversationListItem): void => {
    setCurrent(item)
  }

  useEffect(() => {
    if (openRequest) {
      open(openRequest)
      onOpenRequestHandled?.()
    }
  }, [openRequest])

  const resync = async (): Promise<void> => {
    await call((api) => api.resyncLibrary())
    await load(0, false)
  }

  return (
    <div className="cm-lib__wrap">
      <div className="cm-lib__toolbar">
        <span className="cm-muted" style={{ fontSize: 12 }}>{t('library.savedCount', { n: total })}</span>
        <span className="cm-spacer" />
        <button className="cm-btn cm-btn--sm" onClick={() => void resync()}><Icon name="refresh" size={13} />{t('library.resync.title')}</button>
        <button className="cm-btn cm-btn--sm" onClick={onOpenSearch}><Icon name="search" size={13} /></button>
      </div>
      <div className="cm-lib">
        <LibrarySidebar
          items={items}
          total={total}
          loading={loading}
          query={queryInput}
          onQueryChange={setQueryInput}
          channel={channel}
          onChannelChange={setChannel}
          hasMore={!query.trim() && !channel && items.length < total}
          onLoadMore={() => void load(items.length, true)}
          selectedId={current ? current.channelId + '/' + current.threadId : null}
          onOpen={open}
        />
        <div className="cm-lib__main">
          <ConversationSurface detail={read.detail} loading={read.loading && Boolean(current)} onOpenList={() => setDialogOpen(true)} />
        </div>
      </div>
      <ConversationListDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onOpen={open} />
    </div>
  )
}

function useInvokeDetail(current: ConversationListItem | null) {
  const res = useInvoke(
    (api) => (current ? api.readConversation(current.channelId, current.threadId) : Promise.resolve(undefined)),
    [current?.channelId, current?.threadId]
  )
  return { detail: res.data as ConversationDetail | undefined, reload: res.reload, loading: res.loading }
}

export default LibraryTab
