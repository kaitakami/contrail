import { airlineName } from '../lib/airlines.ts'
import { isDark, liveryOf } from '../lib/fleet.ts'
import { Icon } from './Icons.tsx'
import { logoFile, logoOf } from '../lib/logos.ts'

/** An airline's logo on a small white tile: its symbol, or its name when that is all it has. */
export function Mark({ code }: { code?: string }) {
  if (!code) return <span className="mark" data-none aria-hidden="true"><Icon name="plane" size={18} /></span>
  const logo = logoOf(code), paint = liveryOf(code)
  if (!logo) return <span className="mark" style={{ background: paint.fin, color: isDark(paint.fin) ? '#fff' : paint.title }} aria-hidden="true">{code}</span>
  return <span className="mark" data-wide={!logo.mark || undefined}><img src={logoFile(code, logo.mark ? '-mark' : '')} alt="" decoding="async" /></span>
}
/** The airline's name as it writes it. */
export function Wordmark({ code }: { code: string }) {
  const logo = logoOf(code)
  return logo?.ratio ? <img className="wordmark" style={{ '--r': logo.ratio } as React.CSSProperties} src={logoFile(code)} alt={airlineName(code)} decoding="async" /> : <b>{airlineName(code)}</b>
}
