// The lettering. Anybody is drawn on the outline of a cabin window and stretches to three times its narrowest width,
// so a number can fill its page, and a long flight can be set in wider letters than a short one.
export const FACE = 'Anybody'
const FALLBACK = '-apple-system, "SF Pro Display", system-ui, sans-serif'
export const WEIGHT = 780, MAX = 150

/** Measuring needs the font, but a slow connection shouldn't hold the page back. */
export const lettering = () => Promise.race([document.fonts.load(`${WEIGHT} 40px ${FACE}`, '0Aé'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {})

let ruler: HTMLSpanElement | undefined
const known = new Map<string, number>()
/** Width of the text, in ems, at a stretch. */
function wide(text: string, stretch: number) {
  const key = `${stretch}|${text}`
  let w = known.get(key)
  if (w === undefined) {
    if (!ruler) { ruler = document.createElement('span'); ruler.setAttribute('aria-hidden', 'true'); ruler.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;contain:layout;white-space:pre;font:${WEIGHT} 100px ${FACE},${FALLBACK}`; document.body.append(ruler) }
    ruler.style.fontStretch = `${stretch}%`; ruler.textContent = text
    w = ruler.getBoundingClientRect().width / 100
    if (document.fonts.check(`${WEIGHT} 40px ${FACE}`)) known.set(key, w)
  }
  return w
}
/** The stretch and size that make `text` fill `room` ems at up to `size`. Below `least` the letters get too tight, so the size gives way instead. */
export function fit(text: string, room: number, size: number, most = MAX, least = 84) {
  const at = (s: number) => wide(text, s) * size
  if (at(most) <= room) return { stretch: most, size }
  if (at(least) >= room) return { stretch: least, size: (size * room) / at(least) }
  let lo = least, hi = most
  for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (at(mid) > room) hi = mid; else lo = mid }
  return { stretch: Math.floor(lo * 10) / 10, size }
}

type Ctx = CanvasRenderingContext2D
// A canvas only knows the named widths. What is left between two of them is a small scale.
const NAMES = [[150, 'extra-expanded'], [125, 'expanded'], [112.5, 'semi-expanded'], [100, 'normal'], [87.5, 'semi-condensed'], ] as const
export const face = (size: number, weight = WEIGHT, stretch = 'normal') => `${weight} ${stretch} ${size}px ${FACE}, ${FALLBACK}`
/** Draws `text` across exactly `room` pixels with its capitals' tops at `top`, unless even the widest letters fall short. Returns where it stands. */
export function across(c: Ctx, text: string, x: number, top: number, room: number, size: number, color: string | CanvasGradient) {
  c.save(); c.textAlign = 'left'; c.letterSpacing = '0px'
  let w = 0
  for (;; size *= 0.96) {
    const hit = NAMES.find(([, name]) => { c.font = face(size, WEIGHT, name); return (w = c.measureText(text).width) <= room })
    if (hit || size < 20) break
  }
  const base = top + size * 0.71
  c.translate(x, base); c.scale(Math.min(1.18, room / w), 1); c.fillStyle = color; c.fillText(text, 0, 0); c.restore()
  return base
}
