/** 账号面板（M4）：邮箱验证码登录流程 + 退出登录。 */
import { useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { useInvoke, useSubscribe } from '../hooks/useBridge'
import { call } from '../lib/bridge'
import { useToast } from '../hooks/useToast'
import type { AccountState, AccountStatus } from '@shared/types'
import type { Messages } from '../i18n'
import { Sheet } from './Sheet'
import { Button } from './Button'
import { Badge } from './Badge'
import { Icon } from './Icon'
import { CopyButton } from './CopyButton'

export interface AccountSheetProps {
  open: boolean
  onClose: () => void
}

const STATUS_KEYS: Record<AccountStatus, Messages> = {
  'signed-out': 'account.status.signed_out',
  'awaiting-code': 'account.status.awaiting_code',
  verifying: 'account.status.verifying',
  'signed-in': 'account.status.signed_in',
  revalidating: 'account.status.revalidating',
  error: 'account.status.error'
}

export function AccountSheet({ open, onClose }: AccountSheetProps) {
  const { t } = useI18n()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const state = useInvoke((api) => api.getAccountState(), [])
  useSubscribe((events, handler) => events.onAccountChanged(handler), () => state.reload(), true)

  const account = state.data as AccountState | undefined

  const sendCode = async (): Promise<void> => {
    if (!email.includes('@')) {
      toast.push(t('account.error.invalidEmail'), 'error')
      return
    }
    setBusy(true)
    const ok = await call((api) => api.sendAccountCode(email))
    setBusy(false)
    toast.push(ok !== undefined ? t('account.codeSent') : t('common.error'), ok !== undefined ? 'success' : 'error')
    state.reload()
  }

  const verify = async (): Promise<void> => {
    if (code.length < 4) {
      toast.push(t('account.error.codeMismatch'), 'error')
      return
    }
    setBusy(true)
    const ok = await call((api) => api.verifyAccountCode(email, code))
    setBusy(false)
    toast.push(ok !== undefined ? t('account.status.verified', { email }) : t('common.error'), ok !== undefined ? 'success' : 'error')
    state.reload()
  }

  const signOut = async (): Promise<void> => {
    await call((api) => api.signOutAccount())
    state.reload()
    toast.push(t('account.signedOut'), 'info')
  }

  const statusKind = account?.status === 'signed-in' ? 'success' : account?.status === 'error' ? 'danger' : 'warning'

  return (
    <Sheet open={open} title={t('account.title')} onClose={onClose} width={440}>
      <div className="cm-stack" style={{ gap: 14 }}>
        <div className="cm-row-between">
          <span className="cm-section-title">{t('account.title')}</span>
          {account ? <Badge kind={statusKind}>{t(STATUS_KEYS[account.status])}</Badge> : null}
        </div>

        {account?.status === 'signed-in' && account.email ? (
          <div className="cm-card cm-card-pad cm-stack" style={{ gap: 8 }}>
            <div className="cm-row-between">
              <span className="cm-muted">{t('account.status.verified', { email: account.email })}</span>
              <CopyButton text={account.email} />
            </div>
            <div className="cm-muted" style={{ fontSize: 12 }}>{t('account.expired', { time: account.expiresAt ?? t('common.unknown') })}</div>
            <div className="cm-row">
              <Button size="sm" onClick={() => void call((api) => api.revalidateAccount())}><Icon name="refresh" size={13} />{t('account.revalidate')}</Button>
              <Button size="sm" variant="danger" onClick={() => void signOut()}>{t('account.signOut')}</Button>
            </div>
          </div>
        ) : (
          <>
            <div className="cm-stack" style={{ gap: 6 }}>
              <label className="cm-muted" style={{ fontSize: 12 }}>{t('account.email')}</label>
              <input className="cm-input" value={email} placeholder={t('account.emailPlaceholder')} onChange={(event) => setEmail(event.target.value)} />
            </div>
            <div className="cm-stack" style={{ gap: 6 }}>
              <label className="cm-muted" style={{ fontSize: 12 }}>{t('account.code')}</label>
              <input className="cm-input cm-mono" value={code} inputMode="numeric" onChange={(event) => setCode(event.target.value)} />
            </div>
            <div className="cm-row">
              <Button size="sm" variant="primary" disabled={busy} onClick={() => void sendCode()}><Icon name="share" size={13} />{t('account.sendCode')}</Button>
              <Button size="sm" disabled={busy} onClick={() => void verify()}><Icon name="check" size={13} />{t('account.verify')}</Button>
            </div>
            <div className="cm-row">
              <Button size="sm" onClick={() => void call((api) => api.retryAccount())}>{t('account.retry')}</Button>
              <span className="cm-muted" style={{ fontSize: 12 }}>{t('account.signedOut.hint')}</span>
            </div>
          </>
        )}
      </div>
    </Sheet>
  )
}

export default AccountSheet
