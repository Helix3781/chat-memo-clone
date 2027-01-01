/** 模型接入面板（M5）。 */
import { useEffect, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { ModelConnectionState, ModelProviderOption } from '@shared/types'
import { Sheet } from './Sheet'
import { Button } from './Button'
import { Badge } from './Badge'
import { Icon } from './Icon'

export interface ModelConnectionSheetProps {
  open: boolean
  onClose: () => void
}

/** 主进程 AppError 经 registry 序列化后回传的错误载荷。 */
interface IpcFailure {
  __error: true
  code: string
  message: string
  details?: Record<string, unknown>
}

/** `/models` 拉取结果。 */
interface ModelListPayload {
  provider?: string | null
  models?: string[]
  source?: string
}

/** 识别 IPC 错误载荷。 */
function readFailure(result: unknown): IpcFailure | null {
  if (!result || typeof result !== 'object') return null
  return (result as { __error?: unknown }).__error ? (result as IpcFailure) : null
}

export function ModelConnectionSheet({ open, onClose }: ModelConnectionSheetProps) {
  const { t } = useI18n()
  const toast = useToast()
  const [provider, setProvider] = useState<string>('')
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState('')

  const state = useInvoke((api) => api.getModelConnectionState(), [])
  const options = useInvoke((api) => api.getModelProviderOptions(), [])
  // 选定 provider 即真实拉取该提供商的 /models；未选定前不请求。
  const models = useInvoke(
    (api) =>
      provider
        ? api.getModelList(provider)
        : Promise.resolve({ provider: null, models: [] } as ModelListPayload),
    [provider]
  )

  useSubscribe((events, handler) => events.onModelConnectionChanged(handler), () => state.reload(), true)

  useEffect(() => {
    if (open && !provider) {
      const first = ((options.data as ModelProviderOption[] | undefined) ?? [])[0]
      if (first) setProvider(first.id)
    }
  }, [open, provider, options.data])

  const conn = state.data as ModelConnectionState | undefined
  const providers = (options.data ?? []) as ModelProviderOption[]
  const modelFailure = readFailure(models.data)
  const modelPayload = modelFailure ? undefined : (models.data as ModelListPayload | undefined)
  const modelList = modelPayload?.models ?? []
  const modelsLoading = models.loading
  const modelsError = modelFailure?.message ?? (models.error ? t('model.state.error') : null)

  const save = async (): Promise<void> => {
    const result = await call((api) => api.saveModelConnection({ provider, apiKey, baseUrl }))
    const failure = readFailure(result)
    if (failure) {
      // 保存后真实拉取失败（无网络 / Key 被拒 / 端点错误）：明确报错，不静默标记为已连接。
      toast.push(failure.message, 'error')
      state.reload()
      models.reload()
      return
    }
    if (result !== undefined) {
      toast.push(t('model.saved'), 'success')
      state.reload()
      models.reload()
    } else {
      toast.push(t('common.error'), 'error')
    }
  }

  return (
    <Sheet open={open} title={t('model.title')} onClose={onClose} width={480}>
      <div className="cm-stack" style={{ gap: 14 }}>
        <div className="cm-muted" style={{ fontSize: 12 }}>{t('model.desc')}</div>
        <div className="cm-row-between">
          <span className="cm-section-title">{t('model.state.disconnected')}</span>
          <Badge kind={conn?.connected ? 'success' : 'default'}>
            {conn?.connected ? t('model.state.connected') : t('model.state.disconnected')}
          </Badge>
        </div>
        {conn?.lastError ? <div className="cm-muted" style={{ fontSize: 12 }}>{conn.lastError.message}</div> : null}

        <div className="cm-stack" style={{ gap: 6 }}>
          <label className="cm-muted" style={{ fontSize: 12 }}>{t('model.provider')}</label>
          <div className="cm-stack" style={{ gap: 4 }}>
            {providers.map((item) => (
              <button
                key={item.id}
                className={'cm-list-item' + (provider === item.id ? ' cm-list-item--active' : '')}
                onClick={() => setProvider(item.id)}
              >
                <span style={{ fontWeight: 600, fontSize: 13 }}>{item.label}</span>
                <span className="cm-muted" style={{ fontSize: 12 }}>{item.endpointHint}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="cm-stack" style={{ gap: 6 }}>
          <div className="cm-row-between">
            <label className="cm-muted" style={{ fontSize: 12 }}>{t('model.models')}</label>
            <Button size="sm" variant="ghost" disabled={modelsLoading || !provider} onClick={() => models.reload()}>
              <Icon name="refresh" size={12} spin={modelsLoading} />{t('common.retry')}
            </Button>
          </div>
          {modelsLoading ? (
            <span className="cm-muted" style={{ fontSize: 12 }}>{t('common.loading')}</span>
          ) : modelsError ? (
            <span className="cm-muted" style={{ fontSize: 12, color: 'var(--cm-danger)' }}>{modelsError}</span>
          ) : (
            <div className="cm-row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {modelList.length === 0 ? <span className="cm-muted">{t('model.models.empty')}</span> : null}
              {modelList.map((model) => <Badge key={model} kind="primary">{model}</Badge>)}
            </div>
          )}
        </div>

        <div className="cm-stack" style={{ gap: 6 }}>
          <label className="cm-muted" style={{ fontSize: 12 }}>{t('model.baseUrl')}</label>
          <input
            className="cm-input"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
          />
        </div>
        <div className="cm-stack" style={{ gap: 6 }}>
          <label className="cm-muted" style={{ fontSize: 12 }}>{t('model.apiKey')}</label>
          <input
            className="cm-input cm-mono"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </div>

        <div className="cm-row">
          <Button size="sm" variant="primary" onClick={() => void save()}><Icon name="check" size={13} />{t('model.save')}</Button>
          <Button size="sm" onClick={() => void call((api) => api.cancelModelConnection())}>{t('model.cancel')}</Button>
        </div>
      </div>
    </Sheet>
  )
}

export default ModelConnectionSheet
