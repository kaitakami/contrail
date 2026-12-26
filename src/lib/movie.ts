import { TONES } from './tones.ts'
import { across, face } from './type.ts'
import { above } from '../components/Journey.tsx'
import { airlineName } from './airlines.ts'
import { airport } from './airports.ts'
import { arcOf, at, center, clamp, drawGlobe, endsOf, visitedLand, type Arc, type P } from './globe.ts'
import { num, t } from './i18n.ts'
import { printer, skyReady } from './planet.ts'
import { lapsLine } from './share.ts'
import { dist, monthName, shortDate, type Leg, type Stats, type Units } from './stats.ts'
import { fineWorld } from './world.ts'

/** The year as a short upright video, made on this device. */
export interface Movie { /** Seconds */ long: number; /** Any moment can be drawn from its time alone. `k` is 1 for 1080 × 1920. */ draw(ctx: CanvasRenderingContext2D, s: number, k: number): void }
export const SIZE: [number, number] = [1080, 1920], RATE = 30
const [W, H] = SIZE, INTRO = 1.7, OUTRO = 4.4, rad = Math.PI / 180
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t) }
const settle = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 4

export async function movie(s: Stats, o: { name: string; year: string; units: Units; night: boolean }): Promise<Movie> {
  const [world] = await Promise.all([fineWorld(), skyReady()]), seen = visitedLand(world, s.airports.map((a) => a.key)), home = center(endsOf(s.legs))
  const middle = clamp(s.legs.length * 0.85, 3, 13), weights = s.legs.map((l) => 0.6 + Math.sqrt(l.km / 11000)), all = weights.reduce((a, b) => a + b, 0)
  let clock = INTRO, km = 0, min = 0
  const known = new Set<string>()
  const shots: { leg: Leg; long: number; start: number; km: number; min: number; arc: Arc; sprite?: HTMLCanvasElement; zoom: number; /** The first time on this route */ fresh: boolean }[] = []
  for (const [i, leg] of s.legs.entries()) {
    const long = (weights[i] / all) * middle, way = [leg.from, leg.to].sort().join(), fresh = !known.has(way)
    known.add(way)
    shots.push({ leg, long, fresh, start: clock, km, min, arc: { ...arcOf(leg.from, leg.to), width: 2, alpha: 1, grown: 1 } as Arc, sprite: long > 0.3 ? await above(leg) : undefined, zoom: clamp((8000 / Math.max(300, leg.km)) ** 0.5, 1, s.legs.length > 25 ? 1.3 : 2.1) })
    clock += long; km += leg.km; min += leg.min
  }
  const end = clock, long = end + OUTRO
  const shotAt = (x: number) => { const i = shots.findLastIndex((q) => q.start <= x); return Math.max(0, i) }
  const flown = (q: (typeof shots)[number], x: number) => smooth((x - q.start) / (q.long * 0.9))
  // The camera looks at the middle of where the aircraft was and is about to be, so it glides even when the flights come fast.
  const camera = (x: number): { eye: P; zoom: number } => {
    let a = 0, b = 0, c = 0, z = 0, sum = 0
    for (let i = -10; i <= 10; i++) {
      const w = Math.exp(-((i / 5) ** 2)), y = clamp(x + i * 0.11, INTRO, end - 0.001), q = shots[shotAt(y)], [lon, lat] = q.arc.way(flown(q, y))
      a += w * Math.cos(lat * rad) * Math.cos(lon * rad); b += w * Math.cos(lat * rad) * Math.sin(lon * rad); c += w * Math.sin(lat * rad); z += w * q.zoom; sum += w
    }
    return { eye: [Math.atan2(b, a) / rad, Math.atan2(c, Math.hypot(a, b)) / rad], zoom: z / sum }
  }
  const between = (a: P, b: P, p: number): P => arcOfPoints(a, b)(p)
  let roll = 5
  const chance = () => (roll = (roll * 16807) % 2147483647) / 2147483647
  const stars = Array.from({ length: 150 }, () => [chance() * W, chance() * H, 0.6 + chance() * 1.5, 0.15 + chance() * 0.6])

  const draw: Movie['draw'] = (ctx, x, k) => {
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.globalAlpha = 1
    const say = (text: string, px: number, y: number, size: number, weight: number, color: string, max = 936, spacing = -0.02) => { do { ctx.font = face(size, weight, weight > 550 ? 'semi-expanded' : 'normal').replace(weight > 550 ? '' : 'Anybody, ', ''); ctx.letterSpacing = `${size * spacing}px` } while (ctx.measureText(text).width > max && size-- > 20); ctx.fillStyle = color; ctx.fillText(text, px, y); return ctx.measureText(text).width }
    ctx.fillStyle = TONES.night.deep; ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = '#fff'
    for (const [sx, sy, r, a] of stars) { ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill() }
    ctx.globalAlpha = 1

    const i = shotAt(x), q = shots[i], p = x < INTRO ? 0 : flown(q, x), near = smooth((x - 0.5) / (INTRO + 0.4 - 0.5)), away = smooth((x - end + 0.15) / 1.7), cam = camera(x)
    let eye = between([home[0] - 34, home[1] * 0.6], cam.eye, near), r = 470 + (430 * cam.zoom - 470) * near
    if (away) { eye = between(eye, [home[0] + (x - end) * 2.4, home[1] * 0.75], away); r += (560 - r) * away }
    const arcs: Arc[] = shots.slice(0, x > end ? undefined : i).filter((y) => y.fresh).map((y) => ({ ...y.arc, alpha: 0.5 + 0.5 * away })), size = new Map<string, number>()
    if (x >= INTRO && x <= end) { arcs.push({ ...q.arc, width: 3.4, grown: p }); size.set(q.leg.from, 4) }
    for (const y of shots.slice(0, x > end ? undefined : i)) { size.set(y.leg.from, 3.2); size.set(y.leg.to, 3.2) }
    drawGlobe(ctx, { w: W, h: H, cx: W / 2, cy: 960 + 30 * away, r, eye, night: o.night, world, visited: seen, arcs, dots: [...size].map(([code, n]) => ({ code, size: n, alpha: 1 })), k: 2.2, clear: clamp(cam.zoom - 1.4, 0, 0.6) * (1 - away), plane: x >= INTRO && x < end && p < 1 && q.sprite ? { arc: q.arc, p, size: 300, sprite: q.sprite } : undefined }, k, printer(ctx))
    for (const [y0, y1, a0, a1] of [[0, 720, 0.9, 0], [1250, H, 0, 0.92]]) { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, `rgba(10,18,36,${a0})`); g.addColorStop(1, `rgba(10,18,36,${a1})`); ctx.fillStyle = g; ctx.fillRect(0, y0, W, y1 - y0) }
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.shadowColor = 'rgba(10,18,36,.75)'; ctx.shadowBlur = 22 * k

    const soft = '#d9e2f1', title = settle((x - 0.1) / 0.6) * (1 - smooth((x - INTRO + 0.35) / 0.35)), count = smooth((x - INTRO) / 0.35), last = settle((x - end - 0.9) / 0.7)
    // Phones cover the top 250 and bottom 300 with their own buttons.
    if (title > 0) {
      ctx.globalAlpha = title
      across(ctx, o.year === 'All' ? t('allYears') : o.year, 64, 262 + 24 * (1 - title), 952, 380, '#fff')
      if (o.name) say(o.name, 72, 1400, 56, 600, '#fff')
      say(t('flights', { n: s.legs.length }), 72, 1472, 48, 500, soft)
    }
    if (count > 0) {
      const done = x >= end ? 1 : p, miles = q.km + q.leg.km * done
      ctx.globalAlpha = count
      // The number starts narrow and is stretched by the distance until it fills the frame.
      const room = 330 + 500 * Math.sqrt(miles / Math.max(1, s.km)), base = across(ctx, dist(miles, o.units), 66, 306, room, 230, '#fff'); say(o.units, 66 + room + 16, base, 48, 700, soft)
      ctx.globalAlpha = count * (1 - smooth((x - end - 0.3) / 0.5))
      say(`${t('flights', { n: i + 1 })}   ${num(Math.floor((q.min + q.leg.min * done) / 60))} ${t('h')}`, 72, 542, 44, 500, soft)
      ctx.globalAlpha = last
      say(lapsLine(s), 72, 542, 46, 500, soft)
      ctx.globalAlpha = count * (1 - smooth((x - end - 0.1) / 0.4))
      // Too quick to read a flight at a time: just the month.
      if (q.long < 0.5) say(`${monthName(+q.leg.date.slice(5, 7) - 1)}${o.year === 'All' ? ` ${q.leg.date.slice(0, 4)}` : ''}`, 72, 1470, 84, 700, '#fff', 936, -0.035)
      else {
        say([shortDate(q.leg.date), q.leg.airline && airlineName(q.leg.airline)].filter(Boolean).join('   '), 72, 1336, 42, 500, soft)
        say(airport(q.leg.from)!.city, 72, 1412, 76, 700, soft, 936, -0.035)
        say(airport(q.leg.to)!.city, 72, 1494, 76, 700, '#fff', 936, -0.035)
      }
    }
    if (last > 0) {
      ctx.globalAlpha = last
      const facts = [[num(s.legs.length), t('id.flights')], [num(s.countries.length), t('id.countries')], [`${num(Math.floor(s.min / 60))} ${t('h')}`, t('id.air')]]
      facts.forEach(([n, l], j) => { const fx = 72 + j * 324; say(n, fx, 1440 + 20 * (1 - last), 84, 700, '#fff', 300, -0.035); say(l, fx, 1494 + 20 * (1 - last), 38, 500, soft, 300) })
      say([o.name, o.year === 'All' ? t('allYears') : o.year].filter(Boolean).join('  '), 72, 272, 46, 600, '#fff')
      say('Contrail', 72, 1580, 36, 600, soft)
    }
    ctx.globalAlpha = 1; ctx.shadowColor = 'transparent'
  }
  return { long, draw }
}
const arcOfPoints = (a: P, b: P) => (p: number): P => { const d = ((b[0] - a[0] + 540) % 360) - 180; return [a[0] + d * p, a[1] + (b[1] - a[1]) * p] }

/** Writes the film as a file. `step` hears how far along it is; returning false gives up. */
export async function record(film: Movie, step: (part: number, frame: HTMLCanvasElement) => boolean): Promise<Blob | undefined> {
  const { BufferTarget, CanvasSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output } = await import('mediabunny')
  const bitrate = 12_000_000, codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: W, height: H, bitrate })
  if (!codec) throw new Error('no codec')
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d', { alpha: false })!, output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() }), source = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 })
  output.addVideoTrack(source, { frameRate: RATE })
  await output.start()
  const n = Math.round(film.long * RATE)
  for (let i = 0; i < n; i++) {
    film.draw(ctx, i / RATE, 1)
    await source.add(i / RATE, 1 / RATE)
    if (!step((i + 1) / n, canvas)) { await output.cancel(); return }
    if (i % 4 === 0) await new Promise((r) => setTimeout(r))
  }
  await output.finalize()
  return new Blob([output.target.buffer!], { type: 'video/mp4' })
}
