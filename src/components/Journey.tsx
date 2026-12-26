import { geoDistance, geoInterpolate } from 'd3-geo'
import { useEffect, useMemo, useRef, useState } from 'react'
import { airlineName } from '../lib/airlines.ts'
import { airport } from '../lib/airports.ts'
import { arcOf, at, center, drawGlobe, fitCanvas, visitedLand, type Arc, type P } from '../lib/globe.ts'
import { num, t } from '../lib/i18n.ts'
import { byDate, dist, hm, monthName, shortDate, toLeg, type Leg, type Stats, type Units } from '../lib/stats.ts'
import { typeOf } from '../lib/fleet.ts'
import { under, type Planet } from '../lib/planet.ts'
import { coarseWorld, fineWorld } from '../lib/world.ts'
import { photo } from './Aircraft.tsx'
import { Mark } from './Mark.tsx'
import { Icon } from './Icons.tsx'
import { fold } from './Sheet.tsx'
import { Stamp } from './Stamp.tsx'

interface Shot { arc: Arc; leg: Leg; from: P; to: P; way: (t: number) => P; start: number; hop: number; fly: number; hold: number; zoom: number; km: number; min: number; n: number; stamp: boolean }

const smooth = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const easeOut = (x: number) => 1 - (1 - x) ** 3
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

/** The whole film as data. Any moment can be drawn from its time alone, so scrubbing is just another frame. */
export function script(stats: Stats) {
  const all = [...stats.legs, ...stats.grounded.map(toLeg)].sort(byDate)
  const seen = new Set<string>()
  let km = 0, min = 0, n = 0, clock = 0
  const shots: Shot[] = all.map((leg, i) => {
    const from = at(leg.from), to = at(leg.to), prev = all[i - 1]
    const landed = prev && !prev.status ? prev.to : prev?.from
    const shot: Shot = {
      leg, from, to, way: geoInterpolate(from, to) as Shot['way'], arc: { ...arcOf(leg.from, leg.to), width: 3, alpha: 1, grown: 1 }, start: clock, zoom: Math.max(1.12, Math.min(3.4, (9000 / Math.max(300, leg.km)) ** 0.62)),
      hop: !prev ? 900 : landed === leg.from ? 350 : 800, fly: leg.status ? 1100 : 1300 + Math.min(1, leg.km / 11000) * 1900, hold: leg.status ? 1000 : 800,
      km, min, n, stamp: !leg.status && !seen.has(leg.to),
    }
    if (!leg.status) { seen.add(leg.to); km += leg.km; min += leg.min; n++ }
    clock += shot.hop + shot.fly + shot.hold
    return shot
  })
  // A frequent flyer's year shouldn't take ten minutes to watch.
  const rate = Math.max(1, clock / 100_000)
  return { shots, rate, end: clock, total: Math.ceil(clock + 1600 * rate), km, min, n, home: center(stats.airports.map((a) => a.key)) }
}

/** The flight's own aircraft from straight above. All share one scale, so a widebody looks bigger. */
export const above = (l: Leg) => photo({ type: typeOf(l.aircraft) ?? typeOf(l.km > 5500 ? 'Boeing 787-9' : 'Airbus A320')!, airline: l.airline, view: 'top', w: 320, h: 320, metres: 82 })

export function Journey({ stats, year, units, night, onClose, onShare }: { stats: Stats; year: string; units: Units; night: boolean; onClose: () => void; onShare: () => void }) {
  const film = useMemo(() => script(stats), [stats])
  const calm = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const bar = useRef<HTMLInputElement>(null), fill = useRef<HTMLElement>(null)
  const nums = { km: useRef<HTMLElement>(null), min: useRef<HTMLElement>(null), n: useRef<HTMLElement>(null) }
  const s = useRef({ t: 0, playing: !calm, speed: 1, last: 0, raf: 0, shot: -1, landed: false })
  const [shotAt, setShot] = useState(0), [landed, setLanded] = useState(false), [ended, setEnded] = useState(false)
  const [playing, setPlaying] = useState(!calm), [speed, setSpeed] = useState(1)
  const codes = useMemo(() => stats.airports.map((a) => a.key), [stats])
  const world = useRef({ map: coarseWorld, seen: useMemo(() => visitedLand(coarseWorld, codes), [codes]) }), sprites = useRef<(HTMLCanvasElement | undefined)[]>([])

  const planet = useRef<Planet>(undefined)
  const draw = () => {
    if (!canvas.current?.clientWidth) return
    const { t } = s.current, { ctx, w, h, dpr } = fitCanvas(canvas.current), slim = w < 760
    let i = film.shots.findLastIndex((x) => x.start <= t)
    if (i < 0) i = 0
    const shot = film.shots[i], prev = film.shots[i - 1], local = t - shot.start
    const p = smooth(clamp01((local - shot.hop) / shot.fly))
    const outro = smooth(clamp01((t - film.end) / (film.total - film.end)))

    // Camera: glide to the departure airport, then ride along just behind the plane.
    const base = prev ? (prev.leg.status ? prev.from : prev.to) : shot.from
    const arrive = smooth(clamp01(local / shot.hop))
    let eye: P = local < shot.hop ? (geoDistance(base, shot.from) > 0.001 ? (geoInterpolate(base, shot.from)(arrive) as P) : shot.from) : shot.leg.status ? shot.from : shot.way(p)
    let zoom = (prev?.zoom ?? 1) + (shot.zoom - (prev?.zoom ?? 1)) * arrive
    if (outro > 0) { eye = geoInterpolate(eye, film.home)(outro) as P; zoom += (1 - zoom) * outro }
    // The words sit in the sky at the bottom, so the planet keeps to the top, and to the right where there is width. At the end it steps down for the title above it.
    const small = Math.min(w * (slim ? 0.42 : 0.36), h * (slim ? 0.27 : 0.4)), size = small * zoom, sink = easeOut(clamp01((t - film.end - (film.total - film.end) * 0.45) / ((film.total - film.end) * 0.55)))
    const past = new Map<string, Arc>(), dots = new Map<string, number>()
    for (const x of film.shots.slice(0, outro > 0 ? i + 1 : i)) if (!x.leg.status) { past.set([x.leg.from, x.leg.to].sort().join(), { ...x.arc, width: 2, alpha: 0.42 + 0.5 * outro }); dots.set(x.leg.from, 2.8); dots.set(x.leg.to, 2.8) }
    const off = !!shot.leg.status, now = outro > 0.98 ? [] : [{ ...shot.arc, width: off ? 2 : 3.6, grown: p, dashed: off, alpha: off ? 0.8 : 1 }]
    if (now.length) { dots.set(shot.leg.from, 4); if (p >= 1 && !off) dots.set(shot.leg.to, 4.6) }
    drawGlobe(ctx, {
      w, h, cx: w * (0.5 + (w > h ? 0.13 * (1 - sink) : 0)), cy: h * (slim ? 0.38 : 0.45) + sink * h * (slim ? 0.23 : 0.33), r: size, clear: clamp01((zoom - 1.6) / 1.4) * 0.7, eye: [eye[0], eye[1] * (1 - 0.08 * clamp01(2 - zoom))], night, world: world.current.map, visited: world.current.seen,
      arcs: [...past.values(), ...now], dots: [...dots].map(([code, size]) => ({ code, size, alpha: 1 })),
      plane: !off && p < 1 && outro === 0 ? { arc: shot.arc, p, size: slim ? 120 : 190, sprite: sprites.current[i] } : undefined,
    }, dpr, planet.current)

    const gain = shot.leg.status ? 0 : p
    if (nums.km.current) nums.km.current.textContent = dist(shot.km + shot.leg.km * gain, units)
    if (nums.min.current) nums.min.current.textContent = num(Math.floor((shot.min + shot.leg.min * gain) / 60))
    if (nums.n.current) nums.n.current.textContent = num(shot.n + (gain >= 1 ? 1 : 0))
    if (bar.current) bar.current.value = String(t)
    if (fill.current) fill.current.style.transform = `scaleX(${t / film.total})`
    const down = p >= 1
    if (i !== s.current.shot || down !== s.current.landed) { s.current.shot = i; s.current.landed = down; setShot(i); setLanded(down) }
    setEnded(t >= film.total)
  }

  const loop = (now: number) => {
    const m = s.current
    if (!m.playing) return
    m.t = Math.min(film.total, m.t + Math.min(50, now - m.last) * m.speed * film.rate)
    m.last = now
    draw()
    if (m.t >= film.total) { m.playing = false; setPlaying(false); return }
    m.raf = requestAnimationFrame(loop)
  }
  const play = (on: boolean) => {
    const m = s.current
    cancelAnimationFrame(m.raf)
    if (on && m.t >= film.total) m.t = 0
    m.playing = on
    setPlaying(on)
    if (on) { m.last = performance.now(); m.raf = requestAnimationFrame(loop) }
  }
  const seek = (t: number) => { s.current.t = Math.max(0, Math.min(film.total, t)); if (!s.current.playing) draw() }
  const jump = (d: number) => {
    const i = s.current.t >= film.end ? film.shots.length + Math.min(0, d) : s.current.shot + d
    // Without motion, land on the finished flight. With it, start from the gate.
    const x = film.shots[Math.max(0, Math.min(film.shots.length - 1, i))]
    seek(i >= film.shots.length ? film.total : s.current.playing ? x.start + x.hop * 0.6 : x.start + x.hop + x.fly)
  }

  useEffect(() => {
    dialog.current!.showModal()
    dialog.current!.focus()
    planet.current = under(canvas.current!)
    if (calm) s.current.t = film.shots[0].hop + film.shots[0].fly
    draw()
    void fineWorld().then((w) => { world.current = { map: w, seen: visitedLand(w, codes) }; draw() })
    let gone = false
    void (async () => { for (const [i, x] of film.shots.entries()) { if (gone) return; if (!x.leg.status) sprites.current[i] = await above(x.leg); if (i === 0) draw() } })()
    if (!calm) play(true)
    const size = new ResizeObserver(draw)
    size.observe(canvas.current!)
    return () => { gone = true; cancelAnimationFrame(s.current.raf); s.current.playing = false; size.disconnect() }
  }, []) // eslint-disable-line

  const shot = film.shots[shotAt], leg = shot.leg, off = leg.status
  const marks = film.shots.flatMap((x, i) => (i === 0 || x.leg.date.slice(0, 7) !== film.shots[i - 1].leg.date.slice(0, 7) ? [{ at: x.start / film.total, label: monthName(+x.leg.date.slice(5, 7) - 1, 'short') }] : [])).reduce<{ at: number; label: string }[]>((kept, m, i, all) => {
    // Where two would touch, the first keeps its place, except that the last month is always named.
    const free = !kept.length || m.at - kept.at(-1)!.at > 0.075
    if (!free && i === all.length - 1 && kept.length > 1) kept.pop()
    return free || i === all.length - 1 ? [...kept, m] : kept
  }, [])
  const from = airport(leg.from)!, to = airport(leg.to)!

  return (
    <dialog ref={dialog} tabIndex={-1} className="journey film" data-night aria-label={t('film.label')} onCancel={(e) => { e.preventDefault(); onClose() }}
      onKeyDown={(e) => {
        if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); play(!s.current.playing) }
        if (e.key === 'ArrowRight') { e.preventDefault(); jump(1) }
        if (e.key === 'ArrowLeft') { e.preventDefault(); jump(-1) }
      }}>
      <canvas ref={canvas} aria-hidden="true" />
      <header className="j-top">
        <dl><div><dt>{t('id.flights')}</dt><dd ref={nums.n}>0</dd></div><div><dt>{t('p.distance')}</dt><dd><span ref={nums.km}>0</span><small>{units}</small></dd></div><div><dt>{t('id.air')}</dt><dd><span ref={nums.min}>0</span><small>{t('h')}</small></dd></div></dl>
        <button className="round" onClick={() => fold(dialog.current!, onClose)} aria-label={t('close')}><Icon name="close" /></button>
      </header>
      {!ended && (
        <div className="j-now" key={shotAt} data-off={off} aria-live={playing ? 'off' : 'polite'}>
          <p className="j-date">{shortDate(leg.date)}{year === 'All' && ` ${leg.date.slice(0, 4)}`}</p>
          <h2>{from.city} <span>{t('routeWord')}</span> {to.city}</h2>
          <p className="j-sub">{!off && leg.airline && <Mark code={leg.airline} />}<span>{off ? (off === 'canceled' ? t('film.canceled') : t('film.changed')) : [leg.airline && airlineName(leg.airline) + (leg.number ? ` ${leg.number}` : ''), leg.aircraft?.replaceAll(' ', '\u00a0'), hm(leg.min).replaceAll(' ', '\u00a0')].filter(Boolean).join(', ')}{!off && leg.delay !== undefined && leg.delay >= 15 && <>{', '}<em>{t('late', { time: hm(leg.delay) })}</em></>}</span></p>
        </div>
      )}
      {landed && shot.stamp && !ended && <div className="j-stamp" key={leg.id}><Stamp visit={{ code: leg.to, date: leg.date }} /></div>}
      {ended && (
        <div className="j-end">
          <h2>{year === 'All' ? t('film.endAll') : t('film.end', { year })}</h2>
          <p>{t('film.sum', { flights: t('flights', { n: film.n }), countries: t('countries', { n: stats.countries.length }), time: hm(film.min) })}</p>
          <div className="row"><button className="btn primary big" onClick={onShare}>{t('film.share')}</button><button className="btn quiet big" onClick={() => play(true)}>{t('film.again')}</button></div>
        </div>
      )}
      <footer className="j-bar" data-over={ended || undefined}>
        <button className="round" onClick={() => jump(-1)} aria-label={t('film.prev')}><Icon name="back" /></button>
        <button className="round play" onClick={() => play(!playing)} aria-label={playing ? t('film.pause') : t('film.play')}><Icon name={playing ? 'pause' : 'play'} size={22} /></button>
        <button className="round" onClick={() => jump(1)} aria-label={t('film.next')}><Icon name="next" /></button>
        <div className="j-line">
          <div className="j-track"><i ref={fill} />{film.shots.map((x) => <b key={x.leg.id} data-off={x.leg.status} style={{ left: `${((x.start + x.hop) / film.total) * 100}%` }} />)}</div>
          <input ref={bar} type="range" min="0" max={film.total} step="any" defaultValue="0" aria-label={t('film.pos')} onChange={(e) => seek(+e.target.value)}
            onPointerDown={() => { const was = s.current.playing; play(false); const done = () => { removeEventListener('pointerup', done); removeEventListener('pointercancel', done); if (was && s.current.t < film.total) play(true) }; addEventListener('pointerup', done); addEventListener('pointercancel', done) }} onKeyDown={(e) => { if (/Arrow(Left|Right)/.test(e.key)) e.preventDefault() }} />
          <div className="j-months">{marks.map((m) => <span key={m.at} style={{ left: `${m.at * 100}%` }}>{m.label}</span>)}</div>
        </div>
        <button className="btn quiet" onClick={() => { const n = speed === 1 ? 2 : speed === 2 ? 4 : 1; s.current.speed = n; setSpeed(n) }} aria-label={t('film.speed', { n: speed })}>{speed}×</button>
      </footer>
    </dialog>
  )
}
