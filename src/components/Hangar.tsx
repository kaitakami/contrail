import type * as THREE from 'three'
import { useEffect, useMemo, useRef, useState } from 'react'
import { airlineName } from '../lib/airlines.ts'
import { airport } from '../lib/airports.ts'
import { liveryOf, typeOf } from '../lib/fleet.ts'
import { listOf, num, route, t } from '../lib/i18n.ts'
import { dist, hm, shortDate, type Leg, type Stats, type Units } from '../lib/stats.ts'
import type { turntable } from '../lib/turntable.ts'
import { AircraftPhoto, load } from './Aircraft.tsx'
import { Icon } from './Icons.tsx'
import { Mark } from './Mark.tsx'
import { fold } from './Sheet.tsx'

interface Plane { key: string; legs: Leg[]; lines: string[]; min: number; km: number }
interface Room { /** Sends an aircraft's paint to the graphics card ahead of time */ warm: (o: THREE.Object3D) => void; table: ReturnType<typeof turntable>; build: (p: Plane, airline?: string) => Promise<THREE.Group>; group: () => THREE.Group; vec: (x: number, y: number, z: number) => THREE.Vector3; dispose: (o: THREE.Object3D) => void; shown?: THREE.Object3D; where: (o: THREE.Object3D, middle?: boolean) => [number, number] }

/** A sky with more than this many aircraft in it is a swarm. */
const MOST = 13

export function fleetOf(stats: Stats): Plane[] {
  return stats.aircraft.map(({ key }) => {
    const legs = stats.legs.filter((l) => l.aircraft === key)
    const n = Map.groupBy(legs.filter((l) => l.airline), (l) => l.airline!)
    return { key, legs, lines: [...n].sort((a, b) => b[1].length - a[1].length).map(([k]) => k), min: legs.reduce((s, l) => s + l.min, 0), km: legs.reduce((s, l) => s + l.km, 0) }
  })
}

export function Hangar({ stats, year, units, onClose }: { stats: Stats; year: string; units: Units; onClose: () => void }) {
  const fleet = useMemo(() => fleetOf(stats), [stats])
  const flock = useMemo(() => fleet.filter((p) => typeOf(p.key)).slice(0, MOST).sort((a, b) => typeOf(b.key)!.length - typeOf(a.key)!.length), [fleet])
  const [at, setAt] = useState(0), [paint, setPaint] = useState<string>(), [all, setAll] = useState(false)
  const plane = fleet[at], type = typeOf(plane.key), airline = paint ?? plane.lines[0]
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null), tags = useRef<HTMLDivElement>(null), strip = useRef<HTMLUListElement>(null)
  const [room, setRoom] = useState<Room>(), [ready, setReady] = useState(false), [flat, setFlat] = useState(false)
  const members = useRef<THREE.Object3D[]>([]), slide = useRef(0)

  useEffect(() => {
    dialog.current!.showModal()
    dialog.current!.focus()
    let off = false, undo = () => {}
    void Promise.all([load(), import('../lib/turntable.ts'), import('three')]).then(([{ studio, buildAircraft, artOf, dispose }, { turntable }, { Group, Vector3 }]) => {
      if (off) return
      const s = studio(canvas.current!), v = new Vector3()
      const where = (o: THREE.Object3D, middle = false): [number, number] => { if (middle) v.set(0, 0, 0); else v.copy(o.userData.nose); o.localToWorld(v); v.project(s.camera); return [((v.x + 1) / 2) * canvas.current!.clientWidth, ((1 - v.y) / 2) * canvas.current!.clientHeight] }
      const table = turntable(canvas.current!, s, { free: true, after: () => {
        // Names sit under their aircraft. One that would cover another stays hidden until there is room.
        const planes = members.current.map((o) => { const [x, y] = where(o), [cx, cy] = where(o, true), half = Math.abs(y - cy) * 0.8; return [cx - half, 2 * cy - y, cx + half, y] })
        const taken: number[][] = [], hits = (b: number[], q: number[]) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1], wide = canvas.current!.clientWidth
        members.current.forEach((o, i) => {
          const el = tags.current?.children[i] as HTMLElement | undefined
          if (!el) return
          const [x, y] = where(o), a = el.offsetWidth / 2, tall = el.offsetHeight, [l, top, r] = planes[i], mid = (top + y) / 2 - tall / 2
          const tries = [[x - a, y + 12], ...(i % 2 ? [[l - a * 2 - 4, mid], [r + 4, mid]] : [[r + 4, mid], [l - a * 2 - 4, mid]])].map(([p, q]) => [p, q, p + a * 2, q + tall])
          const free = tries.find((b) => b[0] >= 0 && b[2] <= wide && !taken.some((q) => hits(b, q)) && !planes.some((q, j) => j !== i && hits(b, q))), b = free ?? tries[0], clash = !free
          if (!clash) taken.push(b)
          el.style.transform = `translate(${b[0]}px, ${b[1]}px)`; el.toggleAttribute('data-shown', !clash)
        })
      } })
      const r: Room = { table, dispose, warm: (o) => o.traverse((m) => { const map = (m as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material?.map; if (map) s.renderer.initTexture(map) }), group: () => new Group(), vec: (x, y, z) => new Vector3(x, y, z), where, build: async (p, code) => buildAircraft(typeOf(p.key)!, liveryOf(code), code ? airlineName(code) : '', await artOf(code, liveryOf(code))) }
      setRoom(r)
      undo = () => { table.stop(); if (r.shown) dispose(r.shown); s.renderer.dispose() }
    }).catch(() => setFlat(true))
    return () => { off = true; undo() }
  }, [])

  useEffect(() => {
    if (!room) return
    let off = false
    const swap = (o: THREE.Object3D, ...rest: [Parameters<Room['table']['show']>[1]]) => { const old = room.shown; room.shown = o; room.table.show(o, ...rest); if (old) room.dispose(old); setReady(true); const d = slide.current; slide.current = 0; if (d) canvas.current!.animate([{ opacity: 0, transform: `translateX(${d * 60}px)` }, { opacity: 1, transform: 'none' }], { duration: 350, easing: 'cubic-bezier(.23,1,.32,1)' }) }
    members.current = []
    if (!all) {
      if (type) void room.build(plane, airline).then((o) => { if (off) room.dispose(o); else swap(o, { turn: -40, tilt: 10, room: 1.12 }) }); else setReady(false)
      return () => { off = true }
    }
    // The biggest leads. The rest fall in behind its wings, left and right in turn, every one to the same scale.
    const group = room.group()
    setReady(false)
    void (async () => {
      // Seen from in front and above. A narrow screen gets a narrower, deeper V, with a row to each so the names stay apart.
      const slim = canvas.current!.clientWidth < 760, spread = slim ? 0.42 : 0.8, back = slim ? 46 : 58, lead = typeOf(flock[0].key)!.span / 2
      let x = 0, z = [0, 0].map(() => lead * (slim ? 1.3 : 0.8))
      const made: THREE.Object3D[] = []
      for (const [i, p] of flock.entries()) {
        const T = typeOf(p.key)!, o = await room.build(p, p.lines[0]), left = i % 2
        if (i) { if (slim || left) x -= back; const half = (T.span / 2) * spread; z[left] += half; o.position.set(x, 0, left ? -z[1] : z[0]); z[left] += half + 4 }
        o.userData.nose = room.vec(T.length / 2 + 3, 0, 0)
        group.add(o); made.push(o); room.warm(o)
        // One at a time, so the page keeps answering.
        await new Promise((r) => setTimeout(r, 8))
        if (off) return room.dispose(group)
      }
      members.current = made
      swap(group, { turn: 0, tilt: slim ? 62 : 40, room: slim ? 1.24 : 1.14 })
    })()
    return () => { off = true }
  }, [room, all, at, airline]) // eslint-disable-line
  useEffect(() => { strip.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }) }, [at, all])

  /** `d` is which way it travels: the old one leaves one way, the next arrives from the other. Keys pass none and change at once. */
  const go = (i: number, d = 0) => {
    if ((i + fleet.length) % fleet.length === at && !all) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) d = 0
    slide.current = d
    if (d) canvas.current!.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${d * -40}px)` }], { duration: 180, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'forwards' }).finished.then((a) => setTimeout(() => a.cancel(), 120), () => {})
     setPaint(undefined); setAll(false); setAt((i + fleet.length) % fleet.length)
  }
  const size = (m: number) => (units === 'mi' ? `${num(m * 3.28084)} ft` : `${num(m, 1)} m`)
  const biggest = Math.max(20, ...fleet.map((p) => typeOf(p.key)?.length ?? 0)) * 1.06
  const silent = stats.legs.length - fleet.reduce((s, p) => s + p.legs.length, 0)
  const facts = [[t('id.flights'), num(plane.legs.length)], [t('id.air'), hm(plane.min)], [t('p.distance'), `${dist(plane.km, units)} ${units}`], ...(type ? [[t('hangar.long'), size(type.length)], [t('hangar.span'), size(type.span)]] : [])]

  return (
    <dialog ref={dialog} tabIndex={-1} className="journey hangar" aria-label={t('hangar.open')} data-all={all || undefined} onCancel={(e) => { e.preventDefault(); onClose() }}
      onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1) } if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1) } }}>
      <canvas ref={canvas} data-ready={(ready && (all || !!type)) || undefined} aria-hidden="true" />
      {all && <div className="h-tags" ref={tags} data-ready={ready || undefined}>{flock.map((p) => <button key={p.key} onClick={() => go(fleet.indexOf(p), 1)}><b>{p.key}</b><small>{t('times', { n: p.legs.length })}</small></button>)}</div>}
      <header className="h-top">
        {flock.length > 1 && <div className="seg" role="radiogroup" aria-label={t('hangar.open')}>{[false, true].map((v) => <button key={String(v)} role="radio" aria-checked={all === v} onClick={() => setAll(v)}>{v ? t('hangar.all') : t('hangar.one')}</button>)}</div>}
        <button className="round" onClick={() => fold(dialog.current!, onClose)} aria-label={t('close')}><Icon name="close" /></button>
      </header>
      {all ? (
        <div className="h-name"><h2>{`${num(fleet.length)} ${t('craft.unit', { n: fleet.length })}`}</h2><p>{t('hangar.scale')}{silent > 0 && ` ${t('hangar.silent', { n: silent })}`}</p></div>
      ) : (
        <>
          <div className="h-name" key={plane.key}>
            <h2>{plane.key}</h2>
            {(!type || flat) && <p>{t('hangar.none')}</p>}
            {plane.lines.length > 1
              ? <div className="h-lines" role="radiogroup" aria-label={t('p.airlines')}>{plane.lines.slice(0, 6).map((l) => <button key={l} role="radio" aria-checked={l === airline} onClick={() => setPaint(l)}><Mark code={l} />{airlineName(l)}</button>)}</div>
              : airline && <p>{airlineName(airline)}</p>}
            <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </div>
          <aside className="h-log"><ol>{[...plane.legs].reverse().slice(0, 60).map((l) => <li key={l.id}><time>{shortDate(l.date)}{year === 'All' && ` ${l.date.slice(0, 4)}`}</time><b>{route(airport(l.from)!.city, airport(l.to)!.city)}</b><small>{listOf([l.airline && l.number && `${l.airline} ${l.number}`, l.seat && t('seatNo', { seat: l.seat }), l.tail].filter((s): s is string => !!s))}</small></li>)}</ol></aside>
        </>
      )}
      <nav className="h-strip" aria-label={t('p.aircraft')}>
        <button className="round" onClick={() => go(at - 1, -1)} aria-label={t('hangar.prev')}><Icon name="back" /></button>
        <ul ref={strip}>{fleet.map((p, i) => <li key={p.key}><button aria-pressed={!all && i === at} onClick={() => go(i, i < at ? -1 : 1)}>{typeOf(p.key) ? <AircraftPhoto aircraft={p.key} airline={p.lines[0]} view="side" w={440} h={150} metres={biggest} /> : <span className="h-blank"><Icon name="plane" size={26} /></span>}<b>{p.key}</b></button></li>)}</ul>
        <button className="round" onClick={() => go(at + 1, 1)} aria-label={t('hangar.next')}><Icon name="next" /></button>
      </nav>
    </dialog>
  )
}
