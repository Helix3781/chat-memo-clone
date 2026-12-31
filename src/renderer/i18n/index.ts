/**
 * 界面文案入口。
 *
 * `zh-CN.ts` 是 key 的唯一来源（`as const`），`en.ts` 通过
 * `Record<Messages, string>` 锁定 key 集合：任何 key 漂移、缺译都会在 tsc 阶段报错。
 */
import zhCN from './zh-CN'
import en from './en'
import type { UiLocale } from '@shared/types'

export type Messages = keyof typeof zhCN
export type MessageCatalog = Record<Messages, string>

export const MESSAGE_CATALOGS: Record<UiLocale, MessageCatalog> = {
  'zh-CN': zhCN as unknown as MessageCatalog,
  en: en as unknown as MessageCatalog
}

export { zhCN, en }
