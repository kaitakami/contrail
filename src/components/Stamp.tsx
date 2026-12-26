import { useId } from 'react'
import { airport } from '../lib/airports.ts'
import { countryName } from '../lib/i18n.ts'
import { stampDate, type Visit } from '../lib/stats.ts'

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
export const flag = (c: string) => String.fromCodePoint(...[...c].map((x) => 0x1f1a5 + x.charCodeAt(0)))

/** One airport, one stamp. The shape follows the airport. They share one ink. */
export function Stamp({ visit }: { visit: Visit }) {
  const id = useId()
  const a = airport(visit.code)!
  const h = hash(visit.code)
  const land = countryName(a.country).toUpperCase()
  const city = a.city.toUpperCase()
  const fit = (t: string, max: number, size: number) => Math.min(size, (max / t.length) * (/[\u3000-\u9fff\uac00-\ud7af]/.test(t) ? 0.95 : 1.55))
  const date = stampDate(visit.date)
  const shape = h % 4
  return (
    <svg className="stamp" viewBox="0 0 120 120" style={{ rotate: `${(h % 27) - 13}deg`, maskPosition: `${h % 97}% ${h % 89}%` }} role="img" aria-label={`${a.city}, ${date}`}>
      <g fill="none" stroke="currentColor">
        {shape === 0 && <><circle cx="60" cy="60" r="53" strokeWidth="2.6" /><circle cx="60" cy="60" r="36" strokeWidth="1.1" /></>}
        {shape === 1 && <><rect x="6" y="25" width="108" height="70" rx="9" strokeWidth="2.6" /><rect x="10.5" y="29.5" width="99" height="61" rx="5.5" strokeWidth="1" /></>}
        {shape === 2 && <><ellipse cx="60" cy="60" rx="56" ry="38" strokeWidth="2.6" /><ellipse cx="60" cy="60" rx="51.5" ry="33.5" strokeWidth="1" /></>}
        {shape === 3 && <><path d="M33 13h54l27 47-27 47H33L6 60z" strokeWidth="2.6" strokeLinejoin="round" /><path d="M35.5 18h49L109 60l-24.500 42h-49L11 60z" strokeWidth="1" strokeLinejoin="round" /></>}
      </g>
      <g fill="currentColor" textAnchor="middle" fontWeight="650">
        {shape === 0 ? (
          <>
            <path id={id} d="M60 60m-41.500 0a41.500 41.500 0 1 1 83 0a41.500 41.500 0 1 1 -83 0" fill="none" />
            <text fontSize={fit(land, 118, 9.5)} letterSpacing="1.2"><textPath href={'#' + id} startOffset="25%">{land}</textPath></text>
            <text x="60" y="62" fontSize="21" fontWeight="750">{a.iata}</text>
            <text x="60" y="75" fontSize={fit(date, 60, 7.2)} letterSpacing=".3">{date}</text>
            <path d="M50 88l20-3" stroke="currentColor" strokeWidth="1.400" />
          </>
        ) : (
          <>
            <text x="60" y={shape === 1 ? 44 : 45} fontSize={fit(land, shape === 1 ? 86 : 62, 9)} letterSpacing=".8">{land}</text>
            <text x="60" y="68" fontSize="23" fontWeight="750" letterSpacing="1">{a.iata}</text>
            <text x="60" y="82" fontSize={fit(date, shape === 1 ? 86 : 66, shape === 1 ? 8.5 : 7.5)} letterSpacing=".5">{date}</text>
            {shape === 3 && <text x="60" y="95" fontSize={fit(city, 46, 6.5)}>{city}</text>}
          </>
        )}
      </g>
    </svg>
  )
}
