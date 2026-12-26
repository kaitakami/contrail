import { airport, distanceKm, toEpoch } from './airports.ts'
import type { Key as Text } from './i18n.ts'
import type { Flight, Found } from './types.ts'

const DAY = 864e5
const gapDays = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY
const richness = (f: Found) => (f.flag ? 0 : 10) + (f.depTime ? 2 : 0) + (f.number ? 3 : 0) + (f.aircraft ? 1 : 0) + (f.seat ? 1 : 0)
const stripUndefined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>
type Key = Pick<Flight, 'date' | 'from' | 'to' | 'number'>

export const sameFlight = (a: Key, b: Key) => a.date === b.date && a.from === b.from && a.to === b.to && (!a.number || !b.number || a.number === b.number)

export function fingerprint(pnr?: string): string | undefined {
  if (!pnr) return undefined
  let h = 0x811c9dc5
  for (const c of pnr.toUpperCase()) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
  return h.toString(36)
}

/** Does an email that names no route talk about this flight? */
function concerns(n: Found, f: Key & { airline?: string }, booking?: string): boolean {
  const mine = fingerprint(n.pnr)
  if (mine && booking) return mine === booking && (!n.number || !f.number || n.number === f.number) && (!n.date || f.date >= n.date || gapDays(f.date, n.date) <= 1 || !!n.refund)
  return !!n.number && n.number === f.number && (!n.airline || !f.airline || n.airline === f.airline) && !!n.date && gapDays(n.date, f.date) <= 2
}

/**
 * One trip produces a confirmation, reminders, a boarding pass and a receipt.
 * Collapse them into one flight, keeping the newest facts, and mark bookings that were
 * later canceled or changed so the person can decide.
 */
export function mergeFound(all: Found[]): Found[] {
  const out: Found[] = []
  for (const f of all.filter((f) => !f.notice).sort((a, b) => (a.seen ?? 0) - (b.seen ?? 0))) {
    const same = out.find((o) => {
      if (o.from !== f.from || o.to !== f.to) return false
      const sameNumber = o.number && f.number ? o.number === f.number && (o.airline === f.airline || !o.airline || !f.airline) : undefined
      if (o.date === f.date) return sameNumber !== false
      // A schedule change moves the same booking by a day. A weekly commute is not that.
      return sameNumber === true && !!o.pnr && o.pnr === f.pnr && gapDays(o.date, f.date) <= 1
    })
    if (!same) { out.push({ ...f }); continue }
    const [best, other] = richness(f) >= richness(same) ? [f, same] : [same, f]
    const canceled = f.flag === 'canceled' || (same.flag === 'canceled' && (f.seen ?? 0) <= (same.seen ?? 0))
    const merged = { ...stripUndefined(other), ...stripUndefined(best) } as Found
    merged.flag = canceled ? 'canceled' : best.flag && other.flag ? best.flag : undefined
    merged.seen = Math.max(f.seen ?? 0, same.seen ?? 0) || undefined
    Object.assign(same, merged, { flag: merged.flag })
  }
  for (const n of all.filter((f) => f.notice))
    for (const f of out) if ((n.seen ?? Infinity) >= (f.seen ?? 0) && concerns(n, f, fingerprint(f.pnr))) applyNotice(n, f)
  // The same leg booked again later: a new number that day, or a new day on the same booking.
  for (const a of out)
    for (const b of out)
      if (a !== b && !a.flag && b.flag !== 'canceled' && a.from === b.from && a.to === b.to && a.seen && b.seen && a.seen < b.seen && (a.date === b.date || (a.pnr && a.pnr === b.pnr && gapDays(a.date, b.date) <= 21)))
        a.flag = 'rebooked'
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.depTime ?? '').localeCompare(b.depTime ?? ''))
}

function applyNotice(n: Found, f: Found | Flight) {
  if (n.flag === 'canceled') 'origin' in f ? (f.flag = 'canceled') : (f.status = 'canceled')
  if (n.delay !== undefined && f.delay === undefined) { f.delay = n.delay; f.delaySource = 'email' }
  if (n.refund && !f.refund) { f.refund = n.refund; n.refund = undefined }
}

/** `what` is empty when only bookkeeping changed, which isn't worth showing. */
export interface Update { flight: Flight; what: Text[] }

/** Splits an import into flights that are new and news about flights already in the passport. */
export function reconcile(all: Found[], saved: Flight[], removed: Key[]): { fresh: Found[]; updates: Update[] } {
  const notices = all.filter((f) => f.notice).map((n) => ({ ...n }))
  const merged = mergeFound(all.map((f) => ({ ...f })))
  const fresh = merged.filter((f) => !saved.some((s) => sameFlight(s, f)))
  for (const f of fresh) if (!f.flag && removed.some((r) => sameFlight(r, f))) f.flag = 'removed'
  const updates: Update[] = []
  for (const s of saved) {
    const f = merged.find((m) => sameFlight(s, m))
    const next: Flight = { ...s }
    if (f) {
      const { flag: _f, origin: _o, seen: _s, pnr, notice: _n, ...facts } = f
      for (const [k, v] of Object.entries({ ...facts, booking: fingerprint(pnr) })) if (v !== undefined && (next as any)[k] === undefined) (next as any)[k] = v
      if (f.flag === 'canceled') next.status = 'canceled'
    }
    for (const n of notices) if (concerns(n, s, s.booking)) applyNotice(n, next)
    const moved = !f && s.booking && fresh.find((m) => !m.flag && fingerprint(m.pnr) === s.booking && m.from === s.from && m.to === s.to && gapDays(m.date, s.date) <= 21)
    if (moved) next.status = 'changed'
    if (s.confirmed || s.status) next.status = s.status
    const what = ([
      next.status !== s.status && (next.status === 'canceled' ? 'news.canceled' : 'news.moved'),
      next.delay !== s.delay && 'news.delay', next.price && !s.price && 'news.price', next.refund && !s.refund && 'news.refund',
      ((next.seat && !s.seat) || (next.aircraft && !s.aircraft) || (next.depTime && !s.depTime) || (next.tail && !s.tail)) && 'news.detail',
    ] as (Text | false | undefined)[]).filter((k): k is Text => !!k)
    if (what.length || next.booking !== s.booking) updates.push({ flight: next, what })
  }
  return { fresh, updates }
}

export interface Issue { id: string; kind: 'overlap' | 'gap'; a: Flight; b: Flight }

/** Nobody is on two planes at once, and nobody leaves a city they never reached. */
export function findIssues(flown: Flight[], ignored: string[]): Issue[] {
  const out: Issue[] = []
  for (let i = 0; i + 1 < flown.length; i++) {
    const a = flown[i], b = flown[i + 1]
    const [af, at, bf] = [airport(a.from), airport(a.to), airport(b.from)]
    if (!af || !at || !bf) continue
    const add = (kind: Issue['kind']) => { const id = `${kind}:${a.id}:${b.id}`; if (!ignored.includes(id)) out.push({ id, kind, a, b }) }
    const timed = a.depTime && b.depTime ? toEpoch(b.date, b.depTime, bf.tz) - toEpoch(a.date, a.depTime, af.tz) : undefined
    const air = (distanceKm(af, at) / 950) * 36e5
    if (timed !== undefined ? timed < air : a.date === b.date && a.from === b.from) add('overlap')
    else if (distanceKm(at, bf) > 300) add('gap')
  }
  return out
}
