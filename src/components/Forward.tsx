import { useEffect, useRef, useState } from 'react'
import { rich, t, translate } from '../lib/i18n.ts'
import { closeBox, collect, myBox, openBox, type Box, type Letter } from '../lib/inbox.ts'
import { Copy } from './Fields.tsx'

export interface Post { box?: Box; letters: Letter[]; problem: string; get: () => void; drop: () => void }

/** Looks for new mail for as long as the import sheet is open and somebody is looking at it. */
export function usePost(on: boolean, onMail: (l: Letter[]) => void): Post {
  const [box, setBox] = useState<Box>(), [letters, setLetters] = useState<Letter[]>([]), [problem, setProblem] = useState('')
  const tell = useRef(onMail)
  tell.current = onMail
  useEffect(() => { if (on) void myBox().then(setBox) }, [on])
  useEffect(() => {
    if (!box) return
    let id = 0, off = false, known = 0
    const look = async () => {
      if (!document.hidden) try {
        const now = await collect(box)
        if (off) return
        setProblem('')
        if (!now) { setBox(undefined); setLetters([]); return }
        setLetters(now)
        if (now.length !== known) { known = now.length; tell.current(now) }
      } catch (e) { if (!off) setProblem(translate((e as Error).message)) }
      if (!off) id = window.setTimeout(look, 5000)
    }
    void look()
    return () => { off = true; clearTimeout(id) }
  }, [box])
  const attempt = (job: () => Promise<void>) => { setProblem(''); job().catch((e) => setProblem(translate((e as Error).message))) }
  return { box, letters, problem, get: () => attempt(async () => setBox(await openBox())), drop: () => attempt(async () => { await closeBox(box!); setBox(undefined); setLetters([]); tell.current([]) }) }
}

export function Forward({ box, letters, problem, get, drop }: Post) {
  const code = letters.findLast((l) => l.code)?.code
  const trouble = problem && <p className="problem" role="alert">{problem}</p>
  if (!box) return <>{trouble}<p className="lead">{t('imp.fwdText')}</p><button className="btn primary big" onClick={get}>{t('imp.fwdGet')}</button><p className="fine">{t('imp.fwdSafe')}</p></>
  return (
    <>
      {trouble}
      <Copy text={box.address} />
      <p className="post" role="status" data-in={letters.length > 0 || undefined}><i />{letters.length ? t('imp.fwdGot', { n: letters.length }) : t('imp.fwdWait')}</p>
      {code && <section className="code"><h3>{t('imp.fwdCode')}</h3><Copy text={code} /></section>}
      <ol className="steps">{[rich('imp.f1'), rich('imp.f2', {}, (s) => <a href="https://mail.google.com/mail/u/0/#settings/fwdandpop" target="_blank" rel="noreferrer">{s}</a>)].map((c, i) => <li key={i}><span>{i + 1}</span><div>{c}</div></li>)}</ol>
      <p className="fine">{t('imp.fwdSafe')} <button className="link" onClick={drop}>{t('imp.fwdStop')}</button></p>
    </>
  )
}
