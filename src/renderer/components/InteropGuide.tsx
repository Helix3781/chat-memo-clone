/**
 * 跨 AI 互通页（对齐原版「连接 → 跨 AI 互通」已开通视图）：
 * - 顶部导语卡：标题 + 说明 + 三段式流转图（来源 AI → Chat Memo → 读取方）
 * - 本机 AI：6 个可一键接入的本机 AI（开关）+ 2 个手动接入（弹窗给出真实 MCP 地址与配置）
 * - 网页或其他电脑上的 AI：示例图标 + 添加远程 AI（创建真实访问令牌）
 */
import { useMemo, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type {
  LocalMcpState,
  RecallActivity,
  RemoteMcpState,
  SourceSettingState
} from '@shared/types'
import { Button } from './Button'
import { CopyButton } from './CopyButton'
import { Dialog } from './Dialog'
import { Icon } from './Icon'

export interface InteropGuideProps {
  onOpenLocalMcp?: () => void
}

const LOCAL_TARGETS = [
  { id: 'codex', name: 'ChatGPT（Codex）' },
  { id: 'claude-code', name: 'Claude Code' },
  { id: 'workbuddy', name: 'WorkBuddy' },
  { id: 'deepseek-harness', name: 'DeepSeek Harness' },
  { id: 'zcode', name: 'ZCode' },
  { id: 'antigravity', name: 'Antigravity' }
] as const

const REMOTE_CHIPS = [
  { id: 'manus', name: 'Manus' },
  { id: 'grok-bot', name: 'Grok bot' },
  { id: 'claude', name: 'Claude' },
  { id: 'chatgpt', name: 'ChatGPT' },
  { id: 'doubao', nameKey: 'interop.name.doubao' as const }
] as const

/** 本机图标（自绘字母徽标，不复用原软件品牌资源）。 */
const GLYPH: Record<string, { ch: string; bg: string; fg?: string }> = {
  codex: { ch: 'C', bg: '#10a37f' },
  'claude-code': { ch: 'C', bg: '#d97757' },
  workbuddy: { ch: 'W', bg: '#12b76a' },
  'deepseek-harness': { ch: 'D', bg: '#4d6bfe' },
  zcode: { ch: 'Z', bg: '#1f2937' },
  antigravity: { ch: 'A', bg: '#7c3aed' },
  'qwen-work': { ch: '千', bg: '#615ced' },
  'other-local': { ch: '+', bg: '#eef0f4', fg: '#475569' },
  memo: { ch: 'M', bg: '#0a84ff' },
  manus: { ch: 'M', bg: '#1f2937' },
  'grok-bot': { ch: 'G', bg: '#111827' },
  claude: { ch: 'C', bg: '#d97757' },
  chatgpt: { ch: 'O', bg: '#10a37f' },
  doubao: { ch: '豆', bg: '#3b82f6' },
  remote: { ch: '+', bg: '#eef0f4', fg: '#475569' }
}

function ChannelGlyph({ id, size = 28 }: { id: string; size?: number }): JSX.Element {
  const g = GLYPH[id] ?? { ch: '?', bg: '#94a3b8' }
  return (
    <span
      className="cm-glyph"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.3),
        background: g.bg,
        color: g.fg ?? '#fff',
        fontSize: Math.round(size * 0.46)
      }}
    >
      {g.ch}
    </span>
  )
}

function Switch({
  checked,
  disabled,
  label,
  onChange
}: {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: (next: boolean) => void
}): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={'cm-switch' + (checked ? ' is-on' : '')}
      onClick={() => onChange(!checked)}
    >
      <span className="cm-switch__knob" />
    </button>
  )
}

function todayStamp(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}

export function InteropGuide(_props: InteropGuideProps): JSX.Element {
  const { t } = useI18n()
  const toast = useToast()

  const sources = useInvoke((api) => api.getSourcesState(), [])
  const local = useInvoke((api) => api.getLocalMcpState(), [])
  const remote = useInvoke((api) => api.getRemoteMcpState(), [])
  const activities = useInvoke((api) => api.listRecallActivities({ limit: 200 }), [])

  useSubscribe((events, handler) => events.onLocalMcpChanged(handler), () => local.reload(), true)
  useSubscribe((events, handler) => events.onRemoteMcpChanged(handler), () => remote.reload(), true)
  useSubscribe((events, handler) => events.onRecallChanged(handler), () => activities.reload(), true)
  useSubscribe((events, handler) => events.onSourcesChanged(handler), () => sources.reload(), true)

  const localState = local.data as LocalMcpState | undefined
  const remoteState = remote.data as RemoteMcpState | undefined
  const sourceList = (sources.data ?? []) as SourceSettingState[]
  const port = localState?.port ?? 3790
  const targets = useMemo(() => localState?.targets ?? [], [localState])
  const taken = (id: string): boolean => targets.includes(id)

  // 今日各调用方取用次数（来自真实 recall 投递记录）
  const todayCounts = useMemo(() => {
    const today = todayStamp(new Date())
    const counts = new Map<string, number>()
    for (const item of (activities.data ?? []) as RecallActivity[]) {
      const date = new Date(item.createdAt)
      if (Number.isNaN(date.getTime()) || todayStamp(date) !== today) continue
      counts.set(item.callerId, (counts.get(item.callerId) ?? 0) + 1)
    }
    return counts
  }, [activities.data])

  // 导语里的两个示例 AI：优先取已接入的，其次最近有保存的渠道，兜底 WorkBuddy / DeepSeek Harness
  const [heroFirst, heroSecond] = useMemo(() => {
    const nameOf = (id: string): string =>
      LOCAL_TARGETS.find((item) => item.id === id)?.name ?? sourceList.find((s) => s.id === id)?.label ?? id
    const enabled = LOCAL_TARGETS.filter((item) => targets.includes(item.id)).map((item) => item.id)
    const saved = sourceList
      .filter((s) => s.enabled && s.detected && (LOCAL_TARGETS as readonly { id: string }[]).some((x) => x.id === s.id))
      .sort((a, b) => b.todayConversations - a.todayConversations)
      .map((s) => s.id as string)
    const ids = [...new Set([...enabled, 'workbuddy', 'deepseek-harness', ...saved])].slice(0, 2)
    return [nameOf(ids[0] ?? 'workbuddy'), nameOf(ids[1] ?? 'deepseek-harness')]
  }, [targets, sourceList])

  const [busy, setBusy] = useState<string | null>(null)
  const setTarget = async (id: string, enabled: boolean): Promise<void> => {
    setBusy(id)
    try {
      await call((api) => api.takeLocalMcp({ targetId: id, enabled }))
      local.reload()
    } finally {
      setBusy(null)
    }
  }

  const allOn = LOCAL_TARGETS.every((item) => taken(item.id))
  const enabledCount = LOCAL_TARGETS.filter((item) => taken(item.id)).length
  const toggleAll = async (next: boolean): Promise<void> => {
    setBusy('*')
    try {
      for (const item of LOCAL_TARGETS) {
        await call((api) => api.takeLocalMcp({ targetId: item.id, enabled: next }))
      }
      local.reload()
    } finally {
      setBusy(null)
    }
  }

  /* ---------------- 手动接入弹窗 ---------------- */
  const [manualId, setManualId] = useState<'qwen-work' | 'other-local' | null>(null)
  const manualEndpoint = manualId ? `http://127.0.0.1:${port}/mcp/${manualId}` : ''
  const manualConfig = manualId
    ? JSON.stringify({ mcpServers: { 'chat-memo': { type: 'http', url: manualEndpoint } } }, null, 2)
    : ''
  const manualSkillPrompt = manualId
    ? t('interop.manual.skillPrompt', { url: manualEndpoint })
    : ''

  /* ---------------- 远程 AI 弹窗 ---------------- */
  const [remoteOpen, setRemoteOpen] = useState(false)
  const [remoteName, setRemoteName] = useState('')
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<{ tokenId: string; token: string } | null>(null)

  const openRemote = (name = ''): void => {
    setRemoteName(name)
    setCreated(null)
    setRemoteOpen(true)
  }

  const createRemote = async (): Promise<void> => {
    const name = remoteName.trim()
    if (!name) {
      toast.push(t('interop.remote.namePlaceholder'), 'error')
      return
    }
    setCreating(true)
    try {
      const result = (await call((api) => api.createRemoteMcpToken(name))) as
        | { tokenId?: string; token?: string }
        | undefined
      if (result?.token && result.tokenId) {
        setCreated({ tokenId: result.tokenId, token: result.token })
        toast.push(t('interop.tokenCopied'), 'success')
      } else {
        toast.push(t('common.error'), 'error')
      }
      remote.reload()
    } finally {
      setCreating(false)
    }
  }

  const slug = remoteName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'remote'
  const remoteUrl = `http://127.0.0.1:${port}/mcp/${slug}`
  const remoteConfig = created
    ? JSON.stringify(
        {
          mcpServers: {
            'chat-memo': {
              type: 'http',
              url: remoteUrl,
              headers: { Authorization: `Bearer ${created.token}` }
            }
          }
        },
        null,
        2
      )
    : ''

  return (
    <div className="cm-interop">
      <section className="cm-interop-hero">
        <div className="cm-interop-hero__copy">
          <b>{t('interop.hero.title')}</b>
          <p>{t('interop.hero.desc', { first: heroFirst, second: heroSecond })}</p>
        </div>
        <div className="cm-relay" aria-hidden="true">
          <span className="cm-relay__ai"><ChannelGlyph id="workbuddy" size={20} /></span>
          <span className="cm-relay__line"><i /></span>
          <span className="cm-relay__ai"><ChannelGlyph id="memo" size={22} /></span>
          <span className="cm-relay__line cm-relay__line--delay"><i /></span>
          <span className="cm-relay__ai"><ChannelGlyph id="deepseek-harness" size={20} /></span>
        </div>
      </section>

      <section className="cm-interop-group">
        <div className="cm-interop-group__head">
          <h2 className="cm-interop-label">{t('interop.section.local')}</h2>
          <div className="cm-interop-also">
            <span className="cm-muted">
              {t('interop.all.status', { enabled: enabledCount, total: LOCAL_TARGETS.length })}
            </span>
            <Switch
              checked={allOn}
              disabled={busy !== null}
              label={t('interop.all.label')}
              onChange={(next) => void toggleAll(next)}
            />
          </div>
        </div>
        <div className="cm-interop-list">
          {LOCAL_TARGETS.map((target) => {
            const on = taken(target.id)
            const used = todayCounts.get(target.id) ?? 0
            const stats = used > 0 ? t('interop.row.usedToday', { n: used }) : t('interop.row.noRequestsToday')
            const sub = on
              ? target.id === 'claude-code'
                ? `${t('interop.row.claudeNote')} · ${stats}`
                : stats
              : ''
            return (
              <div key={target.id} className="cm-interop-row">
                <span className="cm-interop-row__icon"><ChannelGlyph id={target.id} /></span>
                <span className="cm-interop-row__main">
                  <b>{target.name}</b>
                  {sub ? <span title={sub}>{sub}</span> : null}
                </span>
                <span className="cm-interop-row__cell">
                  <Switch
                    checked={on}
                    disabled={busy !== null}
                    label={target.name}
                    onChange={(next) => void setTarget(target.id, next)}
                  />
                </span>
              </div>
            )
          })}
          <div className="cm-interop-manual">
            <button type="button" className="cm-interop-row cm-interop-row--manual" onClick={() => setManualId('qwen-work')}>
              <span className="cm-interop-row__icon"><ChannelGlyph id="qwen-work" /></span>
              <span className="cm-interop-row__main"><b>{t('interop.name.qwen')}</b></span>
              <span className="cm-interop-row__action">{t('interop.row.manual')}<Icon name="chevronRight" size={14} /></span>
            </button>
            <button type="button" className="cm-interop-row cm-interop-row--manual" onClick={() => setManualId('other-local')}>
              <span className="cm-interop-row__icon"><ChannelGlyph id="other-local" /></span>
              <span className="cm-interop-row__main"><b>{t('interop.name.otherLocal')}</b></span>
              <span className="cm-interop-row__action">{t('interop.row.manual')}<Icon name="chevronRight" size={14} /></span>
            </button>
          </div>
        </div>
      </section>

      <section className="cm-interop-group">
        <div className="cm-interop-group__head">
          <h2 className="cm-interop-label">{t('interop.section.remote')}</h2>
        </div>
        <div className="cm-interop-chips">
          {REMOTE_CHIPS.map((chip) => {
            const name = 'nameKey' in chip ? t(chip.nameKey) : chip.name
            return (
              <button key={chip.id} type="button" className="cm-remote-chip" onClick={() => openRemote(name)}>
                <ChannelGlyph id={chip.id} size={18} />
                <span>{name}</span>
              </button>
            )
          })}
          <button
            type="button"
            className="cm-remote-chip cm-remote-chip--add"
            aria-label={t('interop.remote.add')}
            title={t('interop.remote.add')}
            onClick={() => openRemote('')}
          >
            <ChannelGlyph id="remote" size={18} />
          </button>
        </div>
      </section>

      {/* 手动接入弹窗 */}
      <Dialog
        open={manualId !== null}
        title={manualId === 'qwen-work' ? t('interop.manual.qwenTitle') : t('interop.manual.otherTitle')}
        onClose={() => setManualId(null)}
      >
        {manualId === 'qwen-work' ? (
          <div className="cm-interop-dialog">
            <div className="cm-interop-step">
              <div className="cm-interop-step__head">
                <h3>{t('interop.manual.addConnector')}</h3>
                <CopyButton text={manualConfig} label={t('interop.manual.copyConfig')} variant="primary" />
              </div>
              <p className="cm-muted">{t('interop.manual.qwenGuide')}</p>
              <pre className="cm-interop-code">{manualConfig}</pre>
            </div>
            <div className="cm-interop-step">
              <div className="cm-interop-step__head">
                <div>
                  <h3>{t('interop.manual.installSkill')}</h3>
                  <p className="cm-muted">{t('interop.manual.sendInQwen')}</p>
                </div>
                <CopyButton text={manualSkillPrompt} label={t('interop.manual.copyInstructions')} variant="primary" />
              </div>
            </div>
          </div>
        ) : (
          <div className="cm-interop-dialog">
            <div className="cm-interop-step">
              <h3>{t('interop.manual.addMcp')}</h3>
              <p className="cm-muted">{t('interop.manual.mcpGlobal')}</p>
              <div className="cm-interop-field">
                <span className="cm-muted">{t('interop.manual.endpoint')}</span>
                <code className="cm-interop-value">{manualEndpoint}</code>
                <CopyButton text={manualEndpoint} label={t('interop.manual.copyAddress')} />
              </div>
              <div className="cm-interop-field cm-interop-field--column">
                <span className="cm-muted">{t('interop.manual.fullConfig')}</span>
                <pre className="cm-interop-code">{manualConfig}</pre>
                <div><CopyButton text={manualConfig} label={t('interop.manual.copyConfig')} /></div>
              </div>
            </div>
            <div className="cm-interop-step">
              <div className="cm-interop-step__head">
                <div>
                  <h3>{t('interop.manual.addSkill')}</h3>
                  <p className="cm-muted">{t('interop.manual.sendInstall')}</p>
                </div>
                <CopyButton text={manualSkillPrompt} label={t('interop.manual.copyInstall')} variant="primary" />
              </div>
              <pre className="cm-interop-code">{manualSkillPrompt}</pre>
            </div>
          </div>
        )}
      </Dialog>

      {/* 远程 AI 弹窗 */}
      <Dialog open={remoteOpen} title={t('interop.remote.dialogTitle')} onClose={() => setRemoteOpen(false)}>
        <div className="cm-interop-dialog">
          <div className="cm-interop-step">
            <h3>{t('interop.remote.name')}</h3>
            <div className="cm-interop-field">
              <input
                className="cm-input"
                value={remoteName}
                placeholder={t('interop.remote.namePlaceholder')}
                onChange={(event) => setRemoteName(event.target.value)}
              />
              <Button variant="primary" size="sm" disabled={creating} onClick={() => void createRemote()}>
                {creating ? t('interop.remote.creating') : t('interop.remote.create')}
              </Button>
            </div>
            <p className="cm-muted" style={{ fontSize: 12 }}>{t('interop.remote.browserUnavailable')}</p>
          </div>

          {created ? (
            <div className="cm-interop-step">
              <div className="cm-interop-step__head">
                <div>
                  <h3>{t('interop.remote.created')}</h3>
                  <p className="cm-muted">{t('interop.remote.shownOnce')}</p>
                </div>
                <CopyButton text={remoteConfig} label={t('interop.manual.copyConfig')} variant="primary" />
              </div>
              <div className="cm-interop-field">
                <span className="cm-muted">{t('interop.remote.address')}</span>
                <code className="cm-interop-value">{remoteUrl}</code>
                <CopyButton text={remoteUrl} label={t('interop.manual.copyAddress')} />
              </div>
              <div className="cm-interop-field cm-interop-field--column">
                <span className="cm-muted">{t('interop.remote.config')}</span>
                <pre className="cm-interop-code">{remoteConfig}</pre>
              </div>
            </div>
          ) : null}

          <div className="cm-interop-step">
            <h3>{t('interop.remote.tokens')}</h3>
            {(remoteState?.tokens ?? []).filter((item) => !item.revokedAt).length === 0 ? (
              <p className="cm-muted">{t('interop.remote.noTokens')}</p>
            ) : (
              <div className="cm-interop-token-list">
                {(remoteState?.tokens ?? [])
                  .filter((item) => !item.revokedAt)
                  .map((item) => (
                    <div key={item.tokenId} className="cm-interop-token">
                      <span>{item.label}</span>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void call((api) => api.revokeRemoteMcpToken(item.tokenId)).then(() => remote.reload())}
                      >
                        {t('interop.revoke')}
                      </Button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </Dialog>
    </div>
  )
}

export default InteropGuide
