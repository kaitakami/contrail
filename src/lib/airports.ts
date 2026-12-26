import raw from '../data/airports.json' with { type: 'json' }

export interface Airport { iata: string; icao: string; name: string; city: string; country: string; lat: number; lon: number; tz: string }

export const airports: Airport[] = (raw as unknown as [string, string, string, string, string, number, number, string][]).map(
  ([iata, icao, name, city, country, lat, lon, tz]) => ({ iata, icao, name, city, country, lat, lon, tz }),
)
const byIata = new Map(airports.map((a) => [a.iata, a]))
let index: { a: Airport; hay: string; city: string }[] | undefined
/** Shows city names in the chosen language. Search still understands the English ones. */
const english = airports.map((a) => a.city)
export function setCityNames(names: Record<string, string>) {
  airports.forEach((a, i) => { a.city = names[english[i]] ?? english[i] })
  index = undefined
}
const byIcao = new Map(airports.map((a) => [a.icao, a]))

export const airport = (code?: string): Airport | undefined => (code ? (byIata.get(code) ?? byIcao.get(code)) : undefined)

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** The main airport is not always the first alphabetically among a city's large ones. */
const CITY_MAIN: Record<string, string> = {
  london: 'LHR', paris: 'CDG', 'new york': 'JFK', tokyo: 'HND', chicago: 'ORD', houston: 'IAH', washington: 'IAD', dallas: 'DFW',
  milan: 'MXP', rome: 'FCO', 'mexico city': 'MEX', 'ciudad de mexico': 'MEX', 'sao paulo': 'GRU', 'rio de janeiro': 'GIG',
  'buenos aires': 'EZE', seoul: 'ICN', osaka: 'KIX', shanghai: 'PVG', beijing: 'PEK', bangkok: 'BKK', istanbul: 'IST', moscow: 'SVO',
  berlin: 'BER', stockholm: 'ARN', toronto: 'YYZ', montreal: 'YUL', bogota: 'BOG', cancun: 'CUN', miami: 'MIA', 'los angeles': 'LAX',
}

export function airportByCity(city: string): Airport | undefined {
  const q = fold(city)
  if (!q) return undefined
  return airport(CITY_MAIN[q]) ?? airports.find((_, i) => fold(english[i]) === q)
}

export function searchAirports(q: string, limit = 6): Airport[] {
  const s = fold(q)
  if (!s) return []
  index ??= airports.map((a, i) => ({ a, city: fold(a.city), hay: fold(`${a.city} ${english[i]} ${a.name}`) }))
  const scored: [number, Airport][] = []
  for (const { a, city, hay } of index) {
    const code = a.iata.toLowerCase()
    const score = code === s ? 0 : CITY_MAIN[city] === a.iata && city.startsWith(s) ? 1 : city.startsWith(s) ? 2 : code.startsWith(s) ? 3 : hay.includes(s) ? 4 : -1
    if (score >= 0) scored.push([score, a])
  }
  return scored.sort((x, y) => x[0] - y[0]).slice(0, limit).map(([, a]) => a)
}

const rad = Math.PI / 180
export function distanceKm(a: Airport, b: Airport): number {
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

/** Taxi, climb and descent, then cruise at a typical block speed. */
export const estimateMinutes = (km: number) => Math.round(30 + (km / 830) * 60)

const offsetFormats = new Map<string, Intl.DateTimeFormat>()
export function toLocal(epoch: number, tz: string): { date: string; time: string } {
  let f = offsetFormats.get(tz)
  if (!f) offsetFormats.set(tz, (f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })))
  const p = Object.fromEntries(f.formatToParts(epoch).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}
export function toEpoch(date: string, time: string, tz: string): number {
  const wall = Date.parse(`${date}T${time}:00Z`)
  let t = wall
  for (let i = 0; i < 2; i++) {
    const l = toLocal(t, tz)
    t += wall - Date.parse(`${l.date}T${l.time}:00Z`)
  }
  return t
}

/** Minutes in the air from local times. Undefined when they can't describe this route. */
export function minutesFromTimes(from: Airport, to: Airport, date: string, dep?: string, arr?: string): number | undefined {
  if (!dep || !arr) return undefined
  const est = estimateMinutes(distanceKm(from, to))
  const start = toEpoch(date, dep, from.tz)
  // Crossing the date line can land you a day earlier or up to two days later.
  for (const shift of [0, 1, -1, 2]) {
    const d = new Date(Date.parse(date + 'T00:00:00Z') + shift * 864e5).toISOString().slice(0, 10)
    const m = Math.round((toEpoch(d, arr, to.tz) - start) / 6e4)
    if (m >= est * 0.6 - 10 && m <= est * 1.7 + 60) return m
  }
  return undefined
}
