import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { findIssues, fingerprint, mergeFound, reconcile } from '../src/lib/merge.ts'
import { parseFlightCsv, readTable } from '../src/lib/parseCsv.ts'
import { parseEml, parseMail } from '../src/lib/parseEmail.ts'
import { parseIcs } from '../src/lib/parseIcs.ts'
import { parseBoardingPass, parsePkpass } from '../src/lib/parsePass.ts'
import { toLeg } from '../src/lib/stats.ts'
import { mergePassports, type Passport } from '../src/lib/sync.ts'
import { tripsOf } from '../src/lib/trips.ts'
import type { Found } from '../src/lib/types.ts'

const brief = (fs: Found[]) => fs.map((f) => `${f.date} ${f.airline ?? '??'}${f.number ?? ''} ${f.from}-${f.to}${f.depTime ? ` ${f.depTime}` : ''}${f.arrTime ? `>${f.arrTime}` : ''}${f.flag ? ` [${f.flag}]` : ''}`)
const sent = Date.parse('2026-02-10T12:00:00Z')

test('JSON-LD markup, trailing comma and all', () => {
  const html = `<script type="application/ld+json">[{"@type":"FlightReservation","reservationNumber":"ABC123","reservationFor":{"@type":"Flight","flightNumber":"0110","airline":{"iataCode":"UA"},"departureAirport":{"iataCode":"SFO"},"departureTime":"2026-03-04T20:15:00-08:00","arrivalAirport":{"iataCode":"JFK"},"arrivalTime":"2026-03-05T06:50:00-05:00"},}]</script>`
  assert.deepEqual(brief(parseMail({ html, sent })), ['2026-03-04 UA110 SFO-JFK 20:15>06:50'])
})

test('microdata markup keeps departure and arrival apart', () => {
  const html = `<div itemscope itemtype="http://schema.org/FlightReservation"><meta itemprop="reservationNumber" content="X"/><div itemprop="reservationFor" itemscope><meta itemprop="flightNumber" content="649"/><div itemprop="airline" itemscope><meta itemprop="name" content="Aeroméxico"/><meta itemprop="iataCode" content="AM"/></div><div itemprop="departureAirport" itemscope><meta itemprop="name" content="San Francisco"/><meta itemprop="iataCode" content="SFO"/></div><meta itemprop="departureTime" content="2026-03-04T00:55:00-08:00"/><div itemprop="arrivalAirport" itemscope><meta itemprop="iataCode" content="MEX"/></div></div></div>`
  assert.deepEqual(brief(parseMail({ html, sent })), ['2026-03-04 AM649 SFO-MEX 00:55'])
})

test('a connecting itinerary in a table, issue date ignored', () => {
  const html = `<p>Issued: Tue, Feb 10, 2026. Confirmation ABC123. Total 450.00 USD</p>
  <table><tr><td>Flight 1 of 3 UA1234</td></tr><tr><td>Fri, Mar 06, 2026</td><td>Fri, Mar 06, 2026</td></tr><tr><td>07:00 AM</td><td>12:35 PM</td></tr><tr><td>San Francisco, CA, US (SFO)</td><td>Houston, TX, US (IAH)</td></tr><tr><td>Boeing 737-900</td></tr>
  <tr><td>Flight 2 of 3 UA1092</td></tr><tr><td>Fri, Mar 06, 2026</td><td>Fri, Mar 06, 2026</td></tr><tr><td>02:05 PM</td><td>04:25 PM</td></tr><tr><td>Houston, TX, US (IAH)</td><td>Mexico City, MX (MEX)</td></tr>
  <tr><td>Flight 3 of 3 UA821</td></tr><tr><td>Sun, Mar 15, 2026</td><td>Sun, Mar 15, 2026</td></tr><tr><td>06:00 PM</td><td>09:30 PM</td></tr><tr><td>Mexico City, MX (MEX)</td><td>San Francisco, CA, US (SFO)</td></tr></table>`
  const got = parseMail({ subject: 'eTicket Itinerary and Receipt', from: 'Receipts@united.com', html, sent })
  assert.deepEqual(brief(got), ['2026-03-06 UA1234 SFO-IAH 07:00>12:35', '2026-03-06 UA1092 IAH-MEX 14:05>16:25', '2026-03-15 UA821 MEX-SFO 18:00>21:30'])
  assert.equal(got[0].aircraft, 'Boeing 737-900')
})

test('Spanish itinerary without a year, "20 de marzo de 2026" is not flight DE 2026', () => {
  const text = `Tu reservación está confirmada\nIda\nviernes 20 de marzo de 2026\nVuelo Y4 731\nMEX → TIJ\n08:10 hrs  09:55 hrs\nRegreso\nmartes 24 de marzo\nVuelo Y4 746\nTIJ → MEX\n14:20 hrs 19:35 hrs`
  assert.deepEqual(brief(parseMail({ subject: 'Tu itinerario Volaris', from: 'no-reply@volaris.com', text, sent })), ['2026-03-20 Y4731 MEX-TIJ 08:10>09:55', '2026-03-24 Y4746 TIJ-MEX 14:20>19:35'])
})

test('marketing and unrelated mail yields nothing', () => {
  for (const text of ['Flights from $99! SFO, LAX, JFK and more. Book by March 5. Fly by June 30.', 'Your order AC 1200 ships May 4. THE NEW BAG FOR ALL. Total USD 90.', 'Meeting moved to 10:30 AM 245 Market St, Mar 3'])
    assert.deepEqual(brief(parseMail({ subject: 'Hello', text, sent })), [])
})

test('Gmail "Forward as attachment": one file, many emails', async () => {
  const inner = (n: string, a: string, b: string, d: string) => `From: x@delta.com\r\nSubject: Your trip\r\nDate: Tue, 10 Feb 2026 12:00:00 +0000\r\nContent-Type: text/plain\r\n\r\nDelta flight ${n}\r\n${a} to ${b}\r\n${d}\r\n`
  const eml = `From: me@gmail.com\r\nSubject: Fwd\r\nDate: Thu, 24 Dec 2026 12:00:00 +0000\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\n\r\n--b\r\nContent-Type: message/rfc822\r\nContent-Disposition: attachment; filename="a.eml"\r\n\r\n${inner('DL 400', 'SFO', 'JFK', 'April 2, 2026')}\r\n--b\r\nContent-Type: message/rfc822\r\nContent-Disposition: attachment; filename="b.eml"\r\n\r\n${inner('DL 401', 'JFK', 'SFO', 'April 9, 2026')}\r\n--b--\r\n`
  assert.deepEqual(brief(await parseEml(eml)), ['2026-04-02 DL400 JFK-SFO'.replace('JFK-SFO', 'SFO-JFK'), '2026-04-09 DL401 JFK-SFO'])
})

test('Google Calendar event: UTC start becomes local, city becomes airport', () => {
  const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20260502T183000Z\nDTEND:20260503T053000Z\nSUMMARY:Flight to Tokyo (NH 107)\nLOCATION:San Francisco SFO\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:20260502T183000Z\nSUMMARY:Lunch with Sam\nEND:VEVENT\nEND:VCALENDAR'
  assert.deepEqual(brief(parseIcs(ics, 'cal')), ['2026-05-02 NH107 SFO-HND 11:30>14:30 [unsure]'])
})

test('boarding pass barcode and Wallet pass', () => {
  const code = 'M1DOE/JANE            EABC123 SFOMEXAM 0649 063Y012A0001 100'
  assert.deepEqual(brief(parseBoardingPass(code, sent, 'x')), ['2026-03-04 AM649 SFO-MEX'])
  const pass = zipSync({ 'pass.json': strToU8(JSON.stringify({ boardingPass: {}, relevantDate: '2026-03-04T00:55:00-08:00', barcodes: [{ message: code }] })) })
  const [f] = parsePkpass(pass, 'x')
  assert.equal(f.depTime, '00:55')
  assert.equal(f.seat, '12A')
})

test('exports from Flighty, Flightradar24 and OpenFlights', () => {
  const flighty = 'Date,Airline,Flight,From,To,Canceled,Gate Arrival (Scheduled),Gate Arrival (Actual),Aircraft Type Name,Tail Number\n2026-01-05,UAL,110,SFO,JFK,false,2026-01-05T16:00,2026-01-05T16:42,Boeing 787-9,N123UA'
  const [a] = parseFlightCsv(flighty, 'f')
  assert.deepEqual([...brief([a]), a.delay, a.tail], ['2026-01-05 UA110 SFO-JFK>16:00', 42, 'N123UA'])
  const fr = 'Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft\n2026-01-05,AM649,"San Francisco / San Francisco International (SFO/KSFO)","Mexico City / Benito Juarez (MEX/MMMX)",00:55:00,07:05:00,04:10:00,Aeromexico (AM/AMX),Boeing 737-800 (B738)'
  const [b] = parseFlightCsv(fr, 'f')
  assert.deepEqual([...brief([b]), b.minutes, b.aircraft], ['2026-01-05 AM649 SFO-MEX 00:55>07:05', 250, 'Boeing 737-800'])
  assert.deepEqual(brief(parseFlightCsv('Date,From,To,Flight_Number,Airline\n2026-01-05 00:55:00,SFO,MEX,AM649,Aeromexico', 'f')), ['2026-01-05 AM649 SFO-MEX'])
})

test('merge: reminders collapse, cancellations and rebookings are flagged', () => {
  const base = { from: 'SFO', to: 'MEX', airline: 'AM', origin: 'm' }
  const out = mergeFound([
    { ...base, date: '2026-03-04', number: '649', seen: 1 },
    { ...base, date: '2026-03-04', number: '649', depTime: '00:55', seen: 2 },
    { ...base, date: '2026-04-04', number: '649', seen: 1 },
    { ...base, date: '2026-04-04', number: '651', seen: 5 },
    { ...base, date: '2026-05-04', number: '649', seen: 1 },
    { ...base, date: '2026-05-04', number: '649', flag: 'canceled', seen: 9 },
  ])
  assert.deepEqual(brief(out), ['2026-03-04 AM649 SFO-MEX 00:55', '2026-04-04 AM649 SFO-MEX [rebooked]', '2026-04-04 AM651 SFO-MEX', '2026-05-04 AM649 SFO-MEX [canceled]'])
})

test('price, booking reference, delays and refunds', () => {
  const [a, b] = parseMail({ subject: 'Tu itinerario', from: 'x@aeromexico.com', sent, text: 'Clave de reservación: KQWXYZ\nAM 649 SFO - MEX 4 marzo 2026\nAM 648 MEX - SFO 9 marzo 2026\nTarifa $3,000.00\nTotal pagado: $5,430.50' })
  assert.deepEqual([a.pnr, a.price, b.price?.amount], ['KQWXYZ', { amount: 2715.25, currency: 'MXN' }, 2715.25])
  const [e] = parseMail({ subject: 'Booking', from: 'x@iberia.com', sent, text: 'IB 1 MAD - JFK 4 March 2026\nTotal price: 1.234,56 EUR\nor 90,000 miles' })
  assert.deepEqual(e.price, { amount: 1234.56, currency: 'EUR' })
  const delay = (text: string) => parseMail({ subject: 'Your flight is delayed', from: 'x@united.com', sent, text })[0].delay
  assert.equal(delay('UA 110 is delayed by 1 hour 20 minutes'), 80)
  assert.equal(delay('UA 110. New departure time: 5:40 PM. Original departure time: 3:10 PM'), 150)
  assert.equal(parseMail({ subject: 'Hotel offers with free cancellation', from: 'x@expedia.com', sent, text: 'Save now' }).length, 0)
})

test('news about saved flights: cancellation by booking reference, refund, moved, removed', () => {
  const mail = (subject: string, text: string, day = '2026-02-10') => parseMail({ subject, from: 'x@united.com', sent: Date.parse(day), text })
  const booked = mergeFound(mail('Confirmed', 'Confirmation ABC123\nUA 110 SFO - JFK March 4, 2026'))[0]
  const { origin: _o, ...facts } = booked
  const saved = { id: '1', ...facts, booking: fingerprint('ABC123') } as any
  const news = reconcile([...mail('Your trip has been canceled', 'Confirmation ABC123', '2026-02-20'), ...mail('Your refund', 'Confirmation ABC123. A refund of $210.00 is on its way', '2026-02-22')], [saved], [])
  assert.deepEqual([news.fresh.length, news.updates[0].flight.status, news.updates[0].flight.refund], [0, 'canceled', { amount: 210, currency: 'USD' }])
  const moved = reconcile(mail('Your new itinerary', 'Confirmation ABC123\nUA 112 SFO - JFK March 6, 2026', '2026-02-20'), [saved], [])
  assert.deepEqual([moved.updates[0].flight.status, brief(moved.fresh)], ['changed', ['2026-03-06 UA112 SFO-JFK']])
  assert.equal(reconcile(mail('Canceled', 'Confirmation ABC123', '2026-02-20'), [{ ...saved, confirmed: true }], []).updates.length, 0)
  assert.equal(reconcile([booked], [], [saved]).fresh[0].flag, 'removed')
})

test('two flights at once and missing legs are noticed', () => {
  const f = (id: string, date: string, from: string, to: string, depTime?: string) => ({ id, date, from, to, depTime })
  const list = [f('a', '2026-03-04', 'SFO', 'JFK', '08:00'), f('b', '2026-03-04', 'SFO', 'JFK', '10:00'), f('c', '2026-03-09', 'JFK', 'LHR'), f('d', '2026-03-20', 'MEX', 'SFO')]
  assert.deepEqual(findIssues(list, []).map((i) => i.id), ['overlap:a:b', 'gap:c:d'])
})

test('every translation fills in the same blanks and links as the English', async () => {
  const { LANGS } = await import('../src/lib/i18n.ts')
  const { en } = await import('../src/locales/en.ts')
  const parts = (s: string) => [...new Set(s.match(/\{\w+\}|<\/?[ab]>/g))].sort().join(' ')
  for (const lang of ['es', 'fr', 'de', 'it', 'pt', 'ja', 'ko', 'zh'] as const) {
    const dict = (await import(`../src/locales/${lang}.ts`))[lang]
    assert.ok(LANGS[lang])
    for (const k of Object.keys(en) as (keyof typeof en)[]) assert.equal(parts(dict[k]), parts(en[k]), `${lang} ${k}`)
  }
})

test('trips run from leaving home to getting back', () => {
  const leg = (date: string, from: string, to: string) => toLeg({ id: date + from, date, from, to })
  const trips = tripsOf([leg('2026-01-01', 'SFO', 'LHR'), leg('2026-01-04', 'CDG', 'IST'), leg('2026-01-04', 'IST', 'DXB'), leg('2026-01-09', 'DXB', 'SFO'), leg('2026-02-01', 'SFO', 'NRT'), leg('2026-02-08', 'HND', 'SFO')])
  assert.deepEqual(trips.map((t) => t.stops.join('-')), ['SFO-LHR-CDG-IST-DXB-SFO', 'SFO-NRT-HND-SFO'])
  assert.deepEqual(trips.map((t) => t.places), [['London', 'Dubai'], ['Tokyo']]) // Istanbul was only a connection
})

test("an assistant's answer, as CSV with chat around it or as a Markdown table", () => {
  const csv = 'Here you go!\n```csv\ndate,departure time,arrival time,from,to,airline,flight number,aircraft,seat,cabin,price,currency,delay,status\n2026-01-09,00:55,06:55,SFO,MEX,AM,AM 649,Boeing 737-800,14A,Economy,"1,118.50",USD,42,\n2026-05-22,,,SFO,SEA,AS,AS 1246,,,,,,,canceled\n2026-09-24,,,SFO,MEX,,AM 649,,,,,,,changed\n```\nAnything else?'
  const got = parseFlightCsv(readTable(csv)!, 'Pasted text')
  assert.deepEqual(brief(got), ['2026-01-09 AM649 SFO-MEX 00:55>06:55', '2026-05-22 AS1246 SFO-SEA [canceled]', '2026-09-24 AM649 SFO-MEX [rebooked]'])
  assert.deepEqual([got[0].price, got[0].delay], [{ amount: 1118.5, currency: 'USD' }, 42])
  assert.deepEqual(brief(parseFlightCsv(readTable('| Date | From | To | Flight number |\n|---|:--|---|---|\n| 2026-02-06 | SFO | HNL | UA 1175 |')!, 'x')), ['2026-02-06 UA1175 SFO-HNL'])
  assert.equal(readTable('Your flight from SFO to MEX, date 4 March 2026'), undefined)
})

test('a forwarded email keeps its own sender and date', () => {
  const text = `---------- Forwarded message ---------\nFrom: Volaris <no-reply@volaris.com>\nDate: Tue, Feb 10, 2026 at 9:04 AM\nSubject: Tu itinerario\nTo: <me@example.com>\n\nviernes 20 de marzo\nVuelo Y4 731\nMEX → TIJ\n08:10 hrs  09:55 hrs`
  assert.deepEqual(brief(parseMail({ subject: 'Fwd: Tu itinerario', from: 'me@example.com', text, sent: Date.parse('2026-12-25T12:00:00Z') })), ['2026-03-20 Y4731 MEX-TIJ 08:10>09:55'])
})

test('two devices keep every flight, and what was removed stays removed', () => {
  const f = (id: string, date: string, o = {}) => ({ id, date, from: 'SFO', to: 'MEX', number: '649', ...o })
  const p = (...flights: Passport['flights']): Passport => ({ flights, name: '', units: 'mi', currency: 'USD', removed: [], ignored: [] })
  const ids = (x: Passport) => x.flights.map((y) => y.id + (y.seat ?? '')).join()
  const base = p(f('a', '2026-01-01'), f('b', '2026-02-01'), f('c', '2026-03-01'))
  // Here: b removed, d added. There: c edited, a removed, e added.
  assert.equal(ids(mergePassports(base, p(f('a', '2026-01-01'), f('c', '2026-03-01'), f('d', '2026-04-01')), p(f('b', '2026-02-01'), f('c', '2026-03-01', { seat: '1A' }), f('e', '2026-05-01')))), 'c1A,d,e')
  // An edit beats a removal, whichever side it is on.
  assert.equal(ids(mergePassports(base, p(f('a', '2026-01-01', { seat: '2B' })), p(f('b', '2026-02-01', { seat: '3C' })))), 'a2B,b3C')
  // First sign-in on a device that already has flights: nothing is lost, and a flight both have is there once.
  const first = mergePassports(undefined, p(f('x', '2026-01-01', { seat: '9F' }), f('y', '2026-06-01')), base)
  assert.equal(ids(first), 'a9F,b,c,y')
  assert.equal(ids(mergePassports(undefined, base, undefined)), 'a,b,c')
})
