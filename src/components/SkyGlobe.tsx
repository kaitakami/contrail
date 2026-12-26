import { useEffect, useMemo, useRef } from 'react'
import { dotsOf, drawGlobe, fitCanvas, routesOf, visitedLand, type P } from '../lib/globe.ts'
import type { Stats } from '../lib/stats.ts'
import { printer, skyReady } from '../lib/planet.ts'
import { fineWorld, type World } from '../lib/world.ts'

export const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)
export const easeOut = (x: number) => 1 - (1 - x) ** 4
export interface Pose { cx: number; cy: number; r: number; eye: P }

/** The planet with a year of trails on it. */
export function SkyGlobe({ stats, night, label, pose, only, names }: { stats: Stats; night: boolean; label?: string; pose: (w: number, h: number) => Pose; /** Just these routes, as "SFO,JFK" */ only?: string[]; names?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), codes = useMemo(() => stats.airports.map((a) => a.key), [stats])
  const at = useRef(pose); at.current = pose
  useEffect(() => {
    let gone = false, world: World | undefined
    const web = routesOf(stats.legs).filter(({ arc: a }) => !only || only.includes([a.from, a.to].sort().join()))
    const draw = () => {
      if (!world || !ref.current?.clientWidth) return
      const { ctx, w, h, dpr } = fitCanvas(ref.current), p = at.current(w, h)
      drawGlobe(ctx, { w, h, ...p, night, world, visited: visitedLand(world, codes), clear: only ? 0.8 : 0, arcs: web.map(({ arc }) => arc), dots: dotsOf(stats.airports).filter((d) => !only || web.some(({ arc: a }) => a.from === d.code || a.to === d.code)).map((d) => (names ? { ...d, label: d.code } : d)) }, dpr, printer(ctx))
    }
    void Promise.all([fineWorld(), skyReady()]).then(([f]) => { if (gone) return; world = f; draw() })
    const ro = new ResizeObserver(draw)
    ro.observe(ref.current!)
    return () => { gone = true; ro.disconnect() }
  }, [stats, codes, night, only?.join(), names]) // eslint-disable-line
  return <canvas ref={ref} className="planet" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} />
}
