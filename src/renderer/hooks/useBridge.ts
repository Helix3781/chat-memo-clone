/**
 * IPC 桥钩子。
 *
 * 把 `window.api` 的 invoke 与 `window.events` 的订阅收敛成可复用的形式：
 *   - `useInvoke(method, deps)`：发起 invoke，返回结果 / 加载态 / 错误；
 *   - `useSubscribe<T>()`：订阅事件，组件卸载时自动解绑。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChatMemoApi, ChatMemoEvents } from '@preload/index'
import { call, hasBridge, onEvent } from '../lib/bridge'

/** 结构化的调用结果。 */
export interface InvokeResult<T> {
  data: T | undefined
  loading: boolean
  error: unknown
  reload: () => void
}

/** 发起一次 IPC invoke，返回数据、加载态与错误。 */
export function useInvoke<T>(
  method: (api: ChatMemoApi) => Promise<T>,
  deps: unknown[] = [],
  immediate = true
): InvokeResult<T> {
  const [data, setData] = useState<T | undefined>(undefined)
  const [loading, setLoading] = useState(immediate && hasBridge())
  const [error, setError] = useState<unknown>(undefined)
  const [tick, setTick] = useState(0)
  const methodRef = useRef(method)
  methodRef.current = method

  const reload = useCallback(() => setTick((value) => value + 1), [])

  useEffect(() => {
    let cancelled = false
    if (!hasBridge()) {
      setLoading(false)
      return undefined
    }
    setLoading(true)
    setError(undefined)
    let active = true
    const run = async (): Promise<void> => {
      const result = await call((api) => methodRef.current(api))
      if (!cancelled && active) {
        setData(result)
        setLoading(false)
        if (result === undefined) setError(new Error('ipc-call-failed'))
      }
    }
    void run()
    return () => {
      cancelled = true
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps])

  return { data, loading, error, reload }
}

/** 订阅一个事件通道。组件卸载时自动解绑。 */
export function useSubscribe<T>(
  subscribe: (events: ChatMemoEvents, listener: (payload: T) => void) => () => void,
  listener: (payload: T) => void,
  enabled = true
): void {
  const handlerRef = useRef(listener)
  handlerRef.current = listener

  useEffect(() => {
    if (!enabled || !hasBridge()) return undefined
    return onEvent<T>(
      (events, handler) => subscribe(events, handler),
      (payload: T) => handlerRef.current(payload)
    )
  }, [subscribe, enabled])
}

/** 直接取 window.api / window.events（类型安全）。 */
export function useBridge(): { api: ChatMemoApi; events: ChatMemoEvents } {
  return { api: window.api, events: window.events }
}
