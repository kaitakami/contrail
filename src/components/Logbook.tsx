import { airlineName } from '../lib/airlines.ts'
import { airport } from '../lib/airports.ts'
import { route, t } from '../lib/i18n.ts'
import type { Issue } from '../lib/merge.ts'
import { cash } from '../lib/money.ts'
import { dist, hm, LATE, monthName, shortDate, today, toLeg, type Units } from '../lib/stats.ts'
import type { Flight } from '../lib/types.ts'
import { Mark } from './Mark.tsx'
import { Icon } from './Icons.tsx'

const city = (c: string) => airport(c)!.city

const way = (f: { from: string; to: string }) => route(city(f.from), city(f.to))

export function Issues({ issues, onTook, onAdd, onIgnore }: { issues: Issue[]; onTook: (other: Flight) => void; onAdd: (i: Issue) => void; onIgnore: (id: string) => void }) {
  if (!issues.length) return null
  return (
    <section className="issues" aria-label={t('issue.head')}>
      <h3>{t('issue.head')}</h3>
      <ul>
        {issues.slice(0, 3).map((i) => {
          const same = i.a.from === i.b.from && i.a.to === i.b.to
          const name = (f: Flight) => (same ? f.depTime ?? `${f.airline ?? ''} ${f.number ?? ''}`.trim() : city(f.to))
          return (
            <li key={i.id}>
              {i.kind === 'overlap'
                ? <p><b>{t('issue.two', { date: shortDate(i.a.date) })}</b> {same ? t('issue.twice', { a: way(i.a) }) : t('issue.twoText', { a: way(i.a), b: way(i.b) })}</p>
                : <p><b>{t('issue.how', { city: city(i.b.from) })}</b> {t('issue.howText', { a: city(i.a.to), d1: shortDate(i.a.date), b: city(i.b.from), d2: shortDate(i.b.date) })}</p>}
              <div className="row">
                {i.kind === 'overlap'
                  ? <><button className="btn quiet" onClick={() => onTook(i.b)}>{name(i.a)}</button><button className="btn quiet" onClick={() => onTook(i.a)}>{name(i.b)}</button><button className="btn plain" onClick={() => onIgnore(i.id)}>{t('issue.both')}</button></>
                  : <><button className="btn quiet" onClick={() => onAdd(i)}>{t('issue.add')}</button><button className="btn plain" onClick={() => onIgnore(i.id)}>{t('issue.ground')}</button></>}
              </div>
            </li>
          )
        })}
      </ul>
      {issues.length > 3 && <p className="fine">{t('issue.rest', { n: issues.length - 3 })}</p>}
    </section>
  )
}

export function Logbook({ flights, units, onEdit }: { flights: Flight[]; units: Units; onEdit?: (f: Flight) => void }) {
  const now = today()
  const groups = new Map<string, Flight[]>()
  for (const f of [...flights].reverse()) { const k = f.date.slice(0, 7); groups.set(k, [...(groups.get(k) ?? []), f]) }
  const years = new Set(flights.map((f) => f.date.slice(0, 4))).size
  return (
    <div className="log">
      {[...groups].map(([k, list]) => (
        <section key={k}>
          <h3>{monthName(+k.slice(5) - 1)}{years > 1 && ` ${k.slice(0, 4)}`}</h3>
          <ul>
            {list.map((f) => {
              const l = toLeg(f), late = !f.status && (f.delay ?? 0) >= LATE
              return (
                <li key={f.id} data-ahead={f.date > now || undefined} data-off={f.status}>
                  <time dateTime={f.date}>{+f.date.slice(8)}</time>
                  <Mark code={f.airline} />
                  <div className="l-route"><b>{way(f)}</b><small>{[f.airline && airlineName(f.airline) + (f.number ? ` ${f.number}` : ''), f.aircraft, f.seat && t('seatNo', { seat: f.seat })].filter(Boolean).join(', ') || `${f.from} → ${f.to}`}</small></div>
                  <div className="l-codes"><span>{f.from}</span><i /><span>{f.to}</span><small>{f.depTime && f.arrTime ? `${f.depTime} – ${f.arrTime}` : '\u00a0'}</small></div>
                  <div className="l-nums"><b>{f.status ? t(f.status) : f.date > now ? t('upcoming') : hm(l.min)}</b>{late ? <small className="late">{t('late', { time: hm(f.delay!) })}</small> : !f.status && <small>{dist(l.km, units)} {units}</small>}</div>
                  <div className="l-price">{f.price && cash(f.price.amount, f.price.currency)}</div>
                  {onEdit && <button className="round small" aria-label={t('editOf', { route: way(f), date: shortDate(f.date) })} onClick={() => onEdit(f)}><Icon name="pencil" size={15} /></button>}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
