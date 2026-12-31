/**
 * 文案钩子。
 *
 * 语言从主进程读取（`ui-locale:get`），并订阅 `ui-locale:changed` 实时跟随。
 * 组件一律通过 `t('key')` 取文案，不在组件里硬编码中文。
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { UiLocale } from '@shared/types'
import { MESSAGE_CATALOGS, type Messages, type MessageCatalog } from '../i18n'
import { call, onEvent } from '../lib/bridge'

export interface I18n {
  locale: UiLocale
  t: (key: Messages, params?: Record<string, string | number>) => string
  catalog: MessageCatalog
  setLocale: (locale: UiLocale) => Promise<void>
}

function resolveLocale(raw: unknown): UiLocale {
  return raw === 'en' ? 'en' : 'zh-CN'
}

export function useI18n(): I18n {
  const [locale, setLocaleState] = useState<UiLocale>('zh-CN')

  useEffect(() => {
    let cancelled = false
    const sync = async (): Promise<void> => {
      const next = await call((api) => api.getUiLocale(), undefined)
      if (!cancelled && typeof next === 'string') setLocaleState(resolveLocale(next))
    }
    void sync()
    const off = onEvent<unknown>((events, listener) => events.onUiLocaleChanged(listener), (payload) => {
      const next = payload as { locale?: string } | string | null
      const value = typeof next === 'string' ? next : next?.locale
      if (!cancelled && typeof value === 'string') setLocaleState(resolveLocale(value))
    })
    return () => {
      cancelled = true
      off()
    }
  }, [])

  const t = useCallback(
    (key: Messages, params?: Record<string, string | number>): string => {
      const catalog = MESSAGE_CATALOGS[locale] ?? MESSAGE_CATALOGS['zh-CN']
      let text: string = catalog[key] ?? MESSAGE_CATALOGS['zh-CN'][key] ?? key
      if (params) {
        for (const [name, value] of Object.entries(params)) {
          text = text.replace(new RegExp(`\\{${name}\\}`, 'g'), String(value))
        }
      }
      return text
    },
    [locale]
  )

  const setLocale = useCallback(async (next: UiLocale): Promise<void> => {
    setLocaleState(next)
    await call((api) => api.setUiLocale(next))
  }, [])

  return useMemo(
    () => ({ locale, t, catalog: MESSAGE_CATALOGS[locale], setLocale }),
    [locale, t, setLocale]
  )
}
