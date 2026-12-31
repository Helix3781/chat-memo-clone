/** MCP \u4E92\u901A\u5F15\u5BFC\uFF08M7\uFF09\uFF1A\u56FE\u6587\u6B65\u9AA4 + \u914D\u5BF9\u3002 */
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { InteropGuideState, LocalMcpState, RemoteMcpState } from '@shared/types'
import { Button } from './Button'
import { Badge } from './Badge'
import { Icon } from './Icon'
import { ProgressBar } from './ProgressBar'

export interface InteropGuideProps {
  onOpenLocalMcp: () => void
}

export function InteropGuide({ onOpenLocalMcp }: InteropGuideProps) {
  const { t } = useI18n()
  const toast = useToast()
  const guide = useInvoke((api) => api.getInteropGuideState(), [])
  const local = useInvoke((api) => api.getLocalMcpState(), [])
  const remote = useInvoke((api) => api.getRemoteMcpState(), [])

  useSubscribe((events, handler) => events.onLocalMcpChanged(handler), () => local.reload(), true)
  useSubscribe((events, handler) => events.onRemoteMcpChanged(handler), () => remote.reload(), true)

  const guideState = guide.data as InteropGuideState | undefined
  const mcpState = local.data as LocalMcpState | undefined
  const remoteState = remote.data as RemoteMcpState | undefined

  const createToken = async (): Promise<void> => {
    const label = t('interop.createToken')
    const result = await call((api) => api.createRemoteMcpToken(label))
    const token = result as { token?: string } | undefined
    if (token?.token) {
      toast.push(t('interop.tokenCopied'), 'success')
      if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(token.token)
    } else {
      toast.push(t('common.error'), 'error')
    }
    remote.reload()
  }

  return (
    <div className="cm-stack">
      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 10 }}>
        <div className="cm-row-between">
          <span className="cm-section-title">{t('interop.title')}</span>
          <Button size="sm" variant="ghost" onClick={() => void call((api) => api.dismissInteropGuide())}>{t('interop.dismissGuide')}</Button>
        </div>
        <div className="cm-muted" style={{ fontSize: 12 }}>{t('interop.desc')}</div>
      </div>

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 10 }}>
        <span className="cm-section-title">{t('interop.stepper.title')}</span>
        <div className="cm-stack" style={{ gap: 8 }}>
          {[t('interop.stepper.step1'), t('interop.stepper.step2'), t('interop.stepper.step3')].map((step, index) => (
            <div key={index} className="cm-row" style={{ gap: 10 }}>
              <span className="cm-badge cm-badge--primary" style={{ width: 22, justifyContent: 'center' }}>{index + 1}</span>
              <span className="cm-truncate">{step}</span>
            </div>
          ))}
        </div>
        <div className="cm-row">
          <Button size="sm" variant="primary" onClick={onOpenLocalMcp}><Icon name="mcp" size={13} />{t('interop.localMcp.takeOver')}</Button>
        </div>
      </div>

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 10 }}>
        <div className="cm-row-between">
          <span className="cm-section-title">{t('interop.localMcp.running')}</span>
          <Badge kind={mcpState?.running ? 'success' : 'default'}>
            {mcpState?.running ? t('interop.enabled') : t('interop.localMcp.stopped')}
          </Badge>
        </div>
        <div className="cm-muted" style={{ fontSize: 12 }}>
          {mcpState?.running
            ? t('interop.localMcp.running', { port: mcpState.port }) + ' \u00B7 ' + t('interop.localMcp.tools', { n: mcpState.toolCount })
            : t('interop.localMcp.stopped')}
        </div>
        {mcpState?.taken ? (
          <div className="cm-muted" style={{ fontSize: 12 }}>{t('interop.localMcp.taken', { by: mcpState.takenBy ?? '' })}</div>
        ) : null}
      </div>

      <div className="cm-card cm-card-pad cm-stack" style={{ gap: 10 }}>
        <div className="cm-row-between">
          <span className="cm-section-title">{t('interop.grants')}</span>
          <Badge kind={remoteState?.enabled ? 'success' : 'default'}>{remoteState?.enabled ? t('interop.enabled') : t('common.disabled')}</Badge>
        </div>
        <div className="cm-muted" style={{ fontSize: 12 }}>{t('interop.renewDesc')}</div>
        <div className="cm-stack" style={{ gap: 4 }}>
          {(remoteState?.grants ?? []).map((grant) => (
            <div key={grant.grantId} className="cm-list-item" style={{ background: 'var(--cm-bg-elevated)' }}>
              <div className="cm-row-between">
                <span style={{ fontWeight: 600, fontSize: 13 }}>{grant.clientName}</span>
                <Button size="sm" onClick={() => void call((api) => api.revokeRemoteMcpGrant(grant.grantId))}>{t('interop.revoke')}</Button>
              </div>
              <div className="cm-muted" style={{ fontSize: 11 }}>{grant.expiresAt ?? t('common.unknown')}</div>
            </div>
          ))}
          {(remoteState?.grants ?? []).length === 0 ? <div className="cm-muted">{t('common.none')}</div> : null}
        </div>
        <div className="cm-stack" style={{ gap: 4 }}>
          {(remoteState?.tokens ?? []).map((token) => (
            <div key={token.tokenId} className="cm-list-item" style={{ background: 'var(--cm-bg-elevated)' }}>
              <div className="cm-row-between">
                <span style={{ fontWeight: 600, fontSize: 13 }}>{token.label}</span>
                <Button size="sm" variant="danger" onClick={() => void call((api) => api.revokeRemoteMcpToken(token.tokenId))}>{t('interop.revoke')}</Button>
              </div>
              <div className="cm-muted" style={{ fontSize: 11 }}>{token.expiresAt ?? t('common.unknown')}</div>
            </div>
          ))}
          {(remoteState?.tokens ?? []).length === 0 ? <div className="cm-muted">{t('common.none')}</div> : null}
        </div>
        <div className="cm-row">
          <Button size="sm" variant="primary" onClick={() => void createToken()}><Icon name="plus" size={13} />{t('interop.createToken')}</Button>
          <Button size="sm" onClick={() => void call((api) => api.refreshRemoteMcp())}><Icon name="refresh" size={13} /></Button>
        </div>
        {remoteState?.sources?.length ? (
          <div className="cm-source-legend">
            {remoteState.sources.map((source) => (
              <span key={source.id}>
                <span className="cm-source-legend__dot" style={{ background: 'var(--cm-source-2)' }} />
                {source.label} \u00B7 {source.connected ? t('common.enabled') : t('common.disabled')}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="cm-card cm-card-pad">
        <ProgressBar value={guideState?.visible ? 100 : 0} label={guideState?.visible ? t('interop.paired') : t('interop.pairing')} />
      </div>
    </div>
  )
}

export default InteropGuide
