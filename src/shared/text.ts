/**
 * 剥离消息里常见的系统注入包装，避免标题/正文直接暴露系统提示。
 *
 * 三类处理：
 * 1. 纯系统注入（整段移除）：`<system-reminder>`、`<CRON_TASK>`、`<user_info>`、
 *    `<identity_context>`、`<current_time>`、`<task-notification>`、
 *    `<previous_tool_call>` / `<result>` / `<omitted>`（历史压缩块）等。
 * 2. 包装标签（剥标签、留正文）：`<user_query>`、`<teammate-message>`。
 * 3. 未闭合兜底：会话被截断时去掉孤立的系统注入开启标签及其后残留。
 */
export function stripSystemInjection(raw: string): string {
  let text = raw

  // ① 纯系统注入：整段移除
  text = text.replace(/<system-reminder[^>]*>[\s\S]*?<\/system-reminder>/gi, '')
  text = text.replace(/<CRON_TASK[^>]*>[\s\S]*?<\/CRON_TASK>/gi, '')
  text = text.replace(
    /<(user_info|environment|cron|system|identity_context|project_context|workspace_context|project_layout|product_identity|openviking-context|context)[^>]*>[\s\S]*?<\/\1>/gi,
    ''
  )
  text = text.replace(/<current_time[^>]*>[\s\S]*?<\/current_time>/gi, '')
  text = text.replace(/<memory_and_skills_reminder[^>]*>[\s\S]*?<\/memory_and_skills_reminder>/gi, '')
  text = text.replace(/<tone_and_style[^>]*>[\s\S]*?<\/tone_and_style>/gi, '')
  text = text.replace(/<conversation_history_summary[^>]*>[\s\S]*?<\/conversation_history_summary>/gi, '')
  text = text.replace(/<craft_mode[^>]*>[\s\S]*?<\/craft_mode>/gi, '')
  text = text.replace(/<connector-status[^>]*>[\s\S]*?<\/connector-status>/gi, '')
  text = text.replace(/<task-notification[^>]*>[\s\S]*?<\/task-notification>/gi, '')
  text = text.replace(/<openviking-context[^>]*>[\s\S]*?<\/openviking-context>/gi, '')
  // 历史压缩块：previous_tool_call / previous_assistant_message / previous_user_message
  text = text.replace(/<previous_tool_call[^>]*>[\s\S]*?<\/previous_tool_call>/gi, '')
  text = text.replace(/<previous_assistant_message[^>]*>[\s\S]*?<\/previous_assistant_message>/gi, '')
  text = text.replace(/<previous_user_message[^>]*>[\s\S]*?<\/previous_user_message>/gi, '')
  text = text.replace(/<result[^>]*>[\s\S]*?<\/result>/gi, '')
  text = text.replace(/<omitted[^>]*>[\s\S]*?<\/omitted>/gi, '')
  text = text.replace(/<think[^>]*>[\s\S]*?<\/think>/gi, '')

  // ② 包装标签：剥外层标签，保留内部正文
  for (const tag of ['user_query', 'teammate-message']) {
    text = text.replace(new RegExp(`<${tag}[^>]*>`, 'gi'), '')
    text = text.replace(new RegExp(`</${tag}>`, 'gi'), '')
  }

  // ③ 未闭合兜底：系统注入被截断时，去掉孤立的开启标签及其后残留
  text = text.replace(/<system-reminder[^>]*>[\s\S]*$/i, '')
  text = text.replace(/<CRON_TASK[^>]*>[\s\S]*$/i, '')
  text = text.replace(/<openviking-context[^>]*>[\s\S]*$/i, '')

  return text
}
