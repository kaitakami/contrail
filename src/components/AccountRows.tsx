import { useState } from 'react'
import { deleteAccount, signOut, useAccount } from '../lib/account.ts'
import { t, translate } from '../lib/i18n.ts'

/** The account's part of the settings. */
export function AccountRows({ onSignIn, onSay }: { onSignIn: () => void; onSay: (s: string) => void }) {
  const { state, email, saved } = useAccount()
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false)
  if (state === 'off') return null
  if (state === 'out') return <div className="set-row"><span>{t('acc.row')}</span><button className="btn quiet" onClick={onSignIn}>{t('acc.in')}</button></div>
  const run = async (job: () => Promise<void>, done: string) => {
    setBusy(true)
    try { await job(); onSay(done) } catch (e) { onSay(translate((e as Error).message)) }
    setBusy(false); setSure(false)
  }
  return (
    <>
      <div className="set-row who"><span><b>{email}</b><small role="status">{t(saved === 'yes' ? 'acc.saved' : saved === 'saving' ? 'acc.saving' : 'acc.late')}</small></span><button className="btn quiet" disabled={busy} onClick={() => void run(signOut, t('acc.bye'))}>{t('acc.out')}</button></div>
      <div className={sure ? 'set-row who sure' : 'set-row who'}>{sure && <small>{t('acc.sure')}</small>}{sure
        ? <span className="yn"><button className="btn quiet" onClick={() => setSure(false)}>{t('back')}</button><button className="btn quiet bad" disabled={busy} onClick={() => void run(deleteAccount, t('acc.deleted'))}>{t('acc.delete')}</button></span>
        : <button className="link" onClick={() => setSure(true)}>{t('acc.delete')}</button>}</div>
    </>
  )
}
