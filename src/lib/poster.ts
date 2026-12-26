// The book's windows, board and receipt again, on a canvas. Same measurements as components/Illustrations.tsx.
import { flaps, pane } from '../components/Illustrations.tsx'
import { t } from './i18n.ts'
import { cash } from './money.ts'
import { ON_DEEP, TONES } from './tones.ts'
import { monthName, type Stats } from './stats.ts'

type Ctx = CanvasRenderingContext2D
/** `wide` is the most room it should take on a 1080 poster. */
interface Thing { w: number; h: number; wide: number; draw: () => void }
const SANS = '-apple-system, "SF Pro Text", system-ui, sans-serif'
const box = (c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill() }
const write = (c: Ctx, text: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = 'left') => { c.font = font; c.fillStyle = fill; c.textAlign = align; c.fillText(text, x, y); c.textAlign = 'left' }

export function drawWindows(c: Ctx, s: Stats, night: boolean): Thing {
  const max = Math.max(...s.months.map((m) => m.min), 1), { ink, soft } = TONES[night ? 'night' : 'day'], [frame, shade, air, cloud, sun] = ['#fff', '#dfe8f0', '#3f86c6', '#fff', '#fff']
  return { w: 348, h: 206, wide: 936, draw: () => s.months.forEach((m, i) => {
    const lit = m.min / max, open = m.n ? 10 + lit * 58 : 0
    c.save(); c.translate((i % 6) * 60, Math.floor(i / 6) * 108)
    c.fillStyle = frame; c.fill(new Path2D(pane(-2, -1, 52, 82)))
    c.save(); c.clip(new Path2D(pane(5, 6, 38, 68)))
    c.fillStyle = shade; c.fillRect(0, 0, 48, 80)
    if (open) {
      c.fillStyle = air; c.fillRect(0, 74 - open, 48, open)
      if (lit > 0.72) { c.beginPath(); c.arc(31, 86 - open, 5.5, 0, 7); c.fillStyle = sun; c.fill() }
      c.fillStyle = cloud; c.fill(new Path2D(`M-4 80V${72 - lit * 6}q8-10 17-3 5-12 17-5 9-7 22 3V80z`))
    }
    c.restore()
    const name = monthName(i, 'narrow').replace(/\D(?=.)|(?<=\d)\D$/g, ''), hours = m.n ? ` ${Math.max(1, Math.round(m.min / 60))}${t('h')}` : ''
    c.font = `500 12px ${SANS}`; const a = c.measureText(name).width; c.font = `650 12px ${SANS}`; const x = 24 - (a + c.measureText(hours).width) / 2
    write(c, name, x, 97, `500 12px ${SANS}`, soft); write(c, hours, x + a, 97, `650 12px ${SANS}`, ink)
    c.restore()
  }) }
}

export function drawBoard(c: Ctx, s: Stats): Thing {
  return { w: 320, h: 140, wide: 936, draw: () => {
    write(c, t('board.to'), 0, 12, `550 12px ${SANS}`, ON_DEEP.soft); write(c, t('board.late'), 320, 12, `550 12px ${SANS}`, ON_DEEP.soft, 'right')
    flaps(s.delay!.late).forEach((r, y) => [...r].forEach((ch, x) => {
      const X = x * 20.1, Y = 26 + y * 28.5
      box(c, X, Y, 18.5, 25, 3, '#223a5c')
      if (ch !== ' ') write(c, ch, X + 9.25, Y + 18.2, '600 16px ui-monospace, "SF Mono", Menlo, monospace', x > 10 ? '#ffc85c' : '#f4f5f6', 'center')
      c.fillStyle = '#0a182c'; c.fillRect(X, Y + 12.2, 18.5, 0.8)
    }))
  } }
}

export function drawReceipt(c: Ctx, s: Stats, currency: string): Thing {
  const m = s.money!, top = m.top.slice(0, 5), rest = m.top.slice(5), h = 74 + (top.length + (rest.length ? 1 : 0)) * 27 + 58
  const [paper, ink, rail] = ['#fff', '#10243f', '#3a3d43'], plain = `400 15.5px ${SANS}`, bold = `680 17px ${SANS}`
  const row = (a: string, b: string, y: number, font: string) => { write(c, a, 28, y, font, ink); write(c, b, 300, y, font, ink, 'right') }
  return { w: 328, h: h + 4, wide: 760, draw: () => {
    box(c, 2, 4, 324, 15, 7.5, rail)
    c.beginPath(); c.moveTo(10, 12); c.lineTo(318, 12); c.lineTo(318, h)
    for (let i = 21; i >= 0; i--) { c.lineTo(10 + (i + 0.5) * 14, h - 9); c.lineTo(10 + i * 14, h) }
    c.closePath(); c.save(); c.shadowColor = 'rgba(6,26,52,.28)'; c.shadowBlur = 50; c.shadowOffsetY = 24; c.fillStyle = paper; c.fill(); c.restore()
    c.globalAlpha = 0.13; c.fillStyle = ink; c.fillRect(10, 12, 308, 9); c.globalAlpha = 1
    write(c, t('money.top'), 28, 49, bold, ink)
    top.forEach((r, i) => row(`${r.leg.from} → ${r.leg.to}`, cash(r.cost, currency), 76 + i * 27, plain))
    if (rest.length) { c.globalAlpha = 0.65; row(t('more', { n: rest.length }), cash(rest.reduce((a, r) => a + r.cost, 0), currency), 76 + top.length * 27, plain); c.globalAlpha = 1 }
    c.globalAlpha = 0.4; c.strokeStyle = ink; c.lineWidth = 1; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(28, h - 56); c.lineTo(300, h - 56); c.stroke(); c.setLineDash([]); c.globalAlpha = 1
    row(t('money.total'), cash(m.total, currency), h - 30, bold)
  } }
}
