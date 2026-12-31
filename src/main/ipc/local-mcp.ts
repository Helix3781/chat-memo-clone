import { LOCAL_MCP_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'

/** 本地 MCP 通道（3 个）。 */
export function registerLocalMcpHandlers(context: AppContext): void {
  handle(LOCAL_MCP_CHANNELS.state, () => context.mcp.state())

  handle(LOCAL_MCP_CHANNELS.taking, (_ctx, requester) => {
    const result = context.mcp.take(typeof requester === 'string' ? requester : null)
    send(LOCAL_MCP_CHANNELS.changed, context.mcp.state())
    return result
  })

  handle(LOCAL_MCP_CHANNELS.changed, () => context.mcp.state())
}
