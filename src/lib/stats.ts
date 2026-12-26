import { airport, distanceKm, estimateMinutes, minutesFromTimes } from './airports.ts'
import { locale, num, t } from './i18n.ts'
import { convert, type Rates } from './money.ts'
import type { Flight, Money } from './types.ts'

export interface Count { key: string; n: number }
export interface Leg extends Flight { km: number; min: number }
export interface Visit { code: string; date: string }

export interface Stats {
  legs: Leg[]
  km: number
  min: number
  airports: Count[]
  countries: string[]
  airlines: Count[]
  routes: Count[]
  aircraft: Count[]
  months: { min: number; n: number }[]
  longest?: Leg
  shortest?: Leg
  /** Didn't fly: canceled or swapped for another flight */
  grounded: Flight[]
  delay?: { total: number; worst?: Leg; late: Leg[]; hours: number; known: number; onTime: number; lines: { key: string; avg: number; n: number }[] }
  money?: { total: number; priced: number; top: { leg: Leg; cost: number }[]; perHour: number; lines: { key: string; cost: number }[] }
  /** Paid for flights that never happened, and what came back */
  lost: number
  refunded: number
  seats: { window: number; middle: number; aisle: number; known: number; list: string[] }
  /** The same physical aircraft, more than once */
  tails: Count[]
  /** First arrival at each airport, in order */
  visits: Visit[]
}

const count = (keys: (string | undefined)[]): Count[] => {
  const m = new Map<string, number>()
  for (const k of keys) if (k) m.set(k, (m.get(k) ?? 0) + 1)
  return [...m].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n)
}

export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) }
export const byDate = (a: Flight, b: Flight) => a.date.localeCompare(b.date) || (a.depTime ?? '').localeCompare(b.depTime ?? '')

export function toLeg(f: Flight): Leg {
  const a = airport(f.from)!, b = airport(f.to)!
  const km = distanceKm(a, b)
  return { ...f, km, min: f.minutes ?? minutesFromTimes(a, b, f.date, f.depTime, f.arrTime) ?? estimateMinutes(km) }
}

/** Late by 15 minutes or more is what airlines and regulators call delayed. */
export const LATE = 15

const seatKind = (seat?: string, wide?: boolean) => {
  const c = seat?.match(/^\d{1,2}([A-L])$/)?.[1]
  if (!c) return undefined
  if (wide) return 'AKL'.includes(c) ? 'window' : 'CDGH'.includes(c) ? 'aisle' : 'middle'
  return 'AF'.includes(c) ? 'window' : 'CD'.includes(c) ? 'aisle' : 'middle'
}
export const isWide = (aircraft?: string) => /7[4678]7|A3[03458]0|MD-?11/.test(aircraft ?? '')

export function summarize(all: Flight[], currency = 'USD', rates?: Rates): Stats {
  const known = all.filter((f) => airport(f.from) && airport(f.to))
  const grounded = known.filter((f) => f.status).sort(byDate)
  const legs = known.filter((f) => !f.status).map(toLeg).sort(byDate)
  const cost = (m: Money | undefined, date: string) => (m ? convert(m, currency, date, rates) : undefined)
  const months = Array.from({ length: 12 }, () => ({ min: 0, n: 0 }))
  const visits: Visit[] = []
  const seen = new Set<string>()
  for (const l of legs) {
    const m = months[+l.date.slice(5, 7) - 1]
    m.min += l.min
    m.n++
    if (!seen.has(l.to)) { seen.add(l.to); visits.push({ code: l.to, date: l.date }) }
  }
  const bySize = [...legs].sort((a, b) => b.km - a.km)
  const timed = legs.filter((l) => l.delay !== undefined)
  const late = timed.filter((l) => l.delay! >= LATE).sort((a, b) => b.delay! - a.delay!)
  const byLine = <T,>(rows: T[], line: (r: T) => string | undefined) => [...Map.groupBy(rows, line)].filter((e): e is [string, T[]] => !!e[0])
  const priced = legs.map((leg) => ({ leg, cost: cost(leg.price, leg.date) })).filter((p): p is { leg: Leg; cost: number } => p.cost !== undefined).sort((a, b) => b.cost - a.cost)
  const total = priced.reduce((s, p) => s + p.cost, 0)
  const sum = (pick: (f: Flight) => Money | undefined) => grounded.reduce((s, f) => s + (cost(pick(f), f.date) ?? 0), 0)
  const seats = { window: 0, middle: 0, aisle: 0, known: 0, list: [] as string[] }
  for (const l of legs) { const k = seatKind(l.seat, isWide(l.aircraft)); if (k) { seats[k as 'window']++; seats.known++; seats.list.push(l.seat!) } }
  return {
    legs, months, visits,
    km: legs.reduce((s, l) => s + l.km, 0),
    min: legs.reduce((s, l) => s + l.min, 0),
    airports: count(legs.flatMap((l) => [l.from, l.to])),
    countries: [...new Set(legs.flatMap((l) => [airport(l.from)!.country, airport(l.to)!.country]))],
    airlines: count(legs.map((l) => l.airline)),
    routes: count(legs.map((l) => [l.from, l.to].sort().join('-'))),
    aircraft: count(legs.map((l) => l.aircraft)),
    longest: bySize[0], shortest: bySize.at(-1),
    grounded, seats, tails: count(legs.map((l) => l.tail)).filter((t) => t.n > 1),
    delay: timed.length ? {
      total: late.reduce((s, l) => s + l.delay!, 0), worst: late[0], late, hours: late.reduce((s, l) => s + l.min, 0), known: timed.length, onTime: (timed.length - late.length) / timed.length,
      lines: byLine(timed, (l) => l.airline).map(([key, ls]) => ({ key, n: ls.length, avg: ls.reduce((s, l) => s + Math.max(0, l.delay!), 0) / ls.length })).sort((a, b) => b.avg - a.avg),
    } : undefined,
    money: priced.length ? {
      total, priced: priced.length, top: priced, perHour: total / (priced.reduce((s, p) => s + p.leg.min, 0) / 60),
      lines: byLine(priced, (p) => p.leg.airline).map(([key, ps]) => ({ key, cost: ps.reduce((s, p) => s + p.cost, 0) })).sort((a, b) => b.cost - a.cost),
    } : undefined,
    lost: sum((f) => f.price), refunded: sum((f) => f.refund),
  }
}

export type Units = 'km' | 'mi'
export const dist = (km: number, u: Units) => num(u === 'mi' ? km * 0.621371 : km)
export const hm = (min: number) => { const m = Math.round(min); return m >= 60 ? t('hm', { h: Math.floor(m / 60), m: m % 60 }) : t('mm', { m }) }
const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + 'T00:00Z').toLocaleDateString(locale, { ...o, timeZone: 'UTC' })
export const shortDate = (d: string) => day(d, { day: 'numeric', month: 'short' })
export const stampDate = (d: string) => day(d, { day: /^(ja|ko|zh)/.test(locale) ? 'numeric' : '2-digit', month: 'short', year: 'numeric' }).toUpperCase()
export const monthName = (i: number, month: 'long' | 'short' | 'narrow' = 'long') => day(`2020-${String(i + 1).padStart(2, '0')}-01`, { month })
