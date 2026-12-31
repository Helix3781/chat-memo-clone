/** 原版契约常量：HTTP 端口 3790，工具 recall + list_conversations。 */
export const LOCAL_MCP_PORT = 3790
export const MCP_SERVER_NAME = 'chatmemo'
export const MCP_SERVER_VERSION = '1.0.18'
export const RECALL_TOOL_NAME = 'recall'
export const LIST_CONVERSATIONS_TOOL_NAME = 'list_conversations'

/** MCP 工具定义（对齐原版契约的工具名）。 */
export const MCP_TOOLS = [
  {
    name: RECALL_TOOL_NAME,
    description: '在本地资料库中按关键词召回历史 AI 对话。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '检索关键词（尽量具体、可检索）' },
        limit: { type: 'number', description: '返回条数，默认 10' },
        sources: {
          type: 'array',
          items: { type: 'string' },
          description: '可选：限定采集渠道（channel_id 列表）'
        }
      },
      required: ['query']
    }
  },
  {
    name: LIST_CONVERSATIONS_TOOL_NAME,
    description: '列出本地资料库中的会话（按最近活跃排序）。',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: '返回条数，默认 20' },
        offset: { type: 'number', description: '分页偏移，默认 0' },
        sources: {
          type: 'array',
          items: { type: 'string' },
          description: '可选：限定采集渠道（channel_id 列表）'
        }
      }
    }
  }
] as const

/** 资料库读取适配器（McpService 通过它访问 library，避免循环依赖）。 */
export interface McpLibraryAdapter {
  recall(input: { query: string; limit?: number; sources?: string[] }): Promise<unknown>
  listConversations(input: { limit?: number; offset?: number; sources?: string[] }): Promise<unknown>
}
