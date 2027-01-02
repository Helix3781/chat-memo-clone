/** 渠道显示名（主进程与渲染层共用，避免界面直接暴露 channelId 原始字符串）。 */
export const CHANNEL_LABELS: Record<string, string> = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  gemini: 'Gemini',
  codex: 'ChatGPT（Codex）',
  cursor_user: 'Cursor',
  deepseek: 'DeepSeek',
  kimi: 'Kimi',
  qwen: '通义千问',
  doubao: '豆包',
  'grok-bot': 'Grok',
  yuanbao: '腾讯元宝',
  antigravity: 'Antigravity',
  workbuddy: 'WorkBuddy',
  zcode: 'ZCode',
  opencode: 'OpenCode',
  'claude-code': 'Claude Code',
  'deepseek-harness': 'DeepSeek Harness',
  'qwen-work': '千问办公',
  'google-ai-mode': 'Google AI Mode',
  'chatgpt-web-import': 'ChatGPT 网页',
  'deepseek-web-import': 'DeepSeek 网页'
}

export function channelDisplayName(channelId: string | undefined | null): string {
  if (!channelId) return ''
  return CHANNEL_LABELS[channelId] ?? channelId
}
