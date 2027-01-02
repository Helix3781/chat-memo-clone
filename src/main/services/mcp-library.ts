/**
 * 本地 MCP 工具契约（对齐原版 chatmemo MCP）。
 *
 * 原版契约：
 * - `recall`：跨来源机械检索，返回**原文片段 + 出处（角色/来源/时间）**，
 *   支持 query / alternatives / from / to / sources / process_id。
 * - `list_conversations`：按日期范围列出会话标题、平台、最早消息日期与有对话的日期。
 */

export const LOCAL_MCP_PORT = 3790
export const MCP_SERVER_NAME = 'chatmemo'
export const MCP_SERVER_VERSION = '1.0.18'
export const RECALL_TOOL_NAME = 'recall'
export const LIST_CONVERSATIONS_TOOL_NAME = 'list_conversations'
export const GET_CONVERSATION_TOOL_NAME = 'get_conversation'

/** 可选来源渠道（与本机采集渠道一致，值为 channel_id）。 */
export const RECALL_SOURCE_IDS = [
  'antigravity',
  'chatgpt-web-import',
  'codex',
  'deepseek-web-import',
  'google-ai-mode',
  'grok-bot',
  'qwen-work',
  'workbuddy',
  'zcode',
  'cursor_user',
  'claude',
  'claude-code',
  'gemini',
  'kimi',
  'kimi-api',
  'kimi-coding',
  'qwen',
  'yuanbao',
  'deepseek',
  'deepseek-harness',
  'doubao',
  'chatgpt',
  'opencode',
  'external-ai'
] as const

const QUERY_DESCRIPTION =
  '要召回什么。构造规则只有一条——让查询更具体、可检索，绝不更抽象：把锚点与事件原样组合。'

const ALTERNATIVES_DESCRIPTION =
  '补充查询数组（最多 8 条）。每条都应带来新的命中机会：锚点 + 可能的相关说法、英文别名。最多 8 条。'

const FROM_DESCRIPTION =
  '时间范围起点（含），格式 YYYY-MM-DD。仅当问题隐含具体时间范围时才填；不涉及时间就不填。'

const TO_DESCRIPTION = '时间范围终点（含），格式 YYYY-MM-DD。'

const PROCESS_ID_DESCRIPTION =
  'Chat Memo 在第一次返回结果时签发的 process_id。当前对话窗口内后续每次 recall 都必须原样传回。'

/** MCP 工具定义（对齐原版 description 与 inputSchema 语义）。 */
export const MCP_TOOLS = [
  {
    name: RECALL_TOOL_NAME,
    description: [
      '- Chat Memo MCP 可从已保存的 AI 对话与工作上下文中找回用户过去的想法与思考、表态与决定、偏好、人物关系及项目背景。',
      '- Recall 一次调用跨来源机械检索并按相关性排序返回原文片段和出处，不需要先知道它在哪份材料里，也可以用时间范围或来源收窄。',
      '- 返回相关真实原文片段，并标明用户 / AI、出处和时间。根据这些证据完成当前任务，不要把 AI 的建议当成用户已经接受的决定。',
      '- 没有结果只表示在当前可查询范围内没有找到，不要编造用户记忆。',
      '- 沿用相同 query，可继续提取此前未展示的相关片段；调整 query，则从新角度查找。recall 会自动跳过此前已经交付的片段。'
    ].join('\n'),
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: QUERY_DESCRIPTION },
        alternatives: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 8,
          description: ALTERNATIVES_DESCRIPTION
        },
        from: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: FROM_DESCRIPTION },
        to: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: TO_DESCRIPTION },
        sources: {
          type: 'array',
          items: { type: 'string', enum: [...RECALL_SOURCE_IDS] },
          description: '限定采集渠道（channel_id 列表）'
        },
        process_id: { type: 'string', description: PROCESS_ID_DESCRIPTION }
      },
      required: ['query']
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  },
  {
    name: LIST_CONVERSATIONS_TOOL_NAME,
    description: [
      '按 from/to 指定的日期范围列出当前已保存的 AI 会话标题、平台、最早消息日期及范围内有对话的日期。',
      '适合知道时间范围、尚不知道关键词时先发现对话线索；需要主题相关原文时直接使用 recall。',
      '同一会话在范围内只列一次。最早日期来自整个已保存会话；范围内日期只列实际有消息的日期。',
      '只返回标题清单，不展开正文；了解具体内容请结合问题、日期和会话主题使用 recall。'
    ].join('\n'),
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: FROM_DESCRIPTION },
        to: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: TO_DESCRIPTION },
        sources: {
          type: 'array',
          items: { type: 'string', enum: [...RECALL_SOURCE_IDS] },
          description: '限定采集渠道（channel_id 列表）'
        }
      }
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: GET_CONVERSATION_TOOL_NAME,
    description: [
      '按精确的会话 ID（`channelId:threadId`，来自 list_conversations 或跨 AI 接着聊的 handoff）读取一条已保存会话的完整原文，用于精准接在该记录的最后一轮之后继续聊。',
      '优先传 `handoff_id`（由 Chat Memo「在别的 AI 里接着聊」签发），会自动定位到对应的会话记录；也可直接传 `conversation_id`。',
      '支持 from_turn / max_turns 分批读取历史；不要用关键词模糊检索替代本工具。'
    ].join('\n'),
    inputSchema: {
      type: 'object',
      properties: {
        conversation_id: { type: 'string', description: '精确会话 ID，格式 `channelId:threadId`' },
        handoff_id: { type: 'string', description: 'Chat Memo 接续标识，自动解析到对应会话记录' },
        from_turn: { type: 'integer', minimum: 1, description: '从第几轮开始读取（1 起，默认 1）' },
        max_turns: { type: 'integer', minimum: 1, maximum: 500, description: '最多返回几轮（默认全部，最多 500）' }
      }
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }
] as const

/** recall 输入（对齐原版 RemoteRecallArgsSchema）。 */
export interface RecallInput {
  query: string
  alternatives?: string[]
  from?: string
  to?: string
  sources?: string[]
  process_id?: string
}

/** list_conversations 输入。 */
export interface ListConversationsInput {
  from?: string
  to?: string
  sources?: string[]
}

/** 精准读取一条会话的输入。 */
export interface GetConversationInput {
  conversation_id?: string
  handoff_id?: string
  from_turn?: number
  max_turns?: number
}

/** 资料库读取适配器（McpService 通过它访问 library，避免循环依赖）。 */
export interface McpLibraryAdapter {
  recall(input: RecallInput, context?: { caller: string }): Promise<unknown>
  listConversations(input: ListConversationsInput, context?: { caller: string }): Promise<unknown>
  getConversation(input: GetConversationInput, context?: { caller: string }): Promise<unknown>
}
