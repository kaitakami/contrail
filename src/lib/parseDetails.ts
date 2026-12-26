// What surrounds a flight in an email: the price, the booking reference, a delay, a refund.
import type { Money } from './types.ts'

const HOME: Record<string, string> = { AM: 'MXN', Y4: 'MXN', VB: 'MXN', AC: 'CAD', WS: 'CAD', PD: 'CAD', TS: 'CAD', QF: 'AUD', VA: 'AUD', NZ: 'NZD', G3: 'BRL', AD: 'BRL', SQ: 'SGD', TR: 'SGD', CX: 'HKD' }
const CODES = 'USD|MXN|EUR|GBP|CAD|AUD|NZD|JPY|BRL|CHF|SEK|NOK|DKK|PLN|CZK|HUF|TRY|INR|SGD|HKD|KRW|CNY|THB|MYR|IDR|PHP|ZAR|ILS|COP|CLP|PEN|ARS|CRC|GTQ|DOP|AED|SAR|QAR|TWD|VND'
const SYMBOL: Record<string, string> = { '€': 'EUR', '£': 'GBP', '¥': 'JPY', 'R$': 'BRL', 'US$': 'USD', 'MX$': 'MXN', 'CA$': 'CAD', 'C$': 'CAD', 'A$': 'AUD', '₹': 'INR', '₩': 'KRW' }
const MONEY = new RegExp(`(?:(${CODES})\\s*)?(US\\$|MX\\$|CA\\$|C\\$|A\\$|R\\$|[$€£¥₹₩])?\\s*(\\d{1,3}(?:[.,' \\u00a0]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)\\s*([€£])?\\s*(${CODES})?\\b`, 'g')

export function readNumber(s: string): number {
  const t = s.replace(/[\s'\u00a0]/g, '')
  const dec = t.match(/[.,](\d{1,2})$/)
  return Number(t.slice(0, dec ? -dec[0].length : undefined).replace(/[.,]/g, '') + (dec ? '.' + dec[1] : ''))
}

function moneyIn(text: string, airline?: string): Money | undefined {
  for (const m of text.matchAll(MONEY)) {
    const [all, before, symbol, digits, tail, after] = m
    if (!before && !symbol && !tail && !after) continue
    if (/^\s*(miles|points|pts|puntos|millas)/i.test(text.slice(m.index + all.length))) continue
    const amount = readNumber(digits)
    const currency = after ?? before ?? SYMBOL[symbol ?? tail ?? ''] ?? HOME[airline ?? ''] ?? 'USD'
    if (amount > 0 && amount < 5e7) return { amount, currency }
  }
}

// Strongest wording first. A bare "total" is the last resort because fare tables are full of them.
const LABELS = [
  /(?:total (?:paid|charged|amount charged)|amount (?:paid|charged)|you paid|total pagado|importe pagado|monto pagado|pago total|valor pago|montant pay[ée]|gezahlter)/gi,
  /(?:grand total|total (?:price|cost|amount|fare|due|for all)|trip total|precio total|importe total|monto total|valor total|prix total|montant total|gesamtpreis|gesamtbetrag|prezzo totale)/gi,
  /\btotal\b/gi,
]

export function readPrice(html: string, body: string, airline?: string): Money | undefined {
  const ld = html.match(/"(?:totalPrice|price)"\s*:\s*"?([\d.,]+)"?/), cur = html.match(/"priceCurrency"\s*:\s*"([A-Z]{3})"/)
  if (ld && cur && readNumber(ld[1]) > 0) return { amount: readNumber(ld[1]), currency: cur[1] }
  for (const label of LABELS) {
    const hits = [...body.matchAll(label)].map((m) => moneyIn(body.slice(m.index + m[0].length, m.index + m[0].length + 60), airline)).filter((m): m is Money => !!m)
    if (hits.length) return hits.sort((a, b) => b.amount - a.amount)[0]
  }
}

export function readRefund(body: string, airline?: string): Money | undefined {
  for (const m of body.matchAll(/refund|reembolso|remboursement|erstattung/gi)) {
    const got = moneyIn(body.slice(m.index, m.index + 160), airline)
    if (got) return got
  }
}

export function readPnr(body: string): string | undefined {
  for (const m of body.matchAll(/(?:confirmation|record locator|booking|reservation|reservaci[oó]n|reserva|localizador|PNR|buchungs\w*|r[ée]servation)(?:\s*(?:number|code|reference|ref|no|#|n[uú]mero|c[oó]digo|clave))?[\s.:#|()]{1,12}([A-Z0-9]{6})(?![A-Za-z0-9])/gi))
    // The label may be any case; the reference itself is always capitals.
    if (/^[A-Z0-9]{6}$/.test(m[1]) && !/^\d+$/.test(m[1]) && !/^(NUMBER|DETAIL|STATUS|TRAVEL|FLIGHT|PLEASE|TICKET)$/.test(m[1])) return m[1]
}

/** Minutes late, from "delayed by 1h 20m" or an old and a new departure time. */
export function readDelay(body: string): number | undefined {
  const lead = '(?:delayed|late|delay of|retras\\w*|demora\\w*|atras\\w*)\\D{0,24}?'
  const hours = body.match(new RegExp(lead + '(\\d{1,2})\\s*(?:hours?|hrs?|horas?|h)\\b(?:\\D{0,6}(\\d{1,2})\\s*(?:m|mins?|minutes?|minutos?)\\b)?', 'i'))
  if (hours) return +hours[1] * 60 + +(hours[2] ?? 0)
  const mins = body.match(new RegExp(lead + '(\\d{1,3})\\s*(?:m|mins?|minutes?|minutos?)\\b', 'i'))
  if (mins) return +mins[1]
  const clock = (label: RegExp) => {
    const m = body.match(new RegExp(label.source + '\\D{0,30}?(\\d{1,2}):(\\d\\d)\\s*([ap])?', 'i'))
    return m ? ((+m[1] % 12) + (m[3] ? (m[3].toLowerCase() === 'p' ? 12 : 0) : +m[1] >= 12 ? 12 : 0)) * 60 + +m[2] : undefined
  }
  const was = clock(/(?:original\w*|was|previous\w*|scheduled|antes|anterior|programad\w*)/), now = clock(/(?:new|now|updated|estimated|nueva?|ahora|estimad\w*)/)
  if (was === undefined || now === undefined || was === now) return undefined
  const late = (now - was + 1440) % 1440
  return late <= 900 ? late : undefined
}
