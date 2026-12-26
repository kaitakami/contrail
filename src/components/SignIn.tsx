import { useEffect, useRef, useState } from 'react'
import { sendCode, signIn } from '../lib/account.ts'
import { rich, t, translate } from '../lib/i18n.ts'
import { Sheet } from './Sheet.tsx'

/** An email, then the six digits sent to it. The last digit signs you in, there is no button to find. */
export function SignIn({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState(''), [step, setStep] = useState<'email' | 'code'>('email')
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [wait, setWait] = useState(0)
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => { if (!wait) return; const id = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(id) }, [wait])
  const attempt = async (job: () => Promise<void>) => {
    setProblem(''); setBusy(true)
    try { await job() } catch (e) { setProblem(translate((e as Error).message)); setCode('') }
    setBusy(false)
  }
  useEffect(() => { if (step === 'code' && !busy) box.current?.focus() }, [step, busy])
  const send = () => attempt(async () => { await sendCode(email.trim()); setCode(''); setStep('code'); setWait(30) })
  const type = (v: string) => {
    const digits = v.replace(/\D/g, '').slice(0, 6)
    setCode(digits)
    if (digits.length === 6 && digits !== code) void attempt(async () => { await signIn(email.trim(), digits); onDone() })
  }
  return (
    <Sheet title={t('acc.in')} busy={step === 'code'} onClose={onClose} onBack={step === 'code' && !busy ? () => { setProblem(''); setStep('email') } : undefined}>
      <div className="view" key={step}>
        {problem && <p className="problem" role="alert">{problem}</p>}
        {step === 'email' ? (
          <form className="form" onSubmit={(e) => { e.preventDefault(); void send() }}>
            <p className="lead">{t('acc.why')}</p>
            <label>{t('email')}<input type="email" name="email" autoComplete="email" inputMode="email" autoCapitalize="none" enterKeyHint="send" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
            <button className="btn primary big" disabled={busy}>{t('acc.send')}</button>
            <p className="fine">{t('acc.fine')}</p>
          </form>
        ) : (
          <div className="form">
            <p className="lead">{rich('acc.sent', { email: email.trim() })}</p>
            <label className="digits"><span className="sr">{t('acc.code')}</span><input ref={box} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={12} readOnly={busy} aria-busy={busy} value={code} onChange={(e) => type(e.target.value)} placeholder="000000" /></label>
            <button className="btn quiet big" disabled={busy || wait > 0} onClick={() => void send()}>{t('acc.again')}{wait > 0 && ` (${wait})`}</button>
          </div>
        )}
      </div>
    </Sheet>
  )
}
