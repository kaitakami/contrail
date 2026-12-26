import { isAirlineCode } from './airlines.ts'
import { airport, airportByCity, toLocal } from './airports.ts'
import type { Found } from './types.ts'

interface Stamp { epoch?: number; date: string; time?: string }

function stamp(params: string, value: string): Stamp | undefined {
  const m = value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d(Z)?)?/)
  if (!m) return undefined
  const date = `${m[1]}-${m[2]}-${m[3]}`
  if (!m[4]) return { date }
  const time = `${m[4]}:${m[5]}`
  if (m[6]) return { date, time, epoch: Date.parse(`${date}T${time}:00Z`) }
  const tz = params.match(/TZID="?([^;":]+)/)?.[1]
  if (tz) {
    try {
      const guess = Date.parse(`${date}T${time}:00Z`)
      const seen = toLocal(guess, tz)
      return { date, time, epoch: guess + guess - Date.parse(`${seen.date}T${seen.time}:00Z`) }
    } catch { /* a time zone name this browser does not know: keep the wall time */ }
  }
  return { date, time }
}

const unescape = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1')
const FLIGHTY = /\b(flight|vuelo|voo|vol|flug|volo|vlucht)\b|✈|🛫/i

export function parseIcs(ics: string, origin: string): Found[] {
  const text = ics.replace(/\r?\n[ \t]/g, '')
  const out: Found[] = []
  for (const block of text.split('BEGIN:VEVENT').slice(1)) {
    const get = (k: string) => block.match(new RegExp(`^${k}((?:;[^:\\n]*)?):(.*)$`, 'm'))
    const summary = unescape(get('SUMMARY')?.[2] ?? '').trim()
    const place = unescape(get('LOCATION')?.[2] ?? '').trim()
    const notes = unescape(get('DESCRIPTION')?.[2] ?? '')
    const s = get('DTSTART'), e = get('DTEND')
    const start = s && stamp(s[1], s[2]), end = e && stamp(e[1], e[2])
    if (!start) continue

    const num = [...`${summary}\n${notes.slice(0, 600)}`.matchAll(/(?<![A-Z0-9])([A-Z]{2}|[A-Z]\d|\d[A-Z])[ -]?0*([1-9]\d{0,3})(?![A-Za-z0-9:])/g)].find((m) => isAirlineCode(m[1]))
    if (!num && !FLIGHTY.test(summary)) continue

    const codes = (t: string) => [...t.matchAll(/(?<![A-Za-z0-9])[A-Z]{3}(?![A-Za-z0-9])/g)].map((m) => m[0]).filter((c) => airport(c))
    let guessed = false
    let [from, to] = [...new Set(codes(summary))]
    if (!to) {
      // Google Calendar writes "Flight to Tokyo (NH 7)" with the departure airport as the location.
      from = codes(place)[0] ?? from
      const city = summary.match(/(?:\bto|\ba|\bpara|→|➝|✈️?|\bnach|\bà)\s+([\p{L}' .-]+?)\s*(?:\(|$|,|\d|\bon\b)/u)?.[1]
      if (!from && place) from = airportByCity(place.split(/[,(]/)[0])?.iata as string
      const rest = codes(place + ' ' + notes).filter((c) => c !== from)
      to = rest.length === 1 ? rest[0] : (airportByCity(city ?? '')?.iata as string) ?? rest[0]
      guessed = true
    }
    if (!from || !to || from === to) continue
    const dep = start.epoch ? toLocal(start.epoch, airport(from)!.tz) : start
    const arr = end && (end.epoch ? toLocal(end.epoch, airport(to)!.tz) : undefined)
    out.push({
      date: dep.date, depTime: dep.time, arrTime: arr?.time, from, to, airline: num?.[1], number: num?.[2],
      flag: /^STATUS:CANCELLED/m.test(block) ? 'canceled' : guessed || !num ? 'unsure' : undefined, origin: summary || origin,
    })
  }
  return out
}
