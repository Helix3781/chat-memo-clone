/** 导入 tab（对齐原版「连接 → 导入」）：导入来源（拖拽/选择导出文件）+ 已导入的内容。 */
import { useMemo, useRef, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { ConversationImportEntry } from '@shared/types'
import { Button } from './Button'
import { Badge } from './Badge'
import { Icon } from './Icon'
import { ChannelGlyph } from './ChannelGlyph'

/** 原版三个导入来源（网页导出文件）。 */
const SOURCES = [
  { id: 'chatgpt', label: 'ChatGPT 网页', hint: '在 ChatGPT「数据与隐私 → 数据管理」申请导出，收到邮件后下载 ZIP 拖入。' },
  { id: 'deepseek', label: 'DeepSeek 网页', hint: '在 DeepSeek 网页端导出对话记录（ZIP / JSON），拖入即可。' },
  { id: 'gemini', label: 'Gemini 网页', hint: '用 Google 导出（Takeout）选择 Gemini Apps 活动记录，下载 ZIP 拖入。' }
] as const

const STATUS_KIND: Record<string, 'success' | 'warning' | 'danger' | 'default'> = {
  done: 'success',
  importing: 'warning',
  pending: 'default',
  failed: 'danger'
}

export function ImportPanel(): JSX.Element {
  const { t } = useI18n()
  const toast = useToast()
  const fileInput = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)

  const list = useInvoke((api) => api.listConversationImports(), [])
  const entries = (list.data ?? []) as ConversationImportEntry[]

  useSubscribe((events, handler) => events.onImportProgress(handler), () => list.reload(), true)

  const done = useMemo(() => entries.filter((e) => e.status === 'done'), [entries])
  const pending = useMemo(() => entries.filter((e) => e.status !== 'done'), [entries])

  const add = async (path: string): Promise<void> => {
    if (!path) return
    setBusy(true)
    try {
      const result = await call((api) => api.addConversationImport({ sourcePath: path }))
      list.reload()
      toast.push(result ? t('common.done') : t('common.error'), result ? 'success' : 'error')
    } finally {
      setBusy(false)
    }
  }

  const choose = async (): Promise<void> => {
    const picked = await call((api) => api.chooseConversationImport())
    const path = typeof picked === 'string' ? picked : (picked as { path?: string } | undefined)?.path
    if (path) await add(path)
  }

  const onDrop = (event: React.DragEvent): void => {
    event.preventDefault()
    setDragging(false)
    const path = event.dataTransfer.files?.[0]?.path
    if (path) void add(path)
  }

  const remove = async (id: string): Promise<void> => {
    await call((api) => api.removeConversationImport(id))
    list.reload()
  }

  return (
    <div className="cm-stack" style={{ gap: 0 }}>
      <section className="cm-interop-group" style={{ marginTop: 0 }}>
        <div className="cm-interop-group__head">
          <h2 className="cm-interop-label">{t('connect.import.sources')}</h2>
          {busy ? <span className="cm-muted" style={{ fontSize: 12 }}>{t('common.loading')}</span> : null}
        </div>
        <div className="cm-interop-list">
          <div className="cm-interop-row">
            <span className="cm-interop-row__icon"><ChannelGlyph id="remote" /></span>
            <span className="cm-interop-row__main">
              <b>{t('import.add')}</b>
              <span>{t('import.desc')}</span>
            </span>
            <span className="cm-interop-row__cell" style={{ width: 'auto' }}>
              <Button size="sm" variant="primary" onClick={() => void choose()}>{t('import.choose')}</Button>
            </span>
          </div>
        </div>
        <div
          className={'cm-import__drop cm-import__drop--compact' + (dragging ? ' cm-import__drop--on' : '')}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => fileInput.current?.click()}
        >
          <Icon name="file" size={18} />
          <span>{t('import.dropHint')}</span>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept=".zip,.json,.jsonl,.html,.txt,.md"
            onChange={(e) => {
              const path = e.target.files?.[0]?.path
              if (path) void add(path)
              e.target.value = ''
            }}
          />
        </div>

        <div className="cm-interop-list" style={{ marginTop: 8 }}>
          {SOURCES.map((source) => (
            <div key={source.id} className="cm-interop-row">
              <span className="cm-interop-row__icon"><ChannelGlyph id={source.id} /></span>
              <span className="cm-interop-row__main">
                <b>{source.label}</b>
                <span title={source.hint}>{source.hint}</span>
              </span>
              <span className="cm-interop-row__cell" style={{ width: 'auto' }}>
                <Button size="sm" onClick={() => void choose()}>{t('import.choose')}</Button>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="cm-interop-group">
        <div className="cm-interop-group__head">
          <h2 className="cm-interop-label">{t('connect.import.imported')}</h2>
        </div>
        <div className="cm-interop-list">
          {entries.length === 0 ? (
            <div className="cm-muted" style={{ fontSize: 12, padding: '14px 0' }}>{t('connect.import.empty')}</div>
          ) : (
            <>
              {pending.map((entry) => (
                <div key={entry.id} className="cm-interop-row">
                  <span className="cm-interop-row__main">
                    <b>{entry.displayName || entry.id}</b>
                  </span>
                  <Badge kind={STATUS_KIND[entry.status] ?? 'default'}>{entry.status}</Badge>
                </div>
              ))}
              {done.map((entry) => (
                <div key={entry.id} className="cm-interop-row">
                  <span className="cm-interop-row__main">
                    <b>{entry.displayName || entry.id}</b>
                  </span>
                  <div className="cm-row" style={{ gap: 8 }}>
                    <Badge kind="success">{entry.status}</Badge>
                    <button className="cm-btn cm-btn--sm" onClick={() => void remove(entry.id)}>{t('import.remove')}</button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </section>
    </div>
  )
}

export default ImportPanel
