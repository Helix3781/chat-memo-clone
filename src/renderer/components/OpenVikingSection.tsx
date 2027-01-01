/** OpenViking 归档（设置页区块）：每日记忆去重后汇入 openviking 存档。 */
import { useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { OpenVikingCandidate, OpenVikingArchiveResult } from '@shared/types'
import { Button } from './Button'
import { Badge } from './Badge'
import { Icon } from './Icon'

export function OpenVikingSection() {
  const { t } = useI18n()
  const toast = useToast()
  const status = useInvoke((api) => api.getOpenVikingStatus(), [])
  const [checking, setChecking] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [preview, setPreview] = useState<OpenVikingCandidate[] | null>(null)
  const [result, setResult] = useState<OpenVikingArchiveResult | null>(null)

  const info = status.data as { connected?: boolean; endpoint?: string; configured?: boolean } | undefined

  const runCheck = async (): Promise<void> => {
    setChecking(true)
    try {
      const list = await call((api) => api.checkOpenViking())
      setPreview((list ?? []) as OpenVikingCandidate[])
    } finally {
      setChecking(false)
    }
  }

  const runArchive = async (): Promise<void> => {
    setArchiving(true)
    try {
      const r = await call((api) => api.archiveToOpenViking())
      setResult((r ?? null) as OpenVikingArchiveResult | null)
      if (r) toast.push(t('openviking.done', { n: r.written ?? 0, dup: r.duplicated ?? 0 }), 'success')
    } finally {
      setArchiving(false)
    }
  }

  const duplicates = preview?.filter((c) => c.duplicate).length ?? 0
  const fresh = preview ? preview.length - duplicates : 0

  return (
    <div className="cm-card cm-card-pad cm-stack" style={{ gap: 12 }}>
      <div className="cm-row-between">
        <div className="cm-row" style={{ gap: 8 }}>
          <span className="cm-section-title">OpenViking</span>
          <Badge kind={info?.connected ? 'success' : 'default'}>
            {info?.connected ? t('openviking.connected') : t('openviking.disconnected')}
          </Badge>
        </div>
        {info?.endpoint ? <span className="cm-mono cm-muted" style={{ fontSize: 11 }}>{info.endpoint}</span> : null}
      </div>

      <div className="cm-muted" style={{ fontSize: 12 }}>{t('openviking.desc')}</div>

      {!info?.configured ? (
        <div className="cm-muted" style={{ fontSize: 12 }}>{t('openviking.notConfigured')}</div>
      ) : (
        <>
          <div className="cm-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <Button size="sm" onClick={() => void runCheck()} disabled={checking || !info?.connected}>
              <Icon name="search" size={13} />{checking ? t('common.loading') : t('openviking.check')}
            </Button>
            <Button size="sm" variant="primary" onClick={() => void runArchive()} disabled={archiving || !info?.connected}>
              <Icon name="share" size={13} />{archiving ? t('common.loading') : t('openviking.archive')}
            </Button>
          </div>

          {preview ? (
            <div className="cm-stack" style={{ gap: 6 }}>
              <div className="cm-muted" style={{ fontSize: 12 }}>
                {t('openviking.preview', { total: preview.length, added: fresh, dup: duplicates })}
              </div>
              {preview.slice(0, 8).map((item) => (
                <div key={item.key} className="cm-row-between">
                  <span className="cm-truncate" style={{ fontSize: 12, maxWidth: '70%' }}>{item.title}</span>
                  {item.duplicate ? (
                    <span title={item.matched ? `${item.matched.uri} (score ${item.matched.score.toFixed(3)})` : undefined}>
                      <Badge kind="warning">{t('openviking.duplicate')}</Badge>
                    </span>
                  ) : (
                    <Badge kind="success">{t('openviking.willAdd')}</Badge>
                  )}
                </div>
              ))}
              {preview.length > 8 ? (
                <span className="cm-muted" style={{ fontSize: 11 }}>{t('openviking.more', { n: preview.length - 8 })}</span>
              ) : null}
            </div>
          ) : null}

          {result ? (
            <div className="cm-muted" style={{ fontSize: 12 }}>
              {t('openviking.result', { written: result.written, dup: result.duplicated, failed: result.failed })}
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

export default OpenVikingSection
