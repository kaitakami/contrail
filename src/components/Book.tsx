import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '../lib/i18n.ts'
import { stir } from './Aircraft.tsx'
import { Icon } from './Icons.tsx'
import type { PageDef } from './Pages.tsx'

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * An open booklet. `pos` counts turned leaves, so 0 is the first pair of pages.
 * It lives outside React so a drag can catch a page mid-turn and carry on from there.
 */
export function Book({ pages, extra, onPage }: { pages: PageDef[]; extra?: ReactNode; onPage?: (p: PageDef) => void }) {
  const leaves = pages.length / 2 - 1
  const root = useRef<HTMLDivElement>(null)
  const m = useRef({ pos: 0, vel: 0, target: 0, raf: 0, last: 0 })
  const [spread, setSpread] = useState(0)

  const paint = useCallback(() => {
    const el = root.current
    if (!el) return
    stir()
    const { pos } = m.current, turning = Math.floor(pos)
    el.querySelectorAll<HTMLElement>('.leaf').forEach((leaf, i) => {
      const t = clamp(pos - i, 0, 1)
      leaf.style.transform = `rotateY(${-180 * t}deg)`
      leaf.style.zIndex = String(t > 0.5 ? i + 1 : leaves * 2 - i)
      leaf.querySelectorAll<HTMLElement>('.shade').forEach((x) => { x.style.opacity = String(Math.sin(t * Math.PI) * 0.18) })
      leaf.style.visibility = Math.abs(i - turning) <= 1 ? 'visible' : 'hidden'
    })
    const [l, r] = el.querySelectorAll<HTMLElement>('.edge')
    l.style.transform = `translate(${-0.7 * pos}px, ${0.5 * pos}px)`; r.style.transform = `translate(${0.7 * (leaves - pos)}px, ${0.5 * (leaves - pos)}px)`
  }, [leaves])

  const run = useCallback((to: number, response = 0.55) => {
    const s = m.current, el = root.current!
    s.target = clamp(to, 0, leaves)
    setSpread(s.target)
    cancelAnimationFrame(s.raf)
    const land = () => { s.pos = s.target; s.vel = 0; paint() }
    if (!response || still()) return land()
    // Further than the next page, there is nothing to turn past: change at once.
    if (Math.abs(s.pos - s.target) > 1.5) { land(); el.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 180, easing: 'cubic-bezier(.23,1,.32,1)' }); return }
    const omega = (2 * Math.PI) / response
    s.last = performance.now()
    const step = (now: number) => {
      let dt = Math.min(0.032, (now - s.last) / 1000)
      s.last = now
      for (; dt > 0; dt -= 0.004) {
        const h = Math.min(dt, 0.004)
        s.vel += (-omega * omega * (s.pos - s.target) - 2 * omega * s.vel) * h
        s.pos += s.vel * h
      }
      if (Math.abs(s.pos - s.target) < 0.0008 && Math.abs(s.vel) < 0.01) return land()
      paint()
      s.raf = requestAnimationFrame(step)
    }
    s.raf = requestAnimationFrame(step)
  }, [leaves, paint])

  useLayoutEffect(paint)
  useEffect(() => { if (m.current.target > leaves) run(leaves, 0) }, [leaves, run])
  useEffect(() => () => cancelAnimationFrame(m.current.raf), [])
  useEffect(() => { onPage?.(pages[spread * 2] ?? pages[0]) }, [spread, pages]) // eslint-disable-line

  const go = useCallback((d: number, response?: number) => run(Math.round(m.current.target) + d, response), [run])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return
      if (e.key === 'ArrowRight') go(1, 0)
      if (e.key === 'ArrowLeft') go(-1, 0)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [go])

  const down = (e: React.PointerEvent) => {
    if (e.button || (e.target as HTMLElement).closest('input, label, button')) return
    const s = m.current, el = root.current!
    const rect = el.getBoundingClientRect()
    const spine = rect.left + rect.width / 2, half = rect.width / 2
    const x0 = e.clientX - spine
    const forward = x0 > 0
    const reach = clamp(Math.abs(x0), half * 0.35, half)
    const base = s.pos
    // A spring's last few percent look settled, so treat them that way.
    const lo = forward ? Math.floor(base + 0.06) : Math.ceil(base - 0.06) - 1
    let moved = false, hist = [{ t: performance.now(), p: base }]
    // The page's edge follows the pointer: its angle is whatever puts the grabbed point under it.
    const angle = (x: number) => Math.acos(clamp(x / reach, -1, 1)) / Math.PI
    const offset = base - (lo + angle(forward ? reach : -reach))
    const id = e.pointerId
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      if (!moved) {
        if (Math.abs(ev.clientX - e.clientX) < 6) return
        moved = true
        cancelAnimationFrame(s.raf)
        el.setPointerCapture(id)
      }
      const x = ev.clientX - spine - (x0 - (forward ? reach : -reach))
      s.pos = clamp(clamp(lo + angle(x) + offset, lo, lo + 1), 0, leaves)
      hist = [...hist.slice(-5), { t: performance.now(), p: s.pos }]
      paint()
    }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
      // A cancelled pointer was the start of a scroll, not a tap.
      if (!moved) return void (ev.type === 'pointerup' && go(forward ? 1 : -1))
      const a = hist[0], b = hist.at(-1)!
      s.vel = performance.now() - b.t > 80 ? 0 : (b.p - a.p) / Math.max(0.016, (b.t - a.t) / 1000)
      run(clamp(Math.round(s.pos + s.vel * 0.25), lo, lo + 1), 0.45)
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }

  const face = (p: PageDef, side: 'l' | 'r') => <div className={`page ${side}`} data-tone={p.tone} data-night={p.tone === 'deep' || undefined} data-page={p.key}><div className="page-in">{p.node}</div></div>
  return (
    <div className="book-wrap">
      <div className="book" ref={root} onPointerDown={down}>
        <i className="edge" /><i className="edge" />
        <div className="face base left" inert={spread !== 0}>{face(pages[0], 'l')}</div>
        <div className="face base right" inert={spread !== leaves}>{face(pages.at(-1)!, 'r')}</div>
        {Array.from({ length: leaves }, (_, i) => (
          <div className="leaf" key={i}>
            <div className="face front" inert={spread !== i}>{face(pages[i * 2 + 1], 'r')}<i className="shade" /></div>
            <div className="face back" inert={spread !== i + 1}>{face(pages[i * 2 + 2], 'l')}<i className="shade" /></div>
          </div>
        ))}
      </div>
      <nav className="turner" aria-label={t('book.pages')}>
        <div className="steps-nav">
          <button className="round" onClick={() => go(-1)} disabled={spread === 0} aria-label={t('book.prev')}><Icon name="back" /></button>
          <div className="dots">{Array.from({ length: leaves + 1 }, (_, i) => <button key={i} aria-label={pages[i * 2].title} aria-current={spread === i || undefined} onClick={() => run(i)} />)}</div>
          <button className="round" onClick={() => go(1)} disabled={spread === leaves} aria-label={t('book.next')}><Icon name="next" /></button>
        </div>
        {extra}
      </nav>
    </div>
  )
}

/** On a phone the pages sit side by side and the system's own scrolling does the work. */
export function Pager({ pages, extra, onPage }: { pages: PageDef[]; extra?: ReactNode; onPage?: (p: PageDef) => void }) {
  const [at, setAt] = useState(0), n = pages.length, now = Math.min(at, n - 1)
  useEffect(() => { onPage?.(pages[now]) }, [now, pages]) // eslint-disable-line
  return (
    <div className="book-wrap">
      <div className="track" onScroll={(e) => { const el = e.currentTarget; setAt(Math.round((el.scrollLeft / Math.max(1, el.scrollWidth - el.clientWidth)) * (n - 1)) || 0) }}>
        {pages.map((p) => <div className="face" key={p.key}><div className="page" data-tone={p.tone} data-night={p.tone === 'deep' || undefined} data-page={p.key}><div className="page-in">{p.node}</div></div></div>)}
      </div>
      <nav className="turner" aria-label={t('book.pages')}><p className="p-of">{t('page.of', { n: now + 1, total: n })}</p>{extra}</nav>
    </div>
  )
}
