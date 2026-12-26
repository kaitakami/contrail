// Every drawing uses the page's own colors (--i-*), so it follows day and night. lib/poster.ts draws three of them again for sharing.
import { useId } from 'react'
import { airlineName } from '../lib/airlines.ts'
import { airport } from '../lib/airports.ts'
import { cash } from '../lib/money.ts'
import { isDark, liveryOf } from '../lib/fleet.ts'
import { t } from '../lib/i18n.ts'
import { hm, monthName, shortDate, type Leg, type Stats } from '../lib/stats.ts'
import type { Flight } from '../lib/types.ts'

/** Four letters at most: 45M, 2H12, 31H */
const late = (m: number) => (m >= 600 ? `${Math.round(m / 60)}H` : m >= 60 ? `${Math.floor(m / 60)}H${String(m % 60).padStart(2, '0')}` : `${m}M`)

export const flaps = (legs: Leg[]) => {
  const rows = legs.slice(0, 4).map((l) => `${l.to} ${((l.airline ?? '') + (l.number ?? '')).padEnd(6).slice(0, 6)} +${late(l.delay!)}`.padEnd(16).slice(0, 16))
  while (rows.length < 4) rows.push(' '.repeat(16))
  return rows
}
/** Departure board of the latest flights, in the split-flap style terminals used to have. */
export function Board({ legs }: { legs: Leg[] }) {
  const rows = flaps(legs)
  return (
    <svg className="board" viewBox="0 0 356 172" role="img" aria-label={`${t('p.delays')}: ${legs.slice(0, 4).map((l) => `${airport(l.to)!.city}, ${hm(l.delay!)}`).join('; ')}`}>
      <path d="M70 0v18M286 0v18" stroke="var(--i-rail)" strokeWidth="5" />
      <rect x="2" y="14" width="352" height="156" rx="16" fill="var(--i-board)" />
      <text x="20" y="38" className="board-h">{t('board.to')}</text><text x="336" y="38" textAnchor="end" className="board-h">{t('board.late')}</text>
      {rows.map((r, y) => [...r].map((c, x) => (
        <g key={`${x}-${y}`} transform={`translate(${18 + x * 20.100} ${48 + y * 28.500})`}>
          <rect width="18.200" height="24.500" rx="3.500" fill="var(--i-flap)" />
          <text x="9.100" y="18" textAnchor="middle" className={x > 10 ? 'board-c late' : 'board-c'}>{c}</text>
          <path d="M0 12.250h18.200" stroke="var(--i-board)" strokeWidth=".8" opacity=".7" />
        </g>
      )))}
    </svg>
  )
}

/** A receipt that prints your priciest flights. */
export function Receipt({ stats, currency }: { stats: Stats; currency: string }) {
  const m = stats.money!
  const rows = m.top.slice(0, 5), rest = m.top.slice(5)
  const h = 74 + (rows.length + (rest.length ? 1 : 0)) * 27 + 58
  const teeth = Array.from({ length: 22 }, (_, i) => `L${10 + (i + 0.5) * 14} ${h - 9}L${10 + (i + 1) * 14} ${h}`).join('')
  return (
    <svg className="receipt" viewBox={`0 0 328 ${h + 8}`} role="img" aria-label={rows.map((r) => `${r.leg.from} – ${r.leg.to} ${cash(r.cost, currency)}`).join(', ')}>
      <rect x="2" y="4" width="324" height="15" rx="7.500" fill="var(--i-rail)" />
      <path d={`M10 12H318V${h}${teeth.split('L').slice(1).reverse().map((p) => 'L' + p).join('')}L10 ${h}z`} fill="var(--i-paper)" stroke="var(--p-line)" />
      <path d="M10 12h308v9H10z" fill="var(--i-ink)" opacity=".13" />
      <text x="28" y="49" className="r-b">{t('money.top')}</text>
      {rows.map((r, i) => (
        <g key={r.leg.id} transform={`translate(0 ${76 + i * 27})`}><text x="28" className="r-t">{r.leg.from} → {r.leg.to}</text><text x="300" textAnchor="end" className="r-t">{cash(r.cost, currency)}</text></g>
      ))}
      {rest.length > 0 && <g transform={`translate(0 ${76 + rows.length * 27})`}><text x="28" className="r-t dim">{t('more', { n: rest.length })}</text><text x="300" textAnchor="end" className="r-t dim">{cash(rest.reduce((s, r) => s + r.cost, 0), currency)}</text></g>}
      <path d={`M28 ${h - 56}H300`} stroke="var(--i-ink)" strokeDasharray="4 4" opacity=".4" />
      <text x="28" y={h - 30} className="r-b">{t('money.total')}</text><text x="300" y={h - 30} textAnchor="end" className="r-b">{cash(m.total, currency)}</text>
    </svg>
  )
}

/** Two pieces of a boarding pass that was never used. */
export function TornPass({ flight }: { flight?: Flight }) {
  const band = liveryOf(flight?.airline ?? '').fin, ink = isDark(band) ? '#fff' : '#17181b'
  return (
    <svg className="torn" viewBox="0 0 340 150" aria-hidden="true">
      <g transform="rotate(-5 110 80)">
        <path d="M22 30h178l-9 15 11 14-12 16 11 15-10 15 8 15H22q-12 0-12-12v-19a9 9 0 0 0 0-18V42q0-12 12-12z" fill="var(--i-paper)" />
        <path d="M22 30h178l-9 15 5.500 7H10V42q0-12 12-12z" fill={band} />
        <text x="24" y="45.500" fontSize="11" fontWeight="650" fill={ink}>{flight?.airline ? airlineName(flight.airline) : ''}</text>
        <text x="26" y="88" className="t-code">{flight?.from ?? 'SFO'}</text><path d="M94 78h34m-9-7l9 7-9 7" fill="none" stroke="var(--i-strong)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><text x="138" y="88" className="t-code">{flight?.to ?? 'JFK'}</text>
        <text x="26" y="108" fontSize="11" fill="var(--p-muted)">{flight ? [flight.airline && flight.number && `${flight.airline} ${flight.number}`, shortDate(flight.date)].filter(Boolean).join('   ') : ''}</text>
      </g>
      <g transform="rotate(8 280 80) translate(12 2)">
        <path d="M214 30h92q12 0 12 12v66q0 12-12 12h-92l-8-15 10-15-11-15 12-16-11-14z" fill="var(--i-paper)" /><path d="M214 30h92q12 0 12 12v10H208l-5-8z" fill={band} />
        <path d="M232 64v42M236.500 64v42M245 64v42M249 64v42M258 64v42M262 64v42M270 64v42M276 64v42M284 64v42M288.500 64v42M297 64v42M301 64v42" stroke="var(--i-ink)" strokeWidth="2.600" opacity=".85" />
      </g>
    </svg>
  )
}

/** The outline of a cabin window: sides that never quite run straight. Everything else in the app borrows its corners. */
export const pane = (x: number, y: number, w: number, h: number) => { const a = w / 2, b = h / 2, k = 0.8, m = 0.86; return `M${x + a} ${y}C${x + a + a * k} ${y} ${x + w} ${y + b * (1 - m)} ${x + w} ${y + b}S${x + a + a * k} ${y + h} ${x + a} ${y + h}S${x} ${y + b + b * m} ${x} ${y + b}S${x + a - a * k} ${y} ${x + a} ${y}z` }

/** Twelve cabin windows. The higher the sky, the more hours that month. */
export function Windows({ months, label }: { months: { min: number; n: number }[]; label: string }) {
  const sky = useId(), gap = /[a-z]{2}/i.test(t('h')) ? '\u2009' : ''
  const max = Math.max(...months.map((m) => m.min), 1)
  return (
    <svg className="windows" viewBox="0 0 356 214" role="img" aria-label={label}>
      {months.map((m, i) => {
        const x = (i % 6) * 60 + 4, y = Math.floor(i / 6) * 108, lit = m.min / max, open = m.n ? 10 + lit * 58 : 0
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path d={pane(-2, -1, 52, 82)} fill="var(--i-frame)" />
            <clipPath id={`${sky}${i}`}><path d={pane(5, 6, 38, 68)} /></clipPath>
            <g clipPath={`url(#${sky}${i})`}>
              <path d="M0 0h48v80H0z" fill="var(--i-shade)" />
              <rect x="0" y={74 - open} width="48" height={open} fill="var(--i-sky)" />
              {m.n > 0 && <path d={`M-4 80V${72 - lit * 6}q8-10 17-3 5-12 17-5 9-7 22 3V80z`} fill="var(--i-cloud)" />}
              {lit > 0.72 && <circle cx="31" cy={86 - open} r="5.500" fill="var(--i-sun)" />}
              <path d={`M6 ${74 - open}h36`} stroke="var(--i-frame)" strokeWidth={m.n ? 2 : 0} />
            </g>
            <text x="24" y="97" textAnchor="middle" className="w-m">{monthName(i, 'narrow').replace(/\D(?=.)|(?<=\d)\D$/g, '')}{m.n > 0 && <tspan className="w-h" dx="4">{Math.max(1, Math.round(m.min / 60))}{gap}{t('h')}</tspan>}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** The cabin from above, with every seat you sat in. */
export function Cabin({ seats }: { seats: string[] }) {
  const rows = [...new Set(seats.map((s) => parseInt(s)))].sort((a, b) => a - b)
  const map = (letter: string) => { const i = 'ABCDEF'.indexOf(letter); return i >= 0 ? i : letter > 'H' ? 5 : 3 }
  const slots = Array.from({ length: 11 }, (_, r) => ({ r, taken: new Map<number, number>() }))
  const span = Math.max(1, (rows.at(-1) ?? 1) - (rows[0] ?? 0))
  for (const s of seats) { const slot = slots[Math.round(((parseInt(s) - rows[0]) / span) * 10)]; const c = map(s.at(-1)!); slot.taken.set(c, (slot.taken.get(c) ?? 0) + 1) }
  return (
    <svg className="cabin" viewBox="0 0 356 168" style={{ maskImage: 'linear-gradient(90deg, #000 88%, transparent)' }} aria-hidden="true">
      <path d="M356 6H88C38 6 6 48 6 84s32 78 82 78h268z" fill="var(--i-soft)" /><path d="M356 14H90C46 14 15 52 15 84s31 70 75 70h266z" fill="var(--i-paper)" />
      <path d="M42 62q-9 10-9 22t9 22" fill="none" stroke="var(--i-ink)" strokeWidth="5" strokeLinecap="round" />
      {slots.map(({ r, taken }) => [0, 1, 2, 3, 4, 5].map((c) => {
        const n = taken.get(c), y = 24 + c * 19 + (c > 2 ? 9 : 0)
        return <g key={`${r}${c}`} transform={`translate(${94 + r * 24} ${y})`}><rect width="16" height="15" rx="4.500" fill={n ? 'var(--i-strong)' : 'var(--i-soft)'} /><rect x="13" width="5" height="15" rx="2.500" fill={n ? 'var(--i-ink)' : 'var(--i-mid)'} opacity={n ? 1 : 0.55} />{n && n > 1 && <text x="6.800" y="11.500" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--i-onstrong)">{n}</text>}</g>
      }))}
    </svg>
  )
}

/** A boarding pass coming out of an email. */
export const Envelope = () => (
  <svg className="envelope" viewBox="0 0 320 230" aria-hidden="true">
    <path d="M40 104L160 22l120 82v104q0 14-14 14H54q-14 0-14-14z" fill="var(--i-mid)" />
    <g transform="rotate(-4 160 90)">
      <rect x="62" y="14" width="196" height="150" rx="13" fill="var(--i-paper)" /><path d="M75 14h170q13 0 13 13v12H62V27q0-13 13-13z" fill="var(--i-strong)" />
      <text x="80" y="76" className="t-code">SFO</text><text x="240" y="76" textAnchor="end" className="t-code">MEX</text><path d="M149 66h22m-7-6l7 6-7 6" fill="none" stroke="var(--i-strong)" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M83 94h44M83 108h30M186 94h52M208 108h30" stroke="var(--i-soft)" strokeWidth="6" strokeLinecap="round" />
    </g>
    <path d="M40 106l104 66q16 10 32 0l104-66v102q0 14-14 14H54q-14 0-14-14z" fill="var(--i-soft)" /><path d="M46 218l92-72M274 218l-92-72" stroke="var(--i-mid)" strokeWidth="2.500" />
  </svg>
)
