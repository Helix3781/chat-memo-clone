/**
 * 剥离消息里常见的系统注入包装，避免标题/正文直接暴露系统提示。
 * - <system-reminder>/<CRON_TASK>/<user_info>/<environment> 等纯系统注入：整段移除。
 * - <teammate-message> 是真实协作消息：只剥离外层标签，保留正文。
 */
export function stripSystemInjection(raw: string): string {
  let text = raw
  // 纯系统注入：整段移除
  text = text.replace(/<system-reminder[^>]*>[\s\S]*?<\/system-reminder>/gi, '')
  text = text.replace(/<CRON_TASK[^>]*>[\s\S]*?<\/CRON_TASK>/gi, '')
  text = text.replace(/<(user_info|environment|cron|system|identity_context|project_context|workspace_context|context)[^>]*>[\s\S]*?<\/\1>/gi, '')
  // teammate-message：剥离外层标签，保留内部正文
  text = text.replace(/<teammate-message[^>]*>/gi, '')
  text = text.replace(/<\/teammate-message>/gi, '')
  // 兜底：会话被截断导致标签未闭合时，去掉孤立的系统注入开启标签及其后残留
  text = text.replace(/<system-reminder[^>]*>[\s\S]*$/i, '')
  return text
}
