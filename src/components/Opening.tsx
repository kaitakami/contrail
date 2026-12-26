import { useEffect, useMemo, useRef, useState } from 'react'
import { airlineName } from '../lib/airlines.ts'
import { typeOf } from '../lib/fleet.ts'
import { clamp, dotsOf, drawGlobe, endsOf, fitCanvas, horizon, routesOf, visitedLand } from '../lib/globe.ts'
import { t } from '../lib/i18n.ts'
import { drawShare, flownWith, lapsLine, onlyWith } from '../lib/share.ts'
import { dist, type Stats, type Units } from '../lib/stats.ts'
import { skyReady, under } from '../lib/planet.ts'
import { coarseWorld, fineWorld } from '../lib/world.ts'
import { AircraftPhoto, photo } from './Aircraft.tsx'
import { Icon } from './Icons.tsx'
import { easeInOut, easeOut } from './SkyGlobe.tsx'
import { Stamp } from './Stamp.tsx'

type Beat = 'title' | 'routes' | 'laps' | 'plane' | 'stamps' | 'poster'
const LONG: Record<Beat, number> = { title: 1500, routes: 5400, laps: 2300, plane: 2600, stamps: 2600, poster: 700 }

/**
 * The year, told once in about fifteen seconds. Tap the right for the next part and the left for the one before.
 * The clock lives outside React; React only hears about a new part.
 */
export function Opening({ stats, year, name, units, currency, night, onClose, onShare }: { stats: Stats; year: string; name: string; units: Units; currency: string; night: boolean; onClose: () => void; onShare: () => void }) {
  const star = stats.aircraft.find((a) => typeOf(a.key))
  const beats = useMemo<Beat[]>(() => ['title', 'routes', 'laps', ...(star ? ['plane' as const] : []), 'stamps', 'poster'], [star])
  const calm = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const [i, setI] = useState(0)
  const beat = beats[i], line = star && flownWith(stats, star.key)
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null), poster = useRef<HTMLCanvasElement>(null), count = useRef<HTMLElement>(null), bars = useRef<HTMLDivElement>(null)
  const clock = useRef({ i: 0, t: 0, last: 0, held: false, down: 0 })
  const web = useMemo(() => routesOf(stats.legs), [stats]), codes = useMemo(() => stats.airports.map((a) => a.key), [stats]), ends = useMemo(() => endsOf(stats.legs), [stats])

  const go = (n: number) => { clock.current.i = clamp(n, 0, beats.length - 1); clock.current.t = 0; clock.current.held = false; setI(clock.current.i) }
  useEffect(() => {
    dialog.current!.showModal(); dialog.current!.focus()
    const globe = under(canvas.current!), show = (o: number) => { for (const x of [canvas.current, globe?.canvas]) if (x) x.style.opacity = String(o) }
    let raf = 0, world = coarseWorld, seen = visitedLand(world, codes)
    // All of it while the title stands still.
    void Promise.all([fineWorld(), skyReady()]).then(([w]) => { world = w; seen = visitedLand(w, codes); globe?.ready(w, seen) })
    const c = clock.current
    c.last = performance.now()
    const frame = (now: number) => {
      const dt = Math.min(50, now - c.last), now_ = beats[c.i], long = LONG[now_]
      c.last = now
      if (!c.held) c.t += dt
      if (c.t >= long && c.i < beats.length - 1) { c.i++; c.t = 0; setI(c.i) }
      const at = c.i, k = calm ? 1 : clamp(c.t / LONG[beats[at]], 0, 1), planet = beats[at] === 'routes' || beats[at] === 'laps', leaving = beats[at - 1] === 'laps' && c.t < 400 && !calm, went = clamp(c.t / LONG[beats[at]], 0, 1)
      ;[...(bars.current?.children ?? [])].forEach((b, j) => { (b.firstChild as HTMLElement).style.transform = `scaleX(${j < at ? 1 : j > at ? 0 : went})` })
      if (canvas.current && !planet && !leaving) show(0)
      else if (canvas.current?.clientWidth) {
        const { ctx, w, h, dpr } = fitCanvas(canvas.current)
        {
          const draw = beats[at] === 'routes' ? k : 1, slim = w < 760, top = h * (slim ? 0.4 : 0.42), r = slim ? w * 0.86 : Math.min(w * 0.46, h * 0.95)
          const { cy, eye } = horizon(ends, h, top, r)
          // Rises once, drifts slowly while the trails go down, then sinks away behind the aircraft.
          const rise = beats[at] === 'routes' && !calm ? (1 - easeOut(clamp(c.t / 900, 0, 1))) * h * 0.4 : 0, drift = (1 - easeInOut(draw)) * 24, away = planet ? 0 : easeOut(clamp(c.t / 300, 0, 1))
          ctx.globalAlpha = 1
          show(1 - away)
          const pace = clamp((draw - 0.12) / 0.8, 0, 1), lap = 0.4, grown = web.map((_, j) => easeInOut(clamp((pace * (web.length + lap) - j) / (1 + lap), 0, 1)))
          drawGlobe(ctx, { w, h, cx: w / 2, cy: cy + rise + away * 60, r, eye: [eye[0] - drift, eye[1]], night, world, visited: seen, arcs: web.map(({ arc }, j) => ({ ...arc, grown: grown[j] })), dots: dotsOf(stats.airports).map((d) => { const j = web.findIndex(({ arc: a }) => a.from === d.code || a.to === d.code); return { ...d, alpha: clamp(pace * (web.length + lap) - j, 0, 1) } }) }, dpr, globe)
          if (count.current) count.current.textContent = dist(web.reduce((s, x, j) => s + x.km * grown[j], 0), units)
        }
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    // Letting go outside the window has to count too.
    const free = () => { c.held = false }, ways = ['pointerup', 'pointercancel', 'blur']
    for (const w of ways) addEventListener(w, free)
    return () => { cancelAnimationFrame(raf); for (const w of ways) removeEventListener(w, free) }
  }, []) // eslint-disable-line
  // Taken early, so it's there when its turn comes.
  useEffect(() => { if (star) void photo({ type: typeOf(star.key)!, airline: line, view: 'front', w: 1500, h: 700, metres: undefined }) }, []) // eslint-disable-line
  // Made while the stamps are still, so it holds up nothing that moves.
  const near = i >= beats.length - 2
  useEffect(() => { if (near) void drawShare(poster.current!, stats, { format: innerWidth < 760 ? 'story' : 'post', night, subject: 'distance', name, year, units, currency }) }, [near]) // eslint-disable-line

  const last = beat === 'poster'
  return (
    <dialog ref={dialog} tabIndex={-1} className="journey opening" aria-label={year === 'All' ? t('globe.all') : t('globe.year', { year })} data-beat={beat}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onKeyDown={(e) => { if (e.target !== dialog.current && e.key === ' ') return; if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(i + 1) } if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1) } }}
      onPointerDown={(e) => { clock.current.held = true; clock.current.down = e.timeStamp }}
      onClick={(e) => { if (e.timeStamp - clock.current.down > 350 || (e.target as HTMLElement).closest('button')) return; if (e.clientX < innerWidth / 3) go(i - 1); else if (!last) go(i + 1) }}>
      <canvas ref={canvas} aria-hidden="true" />
      {beat === 'title' && <h2 className="o-title">{year === 'All' ? t('globe.all') : t('globe.year', { year })}</h2>}
      {(beat === 'routes' || beat === 'laps') && (
        <div className="o-count"><p><b ref={count}>{beat === 'laps' || calm ? dist(stats.km, units) : 0}</b><span>{units}</span></p>{beat === 'laps' && <h2>{lapsLine(stats)}</h2>}</div>
      )}
      {beat === 'plane' && star && <div className="o-plane"><small>{t('open.most')}</small><h2>{star.key}</h2><p>{[onlyWith(stats, star.key) && airlineName(line!), t('flights', { n: star.n })].filter(Boolean).join(', ')}</p><AircraftPhoto aircraft={star.key} airline={line} view="front" w={1500} h={700} /></div>}
      {beat === 'stamps' && <div className="o-stamps"><h2>{`${stats.airports.length} ${t('air.unit', { n: stats.airports.length })}, ${t('countries', { n: stats.countries.length })}`}</h2><ul>{stats.visits.slice(0, 6).map((v) => <li key={v.code}><Stamp visit={v} /></li>)}</ul></div>}
      <div className="o-poster" hidden={!last}><canvas ref={poster} role="img" aria-label={t('share.image')} /><div className="row"><button className="btn primary big" onClick={onShare}><Icon name="share" size={18} />{t('bar.share')}</button><button className="btn plain big" onClick={onClose}>{t('open.book')}</button></div></div>
      <div className="o-bars" ref={bars} aria-hidden="true">{beats.map((b) => <i key={b}><b /></i>)}</div>
      <button className="btn plain o-skip" onClick={onClose}>{t('open.skip')}</button>
    </dialog>
  )
}
