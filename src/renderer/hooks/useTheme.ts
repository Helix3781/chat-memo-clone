/**
 * 外观钩子。
 *
 * 读取 `appearance:get`（system / light / dark），解析出实际生效的
 * `light | dark`，写入 `<html data-theme>`。订阅 `appearance:set` 后主进程
 * 的变更，实时跟随。
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AppearancePreference } from '@shared/types'
import { call } from '../lib/bridge'

export interface ThemeState {
  preference: AppearancePreference
  resolved: 'light' | 'dark'
  apply: (preference: AppearancePreference) => Promise<void>
}

/** 本软件统一使用浅色主题：跟随系统外观偏好时也解析为 light。 */
const ALWAYS_LIGHT = true

function systemPreference(): 'light' | 'dark' {
  if (ALWAYS_LIGHT) return 'light'
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

function resolve(preference: AppearancePreference): 'light' | 'dark' {
  return preference === 'system' ? systemPreference() : preference
}

/** 把解析后的主题写到 DOM，供 CSS 变量切换。 */
export function applyThemeToDocument(theme: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-theme', theme)
}

export function useTheme(): ThemeState {
  const [preference, setPreference] = useState<AppearancePreference>('system')

  useEffect(() => {
    let cancelled = false
    const sync = async (): Promise<void> => {
      const raw = await call((api) => api.getAppearancePreference())
      if (cancelled) return
      const value = raw as { preference?: string } | string | undefined
      const next = typeof value === 'string' ? value : value?.preference
      if (next === 'light' || next === 'dark' || next === 'system') {
        setPreference(next)
      }
    }
    void sync()
    return () => {
      cancelled = true
    }
  }, [])

  const resolved = useMemo(() => resolve(preference), [preference])

  useEffect(() => {
    applyThemeToDocument(resolved)
  }, [resolved])

  const apply = useCallback(async (next: AppearancePreference): Promise<void> => {
    setPreference(next)
    await call((api) => api.setAppearancePreference(next))
  }, [])

  return { preference, resolved, apply }
}
