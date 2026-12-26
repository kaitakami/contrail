import { useSyncExternalStore } from 'react'
import { firstLang, type Lang } from './i18n.ts'
import { fingerprint, sameFlight, type Update } from './merge.ts'
import { homeCurrency } from './money.ts'
import { byDate, today, type Units } from './stats.ts'
import type { Passport } from './sync.ts'
import type { Flight, Found } from './types.ts'

interface State { flights: Flight[]; name: string; units: Units; currency: string; removed: Pick<Flight, 'date' | 'from' | 'to' | 'number'>[]; ignored: string[]; lang: Lang; /** Follows the system unless chosen */ look: 'auto' | 'day' | 'night'; /** What the account held when this device last agreed with it. Saved with the rest, so the two never drift apart. */ synced?: { user: string; base: Passport } }
const KEY = 'contrail:v1'
const initial: State = { flights: [], name: '', units: /-(US|GB|LR|MM)$/.test(navigator.language) ? 'mi' : 'km', currency: homeCurrency(), removed: [], ignored: [], lang: firstLang(), look: 'auto' }

let state: State = initial
try { state = { ...initial, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* unreadable storage starts fresh */ }
const listeners = new Set<() => void>()

// Another tab saved something. Without this, this one would write its old copy over it.
addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) try { state = { ...initial, ...JSON.parse(e.newValue) }; listeners.forEach((l) => l()) } catch { /* not ours */ } })

export const onChange = (l: () => void) => void listeners.add(l)
export const current = () => state
export const useStore = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state)
export function update(patch: Partial<State>) {
  state = { ...state, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* private mode: keep going in memory */ }
  listeners.forEach((l) => l())
}

export function addFlights(found: Found[], updates: Update[] = []) {
  let flights = state.flights.map((f) => updates.find((u) => u.flight.id === f.id)?.flight ?? f)
  for (const { pnr, flag, seen: _s, origin: _o, notice: _n, ...rest } of found) {
    const status = rest.status ?? (flag === 'canceled' ? 'canceled' : flag === 'rebooked' ? 'changed' : undefined)
    const fresh: Flight = { ...rest, status, booking: rest.booking ?? fingerprint(pnr), id: crypto.randomUUID() }
    if (!flights.some((x) => sameFlight(x, fresh))) flights = [...flights, fresh]
  }
  // Adding a flight back clears the note that it was removed.
  update({ flights: flights.sort(byDate), removed: state.removed.filter((r) => !flights.some((f) => sameFlight(f, r))) })
}

export const saveFlight = (f: Flight) => update({ flights: [...state.flights.filter((x) => x.id !== f.id), f].sort(byDate) })

/** Remembers what was removed, so the next import doesn't quietly bring it back. */
export function removeFlight(id: string): () => void {
  const before = state
  const f = state.flights.find((x) => x.id === id)
  if (f) update({ flights: state.flights.filter((x) => x !== f), removed: [...state.removed, { date: f.date, from: f.from, to: f.to, number: f.number }] })
  return () => update({ flights: before.flights, removed: before.removed })
}

const DEMO = `01-09 AM 649 SFO MEX 00:55 06:55 Boeing 737-800|01-18 AM 648 MEX SFO 19:10 22:05 Boeing 737-800|02-06 UA 1175 SFO HNL 08:30 12:15 Boeing 777-200|02-12 UA 1509 HNL SFO 21:50 04:55 Boeing 777-200|03-14 AC 739 SFO YYZ 08:00 15:55 Airbus A220-300|03-19 AC 737 YYZ SFO 18:40 21:15 Airbus A220-300|04-22 UA 837 SFO NRT 11:05 14:25 Boeing 777-300ER|04-29 NH 859 HND HKG 08:55 12:25 Boeing 787-9|05-06 UA 862 HKG SFO 11:40 09:15 Boeing 777-300ER|06-11 DL 1143 SFO JFK 07:00 15:35 Boeing 757-200|06-15 DL 669 JFK SFO 19:25 23:05 Boeing 757-200|07-18 VS 20 SFO LHR 16:35 10:55 Airbus A350-1000|07-24 BA 478 LHR BCN 08:10 11:20 Airbus A320neo|08-02 VY 6300 BCN LIS 09:40 10:45 Airbus A320|08-09 TP 237 LIS SFO 10:05 13:55 Airbus A330-900|09-25 AM 651 SFO MEX 12:40 18:45 Boeing 737-800|09-30 CM 239 MEX PTY 13:15 17:55 Boeing 737-800|10-04 CM 382 PTY SFO 18:20 23:55 Boeing 737-900|11-24 AS 1188 SFO SEA 07:15 09:25 Boeing 737-900|11-29 AS 1077 SEA SFO 18:00 20:15 Boeing 737-900`
// seat | delay | price, in the order above
const EXTRA = `14A 12 118|14A -8 118|22F 0 186|21A 34 186|12C 71 164|9A -14 164|31K 26 612|11A 5 238|34A 48 574|18F 9 201|7A 132 201|42A 17 433|15F 0 96|23A 96 74|26K -21 398|10A 22 131|8F 41 244|19A 3 244|5A 0 89|6F 58 89`.split('|').map((r) => r.split(' '))

export function demoFlights(): Flight[] {
  const year = +today().slice(0, 4)
  const rows = DEMO.split('|').map((r) => r.split(' '))
  const make = (y: number, list: string[][]) => list.map(([d, airline, number, from, to, depTime, arrTime, ...plane], i) => ({ id: `demo-${y}-${i}`, date: `${y}-${d}`, airline, number, from, to, depTime, arrTime, aircraft: plane.join(' '),
    ...(y === year ? { seat: EXTRA[i][0], delay: +EXTRA[i][1], delaySource: 'record' as const, price: { amount: +EXTRA[i][2], currency: 'USD' } } : {}) }))
  const base = { from: 'SFO', aircraft: 'Boeing 737-800' }
  return [
    { ...base, id: 'demo-x', date: `${year}-05-22`, airline: 'AS', number: '1246', to: 'SEA', status: 'canceled', price: { amount: 142, currency: 'USD' }, refund: { amount: 142, currency: 'USD' } },
    { ...base, id: 'demo-y', date: `${year}-09-24`, airline: 'AM', number: '649', to: 'MEX', status: 'changed', price: { amount: 38, currency: 'USD' } },
    ...make(year - 1, rows.filter((_, i) => [0, 1, 4, 5, 9, 10, 15].includes(i))), ...make(year, rows)]
}
