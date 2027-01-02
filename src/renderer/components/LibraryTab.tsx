/** 资料库页（M2）：列表 + 详情阅读器。 */
import { useEffect, useState } from 'react'
import type { ConversationDetail, ConversationListItem } from '@shared/types'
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

export function LibraryTab({ onOpenSearch, openRequest, onOpenRequestHandled }: LibraryTabProps) {
  const { t } = useI18n()
  const [current, setCurrent] = useState<ConversationListItem | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const list = useInvoke((api) => api.listConversations({ limit: 50 }), [])
  const items: ConversationListItem[] = (list.data ?? []) as unknown as ConversationListItem[]
  const read = useInvoke(
    (api) => (current ? api.readConversation(current.channelId, current.threadId) : Promise.resolve(undefined)),
    [current?.channelId, current?.threadId]
  )
  const detail = read.data as ConversationDetail | undefined

  // 后台自动采集 / 导入 / 同步落库后自动刷新左栏列表与右栏详情（与首页同步）。
  useSubscribe((events, handler) => events.onLibraryChanged(handler), () => {
    list.reload()
    read.reload()
  }, true)

  // 打开记录页时默认选中列表第一条，右栏直接显示会话详情（对齐参考产品）。
  useEffect(() => {
    if (!current && items.length) setCurrent(items[0])
  }, [current, items])

  const open = (item: ConversationListItem): void => {
    setCurrent(item)
  }

  // 消费外部打开请求（全局搜索结果 / 首页最近会话点击）
  useEffect(() => {
    if (openRequest) {
      open(openRequest)
      onOpenRequestHandled?.()
    }
  }, [openRequest])

  const resync = async (): Promise<void> => {
    await call((api) => api.resyncLibrary())
    list.reload()
  }

  return (
    <div className="cm-lib__wrap">
      <div className="cm-lib__toolbar">
        <span className="cm-muted" style={{ fontSize: 12 }}>{t('library.savedCount', { n: items.length })}</span>
        <span className="cm-spacer" />
        <button className="cm-btn cm-btn--sm" onClick={() => void resync()}><Icon name="refresh" size={13} />{t('library.resync.title')}</button>
        <button className="cm-btn cm-btn--sm" onClick={onOpenSearch}><Icon name="search" size={13} /></button>
      </div>
      <div className="cm-lib">
        <LibrarySidebar
          items={items}
          selectedId={current ? current.channelId + '/' + current.threadId : null}
          onOpen={open}
        />
        <div className="cm-lib__main">
          <ConversationSurface detail={detail} loading={read.loading && Boolean(current)} onOpenList={() => setDialogOpen(true)} />
        </div>
      </div>
      <ConversationListDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onOpen={open} />
    </div>
  )
}

export default LibraryTab
