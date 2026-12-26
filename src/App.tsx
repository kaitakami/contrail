import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useDeferredValue } from 'react'
import { AccountRows } from './components/AccountRows.tsx'
import { Book, Pager } from './components/Book.tsx'
import { Icon } from './components/Icons.tsx'
import { type Batch, ImportSheet } from './components/ImportSheet.tsx'
import { FlightSheet } from './components/FlightSheet.tsx'
import { Globe } from './components/Globe.tsx'
import { Hangar } from './components/Hangar.tsx'
import { above, Journey } from './components/Journey.tsx'
import { Issues, Logbook } from './components/Logbook.tsx'
import { buildPages, type PageDef } from './components/Pages.tsx'
import { LookupSheet } from './components/LookupSheet.tsx'
import { Opening } from './components/Opening.tsx'
import { Landing } from './components/Landing.tsx'
import { SignIn } from './components/SignIn.tsx'
import { ShareSheet } from './components/ShareSheet.tsx'
import { begin, useAccount } from './lib/account.ts'
import { TONES } from './lib/tones.ts'
import { LANGS, rich, setLang, t, type Lang } from './lib/i18n.ts'
import { findIssues, type Issue } from './lib/merge.ts'
import { CURRENCIES, loadRates, type Rates } from './lib/money.ts'
import { canLookUp } from './lib/records.ts'
import { droppedFiles } from './lib/sources.ts'
import { byDate, summarize, today, type Units } from './lib/stats.ts'
import { demoFlights, removeFlight, saveFlight, update, useStore } from './lib/store.ts'
import type { Flight } from './lib/types.ts'

const REPO: string | undefined = import.meta.env.VITE_REPO_URL
const now = today()

function useMedia(q: string) {
  const [is, set] = useState(() => matchMedia(q).matches)
  useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [q])
  return is
}

type Room = 'globe' | 'hangar'
const roomNow = () => { const h = location.hash.slice(1); return h === 'globe' || h === 'hangar' ? h : undefined }
/** The globe and the hangar are pages with their own address, so Back leaves them. */
function useRoom() {
  const [room, set] = useState<Room | undefined>(roomNow)
  useEffect(() => { const f = () => set(roomNow()); addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])
  const enter = (r: Room) => { history.pushState({ inside: true }, '', `#${r}`); set(r) }
  const leave = () => { if (history.state?.inside) history.back(); else history.replaceState(null, '', location.pathname + location.search); set(undefined) }
  return [room, enter, leave] as const
}

export function App() {
  const { flights: mine, name, units, currency, ignored, lang, look } = useStore()
  const phone = useMedia('(max-width: 760px)'), dark = useMedia('(prefers-color-scheme: dark)'), night = look === 'auto' ? dark : look === 'night'
  const [room, enter, leave] = useRoom()
  const [demo, setDemo] = useState<Flight[]>()
  const [page, setPage] = useState<PageDef>()
  // The sky follows once the page has landed. Fading a whole screen while a page turns makes the turn stutter.
  const [sheet, setSheet] = useState<'import' | 'share' | 'clip' | 'film' | 'lookup' | 'opening' | 'login'>()
  const [editing, setEditing] = useState<{ flight: Flight; fresh?: boolean }>()
  const [rates, setRates] = useState<Rates>()
  const [dropped, setDropped] = useState<File[]>()
  const [over, setOver] = useState(false)
  const [batches, setBatches] = useState<Batch[]>([])
  const [undo, setUndo] = useState<{ say: string; back?: () => void }>()
  const { state: signed } = useAccount()
  useEffect(() => void begin(), [])
  const [demoName, setDemoName] = useState<string>()
  const flights = demo ?? mine
  const open = flights.length > 0

  const years = useMemo(() => [...new Set(flights.map((f) => f.date.slice(0, 4)))].sort().reverse(), [flights])
  const [picked, setYear] = useState(now.slice(0, 4))
  // The year button answers at once; the book follows when its pages are ready.
  const known = (y: string) => (y === 'All' || years.includes(y) ? y : (years[0] ?? now.slice(0, 4)))
  const year = known(useDeferredValue(picked))
  const inYear = useMemo(() => (y: string) => flights.filter((f) => y === 'All' || f.date.startsWith(y)), [flights])
  const shown = useMemo(() => inYear(year), [inYear, year])
  const stats = useMemo(() => summarize(shown.filter((f) => f.date <= now), currency, rates), [shown, currency, rates])
  const prev = useMemo(() => { const p = year === 'All' ? [] : inYear(String(+year - 1)); return p.length ? summarize(p, currency, rates) : undefined }, [inYear, year, currency, rates])
  const checkable = useMemo(() => (demo ? [] : shown.filter((f) => canLookUp(f) && !ignored.includes(`lookup:${f.id}`))), [demo, shown, ignored])
  const issues = useMemo(() => (demo ? [] : findIssues(stats.legs, ignored)), [demo, stats, ignored])
  const log = useRef<HTMLElement>(null)
  // The film needs a picture of every aircraft. Taking them while the book lies still keeps its first seconds smooth.
  useEffect(() => {
    if (!open || sheet || room) return
    const queue = [...new Map(stats.legs.map((l) => [`${l.aircraft} ${l.airline} ${l.km > 5500}`, l])).values()]
    let id = 0
    const next = () => { const l = queue.shift(); if (l) void above(l).then(() => { if (id >= 0) id = window.setTimeout(next, 120) }) }
    id = window.setTimeout(next, 1500)
    return () => { clearTimeout(id); id = -1 }
  }, [open, sheet, room, stats])
  const toLog = () => log.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  const pages = useMemo(
    () => buildPages({ stats, prev, year, name: demo ? (demoName ?? t('sample.name')) : name, units, night, currency, lookups: checkable.length, onLookUp: () => setSheet('lookup'), onLogbook: toLog, onHangar: () => enter('hangar'), onShare: () => setSheet('share'), onAgain: () => setSheet('opening'), onName: demo ? setDemoName : (n) => update({ name: n }) }, phone),
    [stats, prev, year, demo, demoName, name, units, night, phone, currency, checkable, lang],
  )

  useEffect(() => {
    const w = new URLSearchParams(location.search).get('data')
    if (import.meta.env.DEV && w) void import('./lib/worst.ts').then((m) => setDemo(m.WORST[w]?.()))
  }, [])
  useLayoutEffect(() => { document.documentElement.toggleAttribute('data-night', night); for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')) m.content = open ? (night ? '#0f1a31' : '#dbeaf6') : TONES[night ? 'night' : 'day'].sky }, [night, open])
  // Full-screen pages grow out of whatever was pressed to open them.
  useEffect(() => { const f = (e: PointerEvent) => { const s = document.documentElement.style; s.setProperty('--ox', `${e.clientX}px`); s.setProperty('--oy', `${e.clientY}px`) }; addEventListener('pointerdown', f, true); return () => removeEventListener('pointerdown', f, true) }, [])
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(undefined), 7000); return () => clearTimeout(t) }, [undo])
  const foreign = flights.filter((f) => f.date <= now && [f.price, f.refund].some((m) => m && m.currency !== currency)).map((f) => f.date.slice(0, 4))
  const rateYears = [...new Set(foreign)].sort().join()
  useEffect(() => { if (rateYears) loadRates(rateYears.split(',')).then(setRates, () => {}) }, [rateYears])
  const depth = useRef(0)
  const start = (files?: File[]) => { setDropped(files); setSheet('import') }
  const change = (say: string, f: Flight) => { const before = mine; saveFlight(f); setUndo({ say, back: () => update({ flights: before }) }) }
  const ignore = (...ids: string[]) => update({ ignored: [...ignored, ...ids] })
  const missing = (i: Issue): Flight => ({ id: crypto.randomUUID(), from: i.a.to, to: i.b.from, date: i.b.date })
  const backup = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ contrail: mine }, null, 1)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: 'contrail-flights.json' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  const sample = useCallback(() => { setDemo(demoFlights()); setSheet('opening') }, [])
  const choose = <T extends string>(label: string, value: T, all: [T, string][], set: (v: T) => void) => <div className="set-row"><span>{label}</span><div className="seg" role="radiogroup" aria-label={label}>{all.map(([v, l]) => <button key={v} role="radio" aria-checked={value === v} onClick={() => set(v)}>{l}</button>)}</div></div>
  const Viewer = phone ? Pager : Book
  const label = year === 'All' ? t('bar.playAll') : t('bar.play', { year })
  const doors = stats.legs.length > 0 && (
    <div className="doors">
      <button className="btn primary play" onClick={() => setSheet('film')}><Icon name="play" size={16} />{phone ? t('film.play') : label}</button>
      <button className="btn quiet play" onClick={() => enter('globe')}><Icon name="globe" size={18} />{t('globe.open')}</button>
      {stats.aircraft.length > 0 && <button className="btn quiet play" onClick={() => enter('hangar')}><Icon name="plane" size={18} />{t('hangar.open')}</button>}
    </div>
  )

  return (
    <div className="app" data-open={open || undefined}
      onDragEnter={(e) => { if (e.dataTransfer.types.includes('Files')) { depth.current++; setOver(true) } }}
      onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false) }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={async (e) => { e.preventDefault(); depth.current = 0; setOver(false); const f = await droppedFiles(e.dataTransfer); if (f.length) start(f) }}>
      <header className="bar">
        <a className="logo" href="./" aria-label="Contrail"><img src="./icon.svg" alt="" width="28" height="28" /><span>Contrail</span></a>
        {open && years.length > 1 && <div className="seg years" role="radiogroup" aria-label={t('bar.year')}>{[...years.slice(0, phone ? 3 : 6), 'All'].map((y) => <button key={y} role="radio" aria-checked={y === known(picked)} onClick={() => setYear(y)}>{y === 'All' ? t('all') : y}</button>)}</div>}
        <div className="acts">
          {demo && <button className="btn quiet mine" onClick={() => { setDemo(undefined); start() }}><span>{t('sample.year')}</span><b>{t('sample.mine')}</b></button>}
          {open && <button className="round" onClick={() => setSheet('share')} aria-label={t('bar.share')} title={t('bar.share')}><Icon name="share" /></button>}
          <button className="round" popoverTarget="settings" aria-label={t('settings')} title={t('settings')}><Icon name="tune" /></button>
          {open && !demo && <button className="btn primary" onClick={() => start()}><Icon name="plus" size={18} /><span>{t('bar.add')}</span></button>}
          {!open && signed === 'out' && <button className="btn plain" onClick={() => setSheet('login')}>{t('acc.in')}</button>}
          {!open && REPO && <a className="btn plain" href={REPO}>{t('source')}</a>}
        </div>
      </header>
      <div id="settings" popover="auto" className="settings">
        <AccountRows onSignIn={() => { document.getElementById('settings')!.hidePopover(); setSheet('login') }} onSay={(say) => setUndo({ say })} />
        <label className="set-row"><span>{t('language')}</span><select value={lang} onChange={(e) => { const l = e.target.value as Lang; void setLang(l).then(() => update({ lang: l })) }}>{Object.entries(LANGS).map(([k, l]) => <option key={k} value={k} lang={k}>{l.name}</option>)}</select></label>
        {choose(t('share.look'), look, [['auto', t('look.auto')], ['day', t('look.day')], ['night', t('look.night')]], (v) => update({ look: v }))}
        {choose<Units>(t('units'), units, [['mi', 'mi'], ['km', 'km']], (v) => update({ units: v }))}
        <label className="set-row"><span>{t('currency')}</span><select value={currency} onChange={(e) => update({ currency: e.target.value })}>{[...new Set([currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}</select></label>
      </div>

      <main>
        {open ? <div className="stage"><Viewer key={phone ? 'p' : 'b'} pages={pages} extra={doors} onPage={setPage} /></div> : <Landing night={night} lang={lang} onStart={() => start()} onSample={sample} />}
        {open && (
          <section className="logbook" aria-label={t('logbook')} ref={log}>
            <div className="log-head"><h2>{t('logbook')}</h2></div>
            <Issues issues={issues} onIgnore={ignore} onAdd={(i) => setEditing({ flight: missing(i), fresh: true })} onTook={(other) => change(t('toast.changed'), { ...other, status: 'changed' })} />
            <Logbook flights={shown} units={units} onEdit={demo ? undefined : (flight) => setEditing({ flight })} />
            {!demo && <p className="fine">{rich(signed === 'in' ? 'acc.kept' : 'log.fine', {}, (s) => <button className="link" onClick={backup}>{s}</button>)}{signed === 'out' && <> {rich('acc.nudge', {}, (s) => <button className="link" onClick={() => setSheet('login')}>{s}</button>)}</>}</p>}
          </section>
        )}
      </main>

      {undo && !demo && <div className="toast" role="status" data-plain={!undo.back || undefined}><span>{undo.say}</span>{undo.back && <button className="btn quiet" onClick={() => { undo.back!(); setUndo(undefined) }}>{t('undo')}</button>}</div>}
      {sheet === 'login' && <SignIn onClose={() => setSheet(undefined)} onDone={() => { setSheet(undefined); setDemo(undefined); setUndo({ say: t('acc.welcome') }) }} />}
      {over && !sheet && <div className="over"><p>{t('drop')}</p></div>}
      {sheet === 'import' && <ImportSheet start="home" dropped={dropped} batches={batches} setBatches={setBatches} onClose={() => setSheet(undefined)} onDone={(dates, added) => {
        setBatches([])
        setSheet(undefined)
        const ys = dates.map((d) => d.slice(0, 4))
        setYear(ys.includes(now.slice(0, 4)) ? now.slice(0, 4) : ys.sort().at(-1)!)
        scrollTo({ top: 0, behavior: 'instant' })
        // News about a flight that is already here is no premiere.
        if (added.some((d) => d <= now)) setSheet('opening')
      }} />}
      {editing && <FlightSheet {...editing} currency={currency} onClose={() => setEditing(undefined)}
        onSave={(f) => { setEditing(undefined); saveFlight(f) }}
        onRemove={() => { const back = removeFlight(editing.flight.id); setEditing(undefined); setUndo({ say: t('toast.removed'), back }) }} />}
      {sheet === 'lookup' && <LookupSheet flights={checkable} onClose={() => setSheet(undefined)} onSave={(changed, missed) => {
        const recent = new Date(Date.now() - 120 * 864e5).toISOString()
        update({ flights: [...mine.filter((f) => !changed.some((c) => c.id === f.id)), ...changed].sort(byDate), ignored: [...ignored, ...missed.filter((id) => mine.find((f) => f.id === id)!.date < recent).map((id) => `lookup:${id}`)] })
        setSheet(undefined)
      }} />}
      {sheet === 'film' && <Journey stats={stats} year={year} units={units} night={night} onClose={() => setSheet(undefined)} onShare={() => setSheet('clip')} />}
      {room === 'globe' && stats.legs.length > 0 && <Globe key={year} stats={stats} year={year} units={units} night={night} onClose={leave} onPlay={() => { leave(); setSheet('film') }} />}
      {room === 'hangar' && stats.aircraft.length > 0 && <Hangar key={year} stats={stats} year={year} units={units} onClose={leave} />}
      {(sheet === 'share' || sheet === 'clip') && <ShareSheet video={sheet === 'clip'} stats={stats} name={demo ? (demoName ?? t('sample.name')) : name} year={year} units={units} currency={currency} night={night} subject={page?.subject} onClose={() => setSheet(undefined)} />}
      {sheet === 'opening' && stats.legs.length > 0 && <Opening stats={stats} name={demo ? (demoName ?? t('sample.name')) : name} year={year} units={units} currency={currency} night={night} onClose={() => setSheet(undefined)} onShare={() => setSheet('share')} />}
    </div>
  )
}
