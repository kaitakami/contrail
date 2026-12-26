import { photo } from '../components/Aircraft.tsx'
import { ON_DEEP, TONES } from './tones.ts'
import { across, face } from './type.ts'
import { typeOf } from './fleet.ts'
import { dotsOf, drawGlobe, endsOf, horizon, routesOf, visitedLand } from './globe.ts'
import { num, t } from './i18n.ts'
import { printer, skyReady } from './planet.ts'
import { cash } from './money.ts'
import { drawBoard, drawReceipt, drawWindows } from './poster.ts'
import { dist, hm, type Stats, type Units } from './stats.ts'
import { fineWorld } from './world.ts'

export type Format = 'story' | 'post'
export type Subject = 'distance' | 'time' | 'delays' | 'money' | 'aircraft'
export const FORMATS: Record<Format, [number, number]> = { story: [1080, 1920], post: [1080, 1350] }
export interface Poster { format: Format; night: boolean; subject: Subject; name: string; year: string; units: Units; currency: string; /** The planet, already drawn */ scene?: CanvasImageSource }

/** What there is to show off. */
export const subjectsOf = (s: Stats): Subject[] => ['distance', 'time', ...(s.delay?.late.length ? ['delays' as const] : []), ...(s.money ? ['money' as const] : []), ...(s.aircraft.length && typeOf(s.aircraft[0].key) ? ['aircraft' as const] : [])]

export const lapsLine = (s: Stats) => { const n = s.km / 40075; return n >= 1 ? t('dist.laps', { n }) : t('dist.part', { n: Math.max(1, Math.round(n * 100)) }) }
export const daysLine = (s: Stats) => (s.min >= 1440 ? t('time.days', { d: s.min / 1440 }) : t('time.short', { d: hm(s.min) }))
/** The airline a type was flown with, when it was only ever one. */
export const onlyWith = (s: Stats, aircraft: string) => { const n = new Set(s.legs.flatMap((l) => (l.aircraft === aircraft && l.airline ? [l.airline] : []))); return n.size === 1 ? [...n][0] : undefined }
/** The airline a type was flown with most, for its paint. */
export const flownWith = (s: Stats, aircraft: string) => { const n = new Map<string, number>(); for (const l of s.legs) if (l.aircraft === aircraft && l.airline) n.set(l.airline, (n.get(l.airline) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] }

function words(s: Stats, o: Poster): { value: string; unit?: string; line: string } {
  if (o.subject === 'time') return { value: num(Math.floor(s.min / 60)), unit: t('h'), line: daysLine(s) }
  if (o.subject === 'delays') return { value: hm(s.delay!.total), line: t('delay.note', { late: s.delay!.late.length, n: s.delay!.known }) }
  if (o.subject === 'money') return { value: cash(s.money!.total, o.currency), line: t('money.hour', { cost: cash(s.money!.perHour, o.currency) }) }
  if (o.subject === 'aircraft') return { value: s.aircraft[0].key, line: t('flights', { n: s.aircraft[0].n }) }
  return { value: dist(s.km, o.units), unit: o.units, line: lapsLine(s) }
}

const FOOT = { story: 1490, post: 1150 }
/** What a scene needs before it can be drawn in one go. */
export async function gather(s: Stats, subject: Subject) {
  const [world, plane] = await Promise.all([fineWorld(), subject === 'aircraft' ? photo({ type: typeOf(s.aircraft[0].key)!, airline: flownWith(s, s.aircraft[0].key), view: 'front', w: 1500, h: 700 }) : undefined, skyReady()])
  return { world, plane }
}
/** The planet with every trail, and the aircraft in front of it. `base` is where the number above it stands. */
export function drawScene(ctx: CanvasRenderingContext2D, s: Stats, o: Pick<Poster, 'format' | 'night'>, base: number, { world, plane }: Awaited<ReturnType<typeof gather>>) {
  const [W, H] = FORMATS[o.format]
  const top = Math.max(base + (plane ? 330 : 150), o.format === 'story' ? 700 : 480), r = o.format === 'story' ? 800 : 760, { cy, eye } = horizon(endsOf(s.legs), FOOT[o.format] - 40, top, r)
  drawGlobe(ctx, { w: W, h: H, cx: W / 2, cy, r, eye, night: o.night, world, visited: visitedLand(world, s.airports.map((x) => x.key)), arcs: routesOf(s.legs).map((x) => x.arc), dots: dotsOf(s.airports), k: 2.3 }, 1, printer(ctx))
  if (plane) { ctx.save(); ctx.shadowColor = 'rgba(6,26,52,.35)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 40; ctx.drawImage(plane, 30, top - 330, 1020, 476); ctx.restore() }
}
/** One picture of the year: the number in the sky, the planet with every trail below it. */
export async function drawShare(canvas: HTMLCanvasElement, s: Stats, o: Poster, stale = () => false) {
  const kit = !o.scene && (o.subject === 'distance' || o.subject === 'aircraft') ? await gather(s, o.subject) : undefined
  if (stale()) return
  const [W, H] = FORMATS[o.format], story = o.format === 'story'
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')!, board = o.subject === 'delays', tone = TONES[o.night ? 'night' : 'day'], { ink, soft } = board ? ON_DEEP : tone
  const font = (size: number, weight: number, spacing = 0) => { ctx.font = face(size, weight, weight > 550 ? 'semi-expanded' : 'normal').replace(weight > 550 ? '' : 'Anybody, ', ''); ctx.letterSpacing = `${size * spacing}px` }
  const say = (text: string, x: number, y: number, size: number, weight: number, color: string, max = 936, spacing = -0.02) => { do font(size, weight, spacing); while (ctx.measureText(text).width > max && size-- > 20); ctx.fillStyle = color; ctx.fillText(text, x, y); return ctx.measureText(text).width }
  ctx.fillStyle = board ? tone.deep : tone.sky; ctx.fillRect(0, 0, W, H)

  // Phones cover the top 250 and bottom 300 of a story with their own buttons.
  const head = story ? 306 : 122, foot = FOOT[o.format], { value, unit, line } = words(s, o)
  ctx.textBaseline = 'alphabetic'
  say([o.name, o.year === 'All' ? t('allYears') : o.year].filter(Boolean).join('  '), 72, head, 46, 600, ink)
  // Two words, two lines: a type like "Boeing 737-800" is too long to be big on one.
  const rows = o.subject === 'aircraft' ? value.split(/ (?=\S*\d)/).slice(0, 2) : [value], tall = (story ? 400 : 330) / (rows.length > 1 ? 1.75 : 1)
  let unitWide = 0
  if (unit) { font(tall * 0.2, 700); unitWide = ctx.measureText(unit).width + 20 }
  let base = head + 40
  for (const row of rows) base = across(ctx, row, 64, base + (row === rows[0] ? 0 : 40), 944 - unitWide, tall, ink)
  if (unit) { font(tall * 0.2, 700); ctx.fillStyle = ink; ctx.textAlign = 'right'; ctx.fillText(unit, 1012, base); ctx.textAlign = 'left' }
  say(line, 72, base + 78, 44, 500, soft)

  // Hours, delays and money each have their own object from the book. The rest is about the planet.
  const thing = o.subject === 'time' ? drawWindows(ctx, s, o.night) : board ? drawBoard(ctx, s) : o.subject === 'money' ? drawReceipt(ctx, s, o.currency) : undefined
  if (thing) {
    const y0 = base + 130, y1 = foot - 170, k = Math.min(thing.wide / thing.w, (y1 - y0) / thing.h)
    ctx.save(); ctx.translate((W - thing.w * k) / 2, y0 + (y1 - y0 - thing.h * k) / 2); ctx.scale(k, k); ctx.letterSpacing = '0px'; thing.draw(); ctx.restore()
  } else {
    if (o.scene) ctx.drawImage(o.scene, 0, 0, W, H); else drawScene(ctx, s, o, base, kit!)
  }
  ctx.textBaseline = 'alphabetic'
  // The year in short, on a navy stub.
  ctx.fillStyle = tone.deep; ctx.fillRect(0, foot - 124, W, H)
  const { ink: big, soft: small } = ON_DEEP
  const facts: [string, string][] = [[num(s.legs.length), t('id.flights')], [num(s.countries.length), t('id.countries')], o.subject === 'time' ? [`${dist(s.km, o.units)}`, o.units] : [`${num(Math.floor(s.min / 60))} ${t('h')}`, t('id.air')]]
  facts.forEach(([n, l], i) => { const x = 72 + i * 324; say(n, x, foot, 80, 700, big, 300, -0.035); say(l, x, foot + 52, 36, 500, small, 300) })
  say('Contrail', 72, foot + 138, 34, 600, small)
}
