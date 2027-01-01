/**
 * 主窗口根组件：侧边导航 + 内容区 + 弹层宿主。
 */
import { useEffect, useState } from 'react'
import type { ConversationListItem } from '@shared/types'
import { useI18n } from './hooks/useI18n'
import { useTheme } from './hooks/useTheme'
import { ToastProvider } from './hooks/useToast'
import { useInvoke, useSubscribe } from './hooks/useBridge'
import { Icon, type IconName } from './components/Icon'
import { HomeTab, type ActivityItem } from './components/HomeTab'
import { LibraryTab } from './components/LibraryTab'
import { DailyActivityPage } from './components/DailyActivityPage'
import { SettingsPanel } from './components/SettingsPanel'
import { AccountSheet } from './components/AccountSheet'
import { ProSheet } from './components/ProSheet'
import { OnboardingFlow } from './components/OnboardingFlow'
import { UpdateDialog } from './components/UpdateDialog'
import { UpdateFloatingButton } from './components/UpdateFloatingButton'
import { SupportPanel } from './components/SupportPanel'
import { SourcesPanel } from './components/SourcesPanel'
import { InteropGuide } from './components/InteropGuide'
import { ModelConnectionSheet } from './components/ModelConnectionSheet'
import { BrowserConnectionSheet } from './components/BrowserConnectionSheet'
import { SearchDialog } from './components/SearchDialog'
import { ActivityReadingDialog } from './components/ActivityReadingDialog'
import { ToastHost } from './components/Toast'

export type MainTab =
  | 'home'
  | 'library'
  | 'daily'
  | 'settings'
  | 'sources'
  | 'support'
  | 'interop'
  | 'model'
  | 'browser'
  | 'account'
  | 'pro'

const NAV: Array<{ tab: MainTab; icon: IconName; key: 'nav.home' | 'nav.library' | 'nav.daily' | 'nav.import' | 'nav.model' | 'nav.browser' | 'nav.localMcp' | 'nav.remoteMcp' | 'nav.interop' | 'nav.account' | 'nav.pro' | 'nav.settings' | 'nav.sources' | 'nav.support' | 'nav.update' }> = [
  { tab: 'home', icon: 'home', key: 'nav.home' },
  { tab: 'library', icon: 'library', key: 'nav.library' },
  { tab: 'sources', icon: 'mcp', key: 'nav.sources' },
  { tab: 'daily', icon: 'daily', key: 'nav.daily' },
  { tab: 'interop', icon: 'interop', key: 'nav.interop' },
  { tab: 'model', icon: 'model', key: 'nav.model' },
  { tab: 'browser', icon: 'browser', key: 'nav.browser' },
  { tab: 'account', icon: 'account', key: 'nav.account' },
  { tab: 'pro', icon: 'pro', key: 'nav.pro' },
  { tab: 'support', icon: 'support', key: 'nav.support' },
  { tab: 'settings', icon: 'settings', key: 'nav.settings' }
]

function MainWindow(): React.ReactElement {
  const { t, locale, setLocale } = useI18n()
  useTheme()

  const [tab, setTab] = useState<MainTab>('home')
  const [accountOpen, setAccountOpen] = useState(false)
  const [proOpen, setProOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [updateOpen, setUpdateOpen] = useState(false)
  const [activityId, setActivityId] = useState<string | null>(null)

  const onboarding = useInvoke((api) => api.getOnboardingState(), [])
  const onboardingState = onboarding.data as { dismissed?: boolean; completed?: boolean } | undefined

  // 引导状态变化时刷新：完成（finish）或跳过（skip）后，弹窗需随之关闭，
  // 否则会一直挡住主页面，用户进不了正式界面。
  useSubscribe((events, handler) => events.onOnboardingChanged(handler), () => onboarding.reload(), true)

  const [pendingOpen, setPendingOpen] = useState<ConversationListItem | null>(null)

  const openConversation = (item: ConversationListItem): void => {
    // 修复：点搜索结果 / 首页最近会话时需真正打开对应会话阅读器，而非仅切换到资料库
    setPendingOpen(item)
    setTab('library')
  }

  const openActivity = (item: ActivityItem): void => {
    // 首页最近活动来自资料库 recent，直接打开对应会话阅读器（不再走 recall 活动）
    openConversation({
      channelId: item.channelId,
      threadId: item.threadId,
      title: item.title,
      lastActiveAt: '',
      messageCount: typeof item.turns === 'number' ? item.turns : 0,
      byteSize: 0,
      preview: item.excerpt,
      imageNames: []
    } as ConversationListItem)
  }

  useEffect(() => {
    if (onboardingState && !onboardingState.dismissed && !onboardingState.completed) {
      // 引导弹窗由 OnboardingFlow 承载
    }
  }, [onboardingState])

  return (
    <div className="cm-app">
      <aside className="cm-sidebar">
        <div className="cm-nav__brand">
          <Icon name="brain" size={18} />
          <span>{t('app.name')}</span>
        </div>
        <nav className="cm-nav">
          {NAV.map((entry) => (
            <button
              key={entry.tab}
              className={'cm-nav__btn' + (tab === entry.tab ? ' cm-nav__btn--active' : '')}
              onClick={() => { setTab(entry.tab); if (entry.tab === 'account') setAccountOpen(true); if (entry.tab === 'pro') setProOpen(true) }}
            >
              <Icon name={entry.icon} size={16} />
              <span>{t(entry.key)}</span>
            </button>
          ))}
        </nav>
        <div className="cm-spacer" />
        <div className="cm-nav">
          <button className="cm-nav__btn" onClick={() => setSearchOpen(true)}>
            <Icon name="search" size={16} />
            <span>{t('search.title')}</span>
          </button>
          <button className="cm-nav__btn" onClick={() => setUpdateOpen(true)}>
            <Icon name="refresh" size={16} />
            <span>{t('nav.update')}</span>
          </button>
        </div>
      </aside>

      <main className="cm-content">
        <div className="cm-content-scroll">
          {tab === 'home' && (
            <HomeTab onSearch={() => setSearchOpen(true)} onOpenConversation={openConversation} onOpenActivity={openActivity} />
          )}
          {tab === 'library' && (
            <LibraryTab onOpenSearch={() => setSearchOpen(true)} openRequest={pendingOpen} onOpenRequestHandled={() => setPendingOpen(null)} />
          )}
          {tab === 'daily' && (
            <DailyActivityPage onOpenSearch={() => setSearchOpen(true)} />
          )}
          {tab === 'settings' && (
            <SettingsPanel locale={locale} onLocaleChange={(next) => void setLocale(next)} />
          )}
          {tab === 'sources' && (
            <SourcesPanel onOpenAssist={() => setTab('model')} />
          )}
          {tab === 'support' && (
            <SupportPanel onOpenPro={() => setProOpen(true)} />
          )}
          {tab === 'interop' && (
            <InteropGuide onOpenLocalMcp={() => setTab('interop')} />
          )}
          {tab === 'model' && (
            <ModelConnectionSheet open onClose={() => setTab('home')} />
          )}
          {tab === 'browser' && (
            <BrowserConnectionSheet open onClose={() => setTab('home')} />
          )}
          {tab === 'account' && (
            <AccountSheet open={accountOpen} onClose={() => setAccountOpen(false)} />
          )}
          {tab === 'pro' && (
            <ProSheet open={proOpen} onClose={() => setProOpen(false)} />
          )}
        </div>
      </main>

      <UpdateFloatingButton onOpen={() => setUpdateOpen(true)} />

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpen={openConversation}
      />
      <ActivityReadingDialog open={Boolean(activityId)} activityId={activityId} onClose={() => setActivityId(null)} />
      <UpdateDialog open={updateOpen} onClose={() => setUpdateOpen(false)} />
      <OnboardingFlow
        open={Boolean(onboardingState) && !onboardingState?.dismissed && !onboardingState?.completed}
        onClose={() => onboarding.reload()}
      />

      <ToastHost />
    </div>
  )
}

function App(): React.ReactElement {
  return (
    <ToastProvider>
      <MainWindow />
    </ToastProvider>
  )
}

export default App
