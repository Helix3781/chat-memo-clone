/**
 * Toast 状态与提供者。
 *
 * 轻量自研实现（不引入状态库）：`ToastProvider` 持有队列，
 * `useToast()` 返回 `push` / `dismiss`，由 `components/Toast.tsx` 渲染浮层。
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

export type ToastKind = 'info' | 'success' | 'warning' | 'error'

export interface ToastItem {
  id: number
  kind: ToastKind
  message: string
}

export interface ToastApi {
  items: ToastItem[]
  push: (message: string, kind?: ToastKind, durationMs?: number) => void
  dismiss: (id: number) => void
}

const ToastContext = createContext<ToastApi | null>(null)

const DEFAULT_DURATION = 3200

export function ToastProvider({ children }: { children: ReactNode }): ReactNode {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)

  const dismiss = useCallback((id: number): void => {
    setItems((current) => current.filter((item) => item.id !== id))
  }, [])

  const push = useCallback(
    (message: string, kind: ToastKind = 'info', durationMs: number = DEFAULT_DURATION): void => {
      seq.current += 1
      const id = seq.current
      setItems((current) => [...current.slice(-3), { id, kind, message }])
      if (durationMs > 0 && typeof window !== 'undefined') {
        window.setTimeout(() => dismiss(id), durationMs)
      }
    },
    [dismiss]
  )

  const value = useMemo<ToastApi>(() => ({ items, push, dismiss }), [items, push, dismiss])
  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>
}

/** 取 Toast API。未在 ToastProvider 内使用时返回 null 安全的空实现。 */
export function useToast(): ToastApi {
  const context = useContext(ToastContext)
  if (!context) {
    return {
      items: [],
      push: () => undefined,
      dismiss: () => undefined
    }
  }
  return context
}
