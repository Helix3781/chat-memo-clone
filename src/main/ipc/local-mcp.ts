import { LOCAL_MCP_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** 本地 MCP 通道（3 个）。 */
export function registerLocalMcpHandlers(context: AppContext): void {
  handle(LOCAL_MCP_CHANNELS.state, () => context.mcp.state())

  handle(LOCAL_MCP_CHANNELS.taking, (_ctx, requester) => {
    // 兼容两种入参：字符串 = 旧版「接管」（takenBy）；
    // 对象 { targetId, enabled } = 跨 AI 互通页里某个本机 AI 的接入开关。
    if (requester && typeof requester === 'object') {
      const payload = requester as { targetId?: unknown; enabled?: unknown }
      const result = context.mcp.setTarget(String(payload.targetId ?? ''), Boolean(payload.enabled))
      send(LOCAL_MCP_CHANNELS.changed, context.mcp.state())
      return result
    }
    const result = context.mcp.take(typeof requester === 'string' ? requester : null)
    send(LOCAL_MCP_CHANNELS.changed, context.mcp.state())
    return result
  })

  handle(LOCAL_MCP_CHANNELS.changed, () => context.mcp.state())
}
