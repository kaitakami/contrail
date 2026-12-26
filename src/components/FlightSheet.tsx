import { useState } from 'react'
import { airport } from '../lib/airports.ts'
import { t, type Key } from '../lib/i18n.ts'
import { CURRENCIES } from '../lib/money.ts'
import type { Flight, Money } from '../lib/types.ts'
import { AirportField, readNumber } from './Fields.tsx'
import { Icon } from './Icons.tsx'
import { Sheet } from './Sheet.tsx'

const STATUS: [Flight['status'], Key][] = [[undefined, 'edit.flew'], ['canceled', 'canceled'], ['changed', 'changed']]

export function FlightSheet({ flight, fresh, currency, onSave, onRemove, onClose }: { flight: Flight; fresh?: boolean; currency: string; onSave: (f: Flight) => void; onRemove: () => void; onClose: () => void }) {
  const [status, setStatus] = useState(flight.status)
  const [from, setFrom] = useState(airport(flight.from)), [to, setTo] = useState(airport(flight.to))
  const [v, setV] = useState({ date: flight.date, num: `${flight.airline ?? ''} ${flight.number ?? ''}`.trim(), dep: flight.depTime ?? '', arr: flight.arrTime ?? '', aircraft: flight.aircraft ?? '', seat: flight.seat ?? '', delay: flight.delay === undefined ? '' : String(flight.delay), price: flight.price ? String(flight.price.amount) : '', refund: flight.refund ? String(flight.refund.amount) : '' })
  const [cur, setCur] = useState(flight.price?.currency ?? flight.refund?.currency ?? currency)
  const [miss, setMiss] = useState('')
  const text = (k: keyof typeof v) => ({ value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }) })
  const money = (s: string): Money | undefined => (s && Number.isFinite(+s) ? { amount: +s, currency: cur } : undefined)

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const flightNo = readNumber(v.num)
    if (!from || !to) return setMiss(t('miss.pick'))
    if (from === to) return setMiss(t('miss.same'))
    if (!flightNo) return setMiss(t('miss.number'))
    const next = { from: from.iata, to: to.iata, date: v.date, airline: flightNo.airline ?? (flightNo.number ? flight.airline : undefined), number: flightNo.number }
    const typed = v.delay === '' ? undefined : Math.round(+v.delay)
    // A different flight can't keep the old one's record.
    const other = !fresh && (Object.keys(next) as (keyof typeof next)[]).some((k) => next[k] !== flight[k])
    const delay = typed === flight.delay ? (other && flight.delaySource === 'record' ? undefined : flight.delay) : typed
    const timesMoved = other || v.dep !== (flight.depTime ?? '') || v.arr !== (flight.arrTime ?? '')
    onSave({
      ...flight, ...next, status, confirmed: (!status && (flight.confirmed || !!flight.status)) || undefined,
      depTime: v.dep || undefined, arrTime: v.arr || undefined, aircraft: v.aircraft.trim() || undefined, seat: v.seat.trim().toUpperCase() || undefined,
      delay, delaySource: delay === undefined ? undefined : delay === flight.delay ? flight.delaySource : 'you',
      minutes: timesMoved ? undefined : flight.minutes, tail: other ? undefined : flight.tail,
      price: money(v.price), refund: status ? money(v.refund) : undefined,
    })
  }
  return (
    <Sheet title={fresh ? t('edit.new') : t('edit.title')} onClose={onClose} footer={
      <div className="row">{!fresh && <button type="button" className="btn quiet big danger" onClick={onRemove}><Icon name="trash" size={18} />{t('edit.remove')}</button>}<button className="btn primary big" form="flight">{fresh ? t('edit.add') : t('save')}</button></div>
    }>
      <form id="flight" className="form" onSubmit={save} autoComplete="off">
        <div className="seg wide" role="radiogroup" aria-label={t('edit.what')}>{STATUS.map(([s, l]) => <button type="button" key={l} role="radio" aria-checked={status === s} onClick={() => setStatus(s)}>{t(l)}</button>)}</div>
        {status && <p className="fine">{t(`edit.${status}`)}</p>}
        {miss && <p className="problem" role="alert">{miss}</p>}
        <div className="pair even"><AirportField label={t('from')} value={from} onChange={setFrom} /><AirportField label={t('to')} value={to} onChange={setTo} /></div>
        <div className="pair even"><label>{t('date')}<input type="date" required {...text('date')} /></label><label>{t('flight')}<input placeholder="AM 649" {...text('num')} /></label></div>
        <div className="pair even"><label>{t('leaves')}<input type="time" {...text('dep')} /></label><label>{t('lands')}<input type="time" {...text('arr')} /></label></div>
        {!status && <div className="pair even"><label>{t('edit.late')}<input type="number" min="-180" max="4320" placeholder={t('edit.lateHint')} {...text('delay')} /></label><label>{t('seat')}<input maxLength={4} placeholder="14A" {...text('seat')} /></label></div>}
        <div className="pair even">
          <label>{t('price')}<span className="with"><input type="number" min="0" step="any" placeholder="0" {...text('price')} /><select aria-label={t('currency')} value={cur} onChange={(e) => setCur(e.target.value)}>{[...new Set([cur, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}</select></span></label>
          {status ? <label>{t('refunded')}<input type="number" min="0" step="any" placeholder="0" {...text('refund')} /></label> : <label>{t('aircraft')}<input placeholder="Airbus A320neo" {...text('aircraft')} /></label>}
        </div>
        {!fresh && !status && <p className="fine">{t('edit.tip')}</p>}
      </form>
    </Sheet>
  )
}
