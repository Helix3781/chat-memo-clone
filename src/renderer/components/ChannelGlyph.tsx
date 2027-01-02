/** 渠道字母徽标（自绘，不复用原软件品牌资源）。 */
const GLYPH: Record<string, { ch: string; bg: string; fg?: string }> = {
  codex: { ch: 'C', bg: '#10a37f' },
  'claude-code': { ch: 'C', bg: '#d97757' },
  claude: { ch: 'C', bg: '#d97757' },
  workbuddy: { ch: 'W', bg: '#12b76a' },
  'deepseek-harness': { ch: 'D', bg: '#4d6bfe' },
  deepseek: { ch: 'D', bg: '#4d6bfe' },
  'deepseek-web-import': { ch: 'D', bg: '#4d6bfe' },
  zcode: { ch: 'Z', bg: '#1f2937' },
  antigravity: { ch: 'A', bg: '#7c3aed' },
  'qwen-work': { ch: '千', bg: '#615ced' },
  qwen: { ch: '通', bg: '#615ced' },
  'other-local': { ch: '+', bg: '#eef0f4', fg: '#475569' },
  memo: { ch: 'M', bg: '#0a84ff' },
  chatgpt: { ch: 'O', bg: '#10a37f' },
  'chatgpt-web-import': { ch: 'O', bg: '#10a37f' },
  gemini: { ch: 'G', bg: '#4285f4' },
  'google-ai-mode': { ch: 'G', bg: '#4285f4' },
  doubao: { ch: '豆', bg: '#3b82f6' },
  kimi: { ch: 'K', bg: '#111827' },
  yuanbao: { ch: '元', bg: '#f59e0b' },
  'grok-bot': { ch: 'G', bg: '#111827' },
  grok: { ch: 'G', bg: '#111827' },
  cursor_user: { ch: 'C', bg: '#1f2937' },
  opencode: { ch: 'O', bg: '#1f2937' },
  manus: { ch: 'M', bg: '#1f2937' },
  remote: { ch: '+', bg: '#eef0f4', fg: '#475569' }
}

export function ChannelGlyph({ id, size = 28 }: { id: string; size?: number }): JSX.Element {
  const g = GLYPH[id] ?? { ch: (id[0] ?? '?').toUpperCase(), bg: '#64748b' }
  return (
    <span
      className="cm-glyph"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.3),
        background: g.bg,
        color: g.fg ?? '#fff',
        fontSize: Math.round(size * 0.46)
      }}
    >
      {g.ch}
    </span>
  )
}

export default ChannelGlyph
