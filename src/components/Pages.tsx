import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { airlineName } from '../lib/airlines.ts'
import { airport } from '../lib/airports.ts'
import { typeOf } from '../lib/fleet.ts'
import { center, endsOf, horizon } from '../lib/globe.ts'
import { countryName, listOf, num, t } from '../lib/i18n.ts'
import { cash } from '../lib/money.ts'
import { daysLine, drawShare, flownWith, lapsLine, onlyWith, type Subject } from '../lib/share.ts'
import { dist, hm, monthName, shortDate, type Leg, type Stats, type Units } from '../lib/stats.ts'
import { fit } from '../lib/type.ts'
import { AircraftPhoto } from './Aircraft.tsx'
import { Board, Cabin, Receipt, TornPass, Windows } from './Illustrations.tsx'
import { Icon } from './Icons.tsx'
import { Wordmark } from './Mark.tsx'
import { SkyGlobe } from './SkyGlobe.tsx'
import { flag, Stamp } from './Stamp.tsx'

export interface PageProps { stats: Stats; prev?: Stats; year: string; name: string; units: Units; night: boolean; currency: string; lookups: number; onName: (n: string) => void; onLookUp: () => void; onLogbook: () => void; onHangar: () => void; onShare: () => void; onAgain: () => void }
/** `subject` is what sharing from this page shows. */
export interface PageDef { key: string; title: string; node: ReactNode; tone?: 'deep'; subject?: Subject }

/** Text that stretches until it fills `room`. Sizes are in the page's own ems, where a page is 42 wide. */
function Stretch({ text, unit, room = 35.2, size = 17, most }: { text: string; unit?: string; room?: number; size?: number; most?: number }) {
  // The unit is set at a quarter of the size, so it takes a quarter of its width.
  const f = useMemo(() => fit(text, room - (unit ? fit(unit, 99, size * 0.26, 116).size * unit.length * 0.78 + size * 0.05 : 0), size, most, most ? Math.min(84, most) : 84), [text, unit, room, size, most])
  return <p className="p-big" style={{ fontSize: `${f.size}em`, fontStretch: `${f.stretch}%` }}>{text}{unit && <span>{unit}</span>}</p>
}
/** A number as wide as its page. */
const Hero = ({ label, value, unit, note }: { label?: string; value: string; unit?: string; note?: ReactNode }) => (
  <header className="p-head">
    {label && <h2>{label}</h2>}
    <Stretch text={value} unit={unit && unit.length < 5 ? unit : undefined} />
    {unit && unit.length >= 5 && <p className="p-unit">{unit}</p>}
    {note && <p className="p-note">{note}</p>}
  </header>
)

const city = (c: string) => airport(c)!.city
const versus = (now: number, before: number | undefined, fmt: (n: number) => string, year: string) => {
  if (!before) return undefined
  const d = now - before
  return Math.abs(d) < 0.5 ? t('vs.same', { year: String(+year - 1) }) : t(d > 0 ? 'vs.more' : 'vs.less', { d: fmt(Math.abs(d)), year: String(+year - 1) })
}

/** One route on the planet. Two of these are drawn at the same scale, so a long flight looks as long as it was. */
const Alone = ({ p, leg, phone }: { p: PageProps; leg: Leg; phone: boolean }) => (
  <div className="p-art"><SkyGlobe stats={p.stats} night={p.night} names only={[[leg.from, leg.to].sort().join()]} pose={(w, h) => ({ cx: w / 2, cy: h * (phone ? 0.84 : 0.87), r: Math.min(w * 0.62, h * 0.46), eye: center([leg.from, leg.to]) })} /></div>
)
/** Every flight in order, the way a film ends. */
function Credits({ legs }: { legs: Leg[] }) {
  const shown = legs.slice(0, legs.length > 32 ? 31 : 32)
  return (
    <ol className="p-credits" style={{ '--rows': Math.ceil((shown.length + +(shown.length < legs.length)) / (legs.length > 9 ? 2 : 1)) } as React.CSSProperties}>
      {shown.map((l) => <li key={l.id}><time>{shortDate(l.date)}</time><b>{l.from} → {l.to}</b></li>)}
      {shown.length < legs.length && <li>{t('more', { n: legs.length - shown.length })}</li>}
    </ol>
  )
}
/** `part` is how long this flight is next to the longest. Its letters are stretched by as much. */
const Ends = ({ leg, title, units, part }: { leg: Leg; title: string; units: Units; part: number }) => (
  <section className="p-ends"><h3>{title}</h3><Stretch text={dist(leg.km, units)} unit={units} size={10.5} most={54 + 96 * part} /><p className="p-note">{city(leg.from)} → {city(leg.to)}<br />{shortDate(leg.date)}, {hm(leg.min)}</p></section>
)

/** Stamps land where someone at a desk would put them: roughly in rows, never quite straight. */
function Stamps({ stats, phone }: { stats: Stats; phone: boolean }) {
  const most = phone ? 15 : 24, all = stats.visits.slice(0, most), n = all.length
  const wide = phone ? 1 / 1.05 : 2.05, fit = Math.max(phone ? 2 : 3, Math.min(n, Math.round(Math.sqrt(n * wide))))
  // Never a stamp across the fold.
  const cols = phone ? fit : fit + (fit % 2), rows = Math.ceil(n / cols)
  return (
    <ul className="p-stamps" style={{ '--cols': cols, '--rows': rows } as React.CSSProperties}>
      {all.map((v, i) => {
        const seed = [...v.code].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
        return <li key={v.code} style={{ left: `${(((i % cols) + 0.5) / cols) * 100}%`, top: `${((Math.floor(i / cols) + 0.5) / rows) * 100}%`, translate: `${-50 + (seed % 15) - 7}% ${-50 + ((seed >> 4) % 17) - 8}%` }}><Stamp visit={v} /></li>
      })}
    </ul>
  )
}

function Print({ p }: { p: PageProps }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { let off = false; void drawShare(ref.current!, p.stats, { format: 'post', night: p.night, subject: 'distance', name: p.name, year: p.year, units: p.units, currency: p.currency }, () => off); return () => { off = true } }, [p.stats, p.night, p.name, p.year, p.units, p.currency])
  return <canvas ref={ref} width={1080} height={1350} className="p-print" role="img" aria-label={t('share.image')} />
}

export function buildPages(p: PageProps, phone: boolean): PageDef[] {
  const { stats: s, prev, year, units, night } = p
  const pages: PageDef[] = [], codes = s.airports.map((a) => a.key)
  /** One picture across both pages. On a phone it is a single page. */
  const spread = (key: string, title: string, x: { art: ReactNode; left: ReactNode; right?: ReactNode; tone?: PageDef['tone']; subject?: Subject }) => {
    const half = (side: 'l' | 'r') => <div className="p-art" data-half={side} aria-hidden={side === 'r' || undefined}>{x.art}</div>
    if (phone) return void pages.push({ key, title, tone: x.tone, subject: x.subject, node: <><div className="p-art">{x.art}</div>{x.left}{x.right}</> })
    pages.push({ key: `${key}-l`, title, tone: x.tone, subject: x.subject, node: <>{half('l')}{x.left}</> }, { key: `${key}-r`, title, tone: x.tone, subject: x.subject, node: <>{half('r')}{x.right}</> })
  }

  const far = dist(s.km, units), room = phone ? 34.8 : 77.2
  spread('distance', t('p.distance'), {
    subject: 'distance',
    // The number runs across both pages and the planet comes up in front of it.
    art: <><div className="page-in p-far"><Stretch text={far} unit={units} room={room} size={phone ? 16 : 26} /></div><SkyGlobe stats={s} night={night} label={t('map.label', { routes: s.routes.length, airports: codes.length })} pose={(w, h) => {
      if (phone) return { cx: w * 0.62, r: w * 0.78, ...horizon(endsOf(s.legs), h * 0.86, h * 0.5, w * 0.78) }
      const c = center(endsOf(s.legs))
      return { cx: w * 0.67, cy: h * 1.02, r: h * 0.6, eye: [c[0], Math.max(-20, Math.min(30, c[1] * 0.6)) - 12] }
    }} /></>,
    left: (
      <>
        <div className="p-row"><label className="id-name"><span className="sr">{t('id.name')}</span><input value={p.name} placeholder={t('id.add')} maxLength={32} spellCheck={false} autoComplete="name" onChange={(e) => p.onName(e.target.value)} /></label></div>
        <div className="p-far-gap" />
        <header className="p-head p-under"><p className="p-note">{lapsLine(s)}{prev && <><br />{versus(s.km, prev.km, (n) => `${dist(n, units)} ${units}`, year)}</>}</p></header>
        <dl className="id-grid">
          {([[s.legs.length, 'id.flights'], [codes.length, 'p.airports'], [s.countries.length, 'id.countries'], [s.airlines.length, 'p.airlines']] as const).filter(([n]) => n).map(([n, k]) => <div key={k}><dt>{t(k)}</dt><dd>{num(n)}</dd></div>)}
        </dl>
      </>
    ),
  })

  const single: PageDef[] = [], busiest = s.months.map((m, i) => ({ ...m, i })).sort((a, b) => b.min - a.min)[0]
  single.push({
    key: 'time', title: t('p.time'), subject: 'time', node: (
      <>
        <Hero label={t('time.head')} value={num(Math.floor(s.min / 60))} unit={t('h')} note={<>{daysLine(s)}{prev && <><br />{versus(s.min, prev.min, hm, year)}</>}</>} />
        <Windows months={s.months} label={s.months.map((m, i) => `${monthName(i)} ${hm(m.min)}`).join(', ')} />
        {s.months.filter((m) => m.n).length > 1 && <p className="p-foot">{t('time.big', { month: monthName(busiest.i) })}</p>}
      </>
    ),
  })
  const d = s.delay
  single.push({
    key: 'delays', title: t('p.delays'), tone: 'deep', subject: d?.late.length ? 'delays' : undefined, node: d ? (
      <>
        <Hero label={t('delay.head')} value={hm(d.total)} note={t('delay.note', { late: d.late.length, n: d.known })} />
        <Board legs={d.late} />
        <dl className="p-three"><div><dt>{t('delay.ontime')}</dt><dd>{Math.round(d.onTime * 100)}<span>%</span></dd></div><div><dt>{t('delay.worst')}</dt><dd>{d.worst ? hm(d.worst.delay!) : t('delay.none')}</dd></div><div><dt>{t('delay.aboard')}</dt><dd>{num(d.hours / 60)}<span>{t('h')}</span></dd></div></dl>
        {p.lookups > 0 ? <button className="p-btn" onClick={p.onLookUp}>{t('delay.lookMore', { n: p.lookups })}</button> : d.lines.length > 1 && d.lines[0].avg >= 1 && <p className="p-foot">{t('delay.line', { airline: airlineName(d.lines[0].key), time: hm(d.lines[0].avg) })}</p>}
      </>
    ) : (
      <>
        <h2 className="p-title">{t('p.delays')}</h2>
        <Board legs={[]} />
        <p className="p-ask">{t('delay.ask')} {p.lookups > 0 ? t('delay.askLook', { n: p.lookups }) : t('delay.askType')}</p>
        <button className="p-btn" onClick={p.lookups > 0 ? p.onLookUp : p.onLogbook}>{p.lookups > 0 ? t('delay.look') : t('openLog')}</button>
      </>
    ),
  })
  const m = s.money
  single.push({
    key: 'money', title: t('p.money'), subject: m ? 'money' : undefined, node: m ? (
      <>
        <Hero label={t('money.head')} value={cash(m.total, p.currency)} note={m.priced < s.legs.length ? t('money.found', { priced: m.priced, n: s.legs.length }) : versus(m.total, prev?.money?.priced === prev?.legs.length ? prev?.money?.total : undefined, (n) => cash(n, p.currency), year)} />
        <Receipt stats={s} currency={p.currency} />
        <p className="p-foot">{m.perHour >= 1 && t('money.hour', { cost: cash(m.perHour, p.currency) })}{s.lost - s.refunded > 1 && ` ${t('money.lost', { cost: cash(s.lost - s.refunded, p.currency) })}`}</p>
      </>
    ) : (
      <>
        <h2 className="p-title">{t('p.money')}</h2>
        <TornPass />
        <p className="p-ask">{t('money.ask')}</p>
        <button className="p-btn" onClick={p.onLogbook}>{t('openLog')}</button>
      </>
    ),
  })
  const topRoute = s.routes[0]
  if (s.airlines.length) single.push({
    key: 'airlines', title: t('p.airlines'), node: (
      <>
        <Hero label={t('line.head')} value={num(s.airlines.length)} unit={t('line.unit', { n: s.airlines.length })} />
        <ol className="p-lines" data-two>{s.airlines.slice(0, 6).map((a) => <li key={a.key}><Wordmark code={a.key} /><span>{num(a.n)}</span></li>)}</ol>
        {topRoute?.n > 1 && <p className="p-foot">{t('line.route', { route: topRoute.key.split('-').map(city).join(' – '), n: topRoute.n })}</p>}
        <ul className="p-tails" style={{ '--n': Math.min(5, s.airlines.length) } as React.CSSProperties} aria-hidden="true">{s.airlines.slice(0, 5).map((a) => <li key={a.key}><AircraftPhoto aircraft="Airbus A320neo" airline={a.key} view="tail" w={600} h={545} metres={7} /></li>)}</ul>
      </>
    ),
  })
  const airports: PageDef = {
    key: 'airports', title: t('p.airports'), node: (
      <>
        <Hero label={t('air.head')} value={num(codes.length)} unit={t('air.unit', { n: codes.length })} note={versus(codes.length, prev?.airports.length, String, year)} />
        <ol className="p-lines">{s.airports.slice(0, phone ? 5 : 6).map((a) => <li key={a.key}><b><i>{flag(airport(a.key)!.country)}</i>{city(a.key)}</b><span>{num(a.n)}</span></li>)}</ol>
        <p className="p-foot">{s.countries.length > 5 ? t('air.more', { list: listOf(s.countries.slice(0, 5).map(countryName)), n: s.countries.length - 5 }) : listOf(s.countries.map(countryName))}</p>
      </>
    ),
  }
  if (s.seats.known) {
    const [kind, n] = (Object.entries(s.seats).filter(([k]) => /window|middle|aisle/.test(k)) as [string, number][]).sort((a, b) => b[1] - a[1])[0]
    single.push({
      key: 'seats', title: t('p.seats'), node: (
        <>
          {n > s.seats.known / 2 && n > 1 ? <Hero label={t('seat.head')} value={t(`seat.${kind as 'window'}`)} note={t('seat.known', { k: n, n: s.seats.known })} /> : <Hero label={t('seat.mixed')} value={num(s.seats.known)} />}
          <Cabin seats={s.seats.list} />
          <dl className="p-three">{(['window', 'middle', 'aisle'] as const).map((k) => <div key={k}><dt>{t(`seat.${k}`)}</dt><dd>{s.seats[k]}</dd></div>)}</dl>
        </>
      ),
    })
  }
  if (s.grounded.length) {
    const net = s.lost - s.refunded
    single.push({
      key: 'grounded', title: t('p.grounded'), node: (
        <>
          <Hero label={t('off.head')} value={num(s.grounded.length)} unit={t('off.unit', { n: s.grounded.length })} />
          <TornPass flight={s.grounded[0]} />
          <ul className="p-list">{s.grounded.slice(0, 3).map((f) => <li key={f.id}><b>{city(f.from)} → {city(f.to)}</b><span>{t(f.status!)}, {shortDate(f.date)}</span></li>)}</ul>
          <p className="p-foot">{s.lost > 0 ? (net > 1 ? t('off.lost', { cost: cash(net, p.currency) }) : t('off.back')) : t('off.note')}</p>
        </>
      ),
    })
  }
  // Facing pages come in twos. The airports are on the stamps too, so theirs is the page that gives way.
  if (phone || single.length % 2) single.splice(3, 0, airports)
  pages.push(...single.splice(0, 2))

  const star = s.aircraft.find((a) => typeOf(a.key))
  if (star) spread('aircraft', t('p.aircraft'), {
    subject: s.aircraft[0] === star ? 'aircraft' : undefined,
    art: <AircraftPhoto className="p-star" aircraft={star.key} airline={flownWith(s, star.key)} view="front" w={1800} h={860} />,
    left: <header className="p-head"><h2>{t('open.most')}</h2><div className="p-type">{star.key.split(/ (?=\S*\d)/).slice(0, 2).map((x) => <Stretch key={x} text={x} room={phone ? 34.8 : 36} size={9.5} />)}</div><p className="p-note">{listOf([onlyWith(s, star.key) && airlineName(onlyWith(s, star.key)!), t('flights', { n: star.n })].filter((x): x is string => !!x))}</p></header>,
    right: <div className="p-corner"><p className="p-note">{s.tails[0] ? t('craft.tail', { tail: s.tails[0].key, n: s.tails[0].n }) : `${t('craft.head')} ${num(s.aircraft.length)} ${t('craft.unit', { n: s.aircraft.length })}.`}</p><button className="p-btn" onClick={p.onHangar}>{t('hangar.open')}</button></div>,
  })
  pages.push(...single.splice(0, 2))
  pages.push(...single)
  spread('stamps', t('p.stamps'), {
    art: <Stamps stats={s} phone={phone} />,
    left: <h2 className="p-title">{t('p.stamps')}</h2>,
    right: <p className="p-where">{num(codes.length)} {t('air.unit', { n: codes.length })}, {t('countries', { n: s.countries.length })}</p>,
  })
  if (s.longest && s.shortest && s.shortest.km < s.longest.km * 0.97) for (const [side, title, leg] of [['l', 'ext.long', s.longest], ['r', 'ext.short', s.shortest]] as const) pages.push({
    key: `extremes-${side}`, title: t('p.extremes'), tone: 'deep', node: <><Alone p={p} leg={leg} phone={phone} /><Ends title={t(title)} leg={leg} units={units} part={leg.km / s.longest.km} /></>,
  })
  const end: PageDef = {
    key: 'end', title: t('bar.share'), tone: 'deep', subject: 'distance', node: (
      <div className="p-end">
        <p className="p-name">{year === 'All' ? t('film.endAll') : t('film.end', { year })}</p>
        {phone ? <Print p={p} /> : <Credits legs={s.legs} />}
        <div className="row"><button className="btn primary big" onClick={p.onShare}><Icon name="share" size={18} />{t('film.share')}</button><button className="btn quiet big" onClick={p.onAgain}>{t('film.again')}</button></div>
      </div>
    ),
  }
  if (!phone) pages.push({ key: 'print', title: t('bar.share'), tone: 'deep', subject: 'distance', node: <Print p={p} /> })
  pages.push(end)
  return pages
}
