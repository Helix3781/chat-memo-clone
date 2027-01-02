import { REMOTE_MCP_CHANNELS } from '@shared/ipc'
import { handle, send } from './registry'
import { AppError } from '../util/errors'
import { remoteMcpStorePath } from '../util/paths'
import { atomicWriteJson, readJsonFile } from '../util/atomic-write'
import { randomUUID } from 'node:crypto'
import type { AppContext } from './context'
import type { RemoteMcpGrant, RemoteMcpState, RemoteMcpToken } from '@shared/types'

interface RemoteMcpRecord {
  enabled: boolean
  grants: RemoteMcpGrant[]
  tokens: RemoteMcpToken[]
  sources: RemoteMcpState['sources']
}

/** 远程 MCP 通道（7 个，与原版 v1.0.20 一致含 reconnect）。 */
export function registerRemoteMcpHandlers(context: AppContext): void {
  handle(REMOTE_MCP_CHANNELS.state, async () => remoteState())

  handle(REMOTE_MCP_CHANNELS.refresh, async () => {
    const state = await remoteState()
    send(REMOTE_MCP_CHANNELS.changed, state)
    return state
  })

  handle(REMOTE_MCP_CHANNELS.reconnect, async () => {
    try {
      await context.mcp.stop()
      await context.mcp.start()
    } catch {
      // 重启失败由 local-mcp 状态与 remote-mcp:state 呈现
    }
    const state = await remoteState()
    send(REMOTE_MCP_CHANNELS.changed, state)
    return state
  })

  handle(REMOTE_MCP_CHANNELS.createToken, async (_ctx, input) => {
    const record = await loadRecord()
    const label = String((input as { label?: string })?.label ?? '未命名令牌')
    const token = {
      tokenId: randomUUID(),
      label,
      createdAt: new Date().toISOString(),
      expiresAt: null,
      revokedAt: null,
      token: `cmr_${randomUUID().replace(/-/g, '')}`
    }
    record.tokens = [token, ...record.tokens.filter((item) => !item.revokedAt)].slice(0, 50)
    await saveRecord(record)
    const state = await remoteState()
    send(REMOTE_MCP_CHANNELS.changed, state)
    return { tokenId: token.tokenId, token: token.token }
  })

  handle(REMOTE_MCP_CHANNELS.revokeGrant, async (_ctx, grantId) => {
    const record = await loadRecord()
    const grant = record.grants.find((item) => item.grantId === String(grantId ?? ''))
    if (!grant) {
      throw new AppError('not_found', `授权不存在：${String(grantId)}`)
    }
    grant.revokedAt = new Date().toISOString()
    await saveRecord(record)
    const state = await remoteState()
    send(REMOTE_MCP_CHANNELS.changed, state)
    return { revoked: true, grantId: grant.grantId }
  })

  handle(REMOTE_MCP_CHANNELS.revokeToken, async (_ctx, tokenId) => {
    const record = await loadRecord()
    const token = record.tokens.find((item) => item.tokenId === String(tokenId ?? ''))
    if (!token) {
      throw new AppError('not_found', `令牌不存在：${String(tokenId)}`)
    }
    token.revokedAt = new Date().toISOString()
    await saveRecord(record)
    const state = await remoteState()
    send(REMOTE_MCP_CHANNELS.changed, state)
    return { revoked: true, tokenId: token.tokenId }
  })

  handle(REMOTE_MCP_CHANNELS.changed, async () => remoteState())
}

/* ------------------------------------------------------------------ *
 * 存取
 * ------------------------------------------------------------------ */

async function loadRecord(): Promise<RemoteMcpRecord> {
  const record = await readJsonFile<RemoteMcpRecord>(remoteMcpStorePath(), {
    enabled: true,
    grants: [],
    tokens: [],
    sources: [
      { id: 'manus', label: 'Manus', connected: false },
      { id: 'chatgpt', label: 'ChatGPT', connected: false },
      { id: 'claude', label: 'Claude', connected: false },
      { id: 'gemini', label: 'Gemini', connected: false },
      { id: 'grok-bot', label: 'Grok Bot', connected: false }
    ]
  })
  return record
}

async function saveRecord(record: RemoteMcpRecord): Promise<void> {
  await atomicWriteJson(remoteMcpStorePath(), record)
}

async function remoteState(): Promise<RemoteMcpState> {
  const record = await loadRecord()
  return {
    enabled: record.enabled,
    grants: record.grants,
    tokens: record.tokens,
    sources: record.sources,
    lastError: null,
    updatedAt: new Date().toISOString()
  }
}
