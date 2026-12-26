import PostalMime from 'postal-mime'
import { airlines, findAirline } from './airlines.ts'
import { airport, toLocal } from './airports.ts'
import { findNumbers, parseText, readAircraft } from './parseText.ts'
import { readDelay, readPnr, readPrice, readRefund } from './parseDetails.ts'
import { parsePkpass } from './parsePass.ts'
import { parseIcs } from './parseIcs.ts'
import type { Found } from './types.ts'

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rarr: '→', ndash: '–', mdash: '—', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', zwnj: '', shy: '' }
const decode = (s: string) =>
  s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''
  })

export function htmlToText(html: string): string {
  return decode(
    html
      .replace(/<(script|style|head|title)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<\/(p|div|tr|table|h\d|li)>|<br\s*\/?>/gi, '\n')
      .replace(/<\/t[dh]>/gi, ' | ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[\u200b-\u200f\u00ad\ufeff\u034f]/g, '')
    .replace(/[ \t\u00a0\r]+/g, ' ')
    .replace(/(?: ?\| ?)+/g, ' | ')
    .replace(/(?:\s*\n[\s|]*)+/g, '\n')
}

type Json = Record<string, any>

/** Local wall time as printed. A bare "Z" is a real UTC time and gets converted. */
function when(v: unknown, tz: string): { date: string; time?: string } | undefined {
  const s = typeof v === 'object' && v ? (v as Json)['@value'] : v
  const m = typeof s === 'string' && s.trim().match(/^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d)(?::\d\d(?:\.\d+)?)?\s*(Z)?)?/)
  if (!m) return undefined
  if (m[3]) return toLocal(Date.parse(`${m[1]}T${m[2]}:00Z`), tz)
  return { date: m[1], time: m[2] }
}

function fromReservation(r: Json, origin: string, seen?: number): Found | undefined {
  const f: Json = r.reservationFor ?? r
  const code = (x: any) => (typeof x === 'string' ? x : (x?.iataCode ?? x?.name))?.toString().match(/\b[A-Z]{3}\b/)?.[0]
  const from = code(f.departureAirport), to = code(f.arrivalAirport)
  if (!airport(from) || !airport(to) || from === to) return undefined
  const dep = when(f.departureTime ?? f.departureDay, airport(from)!.tz)
  if (!dep) return undefined
  const arr = when(f.arrivalTime, airport(to)!.tz)
  const carrier = f.airline ?? f.provider ?? f.carrier
  const raw = String(f.flightNumber ?? '').toUpperCase().replace(/\s/g, '')
  const split = raw.match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])?0*(\d{1,4})$/)
  return {
    date: dep.date, depTime: dep.time, arrTime: arr?.time, from: from!, to: to!,
    airline: split?.[1] ?? findAirline(carrier?.iataCode)?.iata ?? findAirline(carrier?.name)?.iata,
    number: split?.[2],
    aircraft: readAircraft(String(f.aircraft?.name ?? f.aircraft ?? '')),
    seat: String(r.reservedTicket?.ticketedSeat?.seatNumber ?? r.airplaneSeat ?? '').match(/^\d{1,2}[A-K]$/)?.[0],
    pnr: r.reservationNumber, flag: /cancel/i.test(String(r.reservationStatus ?? '')) ? 'canceled' : undefined, origin, seen,
  }
}

function parseJsonLd(html: string, origin: string, seen?: number): Found[] {
  const out: Found[] = []
  const visit = (n: any): void => {
    if (Array.isArray(n)) return n.forEach(visit)
    if (!n || typeof n !== 'object') return
    const type = [n['@type']].flat().join(' ')
    if (/FlightReservation/.test(type) || (/\bFlight$/.test(type) && n.departureAirport)) {
      for (const leg of [n.reservationFor ?? n].flat()) {
        const f = fromReservation(leg === n ? n : { ...n, reservationFor: leg }, origin, seen)
        if (f) out.push(f)
      }
    } else Object.values(n).forEach(visit)
  }
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const body = m[1].replace(/<!--|-->|<!\[CDATA\[|\]\]>/g, '').trim()
    for (const attempt of [body, body.replace(/,\s*([}\]])/g, '$1'), body.replace(/}\s*{/g, '},{').replace(/^/, '[').replace(/$/, ']')]) {
      try { visit(JSON.parse(attempt)); break } catch { /* airlines ship broken JSON; try the next repair */ }
    }
  }
  return out
}

/** The older itemprop flavour of the same markup, read as an ordered stream of properties. */
function parseMicrodata(html: string, origin: string, seen?: number): Found[] {
  if (!/schema\.org\/FlightReservation/i.test(html)) return []
  const out: Found[] = []
  for (const block of html.split(/itemtype=["']https?:\/\/schema\.org\/FlightReservation["']/i).slice(1)) {
    const r: Json = { reservationFor: { airline: {}, departureAirport: {}, arrivalAirport: {} } }
    let scope = ''
    for (const m of block.matchAll(/<(\w+)([^>]*\bitemprop=["'](\w+)["'][^>]*)>([^<]*)/gi)) {
      const [, , attrs, prop, inner] = m
      const value = decode((attrs.match(/\b(?:content|href|datetime)=["']([^"']*)/i)?.[1] ?? inner).trim())
      if (/^(airline|departureAirport|arrivalAirport)$/.test(prop)) scope = prop
      else if (/^(iataCode|name)$/.test(prop) && scope) r.reservationFor[scope][prop] ??= value
      else if (/^(flightNumber|departureTime|arrivalTime)$/.test(prop)) r.reservationFor[prop] ??= value
      else if (/^reservation(Number|Status)$/.test(prop)) r[prop] ??= value
    }
    const f = fromReservation(r, origin, seen)
    if (f) out.push(f)
  }
  return out
}

const CANCELED = /\bcancel(?:l?ed|ad[oa]s?|l?ation (?:confirm|notice|receipt|of)|aci[oó]n (?:confirm|de))|confirmaci[oó]n de cancelaci|annul[ée]|storniert/i
const DELAYED = /\bdelay|retras|demora|atras(?:o|ad)|retard|versp[äa]t/i
const REFUND = /\brefund|reembolso|remboursement|erstattung/i
const US_SENDER = /@([\w-]+\.)*(aa|united|delta|alaskaair|southwest|jetblue|spirit|flyfrontier|hawaiianairlines|allegiantair|expedia|orbitz|priceline|chasetravel|capitalone|navan)\.com/i

/** What sits on top of a forwarded email says who really sent it, and when. */
const FORWARDED = /^\s*(?:(?:fwd?|fw|rv|wg|tr|enc|reenv|転送|전달|转发)\s*[:：]\s*)+/i
const WHO = String.raw`(?:from|de|von|da|差出人|보낸\s?사람|发件人)`
const REST = String.raw`(?:date|sent|subject|to|cc|reply-to|fecha|enviado|enviada em|asunto|para|datum|gesendet|betreff|an|envoyé|objet|à|data|inviato|oggetto|a|assunto|日時|件名|宛先|날짜|제목|받는\s?사람|日期|发送时间|主题|收件人)`
const HEADER = new RegExp(String.raw`^\W*${WHO}\s*[:：].*@.*(?:\n[^\S\n>|]*[>|*]*\s*${REST}\*?\s*[:：].*){1,6}`, 'im')
function original(body: string) {
  const head = body.slice(0, 5000).match(HEADER)?.[0] ?? ''
  const when = head.match(/^\W*(?:date|sent)\W*?:\W*(.{8,60})$/im)?.[1]
  return { head, from: head.match(/[\w.+-]+@[\w.-]+\w/)?.[0], sent: (when && Date.parse(when.replace(/\s+/g, ' ').replace(/ at /i, ' '))) || undefined }
}

export interface MailParts { subject?: string; from?: string; sent?: number; html?: string; text?: string }

export function parseMail(mail: MailParts): Found[] {
  let { subject = '', from = '', sent, html = '', text = '' } = mail, head = ''
  if (FORWARDED.test(subject)) {
    const inner = original(html ? htmlToText(html) : text)
    // Its own date and time would pass for the flight's.
    head = inner.head; subject = subject.replace(FORWARDED, ''); from = inner.from ?? from; sent = inner.sent ?? sent
  }
  const origin = subject || from || 'Email'
  const structured = [...parseJsonLd(html, origin, sent), ...parseMicrodata(html, origin, sent)]
  let flights = structured
  const body = subject + '\n' + (html ? htmlToText(html) : text).replace(head, '').slice(0, 200_000)
  if (!structured.length) {
    flights = parseText(body, { origin, sent, monthFirst: US_SENDER.test(from) })
    if (!flights.length && html && text) flights = parseText(subject + '\n' + text.replace(head, '').slice(0, 200_000), { origin, sent, monthFirst: US_SENDER.test(from) })
  }
  // Some airlines never print their own code next to the number.
  const sender = airlines.find((a) => a.domains.some((d) => new RegExp(`[@.]${d.replace(/\./g, '\\.')}\\b`, 'i').test(from)))
  if (sender) for (const f of flights) f.airline ??= sender.iata

  const pnr = readPnr(body)
  const canceled = CANCELED.test(subject), refund = REFUND.test(subject) ? readRefund(body, sender?.iata) : undefined
  const delay = DELAYED.test(subject) ? readDelay(body) : undefined
  if (!flights.length && (canceled || delay || refund)) {
    const num = findNumbers(body)[0]
    if (pnr || num) flights = [{ notice: true, date: sent ? new Date(sent).toISOString().slice(0, 10) : '', from: '', to: '', airline: num?.airline, number: num?.number, origin, seen: sent }]
  }
  // One receipt covers every flight in it, so each carries an equal share.
  const price = canceled || refund || delay ? undefined : readPrice(html, body, sender?.iata)
  flights.forEach((f, i) => {
    f.pnr ??= pnr
    if (price) f.price = { amount: price.amount / flights.length, currency: price.currency }
    if (canceled) f.flag = 'canceled'
    if (refund && i === 0) f.refund = refund
    if (delay) { f.delay = delay; f.delaySource = 'email' }
  })
  return flights
}

export async function parseEml(source: Uint8Array | string, depth = 0): Promise<Found[]> {
  // Gmail's "Forward as attachment" nests whole emails inside one message.
  const mail = await PostalMime.parse(source, { forceRfc822Attachments: true })
  const sent = mail.date ? Date.parse(mail.date) || undefined : undefined
  const out: Found[] = []
  for (const a of mail.attachments) {
    const bytes = typeof a.content === 'string' ? new TextEncoder().encode(a.content) : new Uint8Array(a.content as ArrayBuffer)
    const name = a.filename ?? ''
    if ((a.mimeType === 'message/rfc822' || /\.eml$/i.test(name)) && depth < 4) out.push(...(await parseEml(bytes, depth + 1)))
    else if (/pkpass/i.test(a.mimeType + name)) out.push(...parsePkpass(bytes, mail.subject ?? name))
    else if (a.mimeType === 'text/calendar' || /\.ics$/i.test(name)) out.push(...parseIcs(new TextDecoder().decode(bytes), mail.subject ?? name))
  }
  if (!out.length) out.push(...parseMail({ subject: mail.subject, from: mail.from?.address, sent, html: mail.html, text: mail.text }))
  for (const f of out) f.seen ??= sent
  return out
}

/** Mail sent to a forwarding address: flights, or the code Gmail wants typed in before it forwards by itself. */
export async function parseLetter(source: Uint8Array): Promise<{ found: Found[]; code?: string }> {
  const mail = await PostalMime.parse(source)
  if (/^forwarding-noreply@google\.com$/i.test(mail.from?.address ?? '')) return { found: [], code: mail.subject?.match(/\(#?(\d{6,12})\)/)?.[1] ?? mail.text?.match(/\b\d{8,10}\b/)?.[0] }
  return { found: await parseEml(source) }
}
