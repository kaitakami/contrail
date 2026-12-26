// Reads flights out of plain text: airline emails, pasted itineraries, calendar notes.
import { isAirlineCode } from './airlines.ts'
import { airport, minutesFromTimes } from './airports.ts'
import type { Found } from './types.ts'

export interface TextContext {
  origin: string
  /** When the message was sent, epoch ms */
  sent?: number
  /** Used when the text carries no year */
  year?: number
  /** Force a month-first or day-first reading of 03/04/2026 */
  monthFirst?: boolean
}

const MONTHS: Record<string, number> = {}
;[
  'jan january ene enero janeiro janv janvier januar gen gennaio januari',
  'feb february febrero fev fevereiro fevr fevrier februar febbraio februari',
  'mar march marzo marco mars marz maerz maart mrt',
  'apr april abr abril avr avril aprile',
  'may mayo mai maio mag maggio mei',
  'jun june junio junho juin juni giu giugno',
  'jul july julio julho juil juillet juli lug luglio',
  'aug august ago agosto aout augustus',
  'sep sept september septiembre set setembro septembre settembre',
  'oct october octubre out outubro octobre okt oktober ott ottobre',
  'nov november noviembre novembro novembre',
  'dec december dic diciembre dez dezembro decembre dezember dicembre',
].forEach((l, i) => l.split(' ').forEach((w) => (MONTHS[w] = i + 1)))

// Real airport codes that nearly always mean something else in an email.
const NOT_AIRPORTS = new Set(
  ('THE AND FOR YOU ALL ANY ARE BUT CAN DAY GET HAS HER HIM HIS HOW ITS LET MAY NEW NOT NOW OFF OLD ONE OUR OUT OWN PAY PER PUT SAY SEE SET SHE TAX TOO TOP TWO USE VIA WAS WAY WHO WHY YES YET ' +
    'JAN FEB MAR APR JUN JUL AUG SEP OCT NOV DEC MON TUE WED THU FRI SAT SUN ENE ABR AGO DIC LUN MIE JUE VIE SAB DOM TER QUA QUI SEX SEG ' +
    'USD MXN EUR GBP CAD AUD JPY BRL COP CLP PEN ARS CHF PNR VAT IVA TUA FAQ APP PDF URL WWW COM NET ORG GMT UTC EST PST CST MST EDT PDT CDT BST CET ADT CHD INF REF SMS TEL FAX INC LLC LTD USA MEX_ ' +
    'AIR FLY BAG BOX CAR BUS KID PET KGS LBS CMS HRS MIN SEC DEL LOS LAS POR CON SIN SUS QUE UNA UNO MAS DES LES VOS NOS SUR PAS EST DER DIE DAS UND MIT VON ZUR BEI IHR ID_ TSA ESTA GPS VIP REG ECO NON ADD END MRS MSS SIR AGE ACT').split(' '),
)
// Codes in that set which are also busy airports. They count only inside a clear pair or brackets.
const REAL = new Set(['LAS', 'DEL', 'MEX', 'SIN', 'DOM'])

const deaccent = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCMonth() === m - 1 && d > 0 ? `${y}-${pad(m)}-${pad(d)}` : undefined
}

interface At { pos: number }
interface DateAt extends At { date: string; ambiguous?: boolean }
interface CodeAt extends At { code: string; strong: boolean }
interface Leg extends At { end: number; from: string; to: string; strong: boolean }
interface NumAt extends At { airline: string; number: string }

function findDates(text: string, ctx: TextContext): DateAt[] {
  const plain = deaccent(text).toLowerCase()
  // Accents can only be dropped safely for matching when lengths agree.
  const src = plain.length === text.length ? plain : text.toLowerCase()
  const out: DateAt[] = []
  const push = (pos: number, y: number | undefined, m: number, d: number, ambiguous?: boolean) => {
    if (m < 1 || m > 12) return
    if (y !== undefined && y < 100) y += 2000
    let date = y ? iso(y, m, d) : undefined
    if (!y) {
      if (ctx.sent) {
        // No year printed: take the first such date after the email went out.
        const base = new Date(ctx.sent).getUTCFullYear()
        date = [base, base + 1].map((yy) => iso(yy, m, d)).find((x) => x && Date.parse(x) > ctx.sent! - 5 * 864e5)
      } else date = iso(ctx.year ?? new Date().getFullYear(), m, d)
    }
    if (!date) return
    if (ctx.sent) {
      const days = (Date.parse(date) - ctx.sent) / 864e5
      if (days < -12 || days > 370) return
    }
    out.push({ pos, date, ambiguous })
  }
  const word = '([a-z]{3,10})'
  for (const m of src.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)/g)) push(m.index, +m[1], +m[2], +m[3])
  for (const m of src.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|\\.|º|er)?[\\s\\-./]*(?:de\\s+|of\\s+)?${word}\\.?,?(?:[\\s\\-./']*(?:de\\s+|del\\s+)?(20\\d\\d|\\d\\d(?![\\d:h.])))?`, 'g')))
    if (MONTHS[m[2]]) push(m.index, m[3] ? +m[3] : undefined, MONTHS[m[2]], +m[1])
  for (const m of src.matchAll(new RegExp(`\\b${word}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])(?:,?\\s+(20\\d\\d))?`, 'g')))
    if (MONTHS[m[1]] && !out.some((o) => o.pos <= m.index && m.index - o.pos < 9)) push(m.index, m[3] ? +m[3] : undefined, MONTHS[m[1]], +m[2])
  for (const m of src.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d\d|\d\d)\b/g)) {
    const [a, b, y] = [+m[1], +m[2], +m[3]]
    if (a > 12) push(m.index, y, b, a)
    else if (b > 12) push(m.index, y, a, b)
    else if (ctx.monthFirst) push(m.index, y, a, b, a !== b)
    else push(m.index, y, b, a, a !== b)
  }
  return out.sort((x, y) => x.pos - y.pos)
}

function findCodes(text: string): CodeAt[] {
  const out: CodeAt[] = []
  for (const m of text.matchAll(/(?<![A-Za-z0-9])[A-Z]{3}(?![A-Za-z0-9])/g)) {
    const code = m[0]
    if (!airport(code)) continue
    const before = text[m.index - 1], after = text[m.index + 3]
    const strong = (before === '(' && after === ')') || (before === '[' && after === ']')
    if (NOT_AIRPORTS.has(code) && !strong && !REAL.has(code)) continue
    out.push({ pos: m.index, code, strong })
  }
  return out
}

const JOINER = /^[\s)\]|]*(?:-|–|—|→|➝|➔|⇒|>|»|✈️?|\/|to|para|vers|nach|al?)[\s([|]*$/i

function findLegs(text: string): Leg[] {
  const codes = findCodes(text)
  const legs: Leg[] = []
  for (let i = 0; i + 1 < codes.length; i++) {
    const a = codes[i], b = codes[i + 1]
    if (a.code === b.code) continue
    const between = text.slice(a.pos + 3, b.pos)
    if (between.length > 260) continue
    const joined = JOINER.test(between)
    legs.push({ pos: a.pos, end: b.pos, from: a.code, to: b.code, strong: joined || (a.strong && b.strong) })
    // The arrival also starts the next leg only when it is written once, as in "SFO → MEX → BOG".
    const next = codes[i + 2]
    if (joined && next && JOINER.test(text.slice(b.pos + 3, next.pos))) continue
    if (joined || (a.strong && b.strong && codes[i + 2]?.code === b.code)) i++
  }
  // Repeats of the same route (header, then detail table) keep the first strong mention.
  const seen = new Map<string, Leg>()
  for (const l of legs) {
    const k = l.from + l.to
    const prev = seen.get(k)
    if (!prev || (!prev.strong && l.strong)) seen.set(k, l)
  }
  const unique = [...seen.values()]
  return unique.some((l) => l.strong) ? legs.filter((l) => l.strong) : legs
}

export function findNumbers(text: string): NumAt[] {
  const out: NumAt[] = []
  for (const m of text.matchAll(/(?<![A-Za-z0-9])([A-Z][A-Z]|[A-Z]\d|\d[A-Z])[ \u00a0-]?0{0,2}([1-9]\d{0,3})(?![A-Za-z0-9]|[.,:]\d)/g)) {
    const [, airline, number] = m
    if (!isAirlineCode(airline)) continue
    const before = text.slice(Math.max(0, m.index - 24), m.index)
    const labelled = /(flight|vuelo|voo|vol|flug|volo|vlucht|no\.?|n[uú]m\w*|#)[\s:.#°º-]*$/i.test(before)
    if (airline === 'AM' && /\d[ \u00a0]*$/.test(before)) continue
    if (/^20[2-4]\d$/.test(number) && /^(DE|LA|OK|TO|ME|AT)$/.test(airline)) continue
    if (number.length < 3 && !labelled && !/[A-Z0-9]{2}\d/.test(m[0])) continue
    out.push({ pos: m.index, airline, number })
  }
  return out
}

function findTimes(text: string): (At & { time: string })[] {
  const out: (At & { time: string })[] = []
  for (const m of text.matchAll(/\b([01]?\d|2[0-3])[:h.]([0-5]\d)(?:\s*([ap])\.?\s?m\b\.?)?(?!\d|[:/.]\d)/gi)) {
    if (m[0].includes('.') && !m[3] && !/^\d\d\.\d\d$/.test(m[0])) continue
    let h = +m[1]
    const ap = m[3]?.toLowerCase()
    if (ap && h > 12) continue
    if (ap === 'p' && h < 12) h += 12
    if (ap === 'a' && h === 12) h = 0
    out.push({ pos: m.index, time: `${pad(h)}:${m[2]}` })
  }
  return out
}

const AIRCRAFT = /\b(?:(Boeing|Airbus|Embraer|Bombardier|ATR)\s+)?(A220|A3[1-8]\d|7[0-8]7|E1[79][05]|CRJ[ -]?\d{3}|ATR[ -]?\d2|(?<=Embraer )\d{3})(?:[- ]?(\d{3}|\d{1,2}|MAX(?:[- ]\d{1,2})?|neo|ER|LR))?\b/i
export function readAircraft(text: string): string | undefined {
  const m = text.match(AIRCRAFT)
  if (!m || (!m[1] && /^\d/.test(m[2]))) return undefined
  const model = m[2].toUpperCase()
  const maker = /^7\d7/.test(model) ? 'Boeing' : /^A[23]/.test(model) ? 'Airbus' : /^E1|^\d{3}/.test(model) ? 'Embraer' : /^CRJ/.test(model) ? 'Bombardier' : ''
  return `${maker} ${model}${m[3] ? (/neo/i.test(m[3]) ? m[3] : '-' + m[3]) : ''}`.trim()
}

/** Distance in characters. Looking backwards costs more: labels usually come first. */
const near = (from: number, to: number, backCost = 1.4) => (to >= from ? to - from : (from - to) * backCost)

export function parseText(text: string, ctx: TextContext): Found[] {
  const numbers = findNumbers(text)
  const legs = findLegs(text)
  const dates = findDates(text, ctx)
  if (!legs.length || !dates.length) return []
  const times = findTimes(text)
  const sentDay = ctx.sent ? new Date(ctx.sent).toISOString().slice(0, 10) : undefined

  // Match flight numbers to routes. Equal counts means the email lists them in the same order.
  const uniq = <T>(xs: T[], key: (x: T) => string) => [...new Map([...xs].reverse().map((x) => [key(x), x])).values()].reverse()
  const nums = uniq(numbers, (n) => n.airline + n.number)
  const routes = uniq(legs, (l) => l.from + l.to)
  const pairs: { leg: Leg; num?: NumAt; sure: boolean }[] = []

  if (!nums.length) {
    // A route and a date with no flight number is only trustworthy when the route is unmistakable.
    for (const leg of routes) if (leg.strong) pairs.push({ leg, sure: false })
  } else {
    const inOrder = nums.length === routes.length
    nums.forEach((num, i) => {
      const mentions = numbers.filter((n) => n.airline === num.airline && n.number === num.number)
      let best: { leg: Leg; num: NumAt; d: number } | undefined
      for (const n of mentions)
        for (const l of inOrder ? legs.filter((x) => x.from === routes[i].from && x.to === routes[i].to) : legs) {
          const d = Math.min(near(n.pos, l.pos, 1), near(n.pos, l.end, 1))
          if (!best || d < best.d) best = { leg: l, num: n, d }
        }
      if (best && best.d < 900) pairs.push({ ...best, sure: best.d < 350 && (inOrder || best.leg.strong) })
    })
  }

  const out: Found[] = []
  // Each printed time belongs to one flight, claimed in reading order.
  const claimed = new Set<number>()
  pairs.sort((a, b) => Math.min(a.leg.pos, a.num?.pos ?? Infinity) - Math.min(b.leg.pos, b.num?.pos ?? Infinity))
  for (const { leg, num, sure } of pairs) {
    const from = airport(leg.from)!, to = airport(leg.to)!
    const anchor = Math.min(leg.pos, num?.pos ?? leg.pos)
    const end = Math.max(leg.end, num?.pos ?? 0)
    const ranked = dates
      .map((d) => ({ ...d, cost: (d.pos >= anchor && d.pos <= end ? 0 : d.pos < anchor ? anchor - d.pos : (d.pos - end) * 1.5) + (d.date === sentDay ? 500 : 0) }))
      .sort((a, b) => a.cost - b.cost)
    const when = ranked[0]
    if (!when || when.cost > 2500) continue
    // Times: the first two that make sense for this route's length and time zones.
    const close = times.filter((t) => !claimed.has(t.pos) && t.pos > anchor - 160 && t.pos < end + 320)
    let depTime: string | undefined, arrTime: string | undefined, minutes: number | undefined
    outer: for (let i = 0; i < close.length; i++)
      for (let j = i + 1; j < Math.min(close.length, i + 4); j++) {
        minutes = minutesFromTimes(from, to, when.date, close[i].time, close[j].time)
        if (minutes) { depTime = close[i].time; arrTime = close[j].time; claimed.add(close[i].pos).add(close[j].pos); break outer }
      }
    out.push({
      date: when.date, from: leg.from, to: leg.to, airline: num?.airline, number: num?.number, depTime, arrTime,
      aircraft: readAircraft(text.slice(Math.max(0, anchor - 100), end + 500)),
      flag: sure && !when.ambiguous && when.cost < 700 && (leg.strong || depTime) ? undefined : 'unsure',
      origin: ctx.origin, seen: ctx.sent,
    })
  }
  return uniq(out, (f) => f.date + f.from + f.to + (f.number ?? ''))
}
