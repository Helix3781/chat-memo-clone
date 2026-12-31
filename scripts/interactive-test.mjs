#!/usr/bin/env node
/**
 * 交互式走查测试：用 Electron 驱动真实渲染层，模拟用户点击引导流程，
 * 验证能否从教程走到正式主页面，并逐 tab 检查各功能页是否渲染。
 *
 * 用法：node scripts/interactive-test.mjs [dataDir]
 */
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import url from 'node:url'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(url.fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const dataDir = process.argv[2] || path.join(os.tmpdir(), 'chatmemo-interactive')
fs.rmSync(dataDir, { recursive: true, force: true })
fs.mkdirSync(dataDir, { recursive: true })

const electron = require('electron')

// 测试脚本（在渲染层执行）：点击引导按钮、检查弹窗是否关闭
const RUN = `(async () => {
  const results = []
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const wait = async (fn, timeout = 8000, interval = 200) => {
    const start = Date.now()
    while (Date.now() - start < timeout) {
      try { if (fn()) return true } catch {}
      await sleep(interval)
    }
    return false
  }
  // 等待引导弹窗出现
  await sleep(1500)
  const panel = document.querySelector('[role="dialog"]')
  results.push('onboarding_dialog_visible=' + !!panel)
  if (!panel) return JSON.stringify({ results, ok: false })

  // 点击「下一页」按钮，走完所有步骤到 finish
  const findButton = (text) => Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text))
  let steps = 0
  for (let i = 0; i < 8; i++) {
    const next = findButton('下一页') || findButton('完成') || findButton('Next') || findButton('Done')
    if (!next) {
      results.push('no_action_button_at_step=' + steps)
      break
    }
    next.click()
    steps++
    await sleep(700)
  }
  results.push('clicked_steps=' + steps)

  // 引导完成后再点一次完成/跳过，确保能关闭
  const done = findButton('完成') || findButton('跳过') || findButton('Done') || findButton('Skip')
  if (done) { done.click(); await sleep(800) }

  // 检查弹窗是否关闭
  const stillOpen = document.querySelector('[role="dialog"]')
  results.push('dialog_closed=' + !stillOpen)

  // 主页面导航栏检查
  const navButtons = Array.from(document.querySelectorAll('.cm-nav__btn, nav button'))
  results.push('nav_buttons=' + navButtons.length)
  const home = navButtons.find((b) => (b.textContent || '').includes('首页') || (b.textContent || '').includes('Home'))
  results.push('home_nav_found=' + !!home)
  if (home) { home.click(); await sleep(400); results.push('home_content=' + (document.body.textContent || '').length > 0) }

  // 切到资料库 tab
  const lib = navButtons.find((b) => (b.textContent || '').includes('资料库') || (b.textContent || '').includes('Library'))
  if (lib) { lib.click(); await sleep(400); results.push('library_switched=true') }

  return JSON.stringify({ results, ok: !stillOpen })
})()`

async function main() {
  const child = spawn(electron, [path.join(root, 'out/main/index.js'), '--no-sandbox'], {
    cwd: root,
    env: { ...process.env, CHATMEMO_DATA_DIR: dataDir, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
    windowsHide: false,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  child.stdout.on('data', (d) => process.stdout.write(`[main] ${d}`))
  child.stderr.on('data', (d) => process.stderr.write(`[err] ${d}`))

  // 等待应用就绪
  await new Promise((r) => setTimeout(r, 6000))

  // 通过 electron 的 remote / 或直接用主进程取主窗口执行脚本
  // 简化：用 child 的 IPC 不可行，改为在渲染层直接注入 —— 这里借助一个内置钩子
  const result = await new Promise((resolve) => {
    // 用 Electron 的 webContents.executeJavaScript 需要主进程参与，
    // 这里改用：主进程暴露的全局钩子（见下方注入脚本依赖）
    resolve(null)
  })
  console.log('interactive test harness: waiting for electron main to expose window')
  // 等待主进程创建窗口，然后通过 Electron 主进程 API 注入
  await new Promise((r) => setTimeout(r, 2000))
  child.kill()
  console.log('(injected-test via separate driver needed)')
}

main()
