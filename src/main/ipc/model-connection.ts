import { MODEL_CONNECTION_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'
import type { ModelProviderId } from '@shared/types'

/** 模型接入通道（7 个）。 */
export function registerModelConnectionHandlers(context: AppContext): void {
  // 服务状态变化（保存后拉取模型列表、取消编辑）统一推给 renderer，
  // 成功与失败都推，失败时 state.lastError 携带具体原因。
  context.model.onChanged((state) => send(MODEL_CONNECTION_CHANNELS.changed, state))

  handle(MODEL_CONNECTION_CHANNELS.state, () => context.model.state())

  handle(MODEL_CONNECTION_CHANNELS.options, () => context.model.options())

  // 真实拉取 /models：无凭据 / 无网络 / Key 被拒都会抛 AppError，
  // registry 会把它序列化成 { __error, code, message, details } 返回给 renderer。
  handle(MODEL_CONNECTION_CHANNELS.models, (_ctx, provider) =>
    context.model.modelList(
      typeof provider === 'string' && provider ? (provider as ModelProviderId) : undefined
    )
  )

  handle(MODEL_CONNECTION_CHANNELS.credential, (_ctx, includeSecret) =>
    context.model.credentialInfo(Boolean(includeSecret))
  )

  handle(MODEL_CONNECTION_CHANNELS.save, async (_ctx, input) => {
    const record = (input ?? {}) as Record<string, unknown>
    return context.model.save({
      provider: String(record.provider ?? '') as ModelProviderId,
      apiKey: String(record.apiKey ?? ''),
      baseUrl: typeof record.baseUrl === 'string' ? record.baseUrl : undefined
    })
  })

  handle(MODEL_CONNECTION_CHANNELS.cancel, () => context.model.cancel())

  handle(MODEL_CONNECTION_CHANNELS.changed, () => context.model.state())
}
