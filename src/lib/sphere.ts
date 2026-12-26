// Draws land on a turning globe, fast enough to do it on every frame. d3 can do this and more, but spends
// most of a frame on the 50m coastline. Here every point is a vector from the start, and one that ends up
// too close to the last to see is skipped.
import type { GeoPermissibleObjects } from 'd3-geo'

interface Line { /** x, y, z on the unit sphere */ v: Float32Array; ll: Float32Array; /** Middle and reach, as a cosine */ mid: [number, number, number]; reach: number; closed: boolean }
const rad = Math.PI / 180
/** Straight runs get a point every two degrees, so they bend with the globe. */
const STEP = 2 * rad

function line(points: number[][], closed: boolean): Line {
  const v: number[] = [], ll: number[] = [], xyz = ([lo, la]: number[]) => [Math.cos(la * rad) * Math.cos(lo * rad), Math.cos(la * rad) * Math.sin(lo * rad), Math.sin(la * rad)]
  let a = xyz(points[0])
  v.push(...a); ll.push(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) {
    const b = xyz(points[i]), far = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), n = Math.ceil(far / STEP)
    for (let j = 1; j < n; j++) {
      const p = Math.sin((1 - j / n) * far) / Math.sin(far), q = Math.sin((j / n) * far) / Math.sin(far), m = a.map((x, k) => x * p + b[k] * q)
      v.push(...m); ll.push(Math.atan2(m[1], m[0]) / rad, Math.asin(m[2]) / rad)
    }
    v.push(...b); ll.push(points[i][0], points[i][1])
    a = b
  }
  const mid = [0, 0, 0]
  for (let i = 0; i < v.length; i += 3) { mid[0] += v[i]; mid[1] += v[i + 1]; mid[2] += v[i + 2] }
  const long = Math.hypot(...mid) || 1
  for (const k of [0, 1, 2]) mid[k] /= long
  let reach = 1
  for (let i = 0; i < v.length; i += 3) reach = Math.min(reach, v[i] * mid[0] + v[i + 1] * mid[1] + v[i + 2] * mid[2])
  return { v: Float32Array.from(v), ll: Float32Array.from(ll), mid: mid as Line['mid'], reach: Math.max(-1, reach), closed }
}

const made = new WeakMap<object, Line[]>()
function linesOf(g: GeoPermissibleObjects): Line[] {
  let out = made.get(g)
  if (out) return out
  made.set(g, (out = []))
  const add = (x: any) => {
    if (x.type === 'FeatureCollection') x.features.forEach(add)
    else if (x.type === 'Feature') add(x.geometry)
    else if (x.type === 'GeometryCollection') x.geometries.forEach(add)
    else if (x.type === 'Polygon') for (const r of x.coordinates) out!.push(line(r, true))
    else if (x.type === 'MultiPolygon') for (const p of x.coordinates) for (const r of p) out!.push(line(r, true))
    else if (x.type === 'LineString') out!.push(line(x.coordinates, false))
    else if (x.type === 'MultiLineString') for (const l of x.coordinates) out!.push(line(l, false))
  }
  add(g)
  return out
}

/** Whether a ring goes around a place: count the coast between it and the north pole, which no land covers. */
export function around(ll: Float32Array, lon: number, lat: number) {
  let inside = false
  const turn = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180
  let a = turn(ll[0] - lon)
  for (let i = 2; i < ll.length; i += 2) {
    const b = turn(ll[i] - lon)
    if (a > 0 !== b > 0 && Math.abs(a - b) < 180 && ll[i - 1] + ((ll[i + 1] - ll[i - 1]) * a) / (a - b) > lat) inside = !inside
    a = b
  }
  return inside
}

export interface View { cx: number; cy: number; r: number; eye: [number, number]; w: number; h: number; /** The smallest step worth drawing, in canvas units */ fine: number }

/** Fill the result with the 'evenodd' rule. */
export function trace(g: GeoPermissibleObjects, { cx, cy, r, eye, w, h, fine }: View): Path2D {
  const path = new Path2D(), lo = eye[0] * rad, la = eye[1] * rad, sl = Math.sin(lo), cl = Math.cos(lo), sa = Math.sin(la), ca = Math.cos(la)
  const step = fine * fine, backLon = eye[0] + 180, backLat = -eye[1]
  for (const { v, ll, mid, reach, closed } of linesOf(g)) {
    const mz = ca * (mid[0] * cl + mid[1] * sl) + sa * mid[2], wide = Math.acos(reach), mx = mid[1] * cl - mid[0] * sl, my = ca * mid[2] - sa * (mid[0] * cl + mid[1] * sl)
    // Behind the planet, off the screen, or too small to see.
    if (Math.acos(Math.max(-1, Math.min(1, mz))) - wide > Math.PI / 2 || wide * r < fine) continue
    const x0 = cx + r * mx, y0 = cy - r * my, size = r * Math.min(2, wide) + 4
    if (x0 + size < 0 || x0 - size > w || y0 + size < 0 || y0 - size > h) continue
    let px = 0, py = 0, sx = 0, sy = 0, on = false, hidden = false, angle = 0
    for (let i = 0; i < v.length; i += 3) {
      const e = v[i] * cl + v[i + 1] * sl, x = v[i + 1] * cl - v[i] * sl, y = ca * v[i + 2] - sa * e, z = ca * e + sa * v[i + 2]
      if (z >= 0) {
        const X = cx + r * x, Y = cy - r * y
        if (!on) { path.moveTo(X, Y); sx = X; sy = Y }
        else if (i < v.length - 3 && !hidden && (X - px) ** 2 + (Y - py) ** 2 < step) continue
        else path.lineTo(X, Y)
        px = X; py = Y; on = true; hidden = false
      } else if (!closed) on = false
      else {
        // The far side is folded onto the edge, always the short way round.
        const to = Math.atan2(-y, x), X = cx + r * Math.cos(to), Y = cy + r * Math.sin(to)
        if (!on) { path.moveTo(X, Y); sx = X; sy = Y }
        else if (hidden) {
          let d = to - angle
          if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI
          if (Math.abs(d) < 0.01 && i < v.length - 3) continue
          path.arc(cx, cy, r, angle, angle + d, d < 0)
        } else path.lineTo(X, Y)
        px = X; py = Y; on = true; hidden = true; angle = to
      }
    }
    if (!closed) continue
    // Not closePath(), which gets slower the longer the path already is.
    if (hidden) path.moveTo(sx, sy); else path.lineTo(sx, sy)
    // Land around the point straight behind has its edge folded the wrong way out, so turn it inside out.
    if (around(ll, backLon, backLat)) { path.moveTo(cx + r, cy); path.arc(cx, cy, r, 0, 2 * Math.PI) }
  }
  return path
}
