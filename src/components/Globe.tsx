import { geoDistance, geoInterpolate } from 'd3-geo'
import { useEffect, useMemo, useRef, useState } from 'react'
import { airlineName } from '../lib/airlines.ts'
import { airport } from '../lib/airports.ts'
import { arcOf, at, center, clamp, drawGlobe, fitCanvas, routesOf, visitedLand, type Arc, type Dot, type P } from '../lib/globe.ts'
import { countryName, listOf, route, t } from '../lib/i18n.ts'
import { dist, hm, shortDate, type Stats, type Units } from '../lib/stats.ts'
import { skyReady, under, type Planet } from '../lib/planet.ts'
import { tripsOf } from '../lib/trips.ts'
import { coarseWorld, fineWorld } from '../lib/world.ts'
import { Icon } from './Icons.tsx'
import { above } from './Journey.tsx'
import { Mark } from './Mark.tsx'
import { easeInOut as ease } from './SkyGlobe.tsx'
import { flag } from './Stamp.tsx'
import { fold } from './Sheet.tsx'

const NEAR = 7

export function Globe({ stats, year, units, night, onClose, onPlay }: { stats: Stats; year: string; units: Units; night: boolean; onClose: () => void; onPlay: () => void }) {
  const trips = useMemo(() => tripsOf(stats.legs), [stats])
  const codes = useMemo(() => stats.airports.map((a) => a.key), [stats])
  const calm = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const [picked, setPicked] = useState<string>(), [spot, setSpot] = useState<string>()
  const trip = trips.find((x) => x.id === picked)
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null), tip = useRef<HTMLDivElement>(null), list = useRef<HTMLOListElement>(null)
  const worlds = useRef({ low: coarseWorld, lowSeen: useMemo(() => visitedLand(coarseWorld, codes), [codes]), high: undefined as undefined | { world: typeof coarseWorld; seen: ReturnType<typeof visitedLand> } })

  const v = useRef({
    eye: center(codes).map((x, i) => (i ? clamp(x * 0.8, -40, 40) : x)) as P, zoom: 1, raf: 0, last: 0, began: 0, drawn: 0, vx: 0, vy: 0, idle: !calm, dirty: true,
    move: undefined as undefined | { from: P; to: (k: number) => P; z0: number; z1: number; at: number; ms: number },
    fingers: new Map<number, P>(), dragged: false, spots: new Map<string, P>(), flying: 0,
  })
  const web = useMemo(() => routesOf(stats.legs), [stats])
  const own = useMemo(() => trip?.legs.map((l) => ({ ...arcOf(l.from, l.to), width: 3, alpha: 1, grown: 1 }) as Arc), [trip])
  const sprites = useRef<(HTMLCanvasElement | undefined)[]>([])

  /** Where the globe sits, clear of the list. */
  const place = (w: number, h: number) => {
    const phone = w <= 760, side = phone ? 0 : Math.min(400, w * 0.34), low = phone ? 236 : 0, room = Math.min(w - side, h - low - (phone ? 70 : 0))
    return { cx: side + (w - side) / 2, cy: phone ? 70 + (h - low - 70) / 2 : h / 2, base: room * (phone ? 0.47 : 0.41) }
  }
  const planet = useRef<Planet>(undefined), sharp = useRef(false)
  const draw = (now: number, still = false) => {
    const m = v.current
    if (!canvas.current?.clientWidth) return
    const { ctx, w, h, dpr } = fitCanvas(canvas.current)
    const { cx, cy, base } = place(w, h), high = planet.current || m.zoom > 1.45 ? worlds.current.high : undefined
    const age = calm ? 1e9 : now - m.began, many = web.length, span = Math.min(1600, many * 130)
    const arcs = web.map(({ arc }, i) => {
      const mine = spot && (arc.from === spot || arc.to === spot)
      return { ...arc, alpha: trip ? 0.16 : spot ? (mine ? 1 : 0.16) : 1, grown: ease(clamp((age - (i / many) * span) / 700, 0, 1)) }
    })
    let plane
    if (own) {
      // The trip is flown leg by leg on a loop, pausing at each stop.
      const times = own.map((a) => 900 + Math.min(1, a.far / 1.7) * 1900), stop = 550, loop = times.reduce((s, x) => s + x + stop, 1300)
      let clock = calm ? Infinity : (now - m.flying) % loop, i = 0
      while (i < own.length && clock > times[i] + stop) clock -= times[i++] + stop
      own.forEach((a, j) => { a.alpha = j < i ? 1 : 0.34; arcs.push(a) })
      if (i < own.length) { const p = ease(clamp(clock / times[i], 0, 1)); arcs.push({ ...own[i], alpha: 1, grown: p }); if (p < 1) plane = { arc: own[i], p, size: w <= 760 ? 74 : 96, sprite: sprites.current[i] } }
    }
    const main = new Set(trip?.stops ?? (spot ? [spot, ...web.flatMap(({ arc: a }) => (a.from === spot ? [a.to] : a.to === spot ? [a.from] : []))] : []))
    const names = trip || spot || m.zoom > 2
    const dots: Dot[] = stats.airports.map((a) => {
      const on = !main.size || main.has(a.key)
      return { code: a.key, size: a.key === spot ? 6 : a.n >= 10 ? 4.6 : a.n > 2 ? 3.8 : 3, alpha: on ? 1 : 0.3, label: !on ? undefined : names ? airport(a.key)!.city : a.key }
    }).sort((a, b) => b.alpha - a.alpha || +(b.code === spot) - +(a.code === spot))
    // Two airports in one city share its name.
    const said = new Set<string>()
    for (const d of dots) if (d.label && names) { if (said.has(d.label)) d.label = undefined; else said.add(d.label) }
    m.spots = drawGlobe(ctx, { w, h, cx, cy, r: base * m.zoom, eye: m.eye, night, world: high?.world ?? worlds.current.low, visited: high?.seen ?? worlds.current.lowSeen, arcs, dots, plane, clear: clamp((m.zoom - 1.15) / 0.65, 0, 1), crisp: still }, dpr, planet.current)
    sharp.current = still || !planet.current || m.zoom < 1.8
    if (tip.current && spot) {
      const p = m.spots.get(spot), el = tip.current
      el.style.visibility = p ? 'visible' : 'hidden'
      if (p) { const x = clamp(p[0] - el.offsetWidth / 2, 12, w - el.offsetWidth - 12), below = p[1] < el.offsetHeight + 90; el.style.transform = `translate(${x}px, ${below ? p[1] + 22 : p[1] - el.offsetHeight - 20}px)` }
    }
  }
  const drawRef = useRef(draw)
  drawRef.current = draw

  const tick = (now: number) => {
    const m = v.current, dt = Math.min(50, now - m.last)
    m.last = now
    let busy = m.dirty || !!picked_.current || now - m.began < 2600
    m.dirty = false
    if (m.move) {
      const k = clamp((now - m.move.at) / m.move.ms, 0, 1), e = ease(k)
      m.eye = m.move.to(e); m.zoom = m.move.z0 * (m.move.z1 / m.move.z0) ** e
      if (k >= 1) m.move = undefined
      busy = true
    } else if (!m.fingers.size && Math.hypot(m.vx, m.vy) > 0.0006) {
      turn(m.vx * dt, m.vy * dt)
      const slow = 0.9965 ** dt; m.vx *= slow; m.vy *= slow; busy = true
    } else if (m.idle) { m.eye = [m.eye[0] + dt * 0.0032, m.eye[1]]; busy = true }
    if (busy) { drawRef.current(now); m.drawn = now } else if (!sharp.current && !m.fingers.size && now - m.drawn > 140) drawRef.current(now, true)
    m.raf = requestAnimationFrame(tick)
  }
  const picked_ = useRef(picked)
  picked_.current = calm ? undefined : picked
  const turn = (dLon: number, dLat: number) => { const m = v.current; m.eye = [((m.eye[0] + dLon + 540) % 360) - 180, clamp(m.eye[1] + dLat, -85, 85)]; m.dirty = true }
  const fly = (to: P, zoom: number) => {
    const m = v.current, from = m.eye, way = geoInterpolate(from, to)
    m.idle = false; m.vx = m.vy = 0; m.dirty = true
    if (calm) { m.eye = to; m.zoom = zoom; return }
    m.move = { from, to: (k) => (geoDistance(from, to) < 1e-4 ? to : (way(k) as P)), z0: m.zoom, z1: zoom, at: performance.now(), ms: 1200 }
  }
  const frame = (stops: string[]) => {
    const c = center(stops), far = Math.max(0.05, ...stops.map((s) => geoDistance(c, at(s))))
    // Close enough to read the trip, never so close that the planet stops looking like one.
    fly([c[0], clamp(c[1], -70, 70)], far > 1.2 ? 1 : clamp(0.78 / Math.sin(far), 1, innerWidth <= 760 ? 1.6 : 1.85))
  }
  const pick = (id?: string) => {
    setSpot(undefined); setPicked(id)
    const x = trips.find((y) => y.id === id)
    v.current.flying = performance.now() + 700
    if (!x) return frame(codes)
    sprites.current = []
    x.legs.forEach((l, i) => void above(l).then((s) => { if (picked_.current === id || calm) sprites.current[i] = s }))
    frame(x.stops)
  }
  const zoomBy = (k: number, smooth = false) => { const m = v.current, z = clamp(m.zoom * k, 0.8, NEAR); m.idle = false; if (smooth) fly(m.eye, z); else { m.move = undefined; m.zoom = z; m.dirty = true } }

  useEffect(() => {
    dialog.current!.showModal()
    dialog.current!.focus()
    const m = v.current, c = canvas.current!
    planet.current = under(c)
    m.began = m.last = performance.now()
    void fineWorld().then((world) => { worlds.current.high = { world, seen: visitedLand(world, codes) }; m.dirty = true })
    void skyReady().then(() => { m.dirty = true })
    m.raf = requestAnimationFrame(tick)
    const size = new ResizeObserver(() => { drawRef.current(performance.now()) })
    size.observe(c)
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0022))) }
    c.addEventListener('wheel', wheel, { passive: false })
    return () => { cancelAnimationFrame(m.raf); size.disconnect(); c.removeEventListener('wheel', wheel) }
  }, []) // eslint-disable-line
  useEffect(() => { v.current.dirty = true; list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'instant' : 'smooth' }) }, [picked, spot, night, units, calm])

  const down = (e: React.PointerEvent) => {
    const m = v.current
    e.currentTarget.setPointerCapture(e.pointerId)
    if (m.fingers.size >= 2) return
    if (!m.fingers.size) m.dragged = false
    m.fingers.set(e.pointerId, [e.clientX, e.clientY]); m.move = undefined; m.idle = false; m.vx = m.vy = 0
  }
  const move = (e: React.PointerEvent) => {
    const m = v.current, was = m.fingers.get(e.pointerId), c = canvas.current!
    if (!was) { if (e.pointerType === 'mouse') c.style.cursor = near(e) ? 'pointer' : ''; return }
    const now: P = [e.clientX, e.clientY], dx = now[0] - was[0], dy = now[1] - was[1]
    // A small wobble is still a tap.
    if (!m.dragged && Math.hypot(dx, dy) < 5) return
    const others = [...m.fingers].filter(([id]) => id !== e.pointerId).map(([, p]) => p)
    m.fingers.set(e.pointerId, now); m.dragged = true
    if (others[0]) zoomBy(Math.hypot(now[0] - others[0][0], now[1] - others[0][1]) / Math.max(1, Math.hypot(was[0] - others[0][0], was[1] - others[0][1])))
    const deg = (180 / Math.PI) / (place(c.clientWidth, c.clientHeight).base * m.zoom) / (others.length ? 2 : 1)
    const stretch = Math.min(3, 1 / Math.max(0.3, Math.cos((m.eye[1] * Math.PI) / 180)))
    turn(-dx * deg * stretch, dy * deg)
    const ms = Math.max(4, e.timeStamp - (stamp.current || e.timeStamp - 16)); stamp.current = e.timeStamp
    m.vx = m.vx * 0.4 + (-dx * deg * stretch / ms) * 0.6; m.vy = m.vy * 0.4 + ((dy * deg) / ms) * 0.6
  }
  const stamp = useRef(0)
  const near = (e: React.PointerEvent) => { const b = canvas.current!.getBoundingClientRect(); return [...v.current.spots].map(([code, p]) => [code, Math.hypot(p[0] - e.clientX + b.left, p[1] - e.clientY + b.top)] as const).filter((x) => x[1] < (e.pointerType === 'mouse' ? 16 : 26)).sort((a, b) => a[1] - b[1])[0]?.[0] }
  const up = (e: React.PointerEvent) => {
    const m = v.current
    if (!m.fingers.delete(e.pointerId)) return
    if (calm || m.fingers.size || e.timeStamp - stamp.current > 60) m.vx = m.vy = 0
    if (m.dragged || e.type === 'pointercancel') return
    const code = near(e)
    if (code && trip) setPicked(undefined)
    setSpot(code === spot ? undefined : code)
  }

  const when = (d: string) => `${shortDate(d)}${year === 'All' ? ` ${d.slice(0, 4)}` : ''}`
  const days = (a: string, b: string) => (a === b ? when(a) : `${when(a)} – ${when(b)}`)
  const here = spot ? stats.legs.filter((l) => l.from === spot || l.to === spot) : []
  return (
    <dialog ref={dialog} tabIndex={-1} className="journey g" aria-label={t('globe.open')} onCancel={(e) => { e.preventDefault(); if (spot) setSpot(undefined); else onClose() }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key]
        if (step && e.target === dialog.current) { e.preventDefault(); v.current.idle = false; v.current.move = undefined; turn(step[0] / v.current.zoom, step[1] / v.current.zoom) }
        if (e.key === '+' || e.key === '=') zoomBy(1.3)
        if (e.key === '-') zoomBy(1 / 1.3)
      }}>
      <canvas ref={canvas} role="img" aria-label={t('map.label', { routes: stats.routes.length, airports: stats.airports.length })} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <aside className="g-side">
        <header>
          <h2>{year === 'All' ? t('globe.all') : t('globe.year', { year })}</h2>
          <p>{listOf([t('globe.trips', { n: trips.length }), t('countries', { n: stats.countries.length }), `${dist(stats.km, units)} ${units}`])}</p>
          <button className="btn primary" onClick={onPlay}><Icon name="play" size={16} />{t('globe.play')}</button>
        </header>
        <ol ref={list}>
          <li><button className="g-trip" aria-pressed={!trip} onClick={() => pick()}><b>{t('globe.every')}</b><small>{t('flights', { n: stats.legs.length })}</small></button></li>
          {trips.map((x) => (
            <li key={x.id}>
              <button className="g-trip" aria-pressed={x === trip} onClick={() => pick(x === trip ? undefined : x.id)}>
                <b>{listOf(x.places.slice(0, 3))}{x.places.length > 3 && ` +${x.places.length - 3}`}</b>
                <small>{days(x.legs[0].date, x.legs.at(-1)!.date)}</small>
                <span className="g-way">{x.stops.length > 7 ? [...x.stops.slice(0, 3), '…', ...x.stops.slice(-3)].join(' → ') : x.stops.join(' → ')}</span>
              </button>
              {x === trip && (
                <div className="g-legs">
                  <ol>{x.legs.map((l) => <li key={l.id}><Mark code={l.airline} /><span><b>{route(airport(l.from)!.city, airport(l.to)!.city)}</b><small>{listOf([shortDate(l.date), l.airline && airlineName(l.airline) + (l.number ? ` ${l.number}` : ''), hm(l.min)].filter((s): s is string => !!s))}</small></span></li>)}</ol>
                  <p>{listOf([`${dist(x.km, units)} ${units}`, hm(x.min)])}</p>
                </div>
              )}
            </li>
          ))}
        </ol>
      </aside>
      {spot && (
        <div className="g-tip" ref={tip} role="status" style={{ visibility: 'hidden' }}>
          <h3>{airport(spot)!.city} <small>{spot}</small></h3>
          <p>{flag(airport(spot)!.country)} {countryName(airport(spot)!.country)}, {t('flights', { n: here.length })}</p>
          <ul>{here.slice(-4).map((l) => <li key={l.id}><time>{when(l.date)}</time>{l.from === spot ? `→ ${airport(l.to)!.city}` : `← ${airport(l.from)!.city}`}</li>)}</ul>
          {here.length > 4 && <p>{t('more', { n: here.length - 4 })}</p>}
        </div>
      )}
      <div className="g-tools">
        <button className="round" onClick={() => fold(dialog.current!, onClose)} aria-label={t('close')}><Icon name="close" /></button>
        <button className="round zoom" onClick={() => zoomBy(1.6, true)} aria-label={t('globe.in')}><Icon name="plus" /></button>
        <button className="round zoom" onClick={() => zoomBy(1 / 1.6, true)} aria-label={t('globe.out')}><Icon name="minus" /></button>
      </div>
    </dialog>
  )
}
