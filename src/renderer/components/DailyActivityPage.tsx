/** 每日记忆页（M11）：记忆提示词 + 存储概览。 */
import { useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { MemoryPrompt } from './MemoryPrompt'
import { StorageOverview } from './StorageOverview'
import { Button } from './Button'
import { Icon } from './Icon'
import { useToast } from '../hooks/useToast'
import { formatBytes } from '../lib/format'

export interface DailyActivityPageProps {
  onOpenSearch: () => void
}

export function DailyActivityPage({ onOpenSearch }: DailyActivityPageProps) {
  const { t } = useI18n()
  const toast = useToast()
  const [memory, setMemory] = useState('')
  const [saved, setSaved] = useState(false)

  const home = useInvoke((api) => api.homeRead(50), [])
  const library = useInvoke((api) => api.getLibraryState(), [])

  useSubscribe((events, handler) => events.onLibraryChanged(handler), () => {
    home.reload()
    library.reload()
  }, true)

  const generate = async (): Promise<void> => {
    await call((api) => api.trackTelemetry({ name: 'memory_prompt_generate' }))
    const result = await call((api) => api.getDailyMemory())
    const data = result as { markdown?: string; totalConversations?: number } | undefined
    if (!data?.markdown) {
      toast.push(t('common.error'), 'error')
      return
    }
    setMemory(data.markdown)
    setSaved(false)
    toast.push(t('daily.memoryPrompt.done', { n: data.totalConversations ?? 0 }), 'success')
  }

  const data = home.data
  const state = library.data

  return (
    <div className="cm-stack">
      <div className="cm-row-between">
        <span className="cm-section-title">{t('daily.title')}</span>
        <Button size="sm" onClick={onOpenSearch}><Icon name="search" size={13} /></Button>
      </div>
      <MemoryPrompt text={memory} saved={saved} onChange={setMemory} onTrack={() => undefined} />
      <div className="cm-row">
        <Button size="sm" variant="primary" onClick={() => void generate()}><Icon name="brain" size={13} />{t('daily.memoryPrompt.generate')}</Button>
        <Button size="sm" onClick={() => { setMemory(''); setSaved(false) }}>{t('daily.customMemory')}</Button>
      </div>
      <StorageOverview
        totalBytes={state?.indexBytes ?? 0}
        conversations={data?.totalConversations ?? 0}
        messages={data?.totalMessages ?? 0}
        sources={(data?.channels ?? []) as Array<{ channelId: string; count: number }>}
        lastSyncAt={state?.lastSyncAt ?? null}
      />
      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 8 }}>
        <div className="cm-section-title">{t('daily.storage.title')}</div>
        <div className="cm-row" style={{ gap: 18, flexWrap: 'wrap' }}>
          <span>{t('daily.storage.index')}: {formatBytes(state?.indexBytes ?? 0)}</span>
          <span>{t('daily.storage.database')}: {state?.databasePath ?? t('common.unknown')}</span>
          <span>{t('daily.storage.path')}: {state?.dataDirectory ?? t('common.unknown')}</span>
        </div>
        <div className="cm-row">
          <Button size="sm" onClick={() => void call((api) => api.openLibraryDirectory())}>{t('daily.openDir')}</Button>
          <Button size="sm" onClick={() => void call((api) => api.openDiagnosticsDirectory())}>{t('daily.openDiagnostics')}</Button>
        </div>
      </div>
    </div>
  )
}

export default DailyActivityPage
