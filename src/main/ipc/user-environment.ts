import { USER_ENVIRONMENT, USER_ENVIRONMENT_CHANNELS } from '@shared/ipc'
import { handle } from './registry'
import { app } from 'electron'
import { release } from 'node:os'
import { dataRoot } from '../util/paths'
import { listSources } from '../sources'
import { detectLocalAgents } from '../services/local-agents'
import type { AppContext } from './context'
import type { UserEnvironmentSnapshot } from '@shared/types'

/** 用户环境通道（2 个：snapshot + changed）。 */
export function registerUserEnvironmentHandlers(_context: AppContext): void {
  handle(USER_ENVIRONMENT.snapshot, (): UserEnvironmentSnapshot => ({
    platform: process.platform,
    arch: process.arch,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron ?? '',
    nodeVersion: process.versions.node ?? '',
    osVersion: release(),
    installedSources: listSources().map((source) => source.id),
    dataDirectory: dataRoot(),
    browserExtensionAvailable: true,
    capturedAt: new Date().toISOString()
  }))

  handle(USER_ENVIRONMENT_CHANNELS.changed, () => ({
    platform: process.platform,
    arch: process.arch,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron ?? '',
    nodeVersion: process.versions.node ?? '',
    osVersion: release(),
    installedSources: listSources().map((source) => source.id),
    dataDirectory: dataRoot(),
    browserExtensionAvailable: true,
    capturedAt: new Date().toISOString()
  }))

  handle(USER_ENVIRONMENT_CHANNELS.snapshot, () => ({
    platform: process.platform,
    arch: process.arch,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron ?? '',
    nodeVersion: process.versions.node ?? '',
    osVersion: release(),
    installedSources: listSources().map((source) => source.id),
    dataDirectory: dataRoot(),
    browserExtensionAvailable: true,
    capturedAt: new Date().toISOString()
  }))

  // 本机已检测到的 AI 智能体（"跨 AI 沟通 / 接着聊"的可选目标）
  handle(USER_ENVIRONMENT_CHANNELS.localAgents, () => detectLocalAgents())
}

/** 环境变化时推送 user-environment:changed。 */
export function bindUserEnvironmentEvents(context: AppContext): void {
  void context
}
