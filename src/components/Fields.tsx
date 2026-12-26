import { useState } from 'react'
import { findAirline } from '../lib/airlines.ts'
import { searchAirports, type Airport } from '../lib/airports.ts'
import { t } from '../lib/i18n.ts'
import { Icon } from './Icons.tsx'

export const RUN = 'pnpm install && pnpm build && pnpm start'

/** "AM 649", "am649" and "649" all work. Undefined means it isn't a flight number. */
export function readNumber(text: string): { airline?: string; number?: string } | undefined {
  if (!text.trim()) return {}
  const m = text.toUpperCase().replace(/\s/g, '').match(/^([A-Z]{2,3}|[A-Z]\d|\d[A-Z])?(\d{1,4})$/)
  return m ? { airline: findAirline(m[1])?.iata, number: String(+m[2]) } : undefined
}

export function Copy({ text }: { text: string }) {
  const [done, set] = useState(false)
  return <button type="button" className="copy" onClick={() => navigator.clipboard.writeText(text).then(() => { set(true); setTimeout(() => set(false), 1600) })}><code>{text}</code><Icon name={done ? 'check' : 'copy'} size={16} /><span className="sr" role="status">{done ? t('copied') : t('copy')}</span></button>
}

export function AirportField({ label, value, onChange }: { label: string; value?: Airport; onChange: (a?: Airport) => void }) {
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), [hot, setHot] = useState(0)
  const hits = open ? searchAirports(q) : []
  const pick = (a: Airport) => { onChange(a); setQ(''); setOpen(false) }
  return (
    <label className="ac">{label}
      <input required value={open ? q : value ? `${value.city} (${value.iata})` : q} placeholder={t('cityOrCode')} autoComplete="off" role="combobox" aria-expanded={hits.length > 0}
        onFocus={() => { setQ(''); setOpen(true) }} onBlur={() => setOpen(false)}
        onChange={(e) => { setQ(e.target.value); setHot(0); setOpen(true); onChange(undefined) }}
        onKeyDown={(e) => {
          if (!hits.length) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setHot((hot + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length) }
          if (e.key === 'Enter') { e.preventDefault(); pick(hits[hot]) }
        }} />
      {hits.length > 0 && <ul role="listbox">{hits.map((a, i) => <li key={a.iata} role="option" aria-selected={i === hot} onPointerDown={(e) => { e.preventDefault(); pick(a) }}><b>{a.iata}</b><span>{a.city}<small>{a.name}</small></span></li>)}</ul>}
    </label>
  )
}
