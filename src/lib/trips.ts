import { airport } from './airports.ts'
import type { Leg } from './stats.ts'

export interface Trip { id: string; legs: Leg[]; /** Airports in the order they were reached, starting where it began */ stops: string[]; /** Cities stayed in, or the far point of a trip without a night away */ places: string[]; km: number; min: number }

const city = (code: string) => { const a = airport(code)!; return `${a.city}|${a.country}` }
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5

/** The city most flights touch. On a tie, the one the first flight left from. */
export function homeCity(legs: Leg[]): string {
  const n = new Map<string, number>()
  for (const l of legs) for (const c of [l.from, l.to]) n.set(city(c), (n.get(city(c)) ?? 0) + 1)
  return [...n].reduce((best, x) => (x[1] > best[1] ? x : best), ['', 0] as [string, number])[0]
}

/** Splits flights, in order, into journeys that run from leaving home to getting back. Trains and drives in between don't end one. */
export function tripsOf(legs: Leg[]): Trip[] {
  const home = homeCity(legs)
  const groups: Leg[][] = []
  for (const l of legs) {
    const now = groups.at(-1), last = now?.at(-1)
    const over = !last || city(last.to) === home || city(l.from) === home || (city(last.to) !== city(l.from) && days(last.date, l.date) > 30)
    if (over) groups.push([l])
    else now!.push(l)
  }
  return groups.map((g) => {
    const stops = [g[0].from]
    for (const l of g) { if (stops.at(-1) !== l.from) stops.push(l.from); stops.push(l.to) }
    const away = g.filter((l) => city(l.to) !== home)
    const stayed = away.filter((l) => { const next = g[g.indexOf(l) + 1]; return !next || days(l.date, next.date) >= 1 })
    const far = [...(away.length ? away : g)].sort((a, b) => b.km - a.km)[0]
    return { id: g[0].id, legs: g, stops, places: [...new Set((stayed.length ? stayed : [far]).map((l) => airport(l.to)!.city))], km: g.reduce((s, l) => s + l.km, 0), min: g.reduce((s, l) => s + l.min, 0) }
  })
}
