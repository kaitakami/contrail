import { useEffect, useRef, useState } from 'react'
import { airlineName } from '../lib/airlines.ts'
import { liveryOf, typeOf, type Type } from '../lib/fleet.ts'
import type { View } from '../lib/aircraft.ts'

// Three.js is big, so it only arrives once there is an aircraft to show.
export const load = () => import('../lib/aircraft.ts')

interface Ask { type: Type; airline?: string; view: View; w: number; h: number; metres?: number }
const taken = new Map<string, Promise<HTMLCanvasElement | undefined>>()
let moved = 0
/** Something is moving, so pictures can wait. */
export const stir = () => { moved = performance.now() }
const settled = async () => { do await new Promise((r) => setTimeout(r, 16)); while (performance.now() - moved < 250) }
let line: Promise<unknown> = Promise.resolve()
/** One picture at a time, with a breath in between, so the page stays smooth. A browser without WebGL gets none. */
export function photo(a: Ask) {
  const key = JSON.stringify(a)
  let p = taken.get(key)
  if (!p) {
    p = line.then(async () => { const { photograph } = await load(); await settled(); return photograph(a.type, liveryOf(a.airline), a.airline ? airlineName(a.airline) : '', a.airline, a.view, a.w, a.h, a.metres) }).catch(() => undefined)
    line = p
    taken.set(key, p)
  }
  return p
}

export function AircraftPhoto({ aircraft, airline, view, w, h, metres, className }: { aircraft: string; airline?: string; view: View; w: number; h: number; metres?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), type = typeOf(aircraft)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let off = false
    setReady(false)
    if (type) void photo({ type, airline, view, w, h, metres }).then((c) => { if (c && ref.current && !off) { ref.current.getContext('2d')!.drawImage(c, 0, 0); setReady(true) } })
    return () => { off = true }
  }, [aircraft, airline, view, w, h, metres])
  return type ? <canvas key={`${aircraft}${airline}`} ref={ref} width={w} height={h} className={`craft ${className ?? ''}`} data-ready={ready || undefined} aria-hidden="true" /> : null
}
