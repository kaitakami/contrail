import { useEffect, useMemo, useRef, useState } from 'react'
import { typeOf } from '../lib/fleet.ts'
import { num, t } from '../lib/i18n.ts'
import { packSky } from '../lib/planet.ts'
import { FLEET, still } from '../lib/sample.ts'
import { drawShare, type Subject } from '../lib/share.ts'
import { summarize, today, type Stats } from '../lib/stats.ts'
import { demoFlights } from '../lib/store.ts'
import { Board, Envelope, Receipt, TornPass } from './Illustrations.tsx'

const year = today().slice(0, 4)

/** The aircraft has landed, or nobody is watching it. */
const quiet = () => new Promise<void>((r) => { setTimeout(r, 2200); addEventListener('scroll', () => r(), { once: true }) })

/** Drawn when it is about to be seen. The planet and the aircraft on it are a picture, so all that is left is the words. */
function Poster({ stats, subject, night, lang }: { stats: Stats; subject: Subject; night: boolean; lang: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let off = false
    const calm = quiet(), draw = async () => {
      await calm
      const scene = subject === 'time' ? undefined : Object.assign(new Image(), { src: still(`poster-${subject}`) })
      await scene?.decode()
      if (!off) await drawShare(ref.current!, stats, { format: 'post', subject, night, name: '', year, units: 'mi', currency: 'USD', scene }, () => off)
    }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); void draw() } }, { rootMargin: '600px' })
    io.observe(ref.current!)
    return () => { off = true; io.disconnect() }
  }, [stats, subject, night, lang])
  return <canvas ref={ref} width={1080} height={1350} />
}

/** An aircraft pulling the year behind it: every airport, in order, written on its trail. */
function Flight({ stats, night }: { stats: Stats; night: boolean }) {
  const [here, setHere] = useState(false)
  const stops = stats.legs.flatMap((l, i) => (stats.legs[i - 1]?.to === l.from ? [l.to] : [l.from, l.to]))
  return (
    <div className="flight" data-here={here || undefined} aria-hidden="true">
      <div>
        <p>{stops.map((x, i) => <span key={i}>{x}</span>)}</p>
        <img src={still(night ? 'hero-night' : 'hero')} alt="" width="2200" height="620" fetchPriority="high" onLoad={() => setHere(true)} />
      </div>
    </div>
  )
}

export function Landing({ lang, night, onStart, onSample }: { lang: string; night: boolean; onStart: () => void; onSample: () => void }) {
  const stats = useMemo(() => summarize(demoFlights().filter((f) => f.date.startsWith(year)), 'USD'), [])
  // The sample opens on the planet, so its pictures are fetched while nothing is happening.
  useEffect(() => { const id = setTimeout(() => void packSky().catch(() => {}), 2500); return () => clearTimeout(id) }, [])
  const both = <div className="row"><button className="btn primary big" onClick={onStart}>{t('land.start')}</button><button className="btn quiet big" onClick={onSample}>{t('land.sample')}</button></div>
  return (
    <>
      <section className="hero">
        <div className="intro"><h1>{t('land.title')}</h1><p>{t('land.text')}</p>{both}</div>
        <Flight stats={stats} night={night} />
      </section>
      <div className="tour">
        <section className="t-posters"><div><h2>{t('land.poster')}</h2><p>{t('land.posterText')}</p></div><div className="fan" role="img" aria-label={t('share.image')}><Poster stats={stats} subject="time" night lang={lang} /><Poster stats={stats} subject="distance" night={false} lang={lang} /><Poster stats={stats} subject="aircraft" night={false} lang={lang} /></div></section>
        <section className="t-fleet"><div><h2>{t('land.fleet')}</h2><p>{t('land.fleetText')}</p></div><ul>{FLEET.map(([aircraft, airline]) => <li key={aircraft}><img src={still(aircraft)} alt="" width="1200" height="460" loading="lazy" decoding="async" /><b>{aircraft}</b><small>{num(typeOf(aircraft)!.length, 1)} m</small></li>)}</ul></section>
        <section className="t-took"><ul>
          <li><Board legs={stats.delay!.late} /><h3>{t('land.delays')}</h3><p>{t('land.delaysText')}</p></li>
          <li><Receipt stats={stats} currency="USD" /><h3>{t('land.money')}</h3><p>{t('land.moneyText')}</p></li>
          <li><TornPass flight={stats.grounded[0]} /><h3>{t('land.plans')}</h3><p>{t('land.plansText')}</p></li>
        </ul></section>
        <section className="t-end"><Envelope /><h2>{t('land.inbox')}</h2><p>{t('land.inboxText')}</p>{both}</section>
      </div>
    </>
  )
}
