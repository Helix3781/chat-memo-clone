/**
 * 展示层格式化工具：时间、字节数、百分比、简短文本。
 */
import type { UiLocale } from '@shared/types'

/** 字节 → 人类可读尺寸。 */
export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  )
  const value = bytes / 1024 ** exponent
  return `${value.toFixed(exponent === 0 ? 0 : decimals)} ${units[exponent]}`
}

/** 相对时间。locale 只影响句式，不依赖 Intl 的时区差异。 */
export function relativeTime(iso: string | number | null | undefined, locale: UiLocale): string {
  if (!iso) return ''
  const target = new Date(typeof iso === 'number' ? iso : iso).getTime()
  if (!Number.isFinite(target)) return ''
  const diffMs = Date.now() - target
  if (diffMs < 0) return ''
  const minutes = Math.floor(diffMs / 60_000)
  const key = locale === 'zh-CN' ? 'zh' : 'en'
  if (minutes < 1) return locale === 'zh-CN' ? '刚刚' : 'just now'
  if (minutes < 60) {
    return key === 'zh' ? `${minutes} 分钟前` : `${minutes} min ago`
  }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return key === 'zh' ? `${hours} 小时前` : `${hours} h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return key === 'zh' ? `${days} 天前` : `${days} d ago`
  return formatDateTime(iso, locale)
}

/** 绝对日期时间，形如 2026-12-30 14:05。 */
export function formatDateTime(iso: string | number | null | undefined, locale: UiLocale): string {
  if (!iso) return ''
  const date = new Date(typeof iso === 'number' ? iso : iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number): string => String(value).padStart(2, '0')
  const weekday = locale === 'zh-CN'
    ? '周' + '日一二三四五六'[date.getDay()]
    : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()]
  return locale === 'zh-CN'
    ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${weekday} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${weekday} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 只显示日期。 */
export function formatDate(iso: string | number | null | undefined, _locale: UiLocale): string {
  if (!iso) return ''
  const date = new Date(typeof iso === 'number' ? iso : iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 0–1 → 百分比。 */
export function formatPercent(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '0%'
  return `${(value * 100).toFixed(decimals)}%`
}

/** 截取长文本用于预览。 */
export function truncate(text: string, max = 120): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  return `${flat.slice(0, max)}…`
}

/** 取整数值，带千位分隔符。 */
export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return new Intl.NumberFormat('en-US').format(Math.trunc(value))
}

/** 供 CSS 与 JS 复用的唯一 id。 */
export function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}
