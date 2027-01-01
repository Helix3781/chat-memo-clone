/** 导入页（对齐原版「连接 → 导入」）：拖拽/选择导出文件 + 已导入列表。 */
import { useMemo, useRef, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { ConversationImportEntry } from '@shared/types'
import { Button } from './Button'
import { Badge } from './Badge'
import { Icon } from './Icon'

export interface ImportPanelProps {
  onOpenAssist: () => void
}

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

export function ImportPanel({ onOpenAssist }: ImportPanelProps) {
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
    <div className="cm-stack" style={{ gap: 14 }}>
      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 10 }}>
        <span className="cm-section-title">{t('import.title')}</span>

        <div
          className={'cm-import__drop' + (dragging ? ' cm-import__drop--on' : '')}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => fileInput.current?.click()}
        >
          <Icon name="file" size={22} />
          <div className="cm-stack" style={{ gap: 2, alignItems: 'center' }}>
            <span style={{ fontWeight: 600 }}>{t('import.add')}</span>
            <span className="cm-muted" style={{ fontSize: 12 }}>{t('import.desc')}</span>
          </div>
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
        <div className="cm-muted" style={{ fontSize: 12 }}>{t('import.desc')}</div>

        <div className="cm-stack" style={{ gap: 8 }}>
          {SOURCES.map((source) => (
            <div key={source.id} className="cm-row-between">
              <div className="cm-stack" style={{ gap: 2, minWidth: 0 }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>{source.label}</span>
                <span className="cm-muted" style={{ fontSize: 12 }}>{source.hint}</span>
              </div>
              <Button size="sm" onClick={() => void choose()}>{t('import.choose')}</Button>
            </div>
          ))}
        </div>

        <div className="cm-row">
          <Button size="sm" onClick={onOpenAssist}>
            <Icon name="plusCircle" size={13} />{t('import.title')}
          </Button>
          {busy ? <span className="cm-muted" style={{ fontSize: 12 }}>{t('common.loading')}</span> : null}
        </div>
      </div>

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 10 }}>
        <span className="cm-section-title">{t('import.title')}</span>
        {entries.length === 0 ? (
          <div className="cm-muted" style={{ fontSize: 12 }}>{t('import.empty')}</div>
        ) : (
          <>
            {pending.length > 0 ? (
              <div className="cm-stack" style={{ gap: 6 }}>
                {pending.map((entry) => (
                  <div key={entry.id} className="cm-row-between">
                    <span className="cm-truncate" style={{ fontSize: 13 }}>{entry.displayName || entry.id}</span>
                    <Badge kind={STATUS_KIND[entry.status] ?? 'default'}>{entry.status}</Badge>
                  </div>
                ))}
              </div>
            ) : null}
            {done.length > 0 ? (
              <div className="cm-stack" style={{ gap: 6 }}>
                {done.map((entry) => (
                  <div key={entry.id} className="cm-row-between">
                    <span className="cm-truncate" style={{ fontSize: 13 }}>{entry.displayName || entry.id}</span>
                    <div className="cm-row" style={{ gap: 8 }}>
                      <Badge kind="success">{entry.status}</Badge>
                      <button className="cm-btn cm-btn--sm" onClick={() => void remove(entry.id)}>{t('import.remove')}</button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}

export default ImportPanel
