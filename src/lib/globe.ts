import { geoContains, geoDistance, geoInterpolate, type GeoPermissibleObjects } from 'd3-geo'
import type { Planet } from './planet.ts'
import { airport } from './airports.ts'
import { trace } from './sphere.ts'
import type { Leg } from './stats.ts'
import type { World } from './world.ts'

export type P = [number, number]
export const at = (c: string): P => { const a = airport(c)!; return [a.lon, a.lat] }
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const rad = Math.PI / 180

export interface Light { sea: string[]; land: string; visited: string; border: string; coast: string; rim: string; halo: string; lit: string; dark: string; dot: string; cloud: string; ring: string; label: string; under: string }
const DAY: Light = {
  sea: ['#3a7dae', '#205a8c', '#133d68'], land: '#68788a', visited: '#8a8680', border: 'rgba(255,255,255,.26)', coast: 'rgba(226,240,250,.3)',
  rim: '205,232,250', halo: '156,200,234', lit: 'rgba(255,255,255,.2)', dark: 'rgba(8,32,64,.5)', dot: '#fff', cloud: 'rgba(250,253,255,.8)', ring: 'rgba(16,46,80,.55)', label: '#fff', under: 'rgba(18,52,88,.72)',
}
const NIGHT: Light = {
  sea: ['#1c2b52', '#121d3a', '#0a1226'], land: '#26304c', visited: '#3d4c74', border: 'rgba(150,176,230,.2)', coast: 'rgba(150,176,230,.18)',
  rim: '132,164,235', halo: '78,108,190', lit: 'rgba(160,190,255,.1)', dark: 'rgba(0,0,6,.6)', dot: '#ffe3ad', cloud: 'rgba(96,118,176,.42)', ring: 'rgba(4,7,16,.7)', label: '#eef1f8', under: 'rgba(6,9,18,.8)',
}
/** The same sky the page has, for pictures that leave it. Top, then bottom. */

const found = new WeakMap<World, { key: string; land: GeoPermissibleObjects }>()
/** Finds the shapes of the countries the airports are in. Names first, since coastal airports can fall just off the map. */
export function visitedLand(world: World, codes: string[]): GeoPermissibleObjects {
  const key = codes.join()
  const last = found.get(world)
  if (last?.key === key) return last.land
  const english = new Intl.DisplayNames(['en'], { type: 'region' })
  const one = new Map(codes.map((c) => [airport(c)!.country, c]))
  const features = [...one].flatMap(([country, code]) => {
    const name = country === 'US' ? 'United States of America' : english.of(country)
    return world.countries.find((f) => f.properties.name === name) ?? world.countries.find((f) => geoContains(f as any, at(code))) ?? []
  })
  const land = { type: 'FeatureCollection', features } as any
  found.set(world, { key, land })
  return land
}

/** The point the airports are gathered around. */
export function center(codes: string[]): P {
  let x = 0, y = 0, z = 0
  for (const c of codes) { const [lo, la] = at(c); x += Math.cos(la * rad) * Math.cos(lo * rad); y += Math.cos(la * rad) * Math.sin(lo * rad); z += Math.sin(la * rad) }
  if (!codes.length) return [-40, 25]
  return [Math.atan2(y, x) / rad, Math.atan2(z, Math.hypot(x, y)) / rad]
}

export interface Arc { from: string; to: string; way: (t: number) => P; /** Great-circle angle */ far: number; width: number; alpha: number; /** 0 to 1: how much is drawn */ grown: number; /** Never flown, so only sketched */ dashed?: boolean }
export interface Dot { code: string; size: number; alpha: number; label?: string }
export interface GlobeFrame {
  w: number; h: number; cx: number; cy: number; r: number; eye: P; night: boolean
  world: World; visited: GeoPermissibleObjects; arcs: Arc[]; dots: Dot[]
  plane?: { arc: Arc; p: number; size: number; sprite?: CanvasImageSource }
  /** Line weight, for pictures bigger than a screen */
  k?: number
  /** 0 to 1: how far the weather has cleared, close to the ground */
  clear?: number
  /** Takes the time to draw every bend of the coast, which close up the map doesn't have */
  crisp?: boolean
}

export function arcOf(from: string, to: string): Pick<Arc, 'from' | 'to' | 'way' | 'far'> {
  return { from, to, way: geoInterpolate(at(from), at(to)) as Arc['way'], far: geoDistance(at(from), at(to)) }
}

/** Each route once, in the order it was first flown, so a web of them can draw itself in order too. */
export function routesOf(legs: Leg[]) {
  const m = new Map<string, { arc: Arc; first: number; n: number; km: number }>()
  legs.forEach((l, i) => { const k = [l.from, l.to].sort().join(), x = m.get(k); if (x) { x.n++; x.km += l.km } else m.set(k, { arc: { ...arcOf(l.from, l.to), width: 2, alpha: 1, grown: 1 }, first: i, n: 1, km: l.km }) })
  return [...m.values()].map((x) => { x.arc.width = x.n >= 10 ? 3.4 : x.n > 2 ? 2.8 : 2.2; return x })
}
export const dotsOf = (airports: { key: string; n: number }[]): Dot[] => airports.map((a) => ({ code: a.key, size: a.n >= 10 ? 4.4 : a.n > 2 ? 3.6 : 2.8, alpha: 1 }))

/** Matches the canvas to its box and clears it. */
export function fitCanvas(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2), W = Math.round(w * dpr), H = Math.round(h * dpr)
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return { ctx, w, h, dpr }
}

/** The one world every screen shows. With a `planet`, that draws the ground and only the routes and names go on `ctx`. Returns where each visible airport ended up. */
export function drawGlobe(ctx: CanvasRenderingContext2D, f: GlobeFrame, dpr = 1, planet?: Planet): Map<string, P> {
  const c = f.night ? NIGHT : DAY, { cx, cy, r, w, h, k = 1 } = f
  const fill = (p: Path2D, style: string) => { ctx.fillStyle = style; ctx.fill(p, 'evenodd') }
  const stroke = (p: Path2D, style: string, width: number) => { ctx.strokeStyle = style; ctx.lineWidth = width * k; ctx.stroke(p) }
  const disc = (style: CanvasGradient, size = r) => { ctx.beginPath(); ctx.arc(cx, cy, size, 0, 7); ctx.fillStyle = style; ctx.fill() }
  const glow = (x: number, y: number, r0: number, r1: number, stops: [number, string][]) => { const g = ctx.createRadialGradient(x, y, r0, cx, cy, r1); for (const s of stops) g.addColorStop(...s); return g }
  ctx.lineCap = ctx.lineJoin = 'round'

  const view = { cx, cy, r, w, h, eye: f.eye, fine: (0.7 * k) / dpr }
  if (planet?.draw(f, c, dpr)) {
    if (f.crisp) { stroke(trace(f.world.borders, view), c.border, 0.7); stroke(trace(f.world.land, view), c.coast, 0.8) }
  } else {
  const land = trace(f.world.land, view)
  // Air around the planet, the sea lit from the upper left, land, then shade over both so they turn away together.
  const air = Math.min(r * 0.2, 90 * k)
  disc(glow(cx, cy, r * 0.985, r + air, [[0, `rgba(${c.halo},.85)`], [0.25, `rgba(${c.halo},.38)`], [0.6, `rgba(${c.halo},.1)`], [1, `rgba(${c.halo},0)`]]), r + air)
  const lx = cx - r * 0.36, ly = cy - r * 0.46
  disc(glow(lx, ly, 0, r, [[0, c.sea[0]], [0.55, c.sea[1]], [1, c.sea[2]]]))
  fill(land, c.land)
  fill(trace(f.visited, view), c.visited)
  stroke(trace(f.world.borders, view), c.border, 0.7)
  stroke(land, c.coast, 0.8)
  disc(glow(lx, ly, 0, r, [[0, c.lit], [0.5, 'rgba(255,255,255,0)'], [0.72, 'rgba(8,32,64,0)'], [1, c.dark]]))
  disc(glow(cx, cy, r * 0.86, r, [[0, `rgba(${c.rim},0)`], [0.7, `rgba(${c.rim},.1)`], [1, `rgba(${c.rim},.55)`]]))
  }

  // Routes rise off the ground, which d3 can't do, so points are placed by hand. z faces the viewer.
  const [ex, ey] = [f.eye[0] * rad, f.eye[1] * rad], se = Math.sin(ey), ce = Math.cos(ey)
  const place = ([lon, lat]: P, up = 0): [number, number, number] => {
    const a = lat * rad, b = lon * rad - ex, q = r * (1 + up), ca = Math.cos(a)
    return [cx + q * ca * Math.sin(b), cy - q * (ce * Math.sin(a) - se * ca * Math.cos(b)), q * (se * Math.sin(a) + ce * ca * Math.cos(b))]
  }
  const height = (arc: Arc, t: number) => Math.min(0.24, 0.012 + arc.far * 0.12) * Math.sin(Math.PI * t)
  /** Fades over the last eight degrees before the horizon. */
  const near = (z: number) => clamp(z / r / 0.14, 0, 1)
  const steps = (arc: Arc) => Math.max(12, Math.ceil(arc.far * 34))

  ctx.lineCap = 'butt'
  for (const arc of f.arcs) if (arc.grown > 0 && arc.alpha > 0.2) {
    const n = steps(arc)
    ctx.beginPath()
    let on = false
    for (let i = 0; i <= n; i++) { const q = place(arc.way((i / n) * arc.grown)); if (q[2] < r * 0.1) { on = false; continue } if (on) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); on = true }
    ctx.globalAlpha = arc.alpha * 0.34; ctx.strokeStyle = f.night ? '#000' : '#0b2a4c'; ctx.lineWidth = (arc.width + 0.6) * k; ctx.stroke()
  }
  ctx.globalAlpha = 1
  for (const arc of f.arcs) if (arc.grown > 0) {
    const n = steps(arc)
    let run: { x: number; y: number; w: number; a: number }[] = []
    // A trail is widest and brightest where the aircraft is, and thins out behind it.
    const lay = () => {
      if (run.length > 1) {
        const a = run[0], b = run.at(-1)!, dx = b.x - a.x, dy = b.y - a.y, long = dx * dx + dy * dy || 1
        const paint = (boost: number) => { const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y); let last = 0; for (const p of run) { last = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / long, last, 1); g.addColorStop(last, `rgba(255,255,255,${(p.a * boost).toFixed(3)})`) } return g }
        ctx.beginPath(); run.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
        if (arc.dashed) { ctx.setLineDash([3 * k, 8 * k]); ctx.strokeStyle = paint(0.9); ctx.lineWidth = arc.width * k; ctx.stroke(); ctx.setLineDash([]) } else {
          ctx.strokeStyle = paint(0.17); ctx.lineWidth = (arc.width + 5.5) * k; ctx.stroke()
          const side = (s: number) => run.map((p, i) => { const q = run[Math.max(0, i - 1)], u = run[Math.min(run.length - 1, i + 1)], m = Math.hypot(u.x - q.x, u.y - q.y) || 1; return [p.x - ((u.y - q.y) / m) * p.w * s, p.y + ((u.x - q.x) / m) * p.w * s] })
          ctx.beginPath(); [...side(0.5), ...side(-0.5).reverse()].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fillStyle = paint(1); ctx.fill()
        }
      }
      run = []
    }
    for (let i = 0; i <= n; i++) {
      const s = i / n, ground = arc.way(s * arc.grown), z = place(ground)[2], q = place(ground, arc.dashed ? 0 : height(arc, s * arc.grown))
      if (z <= 0) { lay(); continue }
      run.push({ x: q[0], y: q[1], w: mix(1, arc.width, s) * k, a: mix(0.5, 0.96, s) * near(z) * arc.alpha })
    }
    lay()
  }

  const spots = new Map<string, P>(), boxes: number[][] = []
  for (const d of f.dots) {
    const [x, y, z] = place(at(d.code)), size = d.size * k
    if (z < r * 0.05) continue
    spots.set(d.code, [x, y])
    ctx.globalAlpha = d.alpha * near(z)
    if (f.night) { const g = ctx.createRadialGradient(x, y, 0, x, y, size * 4); g.addColorStop(0, 'rgba(255,214,140,.5)'); g.addColorStop(1, 'rgba(255,214,140,0)'); ctx.beginPath(); ctx.arc(x, y, size * 4, 0, 7); ctx.fillStyle = g; ctx.fill() }
    ctx.beginPath(); ctx.arc(x, y, size + 1.6 * k, 0, 7); ctx.fillStyle = c.ring; ctx.fill()
    ctx.beginPath(); ctx.arc(x, y, size, 0, 7); ctx.fillStyle = c.dot; ctx.fill()
    boxes.push([x - size, y - size, x + size, y + size])
  }
  if (f.plane?.sprite) {
    const { arc, p, size, sprite } = f.plane, q = (t: number) => place(arc.way(t), height(arc, t))
    const here = q(p), a = q(Math.min(1, p + 0.006)), b = q(Math.max(0, p - 0.006))
    if (here[2] > 0) {
      // It climbs off the runway and settles back onto one.
      const lift = Math.sin(Math.PI * p) ** 0.6, s = size * (0.6 + 0.4 * lift)
      ctx.save(); ctx.translate(here[0], here[1]); ctx.rotate(Math.atan2(a[1] - b[1], a[0] - b[0]) + Math.PI / 2)
      ctx.shadowColor = f.night ? 'rgba(0,0,0,.6)' : 'rgba(6,26,52,.45)'; ctx.shadowBlur = 5 + 10 * lift; ctx.shadowOffsetY = (3 + 11 * lift) * dpr
      ctx.drawImage(sprite, -s / 2, -s / 2, s, s); ctx.restore()
    }
  }
  ctx.font = `600 ${13 * k}px -apple-system, "SF Pro Text", system-ui, sans-serif`; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'
  for (const d of f.dots) {
    const p = spots.get(d.code)
    if (!p || !d.label) continue
    const tw = ctx.measureText(d.label).width, g = (d.size + 7) * k, [x, y] = p, th = 8 * k
    // White names belong on the planet, not the pale sky beside it.
    const on = (a: number, b: number) => Math.hypot(a - cx, b - cy) < r - 3
    const spot = [[x + g, y], [x - g - tw, y], [x - tw / 2, y - g - 5 * k], [x - tw / 2, y + g + 5 * k]].find(([a, b]) => a > 6 && a + tw < w - 6 && on(a, b) && on(a + tw, b) && !boxes.some((q) => a < q[2] + 3 && a + tw > q[0] - 3 && b - th < q[3] && b + th > q[1]))
    if (!spot) continue
    boxes.push([spot[0], spot[1] - th, spot[0] + tw, spot[1] + th])
    ctx.globalAlpha = d.alpha
    ctx.lineWidth = 3.500 * k; ctx.strokeStyle = c.under; ctx.strokeText(d.label, spot[0], spot[1])
    ctx.fillStyle = c.label; ctx.fillText(d.label, spot[0], spot[1])
  }
  ctx.globalAlpha = 1
  return spots
}

/** Every end of every flight, so the places flown to most pull hardest on where the planet is turned. */
export const endsOf = (legs: Leg[]) => legs.flatMap((l) => [l.from, l.to])

/** Looking along the top of a planet too big for the screen. `top` is where it starts, `r` how big it is. */
export function horizon(codes: string[], h: number, top: number, r: number): { cy: number; eye: P } {
  const [lon, lat] = center(codes), cy = top + r, middle = clamp((cy - (top + h) / 2) / r, -0.9, 0.9)
  return { cy, eye: [lon, clamp(lat - Math.asin(middle) / rad, -60, 60)] }
}
