import type { Record_ } from '../../server/records.ts'
import { airport } from './airports.ts'
import { today } from './stats.ts'
import type { Flight } from './types.ts'

const US = new Set(['US', 'PR', 'VI', 'GU'])
/** Months are published about two months late. */
const published = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10) }

export const canLookUp = (f: Flight) =>
  !!f.airline && !!f.number && !f.status && f.date >= '2018-01-01' && f.date < published() && f.date <= today() && US.has(airport(f.from)?.country ?? '') && US.has(airport(f.to)?.country ?? '') && f.delaySource !== 'record' && f.delaySource !== 'you'

export async function lookUp(flights: Flight[], onState: (s: { megabytes: number; done: number; total: number }) => void, signal: AbortSignal): Promise<Flight[]> {
  const res = await fetch('./api/records', { method: 'POST', headers: { 'content-type': 'application/json' }, signal, body: JSON.stringify({ flights: flights.map(({ id, date, airline, number, from, to }) => ({ id, date, airline, number, from, to })) }) })
  if (!res.ok || !res.body) throw new Error('The lookup was refused. Reload the page and try again.')
  const rows: Record_[] = []
  let buf = '', finished = false
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += value
    const lines = buf.split('\n')
    buf = lines.pop()!
    for (const l of lines) {
      const m = JSON.parse(l)
      if (m.type === 'error') throw new Error(m.message)
      if (m.type === 'status') onState(m)
      if (m.type === 'records') rows.push(...m.rows)
      if (m.type === 'done') finished = true
    }
  }
  if (!finished) throw new Error('The connection dropped. What was downloaded is kept, so trying again is quicker.')
  return flights.flatMap((f): Flight[] => {
    const r = rows.find((x) => x.id === f.id)
    if (!r) return []
    if (r.canceled) return f.confirmed ? [] : [{ ...f, status: 'canceled' as const }]
    return [{ ...f, delay: r.delay ?? f.delay, delaySource: 'record' as const, tail: f.tail ?? r.tail, minutes: r.minutes ?? f.minutes, depTime: f.depTime ?? r.depTime, arrTime: f.arrTime ?? r.arrTime }]
  })
}
