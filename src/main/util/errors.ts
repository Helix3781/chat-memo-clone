import { ERROR_CODE_SET, type IpcErrorPayload } from '@shared/errors'

/**
 * 主进程错误 → IPC 错误载荷的映射。
 *
 * 约定：handler 抛 `AppError`（带具名错误码）时，registry 会把它序列化为
 * `{ code, message, details }` 返回给 renderer；其它异常统一映射到 `internal_error`。
 */

export class AppError extends Error {
  readonly code: string
  readonly details: Record<string, unknown> | undefined
  /** 是否可重试。 */
  readonly retryable: boolean

  constructor(
    code: string,
    message: string,
    options: { details?: Record<string, unknown>; retryable?: boolean; cause?: unknown } = {}
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'AppError'
    this.code = code
    this.details = options.details
    this.retryable = options.retryable ?? false
  }
}

/** 构造一个具名错误码的 AppError。 */
export function appError(
  code: string,
  message: string,
  options?: { details?: Record<string, unknown>; retryable?: boolean; cause?: unknown }
): AppError {
  return new AppError(code, message, options)
}

/** 序列化异常为 IPC 错误载荷。 */
export function toErrorPayload(error: unknown): IpcErrorPayload {
  if (error instanceof AppError) {
    return {
      code: error.code,
      message: error.message,
      details: error.details
    }
  }
  const message = error instanceof Error ? error.message : String(error)
  return {
    code: 'internal_error',
    message,
    details: { name: error instanceof Error ? error.name : 'Unknown' }
  }
}

/** 判断错误码是否已知（用于告警：未知错误码说明契约漂移）。 */
export function isKnownErrorCode(code: string): boolean {
  return ERROR_CODE_SET.has(code)
}

/** 把未知错误归一化为 AppError。 */
export function normalizeError(error: unknown, fallbackCode = 'internal_error'): AppError {
  if (error instanceof AppError) return error
  const message = error instanceof Error ? error.message : String(error)
  return new AppError(fallbackCode, message, { cause: error })
}
