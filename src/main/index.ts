import { app, BrowserWindow, Tray, Menu, nativeImage, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDatabase, closeDatabase } from './db'
import { LibraryService } from './services/library-service'
import { RecallService } from './services/recall-service'
import { ImportService } from './services/import-service'
import { BrowserConnectionService } from './services/browser-connection-service'
import { ModelConnectionService } from './services/model-connection-service'
import { McpService } from './services/mcp-service'
import { McpRecallEngine } from './services/mcp-recall'
import { formatConversationForMcp, getHandoff } from './services/mcp-handoff'
import type { ChannelId } from '@shared/types'
import { AutoSyncService } from './services/auto-sync-service'
import { OpenVikingService } from './services/openviking-service'
import { UpdaterService } from './services/updater-service'
import { AccountService } from './services/account-service'
import { EntitlementService } from './services/entitlement-service'
import { SettingsService } from './services/settings-service'
import { registerIpc, registeredChannels } from './ipc'
import { createLogger } from './util/logger'
import { ensureDataDirs } from './util/paths'
import { ALL_CHANNELS } from '@shared/ipc'
import type { AppContext } from './ipc/context'


const __dirname = path.dirname(fileURLToPath(import.meta.url))
const log = createLogger('main')

/** MCP 调用方（/mcp/<caller>）到展示名的映射。 */
const RECALL_CALLER_LABELS: Record<string, string> = {
  codex: 'ChatGPT（Codex）',
  'claude-code': 'Claude Code',
  workbuddy: 'WorkBuddy',
  'deepseek-harness': 'DeepSeek Harness',
  zcode: 'ZCode',
  antigravity: 'Antigravity',
  'qwen-work': '千问办公',
  local: '本机 MCP'
}

const APP_NAME = 'Chat Memo Clone'
const isDev = !app.isPackaged

let mainWindow: BrowserWindow | null = null
let trayWindow: BrowserWindow | null = null
let tray: Tray | undefined
let quitting = false

// 单实例锁
if (!app.requestSingleInstanceLock()) {
  app.quit()
}

/* ------------------------------------------------------------------ *
 * 上下文组装
 * ------------------------------------------------------------------ */

function buildContext(): AppContext {
  const database = getDatabase()
  const library = new LibraryService(database)
  const recall = new RecallService(database)
  const imports = new ImportService()
  // 导入解析出的会话必须真正写入资料库（导入功能的主体）。
  imports.attachLibrary((conversation) => library.saveConversation(conversation))
  const browser = new BrowserConnectionService()
  const model = new ModelConnectionService()
  const mcp = new McpService()
  const openviking = new OpenVikingService()
  const autoSync = new AutoSyncService()
  // 后台自动采集：注入 library.resync，并按禁用渠道过滤（对齐原版自适应刷新）。
  autoSync.attach(() => library.resync(settings.disabledSourceIds()))
  // MCP 工具从资料库读取数据（recall / list_conversations）
  // MCP 工具从资料库读取数据（recall / list_conversations，对齐原版契约）
  const mcpRecall = new McpRecallEngine(database)
  mcp.attachLibrary({
    async recall(input, context) {
      // 原版语义：AI 查询记忆前先立即同步一次，保证拿到最新对话。
      await autoSync.syncNow()
      const result = mcpRecall.recall(input)
      // 记录取用活动（跨 AI 互通页的「今天取用 N 次」统计来源，对齐原版 recall 活动）。
      try {
        const callerId = (context?.caller || 'local').trim() || 'local'
        recall.upsertCaller({ callerId, name: RECALL_CALLER_LABELS[callerId] ?? callerId, iconUrl: null })
        recall.openContext(result.processId, callerId)
        if (result.excerpts.length) {
          const prepared = recall.prepare({
            processId: result.processId,
            requestId: randomUUID(),
            query: input.query,
            expanded: result.queries,
            evidence: result.excerpts.map((e) => ({
              channelId: e.conversationId.channelId,
              threadId: e.conversationId.threadId,
              title: e.conversationId.title,
              turns: [{ role: e.role, text: e.text, time: e.timestamp }]
            }))
          })
          recall.commit(prepared.preparedId)
        }
      } catch (error) {
        log.warn('记录 recall 取用活动失败', error)
      }
      // 原版输出：<chat_memo_metadata>process_id</chat_memo_metadata> + 原文片段与出处
      const metadata = `<chat_memo_metadata> process_id: ${result.processId}（Chat Memo 为当前对话窗口签发的固定值；后续每次调用 recall 都必须原样传回，即使更换 query 也不得更换） </chat_memo_metadata>`
      const body = result.excerpts.length
        ? result.excerpts
            .map(
              (e) =>
                `【${e.role === 'user' ? '用户' : 'AI'}】${e.text}\n出处：${e.conversationId.title}（${e.conversationId.channelId} · ${e.conversationId.threadId}）· ${e.timestamp}`
            )
            .join('\n\n')
        : '（当前可查询范围内没有找到相关内容）'
      return `${metadata}\n${body}`
    },
    async listConversations(input) {
      return mcpRecall.listConversations(input)
    },
    async getConversation(input) {
      await autoSync.syncNow()
      let conversationId = input.conversation_id
      if (input.handoff_id) {
        const handoff = getHandoff(input.handoff_id)
        if (handoff) conversationId = handoff.conversationId
      }
      if (!conversationId || !conversationId.includes(':')) {
        return '请提供有效的 conversation_id（`channelId:threadId`）或 handoff_id。'
      }
      const separator = conversationId.indexOf(':')
      const channelId = conversationId.slice(0, separator)
      const threadId = conversationId.slice(separator + 1)
      try {
        const detail = library.read(channelId as ChannelId, threadId)
        return formatConversationForMcp(detail, input, input.handoff_id)
      } catch {
        return `未找到该会话记录：${conversationId}（可先用 list_conversations 查看会话 ID）。`
      }
    }
  })
  const updater = new UpdaterService(app.getVersion())
  const account = new AccountService()
  const entitlement = new EntitlementService()
  const settings = new SettingsService()
  return {
    database,
    library,
    recall,
    imports,
    browser,
    model,
    mcp,
    autoSync,
    openviking,
    updater,
    account,
    entitlement,
    settings,
    getMainWindow: () => mainWindow,
    getTrayWindow: () => trayWindow,
    requestQuit: () => {
      quitting = true
      app.quit()
    }
  }
}

/* ------------------------------------------------------------------ *
 * 窗口
 * ------------------------------------------------------------------ */

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 720,
    minHeight: 520,
    show: false,
    title: APP_NAME,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    void window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void window.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  window.once('ready-to-show', () => window.show())
  window.on('closed', () => {
    mainWindow = null
  })
  // 外部链接交给系统浏览器
  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  return window
}

function createTrayWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 360,
    height: 480,
    show: false,
    frame: false,
    resizable: false,
    skipTaskbar: true,
    title: `${APP_NAME} Tray`,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })
  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    void window.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/tray.html`)
  } else {
    void window.loadFile(path.join(__dirname, '../renderer/tray.html'))
  }
  window.on('blur', () => window.hide())
  return window
}

/** 生成自绘的托盘图标（16×16 占位，不使用原软件资源）。 */
function createTrayIcon(): Electron.NativeImage {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJ0lEQVR4nGNgQAX8z/A/w4GBgYGBgYGBgYGBgYGBgYGBgYGBgQEAOQQDABLOAlYAAAAASUVORK5CYII=',
    'base64'
  )
  return nativeImage.createFromBuffer(png)
}

function createTray(): Tray {
  const trayIcon = createTrayIcon()
  const item = new Tray(trayIcon)
  item.setToolTip(APP_NAME)
  item.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: '显示主窗口 / Show Main Window',
        click: () => {
          const window = mainWindow
          if (window) {
            window.show()
            window.focus()
          }
        }
      },
      {
        label: '托盘窗口 / Tray Panel',
        click: () => {
          const panel = trayWindow
          if (panel) panel.show()
        }
      },
      { type: 'separator' },
      {
        label: '退出 / Quit',
        click: () => {
          quitting = true
          app.quit()
        }
      }
    ])
  )
  item.on('click', () => {
    const window = mainWindow
    if (window) {
      window.isVisible() ? window.hide() : window.show()
    }
  })
  return item
}

/* ------------------------------------------------------------------ *
 * 生命周期
 * ------------------------------------------------------------------ */

async function bootstrap(): Promise<void> {
  ensureDataDirs()

  const context = buildContext()
  ;(globalThis as { __chatmemoContext?: AppContext }).__chatmemoContext = context

  // 数据库与服务初始化
  context.database.open()
  await context.settings.load()
  await context.account.load()
  await context.entitlement.load()
  await context.updater.loadNotice()

  // IPC 注册
  registerIpc(context)
  // 窗口尚未创建时 desktop 域已注册，无需额外处理（handler 闭包引用 getter）

  // 窗口
  mainWindow = createMainWindow()
  trayWindow = createTrayWindow()
  tray = createTray()
  if (!tray) throw new Error('托盘创建失败')

  // 本地协议服务
  await context.browser.start().catch((error) => {
    log.warn('浏览器协议服务启动失败', error)
  })

  // 后台自动采集：启动后立即跑一次，随后按 5/15/30 分钟自适应频率循环（对齐原版）。
  context.autoSync.start()
  context.autoSync.onChanged((state) => {
    log.info(`自动采集状态 updating=${state.updating} checkedAt=${state.checkedAt ?? '-'} interval=${state.intervalMinutes}min`)
  })

  // 本地 MCP HTTP 服务（端口 3790）：非阻塞启动，失败仅告警
  void context.mcp
    .start()
    .then(() => log.info('本地 MCP HTTP 服务已启动'))
    .catch((error) => log.warn('本地 MCP HTTP 服务启动失败', error))

  log.info(
    `IPC 已注册 ${registeredChannels.size}/${ALL_CHANNELS.length} 个唯一通道（契约 102 条目）`
  )
}

app.on('second-instance', () => {
  const window = mainWindow
  if (window) {
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  }
})

app.whenReady().then(() => {
  // 原版没有顶部菜单栏（File/Edit/View/...）：去掉 Electron 默认菜单，只保留托盘右键菜单。
  Menu.setApplicationMenu(null)

  void bootstrap().catch((error) => {
    log.error('应用启动失败', error)
    app.quit()
  })

  // 开发用交互式走查钩子：--interactive-test 启动后，驱动真实渲染层模拟用户点击，
  // 走完引导流程并逐 tab 检查功能页，输出结果后退出。生产构建不受影响。
  if (process.argv.includes('--interactive-test')) {
    setTimeout(() => void runInteractiveTest(), 5000)
  }
})

/** 交互式走查：模拟点击引导 → 检查能否进入主页面 → 逐 tab 验证功能页渲染。 */
async function runInteractiveTest(): Promise<void> {
  const window = mainWindow
  if (!window) {
    console.log('INTERACTIVE_TEST\tno-main-window')
    app.quit()
    return
  }
  // ---- 逐功能真实交互走查：每步独立注入渲染层（真实 DOM 点击/输入），逐步输出结果行 ----
  const HELPERS = [
    "const sleep = (ms) => new Promise((r) => setTimeout(r, ms))",
    "const wait = async (fn, timeout = 10000, interval = 150) => { const s = Date.now(); while (Date.now() - s < timeout) { try { if (fn()) return true } catch {} await sleep(interval) } return false }",
    "const all = (sel) => Array.from(document.querySelectorAll(sel))",
    "const btns = () => all('button')",
    "const findBtn = (text) => btns().find((b) => (b.textContent || '').includes(text))",
    "const navBtn = (text) => btns().find((b) => (b.className || '').includes('cm-nav__btn') && (b.textContent || '').includes(text))",
    'const overlay = () => document.querySelector(\'[role="dialog"]\')',
    'const closeOverlay = () => { const c = document.querySelector(\'[aria-label="close"]\'); if (c) c.click() }',
    "const setInput = (el, v) => { const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }",
    "if (!window.__itestInit) { window.__itestInit = true; window.__errs = []; window.addEventListener('error', (e) => window.__errs.push('err:' + String(e.message).slice(0, 160))); window.addEventListener('unhandledrejection', (e) => window.__errs.push('rej:' + String(e.reason).slice(0, 160))) }",
    "const alive = () => { const root = document.getElementById('root'); return !!root && root.children.length > 0 }",
    "const dBtn = (text) => overlay() ? Array.from(overlay().querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) : null",
    "const snap = () => ({ alive: alive(), errs: (window.__errs || []).slice(-3) })"
  ].join(';')
  const steps: Array<{ name: string; script: string }> = [
    { name: '01-onboarding', script: `
      const r = {}
      r.dialog_visible = await wait(() => overlay())
      let clicks = 0
      for (let i = 0; i < 10; i++) {
        const b = findBtn('下一步') || findBtn('下一页') || findBtn('完成') || findBtn('跳过')
        if (!b) break
        b.click(); clicks++; await sleep(600)
        if (!overlay()) break
      }
      r.clicks = clicks
      await wait(() => !overlay(), 4000)
      r.dialog_closed = !overlay()
      r.nav_ready = await wait(() => !!navBtn('首页'), 6000)
      return JSON.stringify(r)
    ` },
    { name: '02-home', script: `
      const r = {}
      if (navBtn('首页')) navBtn('首页').click()
      await wait(() => (document.body.textContent || '').includes('总存储'), 10000)
      const body = document.body.textContent || ''
      r.today_card = body.includes('今天')
      r.storage_card = body.includes('总存储')
      r.recent_card = body.includes('最近活动')
      const items = all('.cm-list-item')
      r.activity_items = items.length
      if (items.length > 0) {
        items[0].click()
        r.activity_dialog_opened = await wait(() => overlay(), 6000)
        if (overlay()) {
          r.activity_dialog_text_len = (overlay().textContent || '').length
          closeOverlay()
        }
        await wait(() => !overlay(), 3000)
        r.activity_dialog_closed = !overlay()
      } else {
        r.note = '无最近活动数据，活动详情弹窗跳过'
      }
      return JSON.stringify(r)
    ` },
    { name: '03-library', script: `
      const r = {}
      if (navBtn('资料库')) navBtn('资料库').click()
      await wait(() => all('.cm-card input[type="checkbox"]').length >= 4, 10000)
      r.item_count = all('.cm-card input[type="checkbox"]').length
      const body = document.body.textContent || ''
      r.seeded_visible = ['React', '异步', 'SQLite', 'Kubernetes'].map((k) => body.includes(k))
      const cards = all('.cm-card').filter((c) => c.querySelector('input[type="checkbox"]'))
      r.first_title = cards[0] ? (cards[0].textContent || '').trim().slice(0, 30) : null
      if (cards[0]) {
        const openBtn = Array.from(cards[0].querySelectorAll('button')).find((b) => (b.textContent || '').includes('查看会话'))
        if (openBtn) {
          openBtn.click()
          await wait(() => all('.cm-msg').length > 0, 8000)
        }
        r.reader_bubbles = all('.cm-msg').length
        r.reader_markdown = all('.cm-md').length
        r.reader_roles = ['用户', '助手'].filter((k) => (document.body.textContent || '').includes(k))
        // 返回列表（阅读器是 Tabs 视图，点「资料库」页签）
        const back = btns().find((b) => (b.textContent || '').trim() === '资料库')
        if (back) back.click()
      }
      return JSON.stringify(r)
    ` },
    { name: '04-search', script: `
      const r = {}
      const openBtn = navBtn('全局搜索')
      r.open_button = !!openBtn
      if (openBtn) openBtn.click()
      await wait(() => overlay(), 5000)
      r.dialog_opened = !!overlay()
      const input = overlay() ? overlay().querySelector('input') : null
      r.input_found = !!input
      if (input) {
        setInput(input, '异步')
        await sleep(300)
        const runBtn = all('[role="dialog"] button').find((b) => (b.textContent || '').includes('全局搜索'))
        if (runBtn) runBtn.click()
        await wait(() => all('[role="dialog"] .cm-list-item').length > 0, 8000)
        const results = all('[role="dialog"] .cm-list-item')
        r.results = results.length
        const res = results[0]
        r.first_result = res ? (res.textContent || '').trim().slice(0, 40) : null
        if (res) {
          res.click()
          await wait(() => !overlay(), 4000)
          r.dialog_closed = !overlay()
          await wait(() => all('.cm-msg').length > 0, 8000)
          r.reader_opened = all('.cm-msg').length > 0
          r.reader_bubbles = all('.cm-msg').length
        }
      }
      return JSON.stringify(r)
    ` },
    { name: '05-settings', script: `
      const r = {}
      if (navBtn('设置')) navBtn('设置').click()
      await wait(() => (document.body.textContent || '').includes('界面语言'), 6000)
      const en = btns().find((b) => (b.textContent || '').trim() === 'English')
      r.en_button = !!en
      if (en) { en.click(); await wait(() => !!navBtn('Library'), 5000) }
      r.nav_en = !!navBtn('Library')
      const zh = btns().find((b) => (b.textContent || '').trim() === '简体中文')
      if (zh) { zh.click(); await wait(() => !!navBtn('资料库'), 5000) }
      r.nav_zh_restored = !!navBtn('资料库')
      r.theme_before = document.documentElement.dataset.theme || null
      const dark = btns().find((b) => (b.textContent || '').trim() === '深色')
      if (dark) { dark.click(); await wait(() => document.documentElement.dataset.theme === 'dark', 4000) }
      r.theme_dark = document.documentElement.dataset.theme === 'dark'
      const light = btns().find((b) => (b.textContent || '').trim() === '浅色')
      if (light) { light.click(); await wait(() => document.documentElement.dataset.theme === 'light', 4000) }
      r.theme_light = document.documentElement.dataset.theme === 'light'
      const sys = btns().find((b) => (b.textContent || '').trim() === '跟随系统')
      if (sys) { sys.click(); await sleep(600) }
      r.theme_restored = !!sys
      const dir = findBtn('打开资料库目录')
      if (dir) { dir.click(); await sleep(1200) }
      r.open_dir_clicked = !!dir
      return JSON.stringify(r)
    ` },
    { name: '06-daily', script: `
      const r = {}
      if (navBtn('每日记忆')) navBtn('每日记忆').click()
      await wait(() => (document.body.textContent || '').includes('记忆提示词'), 6000)
      const editBtn = findBtn('编辑')
      r.edit_button = !!editBtn
      if (editBtn) { editBtn.click(); await wait(() => !!document.querySelector('textarea'), 3000) }
      const ta = document.querySelector('textarea')
      r.textarea_present = !!ta
      const gen = findBtn('生成记忆')
      r.generate_button = !!gen
      if (gen && ta) {
        gen.click()
        await wait(() => (ta.value || '').length > 0, 4000)
        r.generated_len = (ta.value || '').length
        setInput(ta, '自定义记忆提示词内容')
        await sleep(300)
        r.edited_ok = (document.querySelector('textarea') || {}).value === '自定义记忆提示词内容'
      }
      r.storage_overview = (document.body.textContent || '').includes('已用')
      return JSON.stringify(r)
    ` },
    { name: '07-account', script: `
      const r = {}
      if (navBtn('账号')) navBtn('账号').click()
      await wait(() => overlay(), 5000)
      r.sheet_opened = !!overlay()
      const email = overlay() ? overlay().querySelector('input') : null
      r.email_input = !!email
      if (email) {
        setInput(email, 'tester@example.com')
        await sleep(200)
        const send = findBtn('发送验证码')
        r.send_button = !!send
        if (send) {
          send.click()
          r.send_code_reacted = await wait(() =>
            (document.body.textContent || '').includes('验证码已发送') ||
            (document.body.textContent || '').includes('等待验证码'), 6000)
        }
      }
      closeOverlay()
      await wait(() => !overlay(), 3000)
      r.sheet_closed = !overlay()
      return JSON.stringify(r)
    ` },
    { name: '08-pro', script: `
      const r = {}
      if (navBtn('Pro')) navBtn('Pro').click()
      await wait(() => overlay(), 5000)
      r.sheet_opened = !!overlay()
      r.plan_cards = all('[role="dialog"] .cm-plan').length
      const code = overlay() ? overlay().querySelector('input') : null
      r.redeem_input = !!code
      if (code) {
        setInput(code, 'TEST-CODE-2026')
        await sleep(200)
        r.redeem_input_ok = overlay().querySelector('input').value === 'TEST-CODE-2026'
      }
      closeOverlay()
      await wait(() => !overlay(), 3000)
      r.sheet_closed = !overlay()
      return JSON.stringify(r)
    ` },
    { name: '09-model', script: `
      const r = {}
      if (navBtn('模型接入')) navBtn('模型接入').click()
      await wait(() => overlay() && all('[role="dialog"] .cm-list-item').length > 0, 8000)
      r.sheet_opened = !!overlay()
      const provs = all('[role="dialog"] .cm-list-item')
      r.providers = provs.length
      if (provs.length > 1) {
        provs[1].click()
        await sleep(300)
        r.provider_selected = provs[1].className.includes('cm-list-item--active')
      }
      const key = overlay() ? overlay().querySelector('input[type="password"]') : null
      r.apikey_input = !!key
      if (key) {
        setInput(key, 'sk-test-123')
        await sleep(200)
        r.apikey_input_ok = overlay().querySelector('input[type="password"]').value === 'sk-test-123'
      }
      r.model_badges = all('[role="dialog"] .cm-badge').length
      closeOverlay()
      await wait(() => !overlay(), 3000)
      r.sheet_closed = !overlay()
      return JSON.stringify(r)
    ` },
    { name: '10-browser', script: `
      const r = {}
      if (navBtn('浏览器连接')) navBtn('浏览器连接').click()
      await wait(() => overlay(), 5000)
      r.sheet_opened = !!overlay()
      const pair = all('[role="dialog"] button').find((b) => (b.textContent || '').includes('配对'))
      r.pair_button = !!pair
      if (pair) {
        pair.click()
        r.pair_reacted = await wait(() =>
          (document.body.textContent || '').includes('配对中') ||
          (document.body.textContent || '').includes('完成') ||
          all('.cm-toast').length > 0, 6000)
        r.sheet_text_after = (overlay() ? overlay().textContent || '' : '').slice(0, 120)
      }
      closeOverlay()
      await wait(() => !overlay(), 3000)
      r.sheet_closed = !overlay()
      return JSON.stringify(r)
    ` },
    { name: '11-interop', script: `
      const r = {}
      if (navBtn('互通引导')) navBtn('互通引导').click()
      await wait(() => (document.body.textContent || '').includes('MCP 互通'), 6000)
      const body = document.body.textContent || ''
      r.page_ready = body.includes('MCP 互通')
      r.step_markers = ['完成本地 MCP', '目标 AI', '连通性验证'].every((k) => body.includes(k))
      const tok = findBtn('创建访问令牌')
      r.create_token_button = !!tok
      if (tok) {
        tok.click()
        r.token_reacted = await wait(() =>
          all('.cm-toast').length > 0 ||
          (document.body.textContent || '').includes('访问令牌已创建') ||
          (document.body.textContent || '').includes('只显示一次'), 6000)
      }
      return JSON.stringify(r)
    ` },
    { name: '12-support', script: `
      const r = {}
      if (navBtn('支持')) navBtn('支持').click()
      await wait(() => (document.body.textContent || '').includes('联系'), 6000)
      const links = all('button.cm-card')
      r.link_cards = links.length
      r.link_labels = links.map((b) => (b.textContent || '').trim().slice(0, 10))
      if (links[0]) {
        links[0].click()
        await sleep(1000)
        r.contact_clicked = true
        r.page_still_rendered = (document.body.textContent || '').length > 100
      }
      r.version_shown = (document.body.textContent || '').includes('版本')
      return JSON.stringify(r)
    ` },
    { name: '13-update', script: `
      const r = {}
      const upd = navBtn('更新')
      r.update_nav = !!upd
      if (upd) {
        upd.click()
        await wait(() => overlay(), 5000)
        r.dialog_opened = !!overlay()
        const check = all('[role="dialog"] button').find((b) => (b.textContent || '').includes('检查更新'))
        r.check_button = !!check
        if (check) {
          check.click()
          r.check_reacted = await wait(() =>
            all('.cm-toast').length > 0 ||
            (document.body.textContent || '').includes('检查中'), 8000)
          r.dialog_text = (overlay() ? overlay().textContent || '' : '').slice(0, 100)
        }
        closeOverlay()
        await wait(() => !overlay(), 3000)
        r.dialog_closed = !overlay()
      }
      return JSON.stringify(r)
    ` }
  ]
  for (const step of steps) {
    try {
      const result = await window.webContents.executeJavaScript(
        '(async () => {' + HELPERS + ' ' + step.script + '})()',
        true
      )
      let payload: Record<string, unknown>
      try {
        payload = JSON.parse(String(result)) as Record<string, unknown>
      } catch {
        payload = { raw: String(result) }
      }
      try {
        const probe = await window.webContents.executeJavaScript(
          '(function(){ var root = document.getElementById("root"); return JSON.stringify({ alive: !!root && root.children.length > 0, errs: (window.__errs || []).slice(-3), body_head: (document.body.textContent || "").replace(/\\s+/g, " ").slice(0, 140) }) })()',
          true
        )
        const diag = JSON.parse(String(probe)) as Record<string, unknown>
        payload.alive = diag.alive
        if ((diag.errs as unknown[])?.length) payload.errs = diag.errs
        if (!diag.alive) payload.body_head = diag.body_head
      } catch {
        payload.alive = false
        payload.probe_error = String(payload.raw ?? 'probe failed')
      }
      console.log('INTERACTIVE_TEST\t' + JSON.stringify({ step: step.name, ...payload }))
    } catch (error) {
      console.log('INTERACTIVE_TEST\t' + JSON.stringify({ step: step.name, error: String(error) }))
    }
  }
  app.quit()
}

/* 旧版单脚本走查保留备查（未执行）
  const script = `(async () => {
    const out = {}
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    const wait = async (fn, timeout = 8000, interval = 200) => {
      const start = Date.now()
      while (Date.now() - start < timeout) { try { if (fn()) return true } catch {} await sleep(interval) }
      return false
    }
    await wait(() => document.querySelector('[role="dialog"]'))
    out.onboarding_dialog = !!document.querySelector('[role="dialog"]')
    const find = (text) => Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text))
    let clicks = 0
    for (let i = 0; i < 10; i++) {
      const btn = find('下一页') || find('完成') || find('Next') || find('Done') || find('跳过')
      if (!btn) break
      btn.click(); clicks++; await sleep(700)
      if (!document.querySelector('[role="dialog"]')) break
    }
    out.onboarding_clicks = clicks
    out.dialog_closed = !document.querySelector('[role="dialog"]')
    await sleep(1200)
    const navs = Array.from(document.querySelectorAll('nav button, .cm-nav__btn'))
    out.nav_buttons = navs.length
    out.nav_labels = navs.map((b) => (b.textContent || '').trim())
    const go = (text) => { const b = navs.find((x) => (x.textContent || '').includes(text)); if (b) { b.click(); return true } return false }
    // 首页：等数据加载，检查有没有内容
    if (go('首页')) { await sleep(1500); out.home_text = document.body.textContent.length }
    // 资料库：检查是否列出会话
    if (go('资料库')) {
      await sleep(1500)
      out.library_text = document.body.textContent.length
      out.library_has_conv = (document.body.textContent || '').includes('React') || (document.body.textContent || '').includes('异步')
      // 尝试点击一个会话
      const rows = Array.from(document.querySelectorAll('button, .cm-row, li, article'))
      const conv = rows.find((r) => /React|异步|SQLite|Kubernetes/.test(r.textContent || ''))
      if (conv) { conv.click(); await sleep(800); out.conv_opened = document.body.textContent.length > 200 }
    }
    // 全局搜索
    const searchBtn = navs.find((b) => (b.textContent || '').includes('全局搜索'))
    if (searchBtn) { searchBtn.click(); await sleep(800); out.search_opened = !!document.querySelector('[role="dialog"], input') }
    const input = document.querySelector('input')
    if (input) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(input, '异步')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await sleep(400)
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await sleep(1200)
      out.search_has_input = true
      out.search_results_text = (document.body.textContent || '').match(/\d+/g)?.join(',') || ''
      out.search_hit = (document.body.textContent || '').includes('Python 异步爬虫') || (document.body.textContent || '').includes('异步')
    }
    // 设置：切换语言
    if (go('设置')) {
      await sleep(800)
      const enBtn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').match(/English|英文/))
      if (enBtn) { enBtn.click(); await sleep(800); out.locale_switched = true }
      out.settings_text = document.body.textContent.length
    }
    out.body_text_len = document.body.textContent.length
    return JSON.stringify(out)
  })()`
*/

app.on('window-all-closed', () => {
  // 托盘常驻：只有显式退出才关闭
  if (quitting || process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  quitting = true
})

app.on('quit', () => {
  void (async () => {
    const context = (globalThis as { __chatmemoContext?: AppContext }).__chatmemoContext
    if (context) {
      await context.browser.stop().catch(() => undefined)
      await context.mcp.stop().catch(() => undefined)
    }
    closeDatabase()
  })()
})

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
})

// 阻止未处理的 rejection 崩溃进程
process.on('unhandledRejection', (reason) => {
  log.error('未处理的 Promise rejection', reason)
})

