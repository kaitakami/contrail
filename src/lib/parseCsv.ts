import { parseCsv } from './csv.ts'
import { findAirline } from './airlines.ts'
import { airport } from './airports.ts'
import type { Found } from './types.ts'

// Header spellings used by Flighty, myFlightradar24, OpenFlights and hand-made sheets.
const COLUMNS = {
  date: ['date', 'departure date', 'flight date', 'fecha'],
  from: ['from', 'origin', 'departure airport', 'dep', 'departure', 'origen'],
  to: ['to', 'destination', 'arrival airport', 'arr', 'arrival', 'destino'],
  flight: ['flight number', 'flight_number', 'flight', 'flight no', 'vuelo'],
  airline: ['airline', 'carrier', 'aerolinea'],
  depTime: ['dep time', 'departure time', 'gate departure (scheduled)', 'take off (scheduled)'],
  arrTime: ['arr time', 'arrival time', 'gate arrival (scheduled)', 'landing (scheduled)'],
  arrActual: ['gate arrival (actual)', 'landing (actual)'],
  aircraft: ['aircraft type name', 'aircraft', 'plane', 'aircraft type'],
  tail: ['tail number', 'registration', 'tail'],
  seat: ['seat', 'seat number'],
  cabin: ['cabin class', 'flight class', 'class', 'cabin'],
  price: ['price', 'cost', 'fare', 'amount paid', 'precio'],
  currency: ['currency', 'moneda'],
  canceled: ['canceled', 'cancelled'],
  duration: ['duration'],
  delay: ['delay'],
  status: ['status'],
}
const FR24_CLASS: Record<string, string> = { '1': 'Economy', '2': 'Business', '3': 'First', '4': 'Premium economy', '5': 'Private' }
const OPENFLIGHTS_CLASS: Record<string, string> = { Y: 'Economy', P: 'Premium economy', C: 'Business', F: 'First' }

const code = (s: string) => {
  const c = s.match(/\(([A-Z]{3})\b/)?.[1] ?? s.trim().toUpperCase().match(/^[A-Z]{3,4}$/)?.[0] ?? s.match(/\b[A-Z]{3}\b/)?.[0]
  return airport(c)?.iata
}
const clock = (s?: string) => s?.match(/(?:^|[T ])(\d\d:\d\d)/)?.[1]

/** Finds the table in an answer from an assistant, with or without chat around it. Reads CSV and Markdown. */
export function readTable(text: string): string | undefined {
  const lines = text.split(/\r?\n/), names = (l: string) => l.toLowerCase().split(/[,;\t|]/).map((c) => c.replace(/["*]/g, '').trim())
  const top = lines.findIndex((l) => ['date', 'from', 'to'].every((n) => names(l).includes(n)))
  if (top < 0) return undefined
  const rest = lines.slice(top), end = rest.findIndex((l) => !l.trim() || l.trim().startsWith('```')), rows = end < 0 ? rest : rest.slice(0, end)
  if (!rows[0].trim().startsWith('|')) return rows.map((l) => l.trim()).join('\n')
  return rows.filter((l) => !/^[\s|:-]+$/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()).join('\t')).join('\n')
}

export function parseFlightCsv(text: string, origin: string): Found[] {
  const rows = parseCsv(text)
  if (!rows.length) return []
  const heads = Object.keys(rows[0])
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([k, names]) => [k, names.map((n) => heads.find((h) => h.toLowerCase() === n)).find(Boolean)])) as Partial<Record<keyof typeof COLUMNS, string>>
  if (!col.date || !col.from || !col.to) throw new Error('This CSV needs at least Date, From and To columns.')
  const out: Found[] = []
  for (const r of rows) {
    const get = (k: keyof typeof COLUMNS) => (col[k] ? r[col[k]!] || undefined : undefined)
    const date = get('date')?.match(/^\d{4}-\d\d-\d\d/)?.[0]
    const from = code(get('from') ?? ''), to = code(get('to') ?? '')
    if (!date || !from || !to || from === to) continue
    const flight = (get('flight') ?? '').toUpperCase().replace(/[\s-]/g, '').match(/^([A-Z]{3}|[A-Z]{2}|[A-Z]\d|\d[A-Z])?0*(\d{1,4})[A-Z]?$/)
    const named = get('airline')
    const airline = findAirline(flight?.[1])?.iata ?? findAirline(named)?.iata ?? findAirline(named?.match(/\((\w{2})\//)?.[1])?.iata ?? findAirline(named?.replace(/\s*\(.*/, ''))?.iata
    const sched = get('arrTime'), actual = get('arrActual')
    const late = sched && actual ? Math.round((Date.parse(actual) - Date.parse(sched)) / 6e4) : /^-?\d{1,4}$/.test(get('delay') ?? '') ? +get('delay')! : NaN
    const status = get('status')?.toLowerCase()
    const dur = get('duration')?.match(/^(\d{1,2}):(\d\d)/)
    const minutes = dur ? +dur[1] * 60 + +dur[2] : 0
    const cabin = get('cabin')
    const paid = parseFloat((get('price') ?? '').replace(/[^\d.]/g, '')) || 0
    out.push({
      date, from, to, airline: airline ?? flight?.[1]?.slice(0, 2), number: flight?.[2],
      depTime: clock(get('depTime')), arrTime: clock(sched),
      aircraft: get('aircraft')?.replace(/\s*\([A-Z0-9-]*\)\s*$/, '') || undefined,
      tail: get('tail'), seat: get('seat'),
      cabin: cabin && (FR24_CLASS[cabin] ?? OPENFLIGHTS_CLASS[cabin] ?? cabin[0].toUpperCase() + cabin.slice(1).toLowerCase().replace(/_/g, ' ')),
      delay: Number.isFinite(late) ? late : undefined, delaySource: Number.isFinite(late) ? 'app' : undefined, minutes: minutes || undefined,
      price: paid ? { amount: paid, currency: /^[A-Z]{3}$/.test(get('currency') ?? '') ? get('currency')! : 'USD' } : undefined,
      flag: /^(true|yes|1)$/i.test(get('canceled') ?? '') || /^cancell?ed$/.test(status ?? '') ? 'canceled' : status === 'changed' ? 'rebooked' : undefined, origin,
    })
  }
  return out
}
