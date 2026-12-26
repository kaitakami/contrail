// Brings two copies of a passport together. Both are compared with the copy they last agreed on, which tells
// a flight that was removed on one device from a flight that was added on the other.
import { sameFlight } from './merge.ts'
import type { Flight } from './types.ts'

type Gone = Pick<Flight, 'date' | 'from' | 'to' | 'number'>
export interface Passport { flights: Flight[]; name: string; units: 'mi' | 'km'; currency: string; removed: Gone[]; ignored: string[] }

const plain = (x: unknown): unknown => (x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, plain(v)]) : Array.isArray(x) ? x.map(plain) : x)
export const same = (a: unknown, b: unknown) => JSON.stringify(plain(a)) === JSON.stringify(plain(b))

function lists<T>(key: (x: T) => string, base: T[], mine: T[], theirs: T[]): T[] {
  const [b, m, t] = [base, mine, theirs].map((l) => new Map(l.map((x) => [key(x), x])))
  return [...new Set([...t.keys(), ...m.keys()])].flatMap((k) => {
    const was = b.get(k), here = m.get(k), there = t.get(k)
    // Untouched here means the other side decides. An edit always wins over a removal.
    const x = same(here, was) ? there : (here ?? (same(there, was) ? undefined : there))
    return x === undefined ? [] : [x]
  })
}

export function mergePassports(base: Passport | undefined, mine: Passport, theirs: Passport | undefined): Passport {
  if (!theirs) return mine
  const one = <K extends 'name' | 'units' | 'currency'>(k: K): Passport[K] => (base ? (mine[k] === base[k] ? theirs[k] : mine[k]) : theirs[k] || mine[k])
  const flights: Flight[] = [], known = new Set(theirs.flights.map((f) => f.id))
  for (const f of lists((x) => x.id, base?.flights ?? [], mine.flights, theirs.flights)) {
    // The same flight imported on both devices has two ids. Theirs stays and gains what only this one knew.
    const twin = known.has(f.id) ? -1 : flights.findIndex((x) => known.has(x.id) && sameFlight(x, f))
    if (twin < 0) flights.push(f)
    else flights[twin] = { ...f, ...(Object.fromEntries(Object.entries(flights[twin]).filter(([, v]) => v !== undefined)) as unknown as Flight) }
  }
  return {
    flights: flights.sort((a, b) => a.date.localeCompare(b.date) || (a.depTime ?? '').localeCompare(b.depTime ?? '')),
    name: one('name'), units: one('units'), currency: one('currency'),
    removed: lists((x) => `${x.date}${x.from}${x.to}${x.number ?? ''}`, base?.removed ?? [], mine.removed, theirs.removed),
    ignored: lists((x) => x, base?.ignored ?? [], mine.ignored, theirs.ignored),
  }
}
