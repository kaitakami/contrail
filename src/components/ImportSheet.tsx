import { Forward, usePost } from './Forward.tsx'
import { Mark } from './Mark.tsx'
import { useEffect, useMemo, useRef, useState, type ReactNode, type Dispatch, type SetStateAction } from 'react'
import { airlineName } from '../lib/airlines.ts'
import { airport, type Airport } from '../lib/airports.ts'
import { rich, route, t, translate, type Key } from '../lib/i18n.ts'
import { clearRead } from '../lib/inbox.ts'
import { gmailQuery } from '../lib/mailfilter.ts'
import { mergeFound, reconcile, type Update } from '../lib/merge.ts'
import { agentPrompt } from '../lib/prompt.ts'
import { droppedFiles, googleClientId, helpers, importFiles, importText, scanGmail, scanMailbox, usable, type ScanState } from '../lib/sources.ts'
import { cash } from '../lib/money.ts'
import { hm, shortDate, today } from '../lib/stats.ts'
import { addFlights, useStore } from '../lib/store.ts'
import type { Found } from '../lib/types.ts'
import { AirportField, Copy, readNumber, RUN } from './Fields.tsx'
import { Icon } from './Icons.tsx'
import { SourceMark, type Source } from './SourceMark.tsx'
import { Sheet } from './Sheet.tsx'

type View = 'home' | 'gmail' | 'proton' | 'other' | 'calendar' | 'app' | 'manual' | 'agent' | 'forward' | 'review'
export interface Batch { label: string; found: Found[]; note: string }

const TITLES: Record<View, Key | 'Gmail' | 'Proton Mail'> = { home: 'imp.home', gmail: 'Gmail', proton: 'Proton Mail', other: 'imp.other', calendar: 'imp.calendar', app: 'imp.app', manual: 'imp.manual', agent: 'imp.agent', forward: 'imp.fwd', review: 'imp.review' }
const SOURCES: { view: Source; name: Key | 'Gmail' | 'Proton Mail'; hint: Key | 'Flighty, Flightradar24, OpenFlights' }[] = [
  { view: 'gmail', name: 'Gmail', hint: 'imp.gmailHint' },
  { view: 'proton', name: 'Proton Mail', hint: 'imp.protonHint' },
  { view: 'other', name: 'imp.otherName', hint: 'imp.otherHint' },
  { view: 'agent', name: 'imp.agent', hint: 'imp.agentHint' },
  { view: 'forward', name: 'imp.fwd', hint: 'imp.fwdHint' },
  { view: 'calendar', name: 'imp.calendar', hint: 'imp.calendarHint' },
  { view: 'app', name: 'imp.app', hint: 'Flighty, Flightradar24, OpenFlights' },
  { view: 'manual', name: 'imp.manual', hint: 'imp.manualHint' },
]
/** Product names stay as they are. */
const say = (k: Key | 'Gmail' | 'Proton Mail' | 'Flighty, Flightradar24, OpenFlights') => (k === 'Gmail' || k === 'Proton Mail' || k === 'Flighty, Flightradar24, OpenFlights' ? k : t(k))
const year = +today().slice(0, 4)

const Steps = ({ children }: { children: ReactNode[] }) => <ol className="steps">{children.map((c, i) => <li key={i}><span>{i + 1}</span><div>{c}</div></li>)}</ol>
const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>

function DropZone({ compact, label, onFiles }: { compact?: boolean; label: string; onFiles: (f: File[]) => void }) {
  const files = useRef<HTMLInputElement>(null), folder = useRef<HTMLInputElement>(null)
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(usable(f)) }
  return (
    <div className="drop" data-compact={compact || undefined}>
      {compact ? <Icon name="drop" size={22} /> : <Papers />}
      <p>{label}</p>
      <div><button type="button" className="btn quiet" onClick={() => files.current!.click()}>{t('imp.files')}</button><button type="button" className="btn quiet" onClick={() => folder.current!.click()}>{t('imp.folder')}</button></div>
      <input ref={files} type="file" multiple hidden onChange={pick} />
      <input ref={folder} type="file" multiple hidden onChange={pick} {...{ webkitdirectory: '' }} />
    </div>
  )
}

/** An email, a boarding pass and a calendar, fanned out. */
const Papers = () => (
  <svg className="papers" viewBox="0 0 150 74" aria-hidden="true">
    <g transform="rotate(-12 40 44)"><rect x="12" y="20" width="60" height="42" rx="6" className="sheet-p" /><path d="M14 24l28 20 28-20" fill="none" stroke="var(--i-mid)" strokeWidth="2.200" strokeLinejoin="round" /></g>
    <g transform="rotate(11 112 44)"><rect x="82" y="16" width="50" height="50" rx="6" className="sheet-p" /><path d="M82 28v-6a6 6 0 0 1 6-6h38a6 6 0 0 1 6 6v6z" fill="#f04a3e" />{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <rect key={i} x={89 + (i % 4) * 9.600} y={36 + Math.floor(i / 4) * 12} width="6" height="6" rx="1.800" fill={i === 5 ? 'var(--i-strong)' : 'var(--i-mid)'} />)}</g>
    <g><rect x="50" y="6" width="46" height="62" rx="7" className="sheet-p" /><path d="M50 21v-8a7 7 0 0 1 7-7h32a7 7 0 0 1 7 7v8z" fill="var(--i-strong)" /><path d="M58 32h11M77 32h11" stroke="var(--i-ink)" strokeWidth="4" strokeLinecap="round" /><path d="M58 41h16M58 47h9" stroke="var(--i-mid)" strokeWidth="2.600" strokeLinecap="round" /><path d="M58 55v7M61 55v7M66 55v7M69 55v7M73 55v7M78 55v7M81 55v7M87 55v7" stroke="var(--i-ink)" strokeWidth="1.700" /></g>
  </svg>
)

function MailboxForm({ preset, onScan, children }: { preset: { host: string; port: number; app?: boolean; fixed?: boolean }; onScan: (b: { host: string; port: number; user: string; pass: string }) => void; children?: ReactNode }) {
  const [host, setHost] = useState(preset.host), [port, setPort] = useState(String(preset.port)), [user, setUser] = useState(''), [pass, setPass] = useState('')
  return (
    <form className="form" autoComplete="off" onSubmit={(e) => { e.preventDefault(); onScan({ host, port: +port, user, pass: preset.app ? pass.replace(/\s/g, '') : pass }) }}>
      <label>{t('email')}<input type="email" required value={user} onChange={(e) => setUser(e.target.value)} placeholder="you@example.com" /></label>
      <label>{preset.app ? t('imp.appPass') : t('imp.bridgePass')}<input type="password" required value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="off" /></label>
      {!preset.fixed && <div className="pair"><label>{t('imp.server')}<input required value={host} onChange={(e) => setHost(e.target.value)} placeholder="imap.mail.me.com" spellCheck={false} /></label><label>{t('imp.port')}<input required inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value)} /></label></div>}
      {children}
      <button className="btn primary big">{t('land.start')}</button>
      <p className="fine">{t('imp.once')}</p>
    </form>
  )
}

function Manual({ onFound }: { onFound: (label: string, f: Found[]) => void }) {
  const [from, setFrom] = useState<Airport>(), [to, setTo] = useState<Airport>(), [date, setDate] = useState(''), [num, setNum] = useState('')
  const [text, setText] = useState(''), [miss, setMiss] = useState('')
  const add = (e: React.FormEvent) => {
    e.preventDefault()
    if (!from || !to) return setMiss(t('miss.pick'))
    if (from === to) return setMiss(t('miss.same'))
    const flight = readNumber(num)
    if (!flight) return setMiss(t('miss.number'))
    setMiss('')
    onFound(t('imp.typed'), [{ from: from.iata, to: to.iata, date, ...flight, origin: t('imp.typed') }])
  }
  return (
    <>
      <form className="form" onSubmit={add}>
        <div className="pair even"><AirportField label={t('from')} value={from} onChange={setFrom} /><AirportField label={t('to')} value={to} onChange={setTo} /></div>
        <div className="pair even"><label>{t('date')}<input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label><label>{t('imp.numHint')}<input value={num} onChange={(e) => setNum(e.target.value)} placeholder="AM 649" /></label></div>
        {miss && <p className="problem" role="alert">{miss}</p>}
        <button className="btn primary big">{t('edit.add')}</button>
      </form>
      <form className="form split" onSubmit={async (e) => { e.preventDefault(); const f = await importText(text, year); if (f.length) onFound(t('imp.pasted'), f); else setMiss(t('miss.text')) }}>
        <label>{t('imp.paste')}<textarea rows={4} required value={text} onChange={(e) => setText(e.target.value)} placeholder={'AM 649  SFO → MEX\n4 March 2026, 00:55'} /></label>
        <button className="btn quiet big">{t('imp.read')}</button>
      </form>
    </>
  )
}

function Agent({ children, scope, onFound }: { children: ReactNode; scope?: number; onFound: (f: Found[]) => void }) {
  const [text, setText] = useState(''), [miss, setMiss] = useState(false), [done, setDone] = useState(false)
  const prompt = agentPrompt(scope)
  return (
    <>
      <p className="lead">{t('imp.agText')}</p>
      {children}
      <pre className="prompt" tabIndex={0}>{prompt}</pre>
      <button className="btn primary big" onClick={() => navigator.clipboard.writeText(prompt).then(() => { setDone(true); setTimeout(() => setDone(false), 1600) })}><Icon name={done ? 'check' : 'copy'} size={18} /><span role="status">{done ? t('copied') : t('imp.agCopy')}</span></button>
      <form className="form split" onSubmit={async (e) => { e.preventDefault(); const f = await importText(text, scope).catch(() => []); if (f.length) onFound(f); else setMiss(true) }}>
        <label>{t('imp.agPaste')}<textarea rows={4} required value={text} onChange={(e) => { setText(e.target.value); setMiss(false) }} placeholder={'date,departure time,arrival time,from,to…'} spellCheck={false} /></label>
        {miss && <p className="problem" role="alert">{t('imp.agMiss')}</p>}
        <button className="btn quiet big">{t('imp.read')}</button>
      </form>
      <p className="fine">{t('imp.agNote')}</p>
    </>
  )
}

interface Draft { list: Found[]; skip: Set<number>; updates: Update[]; drop: Set<string> }
const grounded = (f: Found) => f.flag === 'canceled' || f.flag === 'rebooked'

function Review({ draft, set }: { draft: Draft; set: (d: Draft) => void }) {
  const { list, skip, updates, drop } = draft
  const flip = <T,>(s: Set<T>, x: T) => { const n = new Set(s); if (!n.delete(x)) n.add(x); return n }
  const change = (i: number, f: Partial<Found>) => set({ ...draft, list: list.map((x, j) => (j === i ? { ...x, ...f } : x)) })
  const rows = list.map((f, i) => ({ f, i }))
  const flown = rows.filter((r) => !grounded(r.f)), not = rows.filter((r) => grounded(r.f)), news = updates.filter((u) => u.what.length)
  const row = ({ f, i }: { f: Found; i: number }, extra?: ReactNode) => (
    <li key={i} data-off={skip.has(i) || undefined}>
      <label>
        <input type="checkbox" checked={!skip.has(i)} onChange={() => set({ ...draft, skip: flip(skip, i) })} />
        <Mark code={f.airline} />
        <span className="r-main"><b>{route(airport(f.from)!.city, airport(f.to)!.city)}</b>
          <small>{[f.airline && airlineName(f.airline) + (f.number ? ` ${f.number}` : ''), f.price && cash(f.price.amount, f.price.currency), f.delay !== undefined && f.delay >= 15 && t('late', { time: hm(f.delay) })].filter(Boolean).join(', ') || `${f.from} → ${f.to}`}</small>
          {f.flag && <small className="flagged" title={f.origin}>{f.flag === 'removed' ? t('flag.removed') : t('flag.from', { what: t(f.flag === 'canceled' ? 'canceled' : `flag.${f.flag}`), origin: f.origin })}</small>}
        </span>
      </label>
      {f.flag === 'unsure' ? <input type="date" aria-label={t('imp.date')} value={f.date} onChange={(e) => e.target.value && change(i, { date: e.target.value })} /> : <time>{shortDate(f.date)}</time>}
      {extra}
    </li>
  )
  const years = [...new Set(flown.map((r) => r.f.date.slice(0, 4)))]
  return (
    <div className="review">
      {years.map((y) => <section key={y}><h3>{y}</h3><ul>{flown.filter((r) => r.f.date.startsWith(y)).map((r) => row(r))}</ul></section>)}
      {not.length > 0 && <section><h3>{t('p.grounded')}</h3><p>{t('imp.offNote')}</p><ul>{not.map((r) => row(r, <button className="btn quiet" onClick={() => change(r.i, { flag: undefined, confirmed: true })}>{t('look.flew')}</button>))}</ul></section>}
      {news.length > 0 && <section><h3>{t('imp.news')}</h3><ul>{news.map(({ flight: f, what }) => (
        <li key={f.id} data-off={drop.has(f.id) || undefined}><label><input type="checkbox" checked={!drop.has(f.id)} onChange={() => set({ ...draft, drop: flip(drop, f.id) })} /><span className="r-main"><b>{route(airport(f.from)!.city, airport(f.to)!.city)}</b><small>{what.map((k) => t(k)).join(', ')}</small></span></label><time>{shortDate(f.date)}</time></li>
      ))}</ul></section>}
    </div>
  )
}

export function ImportSheet({ start, dropped, batches, setBatches, onClose, onDone }: { start: View; /** Kept by the page, so closing the sheet loses nothing */ batches: Batch[]; setBatches: Dispatch<SetStateAction<Batch[]>>; dropped?: File[]; onClose: () => void; onDone: (dates: string[], added: string[]) => void }) {
  const [view, setView] = useState<View>(start)
  const [can, setCan] = useState<Awaited<ReturnType<typeof helpers>>>()
  const helper = can?.mailbox
  const [allYears, setAllYears] = useState(false)
  const [busy, setBusy] = useState<ScanState>()
  const [problem, setProblem] = useState('')
  const [edited, setEdited] = useState<Draft>({ list: [], skip: new Set(), updates: [], drop: new Set() })
  const abort = useRef<AbortController>(undefined)
  const { flights, removed } = useStore()
  useEffect(() => { void helpers().then(setCan); return () => abort.current?.abort() }, [])

  const result = useMemo(() => reconcile(batches.flatMap((b) => b.found), flights, removed), [batches, flights, removed])
  const news = result.updates.filter((u) => u.what.length).length
  const go = (v: View) => { setProblem(''); setView(v) }

  const take = (label: string, found: Found[], note: string) => {
    setBatches((b) => [...b.filter((x) => x.label !== label), { label, found, note }])
    setView('home')
  }
  const post = usePost(!!can?.forward, (letters) => setBatches((b) => {
    const label = t('imp.fwd'), found = letters.flatMap((l) => l.found), rest = b.filter((x) => x.label !== label)
    return found.length ? [...rest, { label, found, note: `${t('flights', { n: mergeFound(found).length })}, ${t('scan.items', { n: letters.length })}` }] : rest
  }))
  async function work(label: string, job: (signal: AbortSignal) => Promise<{ found: Found[]; note: string; label?: string }>) {
    abort.current = new AbortController()
    const { signal } = abort.current
    setProblem(''); setBusy({ label: t('scan.start'), found: 0 })
    try {
      const r = await job(signal)
      if (signal.aborted) return
      const n = mergeFound(r.found).length
      const about = reconcile(r.found, flights, removed).updates.some((u) => u.what.length)
      if (n || about) take(r.label ?? label, r.found, `${n ? t('flights', { n }) : t('imp.newsShort')}, ${r.note}`)
      else setProblem(`${t('scan.none')} ${r.note}.`)
    } catch (e) {
      if (!signal.aborted) setProblem(e instanceof Error ? translate(e.message) : t('err.any'))
    } finally { if (!signal.aborted) setBusy(undefined) }
  }
  const files = (list: File[]) => {
    if (!list.length) return setProblem(t('err.files'))
    void work(list.length === 1 ? list[0].name : t('scan.fileCount', { n: list.length }), async () => {
      const r = await importFiles(list, (p) => setBusy({ label: t('scan.reading', { n: p.read }), fraction: p.fraction, found: p.found }))
      if (!r.found.length && r.problems.length) throw new Error(r.problems[0])
      return { found: r.found, note: t('scan.items', { n: r.read }) }
    })
  }
  useEffect(() => { if (dropped?.length) files(dropped) }, [dropped]) // eslint-disable-line
  const scope = allYears ? undefined : year
  const mailbox = (b: Parameters<typeof scanMailbox>[0]) => work(b.user, async (signal) => {
    const r = await scanMailbox(b, scope, setBusy, signal)
    return { found: r.found, note: t('scan.searched', { n: r.scanned }) }
  })
  const google = () => work('Gmail', async (signal) => {
    const r = await scanGmail(scope, setBusy, signal)
    return { found: r.found, label: r.account, note: t('scan.searched', { n: r.scanned }) }
  })
  const review = () => { setEdited({ list: result.fresh, skip: new Set(result.fresh.flatMap((f, i) => (f.flag === 'removed' ? [i] : []))), updates: result.updates, drop: new Set() }); go('review') }
  const chosen = edited.list.filter((_, i) => !edited.skip.has(i))
  const kept = edited.updates.filter((u) => !edited.drop.has(u.flight.id)), changed = kept.filter((u) => u.what.length)
  const save = () => { addFlights(chosen, kept); void clearRead(); onDone([...chosen, ...changed.map((u) => u.flight)].map((f) => f.date), chosen.map((f) => f.date)) }

  const Scope = <div className="seg" role="radiogroup" aria-label={t('imp.far')}>{[false, true].map((v) => <button type="button" key={String(v)} role="radio" aria-checked={allYears === v} onClick={() => setAllYears(v)}>{v ? t('imp.every') : t('imp.just', { year: String(year) })}</button>)}</div>
  const NeedsHelper = () => (
    <section className="aside"><h3>{t('imp.auto')}</h3><p>{t('imp.autoText')}</p><Copy text={RUN} /></section>
  )

  const source = (s: (typeof SOURCES)[number]) => <li key={s.view}><button onClick={() => go(s.view)}><SourceMark of={s.view} /><span><b>{say(s.name)}</b><small>{say(s.hint)}</small></span><Icon name="next" size={18} /></button></li>
  let body: ReactNode, footer: ReactNode
  const working = busy && (
    <div className="busy" role="status">
      <div className="sky"><i style={{ width: `${Math.round((busy.fraction ?? 0.04) * 100)}%` }} /></div>
      <p className="busy-n">{busy.found ? t('scan.mentions', { n: busy.found }) : t('scan.looking')}</p><p>{busy.label}</p>
      <button className="btn quiet" onClick={() => { abort.current?.abort(); setBusy(undefined) }}>{t('stop')}</button>
    </div>
  )
  if (view === 'review') {
    body = edited.list.length || changed.length || edited.drop.size ? <Review draft={edited} set={setEdited} /> : <p className="lead">{t('imp.allIn')}</p>
    footer = <button className="btn primary big" disabled={!chosen.length && !changed.length} onClick={save}>{chosen.length ? (changed.length ? t('imp.addUpdate', { add: t('imp.addN', { n: chosen.length }), n: changed.length }) : t('imp.addN', { n: chosen.length })) : changed.length ? t('imp.updateN', { n: changed.length }) : t('imp.nothing')}</button>
  } else {
    if (batches.length) footer = <button className="btn primary big" disabled={!result.fresh.length && !news} onClick={review}>{result.fresh.length ? t('imp.reviewN', { n: result.fresh.length }) : news ? t('imp.reviewNews', { n: news }) : t('imp.nothingNew')}</button>
    body = {
      home: () => (
        <>
          {batches.length > 0 && <ul className="batches">{batches.map((b) => <li key={b.label}><Icon name="check" /><span><b>{b.label}</b><small>{b.note}</small></span></li>)}</ul>}
          {batches.length > 0 && <p className="lead">{t('imp.again')}</p>}
          <ul className="sources">{SOURCES.slice(0, 5).filter((s) => s.view !== 'forward' || can?.forward).map(source)}</ul>
          <DropZone label={t('imp.dropAny')} onFiles={files} />
          <h3 className="more">{t('imp.more')}</h3>
          <ul className="sources small">{SOURCES.slice(5).map(source)}</ul>
          <p className="fine">{t(can?.forward ? 'imp.privateFwd' : 'imp.private')}</p>
        </>
      ),
      gmail: () => (
        <>
          {(googleClientId || helper) && Scope}
          {googleClientId && <><button className="btn primary big" onClick={google}>{t('imp.google')}</button><p className="fine">{t('imp.googleNote')}</p></>}
          {!googleClientId && helper && (
            <MailboxForm preset={{ host: 'imap.gmail.com', port: 993, app: true, fixed: true }} onScan={mailbox}>
              <p className="fine">{rich('imp.googlePass', {}, (s) => <Out href="https://myaccount.google.com/apppasswords">{s}</Out>)}</p>
            </MailboxForm>
          )}
          {!googleClientId && !helper && (
            <>
              <Steps>
                {[
                  rich('imp.g1', {}, (s) => <Out href={`https://mail.google.com/mail/u/0/#search/${encodeURIComponent(gmailQuery(year))}`}>{s}</Out>),
                  rich('imp.g2'),
                  rich('imp.g3'),
                  t('imp.g4'),
                ]}
              </Steps>
              <DropZone compact label={t('imp.gDrop')} onFiles={files} />
              <NeedsHelper />
            </>
          )}
        </>
      ),
      proton: () => (
        <>
          {helper && <>{Scope}<MailboxForm preset={{ host: '127.0.0.1', port: 1143 }} onScan={mailbox}><p className="fine">{t('imp.bridge')}</p></MailboxForm></>}
          <section className={helper ? 'aside' : ''}>
            {helper && <h3>{t('imp.noBridge')}</h3>}
            <Steps>
              {[
                rich('imp.p1', {}, (s) => <Out href="https://proton.me/support/proton-mail-export-tool">{s}</Out>),
                t('imp.p2'),
              ]}
            </Steps>
            <DropZone compact label={t('imp.pDrop')} onFiles={files} />
            <p className="fine">{t('imp.pFew')}</p>
          </section>
          {helper === false && <NeedsHelper />}
        </>
      ),
      other: () => helper
        ? <>{Scope}<MailboxForm preset={{ host: '', port: 993, app: true }} onScan={mailbox}><p className="fine">{t('imp.imap')}</p></MailboxForm></>
        : <><p className="lead">{t('imp.oText')}</p><DropZone compact label={t('imp.oDrop')} onFiles={files} /><NeedsHelper /></>,
      calendar: () => (
        <>
          <p className="lead">{t('imp.cText')}</p>
          <Steps>
            {[
              rich('imp.c1', {}, (s) => <Out href="https://calendar.google.com/calendar/u/0/r/settings/export">{s}</Out>),
              rich('imp.c2'),
              t('imp.c3'),
            ]}
          </Steps>
          <DropZone compact label={t('imp.cDrop')} onFiles={files} />
        </>
      ),
      app: () => (
        <>
          <Steps>
            {[
              rich('imp.a1'),
              rich('imp.a2', {}, (s) => <Out href="https://my.flightradar24.com/settings/export">{s}</Out>),
              rich('imp.a3'),
            ]}
          </Steps>
          <DropZone compact label={t('imp.aDrop')} onFiles={files} />
        </>
      ),
      agent: () => <Agent scope={scope} onFound={(f) => take(t('imp.agent'), f, t('scan.items', { n: f.length }))}>{Scope}</Agent>,
      forward: () => <Forward {...post} />,
      manual: () => <Manual onFound={(label, f) => take(`${label}: ${f[0].from} → ${f[0].to}, ${shortDate(f[0].date)}`, f, t('flights', { n: f.length }))} />,
    }[view as Exclude<View, 'review'>]()
  }

  return (
    <Sheet busy={!!busy} title={busy ? t('imp.busy') : say(TITLES[view])} onClose={onClose} onBack={!busy && view !== 'home' ? () => go('home') : undefined} footer={busy ? undefined : footer}>
      <div onDragOver={(e) => e.preventDefault()} onDrop={async (e) => { e.preventDefault(); e.stopPropagation(); if (!busy) files(await droppedFiles(e.dataTransfer)) }}>
        {problem && !busy && <p className="problem" role="alert">{problem}</p>}
        {working}
        {/* Stays mounted while scanning, so a wrong password doesn't clear the form. */}
        <div className="view" key={view} hidden={!!busy}>{body}</div>
      </div>
    </Sheet>
  )
}
