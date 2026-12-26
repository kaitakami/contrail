import type * as THREE from 'three'
import type { studio } from './aircraft.ts'

/** False when there is no graphics card behind WebGL. */
const quick = () => { const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl }

export interface Shot { turn: number; tilt: number; room: number }

/**
 * Shows something in the studio, drifting slightly, that can be dragged around.
 * By default it coasts back when let go. `free` leaves it where it was turned to.
 */
export function turntable(canvas: HTMLCanvasElement, s: ReturnType<typeof studio>, o: { free?: boolean; after?: () => void } = {}) {
  let calm = matchMedia('(prefers-reduced-motion: reduce)').matches || !quick()
  let raf = 0, last = 0, slow = 0, shot: Shot = { turn: -40, tilt: 9, room: 1.08 }, plane: THREE.Object3D | undefined, fit: ReturnType<typeof s.fit> | undefined
  const spin = { turn: 0, tilt: 0, vt: 0, vl: 0, held: false, x: 0, y: 0, seen: 0, moved: 0 }
  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h || !plane) return
    s.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); s.renderer.setSize(w, h, false)
    plane.rotation.set(0, 0, 0); plane.position.y = 0
    fit = s.fit(plane, shot.turn, shot.tilt, w, h, shot.room)
    draw(performance.now())
  }
  const draw = (now: number) => {
    if (!plane || !fit) return
    const dt = Math.min(0.05, (now - last) / 1000 || 0)
    last = now
    if (!spin.held) for (const [k, v] of [['turn', 'vt'], ['tilt', 'vl']] as const) { spin[v] += ((o.free ? 0 : -26 * spin[k]) - (o.free ? 3.2 : 9.5) * spin[v]) * dt; spin[k] += spin[v] * dt }
    spin.tilt = Math.max(-28 - shot.tilt, Math.min(76 - shot.tilt, spin.tilt))
    const t = calm ? 0 : now / 1000
    plane.rotation.set(Math.sin(t * 0.55) * 0.022, 0, Math.sin(t * 0.42 + 1) * 0.01)
    plane.position.y = Math.sin(t * 0.5) * 0.45
    s.aim(shot.turn + spin.turn, shot.tilt + spin.tilt, fit.metres, canvas.clientWidth, canvas.clientHeight, fit.at)
    s.renderer.render(s.scene, s.camera)
    o.after?.()
  }
  const loop = (now: number) => {
    // Frames that keep arriving late mean the page is struggling, so hold still instead.
    slow = last && now - last > 70 && now - last < 1000 ? slow + 1 : 0
    draw(now)
    if (slow >= 5) calm = true
    else raf = requestAnimationFrame(loop)
  }
  const run = (on: boolean) => { cancelAnimationFrame(raf); if (on && !calm) raf = requestAnimationFrame(loop) }
  const down = (e: PointerEvent) => { if (spin.held) return; Object.assign(spin, { held: true, x: e.clientX, y: e.clientY, seen: e.timeStamp, vt: 0, vl: 0, moved: 0 }); canvas.setPointerCapture(e.pointerId) }
  const move = (e: PointerEvent) => {
    if (!spin.held) return
    const dt = Math.max(0.004, (e.timeStamp - spin.seen) / 1000), a = (e.clientX - spin.x) * 0.32, b = (e.clientY - spin.y) * 0.2
    spin.turn -= a; spin.tilt += b; spin.vt = (-a / dt) * 0.6; spin.vl = (b / dt) * 0.6; spin.x = e.clientX; spin.y = e.clientY; spin.seen = e.timeStamp
    if (calm) draw(performance.now())
  }
  const up = (e: PointerEvent) => {
    spin.held = false
    if (e.timeStamp - spin.seen > 60) spin.vt = spin.vl = 0
    if (calm) { spin.vt = spin.vl = 0; if (!o.free) spin.turn = spin.tilt = 0; draw(performance.now()) }
  }
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up)
  const watch = new IntersectionObserver(([e]) => run(e.isIntersecting)), ro = new ResizeObserver(size)
  watch.observe(canvas); ro.observe(canvas)
  return {
    show(next: THREE.Object3D, from: Shot) {
      if (plane) s.scene.remove(plane)
      plane = next; shot = from; s.scene.add(next)
      spin.turn = 0; spin.tilt = 0; spin.vl = 0; spin.vt = 0
      size()
    },
    /** Something was added to what is showing. */
    refit: size,
    turnBy(deg: number) { spin.vt += calm ? 0 : deg * 3.2; if (calm) { spin.turn += deg; draw(performance.now()) } },
    stop() {
      run(false); watch.disconnect(); ro.disconnect()
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up)
    },
  }
}
