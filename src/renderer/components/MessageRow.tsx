/** 消息行：角色 + 气泡 + 操作菜单。 */
import { stripSystemInjection } from '@shared/text'
import type { Turn } from '@shared/types'
import { useI18n } from '../hooks/useI18n'
import { call } from '../lib/bridge'
import { Icon, type IconName } from './Icon'
import { MenuItem } from './MenuItem'
import { Popover } from './Popover'
import { MarkdownRenderer } from './MarkdownRenderer'
import { CopyButton } from './CopyButton'
import { AttachmentCard } from './AttachmentCard'

export interface MessageRowProps {
  turn: Turn
  channelId: string
  threadId: string
  highlighted?: boolean
}

const ROLE_ICON: Record<string, IconName> = {
  user: 'account',
  assistant: 'brain',
  system: 'info',
  tool: 'mcp'
}

/** 对齐原版：用户气泡靠右、助手（agent）气泡靠左，系统/工具居中。 */
function roleClass(role: string, highlighted?: boolean): string {
  const base = role === 'user' ? 'cm-msg--user' : role === 'assistant' ? 'cm-msg--agent' : `cm-msg--${role}`
  return 'cm-msg cm-fade-in ' + base + (highlighted ? ' cm-msg--highlighted' : '')
}

export function MessageRow({ turn, channelId, threadId, highlighted }: MessageRowProps) {
  const { t, locale } = useI18n()

  // 显示层剥离系统注入（数据保留原文）；剥离后为空则回退原文
  const displayText = stripSystemInjection(turn.text).trim() || turn.text

  const copy = (): void => {
    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(displayText)
  }

  return (
    <div className={roleClass(turn.role, highlighted)} data-role={turn.role}>
      <div className="cm-msg__head">
        <Icon name={ROLE_ICON[turn.role] ?? 'info'} size={13} style={{ flex: 'none' }} />
        <span style={{ whiteSpace: 'nowrap', flex: 'none' }}>{turn.role === 'user' ? t('conversation.user') : turn.role === 'assistant' ? t('conversation.assistant') : turn.role === 'tool' ? t('conversation.tool') : t('conversation.system')}</span>
        <span className="cm-spacer" />
        <span className="cm-muted" style={{ whiteSpace: 'nowrap' }}>
          {new Date(turn.time).toLocaleString(locale === 'zh-CN' ? 'zh-CN' : 'en-US', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}
        </span>
        <CopyButton text={displayText} />
        <Popover trigger={<button className="cm-btn cm-btn--ghost cm-btn--sm"><Icon name="menu" size={13} /></button>}>
          {(close) => (
            <div className="cm-menu" onMouseLeave={close}>
              <MenuItem icon="copy" label={t('conversation.actions.copy')} onSelect={() => { copy(); close() }} />
              <MenuItem icon="share" label={t('conversation.actions.share')} onSelect={() => { void call((api) => api.trackTelemetry({ name: 'message_share' })); close() }} />
              <MenuItem icon="brain" label={t('conversation.actions.recall')} onSelect={() => { void call((api) => api.trackTelemetry({ name: 'recall_message', properties: { turn: turn.index } })); close() }} />
              <MenuItem icon="reveal" label={t('conversation.actions.revealFile')} onSelect={() => { void call((api) => api.revealReferencedFile('')); close() }} />
            </div>
          )}
        </Popover>
      </div>
      <MarkdownRenderer source={displayText} />
      {turn.imageNames && turn.imageNames.length
        ? turn.imageNames.map((name) => (
            <AttachmentCard key={name} channelId={channelId} threadId={threadId} name={name} kind="image" />
          ))
        : null}
    </div>
  )
}

export default MessageRow
