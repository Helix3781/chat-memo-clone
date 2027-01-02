import { LOCAL_MCP_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import type { AppContext } from './context'
import { createHandoff, launchHandoff } from '../services/mcp-handoff'
import { detectLocalAgents } from '../services/local-agents'
import { isAutoLocalMcpClient } from '../services/mcp-client-wiring'
import type { ChannelId } from '@shared/types'

/** 本地 MCP 通道。 */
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

  handle(LOCAL_MCP_CHANNELS.handoff, (_ctx, input) => {
    const payload = input as { channelId?: string; threadId?: string; targetId?: string }
    const channelId = String(payload?.channelId ?? '')
    const threadId = String(payload?.threadId ?? '')
    const targetId = String(payload?.targetId ?? '')
    if (!channelId || !threadId || !targetId) throw new Error('handoff_input_invalid')
    const detail = context.library.read(channelId as ChannelId, threadId)
    const agents = detectLocalAgents()
    const platform = agents.find((a) => a.id === channelId)?.label ?? channelId
    const targetLabel = agents.find((a) => a.id === targetId)?.label ?? targetId
    // 目标为本机可一键接入的 AI 且尚未接入时，自动写入其 MCP 配置与 Skill，保证跳转后能读取该记录。
    if (isAutoLocalMcpClient(targetId) && !context.mcp.hasTarget(targetId)) {
      context.mcp.setTarget(targetId, true)
    }
    const record = createHandoff(detail, platform, targetId)
    const result = launchHandoff(record, platform, targetLabel)
    if (result.method === 'web' && result.webUrl) {
      void import('electron').then(({ shell }) => shell.openExternal(result.webUrl!))
    }
    return result
  })

  handle(LOCAL_MCP_CHANNELS.changed, () => context.mcp.state())
}
