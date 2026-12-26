// The planet, drawn by the graphics card, so turning it costs next to nothing in any browser. The map is painted
// flat once and wrapped around in the shader. lib/globe.ts paints the same planet on a plain canvas, for stills and
// for browsers without WebGL. Change the light in one and the other has to follow.
import type { GeoPermissibleObjects } from 'd3-geo'
import type { GlobeFrame, Light } from './globe.ts'
import type { World } from './world.ts'

const W = 4096, H = 2048
/** How far around a border its line reaches in the map, in map pixels. */
const REACH = 3

const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D map, sky, ground;
uniform vec4 at; // middle, radius, canvas height
uniform vec4 eye; // sin and cos of latitude, longitude, screen pixels per unit
uniform vec4 sea0, sea1, sea2, land, seen, border, coast, rim, halo, lit, dark, cloud;
uniform float air, line, clear, crisp, photo, night;
out vec4 color;
const float PI = 3.14159265;
const vec3 GREY = vec3(.3, .55, .15);
void over(inout vec3 c, vec4 top) { c = mix(c, top.rgb, top.a); }
/** Clouds are in the top half of the picture, city lights in the bottom. */
float look(vec2 uv, float half_, vec2 ax, vec2 ay) { vec2 s = vec2(1, .5); return textureGrad(sky, vec2(uv.x, clamp(uv.y, .004, .996) * .5 + half_), ax * s, ay * s).r; }
void main() {
  vec2 p = (vec2(gl_FragCoord.x, at.w - gl_FragCoord.y) - at.xy) / at.z;
  float d = length(p), px = at.z, inside = clamp((1. - d) * px + .5, 0., 1.);
  // Air is thickest at the ground, and brightest on the side the sun is.
  float sunny = clamp(.62 - dot(p, vec2(.55, .62)) * .5, .22, 1.);
  float u = clamp((d - .985) / (air + .015), 0., 1.), fall = (1. - u) * (1. - u);
  vec4 sky_ = vec4(halo.rgb, 1) * (fall * fall * .95 + fall * .18) * sunny;
  if (inside <= 0.) { color = sky_; return; }

  vec2 l = vec2(-.36, -.46), q = p - l;
  float ql = dot(q, l), k = 1. - dot(l, l), t = clamp((ql + sqrt(ql * ql + k * dot(q, q))) / k, 0., 1.);
  vec3 c = t < .55 ? mix(sea0.rgb, sea1.rgb, t / .55) : mix(sea1.rgb, sea2.rgb, (t - .55) / .45);

  float z = sqrt(max(0., 1. - d * d)), y = -p.y;
  vec2 uv = vec2((atan(p.x, eye.y * z - eye.x * y) + eye.z) / (2. * PI) + .5, .5 - asin(clamp(eye.y * y + eye.x * z, -1., 1.)) / PI);
  // The map's left and right edges meet in the Pacific, where a plain lookup would see a jump.
  vec2 vv = vec2(fract(uv.x) - .5, uv.y), ax = dFdx(uv), ay = dFdy(uv), bx = dFdx(vv), by = dFdy(vv);
  if (abs(bx.x) + abs(by.x) < abs(ax.x) + abs(ay.x)) { ax = bx; ay = by; }
  vec4 m = textureGrad(map, uv, ax, ay);
  // Bigger than the map was painted, edges are made sharp again.
  float wide = px * 2. * PI / ${W}., sharp = clamp(wide - .5, 0., 1.);
  float fr = max(fwidth(m.r), .002), fg = max(fwidth(m.g), .002);
  float isLand = mix(m.r, clamp((m.r - .5) / fr + .5, 0., 1.), sharp), isSeen = mix(m.g, clamp((m.g - .5) / fg + .5, 0., 1.), sharp);

  // Countries been to are in full colour. The rest of the land waits in grey.
  vec3 raw = textureGrad(ground, uv, ax, ay).rgb, g = pow(raw, vec3(.74)) * 1.16;
  float grey = dot(g, GREY);
  vec3 bare = mix(vec3(grey), g, .3) * land.rgb * 2., full = mix(vec3(grey), g, 1.12) * seen.rgb * 2.;
  // At night colour goes and moonlight stays.
  bare = mix(bare, vec3(grey) * land.rgb * 2.4, night); full = mix(full, vec3(grey) * seen.rgb * 2.6, night * .8);
  c *= mix(1., mix(.78, 1.12, smoothstep(.08, .7, raw.b)), photo);
  c = mix(c, mix(land.rgb, bare, photo), isLand);
  c = mix(c, mix(seen.rgb, full, photo), isSeen * isLand);

  float off = (1. - m.b) * ${REACH}. * wide;
  over(c, vec4(border.rgb, border.a * (1. - crisp) * clamp(line * .35 + .5 - off, 0., 1.) * step(.01, m.b)));
  over(c, vec4(coast.rgb, coast.a * (1. - crisp) * clamp(line * .4 + .5 - abs(m.r - .5) / fr, 0., 1.)));

  // Weather, and the shadow it throws away from the light.
  float puff = look(uv, 0., ax, ay), under = look(uv + vec2(-.0022, -.0028), 0., ax, ay), there = 1. - clear;
  // The sun on the water.
  vec3 n = vec3(p, z), sun = normalize(vec3(-.5, -.58, .64));
  float glint = pow(max(0., dot(reflect(-sun, n), vec3(0, 0, 1))), 26.);
  c += vec3(1., .95, .84) * glint * .24 * (1. - isLand) * (1. - puff * there) * (1. - night);
  c *= 1. - .42 * under * there;
  over(c, vec4(cloud.rgb, cloud.a * puff * there));

  float day = dot(n, sun);
  c *= mix(mix(.3, 1.08, smoothstep(-.42, .72, day)), mix(.5, 1.1, smoothstep(-.4, .8, day)), night);
  // Cities, brighter where there is a memory of them.
  float town = look(uv, .5, ax, ay);
  c += mix(vec3(1., .62, .28), vec3(1., .86, .62), town) * town * night * mix(.62, 1.35, isSeen) * (1. - .7 * puff * there);

  float e = clamp((d - .62) / .38, 0., 1.);
  over(c, vec4(rim.rgb, (e * e * e * .62 + e * .07) * sunny));
  color = mix(sky_, vec4(c, 1), inside);
}`

const rings = (g: any, each: (points: number[][], closed: boolean) => void): void => {
  if (g.type === 'FeatureCollection') for (const f of g.features) rings(f, each)
  else if (g.type === 'Feature') rings(g.geometry, each)
  else if (g.type === 'GeometryCollection') for (const x of g.geometries) rings(x, each)
  else if (g.type === 'Polygon') for (const r of g.coordinates) each(r, true)
  else if (g.type === 'MultiPolygon') for (const p of g.coordinates) for (const r of p) each(r, true)
  else if (g.type === 'LineString') each(g.coordinates, false)
  else if (g.type === 'MultiLineString') for (const l of g.coordinates) each(l, false)
}
const flat = (g: GeoPermissibleObjects) => {
  const path = new Path2D()
  rings(g, (points, closed) => {
    // Longitude keeps counting past 180, so a coast across the date line stays in one piece, once on each side of the map.
    let turn = 0
    const line = points.map(([lon, lat], i) => { if (i) { const d = lon - points[i - 1][0]; if (d > 180) turn -= 360; else if (d < -180) turn += 360 } return [lon + turn, lat] })
    // Antarctica goes all the way around, so it is closed off along the pole.
    if (closed && turn) line.push([line.at(-1)![0], -90], [line[0][0], -90])
    const lons = line.map((p) => p[0]), low = Math.min(...lons), high = Math.max(...lons)
    for (const by of [-360, 0, 360]) if (high + by > -180 && low + by < 180) {
      line.forEach(([lon, lat], i) => { const x = ((lon + by) / 360 + 0.5) * W, y = (0.5 - lat / 180) * H; if (i) path.lineTo(x, y); else path.moveTo(x, y) })
      if (closed) path.closePath()
    }
  })
  return path
}
/** Land in red, countries been to in green, and how near a border is in blue. */
let painted: { world: World; visited: GeoPermissibleObjects; map: HTMLCanvasElement } | undefined
function paint(world: World, visited: GeoPermissibleObjects) {
  // Both planets show the same year, so the map is painted once for the two of them.
  if (painted?.world === world && painted.visited === visited) return painted.map
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const ctx = c.getContext('2d', { alpha: false })!
  ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'
  ctx.fillStyle = '#f00'; ctx.fill(flat(world.land), 'evenodd')
  ctx.fillStyle = '#0f0'; ctx.fill(flat(visited), 'evenodd')
  const lines = flat(world.borders), steps = 5
  ctx.strokeStyle = `rgb(0,0,${255 / steps})`
  for (let i = 1; i <= steps; i++) { ctx.lineWidth = (2 * REACH * i) / steps; ctx.stroke(lines) }
  painted = { world, visited, map: c }
  return c
}

const rgba = (s: string): number[] => {
  if (s[0] === '#') { const h = s.length === 4 ? [...s.slice(1)].map((x) => x + x).join('') : s.slice(1); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).concat(1) }
  const [r, g, b, a = 1] = s.replace(/[^\d.,]/g, '').split(',').map(Number)
  return [r / 255, g / 255, b / 255, a]
}

export interface Planet { canvas: HTMLCanvasElement; /** Paints the map ahead of time */ ready(world: World, visited: GeoPermissibleObjects): void; draw(f: GlobeFrame, c: Light, dpr: number): boolean }

let files: Promise<Blob[]> | undefined
/** Only fetches the pictures, for when the planet comes later. Unpacking them holds the page up. */
export const packSky = () => (files ??= Promise.all(['earth', 'weather'].map((name) => fetch(`/sky/${name}.webp`).then((r) => r.blob()))))
let photos: ImageBitmap[] | undefined
let forecast: Promise<void> | undefined
/** Resolves once the pictures of the planet are here, for drawings that are only made once. */
export const skyReady = () => (forecast ??= packSky().then((x) => Promise.all(x.map((b) => createImageBitmap(b)))).then((x) => { photos = x }).catch(() => {}))

function make(lost: () => void): Planet | undefined {
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, failIfMajorPerformanceCaveat: true })
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < W) return
  void skyReady()
  canvas.setAttribute('aria-hidden', 'true'); canvas.className = 'planet sphere'
  const program = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(program, s) }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program); gl.bindVertexArray(gl.createVertexArray()); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  const map = gl.getParameter(gl.TEXTURE_BINDING_2D)
  const more = gl.getExtension('EXT_texture_filter_anisotropic')
  if (more) gl.texParameteri(gl.TEXTURE_2D, more.TEXTURE_MAX_ANISOTROPY_EXT, 8)
  for (const [i, name] of ['ground', 'sky'].entries()) {
  gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  if (more) gl.texParameteri(gl.TEXTURE_2D, more.TEXTURE_MAX_ANISOTROPY_EXT, 8)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0])); gl.generateMipmap(gl.TEXTURE_2D)
  gl.uniform1i(gl.getUniformLocation(program, name), 1 + i)
  }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, map)
  let real = false
  const develop = () => {
    if (!photos || real) return
    real = true
    for (const [i, kind, form] of [[0, gl.RGB8, gl.RGB], [1, gl.R8, gl.RED]]) { gl.activeTexture(gl.TEXTURE1 + i); gl.texImage2D(gl.TEXTURE_2D, 0, kind, form, gl.UNSIGNED_BYTE, photos[i]); gl.generateMipmap(gl.TEXTURE_2D) }
    gl.activeTexture(gl.TEXTURE0)
  }
  const spots = new Map<string, WebGLUniformLocation | null>(), at = (n: string) => { if (!spots.has(n)) spots.set(n, gl.getUniformLocation(program, n)); return spots.get(n)! }
  let has: unknown[] = [], light: Light | undefined
  const ready: Planet['ready'] = (world, visited) => {
    develop()
    if (has[0] === world && has[1] === visited) return
    has = [world, visited]
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint(world, visited)); gl.generateMipmap(gl.TEXTURE_2D)
  }
  // The card can be taken away, after a sleep for one. The next screen gets a new planet and this one goes back to plain drawing.
  canvas.addEventListener('webglcontextlost', () => { lost(); canvas.style.visibility = 'hidden' })
  return {
    canvas, ready,
    draw(f, c, dpr) {
      if (gl.isContextLost()) return false
      ready(f.world, f.visited)
      const w = Math.round(f.w * dpr), h = Math.round(f.h * dpr), rad = Math.PI / 180
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h) }
      if (light !== c) {
        light = c
        for (const [n, v] of Object.entries({ sea0: c.sea[0], sea1: c.sea[1], sea2: c.sea[2], land: c.land, seen: c.visited, border: c.border, coast: c.coast, rim: c.rim, halo: c.halo, lit: c.lit, dark: c.dark, cloud: c.cloud })) gl.uniform4fv(at(n), rgba(v))
      }
      gl.uniform4f(at('at'), f.cx * dpr, f.cy * dpr, f.r * dpr, h)
      gl.uniform4f(at('eye'), Math.sin(f.eye[1] * rad), Math.cos(f.eye[1] * rad), f.eye[0] * rad, dpr)
      gl.uniform1f(at('air'), Math.min(0.2, (90 * (f.k ?? 1)) / f.r)); gl.uniform1f(at('line'), dpr * (f.k ?? 1)); gl.uniform1f(at('clear'), f.clear ?? 0); gl.uniform1f(at('crisp'), +!!f.crisp); gl.uniform1f(at('photo'), +real); gl.uniform1f(at('night'), +f.night)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      return true
    },
  }
}

let one: Planet | null | undefined
/** There is one, shared by every screen that moves, since only one of those is open at a time. */
export const planet = (): Planet | undefined => { if (one === undefined) one = make(() => { one = undefined }) ?? null; return one ?? undefined }
/** Puts it behind a screen's own canvas, which keeps the routes and names. */
export function under(canvas: HTMLCanvasElement) { const p = planet(); if (p) { p.canvas.style.cssText = ''; canvas.before(p.canvas) } return p }

let spare: Planet | null | undefined
/** For pictures drawn once: a second planet, off the page, copied onto their own canvas. */
export function printer(ctx: CanvasRenderingContext2D): Planet | undefined {
  if (spare === undefined) spare = make(() => { spare = undefined }) ?? null
  const p = spare
  return p ? { ...p, draw: (f, c, dpr) => { const ok = p.draw(f, c, dpr); if (ok) ctx.drawImage(p.canvas, 0, 0, f.w, f.h); return ok } } : undefined
}
