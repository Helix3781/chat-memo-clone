import { appendFile, mkdir } from 'node:fs/promises'
import { TELEMETRY } from '@shared/ipc'
import { handle } from './registry'
import { telemetryDir } from '../util/paths'
import { createLogger } from '../util/logger'
import type { AppContext } from './context'
import type { TelemetryEvent } from '@shared/types'

const log = createLogger('telemetry')

/** 遥测通道（1 个）。 */
export function registerTelemetryHandlers(_context: AppContext): void {
  handle(TELEMETRY.track, async (_ctx, event) => {
    const record = normalizeEvent(event)
    await appendTelemetry(record)
    return { tracked: true, name: record.name }
  })
}

function normalizeEvent(input: unknown): TelemetryEvent & { timestamp: number } {
  const record = (input ?? {}) as Record<string, unknown>
  const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : 'unknown'
  const properties =
    record.properties && typeof record.properties === 'object'
      ? (record.properties as TelemetryEvent['properties'])
      : undefined
  return {
    name,
    properties,
    timestamp: typeof record.timestamp === 'number' ? record.timestamp : Date.now()
  }
}

/** 追加一条遥测记录到本地日志（NDJSON）。 */
export async function appendTelemetry(event: TelemetryEvent & { timestamp: number }): Promise<void> {
  try {
    const dir = telemetryDir()
    await mkdir(dir, { recursive: true })
    const file = `${dir}/${new Date().toISOString().slice(0, 10)}.ndjson`
    await appendFile(file, `${JSON.stringify(event)}\n`, 'utf8')
  } catch (error) {
    log.warn('写入遥测日志失败', error)
  }
}
