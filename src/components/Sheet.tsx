import { useEffect, useRef, type ReactNode } from 'react'
import { t } from '../lib/i18n.ts'
import { Icon } from './Icons.tsx'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** Lets a full-screen page shrink back to the button it came from before it goes. */
export function fold(el: HTMLElement, done: () => void) {
  if (calm()) return done()
  el.dataset.closing = ''
  setTimeout(done, 200)
}

export function Sheet({ title, onClose, onBack, children, footer, wide, busy }: { /** Keeps a stray click outside from closing it */ busy?: boolean; title: string; onClose: () => void; onBack?: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), panel = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  const close = () => {
    const el = ref.current!
    el.dataset.closing = ''
    const done = () => { el.close(); onClose() }
    if (calm()) return done()
    setTimeout(done, 180)
  }

  // On a phone the sheet hangs from the bottom edge, and its header is the handle.
  const drag = useRef({ id: -1, y0: 0, y: 0, v: 0, at: 0, raf: 0 })
  const put = (y: number) => { const p = panel.current; if (!p) return; drag.current.y = y; p.style.transform = y ? `translateY(${y}px)` : ''; ref.current!.style.setProperty('--dim', String(1 - Math.max(0, y) / p.offsetHeight)) }
  const settle = (to: number, done?: () => void) => {
    const d = drag.current, w = (2 * Math.PI) / 0.3, damp = done ? 1 : 0.8
    if (calm()) { put(to); return done?.() }
    let last = performance.now()
    const step = (now: number) => {
      let dt = Math.min(0.032, (now - last) / 1000); last = now
      for (; dt > 0; dt -= 0.004) { const h = Math.min(dt, 0.004); d.v += (-w * w * (d.y - to) - 2 * damp * w * d.v) * h; d.y += d.v * h }
      if (Math.abs(d.y - to) < 0.5 && Math.abs(d.v) < 12) { d.v = 0; put(to); return done?.() }
      put(d.y)
      d.raf = requestAnimationFrame(step)
    }
    d.raf = requestAnimationFrame(step)
  }
  useEffect(() => () => cancelAnimationFrame(drag.current.raf), [])
  const down = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current
    if (d.id >= 0 || e.button || innerWidth > 760 || (e.target as HTMLElement).closest('button')) return
    cancelAnimationFrame(d.raf)
    e.currentTarget.setPointerCapture(e.pointerId)
    panel.current!.style.animation = 'none'
    Object.assign(d, { id: e.pointerId, y0: e.clientY - d.y, v: 0, at: e.timeStamp })
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (e.pointerId !== d.id) return
    const pull = e.clientY - d.y0, y = pull > 0 ? pull : -((-pull * 60 * 0.55) / (60 + 0.55 * -pull))
    d.v = d.v * 0.4 + ((y - d.y) / Math.max(0.004, (e.timeStamp - d.at) / 1000)) * 0.6
    d.at = e.timeStamp
    put(y)
  }
  const up = (e: React.PointerEvent) => {
    const d = drag.current
    if (e.pointerId !== d.id) return
    d.id = -1
    if (e.timeStamp - d.at > 80) d.v = 0
    const tall = panel.current!.offsetHeight
    if (e.type !== 'pointercancel' && (d.v > 110 && d.y > 8 || (d.y > tall / 4 && d.v > -110))) { ref.current!.dataset.dropped = ''; settle(tall + 40, () => { ref.current?.close(); onClose() }) } else settle(0)
  }
  return (
    <dialog ref={ref} className="sheet" data-wide={wide || undefined} aria-label={title} onCancel={(e) => { e.preventDefault(); close() }} onPointerDown={(e) => { if (e.target === ref.current && !busy) close() }}>
      <div className="sheet-in" ref={panel}>
        <header onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {onBack ? <button className="round" onClick={onBack} aria-label={t('back')}><Icon name="back" /></button> : <span className="round-gap" />}
          <h2>{title}</h2>
          <button className="round" onClick={close} aria-label={t('close')}><Icon name="close" /></button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  )
}
