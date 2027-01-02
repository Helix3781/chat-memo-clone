/** \u4F1A\u8BDD\u9605\u8BFB\u5668\uFF08M10\uFF09\uFF1A\u6D88\u606F\u6D41\u3001\u641C\u7D22\u5B9A\u4F4D\u3001\u6807\u6CE8\u3001\u9644\u4EF6\u3002 */
import { useMemo, useState } from 'react'
import type { ConversationDetail, Turn, LocalAgent } from '@shared/types'
import { useInvoke } from '../hooks/useBridge'
import { useI18n } from '../hooks/useI18n'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import { channelDisplayName } from '@shared/channel-labels'
import { MessageRow } from './MessageRow'
import { ReadGapMarker } from './ReadGapMarker'
import { SearchInput } from './SearchInput'
import { Badge } from './Badge'
import { Button } from './Button'
import { Icon } from './Icon'
import { EmptyState } from './EmptyState'
import { Dialog } from './Dialog'
import { Popover } from './Popover'
import { MenuItem } from './MenuItem'

export interface ConversationSurfaceProps {
  detail: ConversationDetail | undefined
  loading: boolean
  onOpenList: () => void
}

/** \u9996\u5C4F\u6E32\u67D3\u524D\u82E5\u5E72\u8F6E\uFF0C\u5176\u4F59\u6298\u53E0\u4E3A ReadGapMarker\u3002 */
const INITIAL_TURNS = 20

/** 上次活动时间：今天 HH:mm、昨天「昨天 HH:mm」、更早 YYYY/M/D HH:mm。 */
function formatLastActive(iso: string, locale: 'zh-CN' | 'en'): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (v: number): string => String(v).padStart(2, '0')
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d >= today) return hm
  if (d >= yesterday) return `${locale === 'zh-CN' ? '昨天' : 'Yesterday'} ${hm}`
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${hm}`
}

export function ConversationSurface({ detail, loading, onOpenList }: ConversationSurfaceProps) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [matchIndex, setMatchIndex] = useState(0)

  // 系统注入不属于对话内容，仅在阅读界面过滤；用户/助手消息原样保留。
  const turns: Turn[] = useMemo(
    () => (detail?.turns ?? []).filter((turn) => turn.role !== 'system'),
    [detail?.turns]
  )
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

  /** 本机 AI 列表与 MCP 接入状态（精准接续的目标）。 */
  const agents = useInvoke((api) => api.getLocalAgents(), [])
  const mcpState = useInvoke((api) => api.getLocalMcpState(), [])

  const handoffTargets = useMemo(() => {
    const list = (agents.data ?? []) as LocalAgent[]
    const wired = new Set<string>(((mcpState.data as { targets?: string[] } | undefined)?.targets) ?? [])
    return list
      .filter((a) => (a.webUrl || (a.detected && a.isCli)) && a.launchable !== false)
      .map((a) => ({ ...a, wired: wired.has(a.id) }))
      .sort((a, b) => Number(b.isCli) - Number(a.isCli) || a.label.localeCompare(b.label))
  }, [agents.data, mcpState.data])

  const [continueOpen, setContinueOpen] = useState(false)
  const [handoffResult, setHandoffResult] = useState<{
    handoffId: string
    conversationId: string
    targetLabel: string
    prompt: string
    method: string
    command?: string
    webUrl?: string
    error?: string
  } | null>(null)
  const [launching, setLaunching] = useState<string | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle')

  const startHandoff = async (targetId: string): Promise<void> => {
    if (!detail || launching) return
    setLaunching(targetId)
    setCopyState('idle')
    try {
      const result = (await call((api) =>
        api.handoffToAi({ channelId: detail.channelId, threadId: detail.threadId, targetId })
      )) as typeof handoffResult
      setHandoffResult(result)
      toast.push(t('conversation.continueDialog.launched', { platform: result?.targetLabel ?? targetId }), 'success')
    } catch {
      toast.push(t('common.error'), 'error')
    } finally {
      setLaunching(null)
    }
  }

  const copyContinuePrompt = async (): Promise<void> => {
    if (!handoffResult?.prompt || copyState === 'copied') return
    try {
      await navigator.clipboard.writeText(handoffResult.prompt)
      setCopyState('copied')
    } catch {
      setCopyState('error')
    }
  }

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
    <div className="cm-conv" style={{ height: '100%' }}>
      <div className="cm-conv__header">
        <div className="cm-conv__title-row">
          <h2 className="cm-conv__title">{detail.title}</h2>
          <Popover trigger={
            <button type="button" className="cm-btn cm-btn--sm cm-btn--ghost" aria-label="more">
              <Icon name="menu" size={16} />
            </button>
          }>
            {(close) => (
              <div className="cm-menu" onMouseLeave={close}>
                <MenuItem icon="library" label={t('conversation.list.title')} onSelect={() => { onOpenList(); close() }} />
                <MenuItem icon="check" label={t('library.preview')} onSelect={() => { void markPresented(); close() }} />
              </div>
            )}
          </Popover>
        </div>
        <div className="cm-conv__subtitle cm-muted">
          {channelDisplayName(detail.channelId)} · {locale === 'zh-CN' ? '上次活动' : 'Last active'} {formatLastActive(detail.lastActiveAt, locale)}
        </div>
        <div className="cm-conv__search-row">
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
          {matches.length > 0 ? (
            <div className="cm-row" style={{ gap: 4, flex: 'none' }}>
              <button className="cm-btn cm-btn--sm cm-btn--ghost" disabled={matchIndex <= 0} onClick={() => setMatchIndex((i) => Math.max(0, i - 1))}>
                <Icon name="chevronLeft" size={13} />
              </button>
              <button className="cm-btn cm-btn--sm cm-btn--ghost" disabled={matchIndex >= matches.length - 1} onClick={() => setMatchIndex((i) => Math.min(matches.length - 1, i + 1))}>
                <Icon name="chevronRight" size={13} />
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="cm-conv__messages cm-selectable">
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

      <div className="cm-lib__continue">
        <button
          type="button"
          className="cm-lib__continue-btn"
          aria-haspopup="dialog"
          onClick={() => { setCopyState('idle'); setContinueOpen(true) }}
        >
          <Icon name="brain" size={14} />
          <Icon name="mcp" size={14} />
          <Icon name="share" size={14} />
          <span>{t('conversation.continue.title')}</span>
          <Icon name="chevronRight" size={13} />
        </button>
      </div>

      <Dialog
        open={continueOpen}
        title={t('conversation.continueDialog.title')}
        onClose={() => { setContinueOpen(false); setHandoffResult(null) }}
      >
        <div className="cm-continue-dialog">
          <p className="cm-continue-dialog__instruction">
            {t('conversation.continueDialog.anchorHint', {
              conversationId: `${detail.channelId}:${detail.threadId}`,
              n: turns.length
            })}
          </p>

          {!handoffResult ? (
            <div className="cm-continue-dialog__targets">
              {handoffTargets.map((target) => (
                <button
                  key={target.id}
                  type="button"
                  className="cm-continue-dialog__target"
                  disabled={launching !== null}
                  onClick={() => void startHandoff(target.id)}
                >
                  <span className="cm-continue-dialog__target-name">
                    {target.label}
                    <small>{target.wired ? t('conversation.continueDialog.wired') : t('conversation.continueDialog.autoWire')}</small>
                  </span>
                  <Icon name="chevronRight" size={14} />
                </button>
              ))}
            </div>
          ) : (
            <>
              <p className="cm-continue-dialog__status">
                {handoffResult.error || t('conversation.continueDialog.launched', { platform: handoffResult.targetLabel })}
                {handoffResult.command ? ` · ${handoffResult.command}` : ''}
              </p>
              <p className="cm-continue-dialog__prompt">{handoffResult.prompt}</p>
              {copyState === 'error' ? (
                <p className="cm-continue-dialog__error" role="alert">{t('conversation.continueDialog.copyFailed')}</p>
              ) : null}
              <button type="button" className="cm-continue-dialog__copy" onClick={() => void copyContinuePrompt()}>
                <Icon name={copyState === 'copied' ? 'check' : 'copy'} size={15} />
                <span>{copyState === 'copied' ? t('conversation.continueDialog.copied') : t('conversation.continueDialog.copy')}</span>
              </button>
            </>
          )}
        </div>
      </Dialog>
    </div>
  )
}

export default ConversationSurface
