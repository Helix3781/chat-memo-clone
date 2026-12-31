/** 资料库页（M2）：列表 + 详情阅读器。 */
import { useEffect, useState } from 'react'
import type { ConversationDetail, ConversationListItem } from '@shared/types'
import { useI18n } from '../hooks/useI18n'
import { useInvoke } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { LibraryList } from './LibraryList'
import { ConversationSurface } from './ConversationSurface'
import { ConversationListDialog } from './ConversationListDialog'
import { Tabs } from './Tabs'
import { Icon } from './Icon'

export interface LibraryTabProps {
  onOpenSearch: () => void
  /** 外部（搜索结果 / 首页最近会话）请求打开的会话；本组件消费后回调清空 */
  openRequest?: ConversationListItem | null
  onOpenRequestHandled?: () => void
}

export function LibraryTab({ onOpenSearch, openRequest, onOpenRequestHandled }: LibraryTabProps) {
  const { t } = useI18n()
  const [tab, setTab] = useState<'list' | 'read'>('list')
  const [current, setCurrent] = useState<ConversationListItem | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const list = useInvoke((api) => api.listConversations({ limit: 50 }), [])
  const items: ConversationListItem[] = (list.data ?? []) as unknown as ConversationListItem[]
  const read = useInvoke(
    (api) => (current ? api.readConversation(current.channelId, current.threadId) : Promise.resolve(undefined)),
    [current?.channelId, current?.threadId]
  )
  const detail = read.data as ConversationDetail | undefined

  const open = (item: ConversationListItem): void => {
    setCurrent(item)
    setTab('read')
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
    <div className="cm-stack">
      <div className="cm-row-between">
        <Tabs
          tabs={[{ value: 'list', label: t('nav.library') }, { value: 'read', label: t('conversation.title') }]}
          value={tab}
          onChange={(next) => setTab(next)}
        />
        <div className="cm-row">
          <button className="cm-btn cm-btn--sm" onClick={() => void resync()}><Icon name="refresh" size={13} />{t('library.resync.title')}</button>
          <button className="cm-btn cm-btn--sm" onClick={onOpenSearch}><Icon name="search" size={13} /></button>
        </div>
      </div>
      {tab === 'list' ? (
        <LibraryList items={items} onOpen={open} />
      ) : (
        <ConversationSurface detail={detail} loading={read.loading && Boolean(current)} onOpenList={() => setDialogOpen(true)} />
      )}
      <ConversationListDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onOpen={open} />
    </div>
  )
}

export default LibraryTab
