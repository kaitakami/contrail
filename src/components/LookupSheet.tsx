import { useEffect, useRef, useState } from 'react'
import { airport } from '../lib/airports.ts'
import { route, t, translate } from '../lib/i18n.ts'
import { lookUp } from '../lib/records.ts'
import { helpers } from '../lib/sources.ts'
import { hm, LATE, shortDate, toLeg } from '../lib/stats.ts'
import type { Flight } from '../lib/types.ts'
import { Copy, RUN } from './Fields.tsx'
import { Board } from './Illustrations.tsx'
import { Sheet } from './Sheet.tsx'

export function LookupSheet({ flights, onSave, onClose }: { flights: Flight[]; onSave: (changed: Flight[], missed: string[]) => void; onClose: () => void }) {
  const [helper, setHelper] = useState<boolean>()
  const [busy, setBusy] = useState<{ megabytes: number; done: number; total: number }>()
  const [found, setFound] = useState<Flight[]>()
  const [flew, setFlew] = useState(new Set<string>())
  const [problem, setProblem] = useState('')
  const abort = useRef<AbortController>(undefined)
  useEffect(() => { void helpers().then((h) => setHelper(h.mailbox)); return () => abort.current?.abort() }, [])
  const months = [...new Set(flights.map((f) => f.date.slice(0, 7)))]
  const start = async () => {
    abort.current = new AbortController()
    setProblem(''); setBusy({ megabytes: 0, done: 0, total: months.length })
    try { setFound(await lookUp(flights, setBusy, abort.current.signal)) } catch (e) { if (!abort.current.signal.aborted) setProblem(e instanceof Error ? translate(e.message) : t('err.any')) }
    setBusy(undefined)
  }
  const canceled = found?.filter((f) => f.status) ?? []
  const late = found?.filter((f) => !f.status && (f.delay ?? 0) >= LATE).map(toLeg).sort((a, b) => b.delay! - a.delay!) ?? []
  const save = () => onSave(found!.map((f) => (f.status && flew.has(f.id) ? { ...flights.find((x) => x.id === f.id)!, confirmed: true } : f)), flights.filter((f) => !found!.some((x) => x.id === f.id)).map((f) => f.id))

  const footer = helper === undefined || busy ? undefined : found ? <button className="btn primary big" onClick={found.length ? save : onClose}>{found.length ? t('look.save') : t('close')}</button>
    : helper ? <button className="btn primary big" onClick={start}>{t('look.go', { n: flights.length })}</button> : undefined
  return (
    <Sheet title={t('look.title')} onClose={onClose} footer={footer}>
      <div className="view">
        {problem && <p className="problem" role="alert">{problem}</p>}
        {!busy && <Board legs={late} />}
        {busy ? (
          <div className="busy" role="status">
            <div className="sky"><i style={{ width: `${4 + 96 * (busy.done / Math.max(1, busy.total))}%` }} /></div>
            <p className="busy-n">{t('look.months', { done: busy.done, n: busy.total })}</p><p>{busy.megabytes ? t('look.mb', { n: busy.megabytes }) : t('look.wait')}</p>
            <button className="btn quiet" onClick={() => abort.current?.abort()}>{t('stop')}</button>
          </div>
        ) : found ? (
          <>
            <p className="lead">{found.length ? `${t('look.found', { found: found.length, n: flights.length })} ${late.length ? t('look.late', { n: late.length, time: hm(late.reduce((s, l) => s + l.delay!, 0)) }) : t('look.onTime')}` : t('look.none')}</p>
            {canceled.length > 0 && <section className="review"><h3>{t('look.canceled')}</h3><ul>{canceled.map((f) => <li key={f.id}><span className="r-main grow"><b>{route(airport(f.from)!.city, airport(f.to)!.city)}</b><small>{shortDate(f.date)}</small></span><button className="btn quiet" aria-pressed={flew.has(f.id)} onClick={() => { const n = new Set(flew); if (!n.delete(f.id)) n.add(f.id); setFlew(n) }}>{flew.has(f.id) ? t('look.counted') : t('look.flew')}</button></li>)}</ul></section>}
          </>
        ) : (
          <>
            <p className="lead">{t('look.text', { n: flights.length })}</p>
            {helper === false ? <section className="aside"><p>{t('look.local')}</p><Copy text={RUN} /></section>
              : <p className="fine">{t('look.big')}</p>}
          </>
        )}
      </div>
    </Sheet>
  )
}
