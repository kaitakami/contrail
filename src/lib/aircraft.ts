// Builds an airliner from its real dimensions and photographs it. Only loaded when a page shows one.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { finOf, isDark, LETTERS, type Fin, type Livery, type Type } from './fleet.ts'
import { logoFile, logoOf } from './logos.ts'

const rad = Math.PI / 180
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

function mesh(points: number[], uv: number[], rows: number, cols: number, material: THREE.Material) {
  const index: number[] = []
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + cols; index.push(a, b, a + 1, b, b + 1, a + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  // The loop closes on itself: share normals across the seam or it shows as a crease.
  const n = g.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < rows; i++) {
    const a = i * cols, b = a + cols - 1, v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize()
    n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z)
  }
  const m = new THREE.Mesh(g, material)
  m.castShadow = m.receiveShadow = true
  return m
}

/** One slice of a wing: leading edge position, chord, thickness, and how far it leans toward vertical. */
interface Rib { x: number; y: number; z: number; chord: number; thick: number; lean: number }
/** `book` opens the paint like a book: leading edge in the middle, one side on each page. */
function loft(ribs: Rib[], material: THREE.Material, book = false) {
  const points: number[] = [], uv: number[] = [], N = 18
  const foil = (t: number) => 5 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4)
  // Paint is spread by real distance, not by how many ribs there happen to be.
  const along = ribs.reduce<number[]>((d, r, i) => [...d, i ? d[i - 1] + Math.hypot(r.y - ribs[i - 1].y, r.z - ribs[i - 1].z) : 0], []), total = along.at(-1)!
  ribs.forEach((r, i) => {
    for (let j = 0; j <= 2 * N; j++) {
      const over = j <= N, k = over ? 1 - j / N : (j - N) / N, t = 1 - Math.cos((k * Math.PI) / 2)
      const h = foil(t) * r.thick * r.chord * (over ? 1.15 : -0.85)
      points.push(r.x - t * r.chord, r.y + h * Math.cos(r.lean), r.z - h * Math.sin(r.lean))
      uv.push(book ? (over ? 0.5 - t / 2 : 0.5 + t / 2) : t, along[i] / total)
    }
  })
  return mesh(points, uv, ribs.length, 2 * N + 1, material)
}

const mirror = (o: THREE.Object3D) => { const g = new THREE.Group(); g.add(o.clone()); g.scale.z = -1; return g }

/** An airline's own artwork, ready to paint with. */
export interface Art { code: string; name?: HTMLImageElement; ratio: number; fin?: Fin; finArt?: HTMLImageElement; tail?: HTMLImageElement }
const arts = new Map<string, Promise<Art | undefined>>()
const picture = (src: string) => new Promise<HTMLImageElement | undefined>((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(undefined); i.src = src })
export function artOf(code: string | undefined, L: Livery): Promise<Art | undefined> {
  const logo = logoOf(code)
  if (!code || !logo) return Promise.resolve(undefined)
  let p = arts.get(code)
  if (!p) {
    const fin = logo.tail ? undefined : finOf(code, L, logo)
    const kind = fin?.art && ({ m: '-mark', d: logo.markLight ? '-mark-light' : '-mark', n: '', w: '', l: logo.light ? '-light' : '' } as const)[fin.art]
    p = Promise.all([logo.ratio ? picture(logoFile(code, isDark(L.body) && logo.light ? '-light' : '')) : undefined, kind === undefined ? undefined : picture(logoFile(code, kind)), logo.tail ? picture(logoFile(code, '-tail')) : undefined])
      .then(([name, finArt, tail]) => ({ code, name, ratio: logo.ratio, fin, finArt, tail }))
    arts.set(code, p)
  }
  return p
}

type Shape = (x: number) => { r: number; y: number }
/** The body's radius and how far its middle sits off the axis, both as shares of half its height. */
const shapeOf = (T: Type, noseLen: number, tailLen: number): Shape => (x) => {
  let r = 1, y = 0
  if (x < noseLen) { const u = x / noseLen; r = (1 - (1 - u) ** 2.2) ** 0.56; y = -0.27 * (1 - u) ** 2.3 }
  const back = x - (T.length - tailLen)
  if (back > 0) { const v = back / tailLen; r = 1 - 0.92 * v ** 1.75; y = 0.6 * v ** 1.65 }
  return { r, y }
}

/** The flight deck's windows, worked out point by point on the real surface, so they wrap around the nose the way glass does. */
function flightDeck(g: CanvasRenderingContext2D, T: Type, shape: Shape, noseLen: number, px: number, H: number) {
  const R = T.tall / 2, wide = Math.ceil(noseLen * 0.8 * px), glass = document.createElement('canvas'), img = new ImageData(wide, H), d = img.data
  const up = T.hump ? 0.42 : 0, sill = 0.27 + up, brow = 0.63 + up, from = noseLen * (T.hump ? 0.5 : 0.47), size = T.tall / 6, soft = 1.1 / px
  // Edges in degrees around the pilots: two panes ahead, then two on each side.
  const panes = [[1.6, 33], [36, 67], [70, 97]]
  const box = (a: number, b: number, w: number, h: number, c: number) => { const x = Math.abs(a) - w + c, y = Math.abs(b) - h + c; return Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - c }
  const put = (i: number, rgb: number[], k: number) => { if (k <= 0) return; const was = d[i + 3] / 255, now = k + was * (1 - k); for (let n = 0; n < 3; n++) d[i + n] = (rgb[n] * k + d[i + n] * was * (1 - k)) / now; d[i + 3] = now * 255 }
  for (let px_ = 1; px_ < wide; px_++) {
    const x = px_ / px, { r, y } = shape(x)
    for (let row = 0; row < H; row++) {
      const a = (row / H) * 2 * Math.PI, h = y - Math.cos(a) * r, z = Math.abs(Math.sin(a)) * r * T.wide / 2
      if (h < sill - 0.25 || h > brow + 0.35) continue
      const deg = Math.atan2(z, from - x) / rad, arc = 2.35 * size * rad
      // The last pane is cut short at the top and its sill climbs.
      const back = Math.max(0, (deg - 55) / 42), low = (sill + 0.05 * back) * R, high = (brow - 0.07 * back * back) * R, mid = (low + high) / 2, half = (high - low) / 2, at = h * R - mid
      const i = (row * wide + px_) * 4
      if (T.mask) put(i, [20, 24, 30], ease(soft, -soft, box(deg * arc, at, 106 * arc, half + 0.2 * size, 0.62 * size)))
      let near = 9
      for (const [a0, a1] of panes) near = Math.min(near, box((deg - (a0 + a1) / 2) * arc, at, ((a1 - a0) / 2) * arc, half, 0.13 * size))
      if (!T.mask) put(i, [92, 100, 110], 0.7 * ease(soft, -soft, near - 0.05 * size))
      put(i, T.mask ? [44, 56, 70] : [22, 28, 36], ease(soft, -soft, near))
    }
  }
  glass.width = wide; glass.height = H; glass.getContext('2d')!.putImageData(img, 0, 0)
  g.save(); g.resetTransform(); g.drawImage(glass, 0, 0); g.restore()
}

function skin(T: Type, L: Livery, name: string, art: Art | undefined, noseLen: number, tailLen: number, shape: Shape, detail: number, glow?: HTMLCanvasElement) {
  const W = 4096, H = 1024, c = document.createElement('canvas')
  c.width = W * detail; c.height = H * detail
  const g = c.getContext('2d')!, px = W / T.length, around = H / (Math.PI * (T.wide + T.tall) / 2)
  g.scale(detail, detail)
  g.fillStyle = L.body; g.fillRect(0, 0, W, H)
  // The rear of the body in the tail's color, cut on a curve.
  if (L.tail) {
    g.fillStyle = L.fin
    const a = W - tailLen * px * 1.12
    g.beginPath(); g.moveTo(W, 0); g.lineTo(a + 520, 0); g.quadraticCurveTo(a + 260, H * 0.25, a, H / 2); g.quadraticCurveTo(a + 260, H * 0.75, a + 520, H); g.lineTo(W, H); g.fill()
  }
  const lamp = glow?.getContext('2d')
  if (glow && lamp) { glow.width = W * detail; glow.height = H * detail; lamp.scale(detail, detail); lamp.fillStyle = '#000'; lamp.fillRect(0, 0, W, H) }
  // Grey belly, as nearly every airliner has.
  const belly = document.createElement('canvas'), q = belly.getContext('2d')!; belly.width = W; belly.height = 128
  const down = q.createLinearGradient(0, 0, 0, 128); down.addColorStop(0, 'rgba(150,157,166,.75)'); down.addColorStop(0.88, 'rgba(150,157,166,.6)'); down.addColorStop(1, 'rgba(150,157,166,0)'); q.fillStyle = down; q.fillRect(0, 0, W, 128)
  const ends = q.createLinearGradient(0, 0, W, 0); for (const [k, a] of [[0, 1], [1 - (tailLen * 1.5) / T.length, 1], [1 - (tailLen * 0.5) / T.length, 0]]) ends.addColorStop(k, `rgba(0,0,0,${a})`); q.globalCompositeOperation = 'destination-in'; q.fillStyle = ends; q.fillRect(0, 0, W, 128)
  g.drawImage(belly, 0, 0, W, H * 0.13); g.save(); g.translate(0, H); g.scale(1, -1); g.drawImage(belly, 0, 0, W, H * 0.13); g.restore()
  // Panel seams, faint enough to be felt more than seen.
  g.strokeStyle = 'rgba(60,70,82,.10)'; g.lineWidth = 1.5
  for (let x = noseLen * px; x < W; x += px * 2.9) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke() }

  const side = (draw: () => void) => { for (const r of [0, 1]) { const both = lamp ? [g, lamp] : [g]; for (const q of both) { q.save(); if (r) { q.translate(0, H / 2); q.scale(1, -1); q.translate(0, H / 2 - H) } } draw(); for (const q of both) q.restore() } }
  const waist = H * 0.75, level = waist - 0.22 * T.tall * around * 0.5
  const start = noseLen * 1.12, end = T.length - tailLen * 0.62
  const big = T.wide > 4.5
  const doors = T.mount === 'wing' && T.length > 30 ? [start - 0.6, ...(big ? [T.length * 0.31, T.length * 0.66] : []), end - 0.6] : [start - 0.4, end + 0.5]
  side(() => {
    const dw = (big ? 1.05 : 0.82) * px, dh = 1.85 * around
    g.strokeStyle = 'rgba(40,48,58,.42)'; g.lineWidth = 2.6
    for (const d of doors) { g.beginPath(); g.roundRect(d * px - dw / 2, level - dh * 0.42, dw, dh, 12); g.stroke(); g.fillStyle = '#20262d'; g.beginPath(); g.roundRect(d * px - 0.1 * px, level - 0.16 * around, 0.2 * px, 0.32 * around, 0.1 * px); g.fill() }
    for (const row of T.decks ? [level, level - 2.55 * around] : [level]) {
      for (let x = start + 0.5; x < end; x += 0.56) {
        if (doors.some((d) => Math.abs(d - x) < (big ? 0.85 : 0.72))) continue
        const w = 0.27 * px, h = 0.4 * around
        g.fillStyle = 'rgba(120,130,142,.35)'; g.beginPath(); g.roundRect(x * px - w / 2 - 2, row - h / 2 - 2, w + 4, h + 4, w / 2); g.fill()
        g.fillStyle = '#20262d'; g.beginPath(); g.roundRect(x * px - w / 2, row - h / 2, w, h, w / 2); g.fill()
        // Some blinds are down.
        if (lamp && (x * 97.3) % 5 > 0.9) { lamp.fillStyle = (x * 41.7) % 3 > 1 ? '#ffd9a0' : '#b98a52'; lamp.beginPath(); lamp.roundRect(x * px - w / 2, row - h / 2, w, h, w / 2); lamp.fill() }
      }
    }
    if (T.hump) for (let x = start - 1.2; x < T.length * (T.hump - 0.05); x += 0.56) { g.fillStyle = '#20262d'; g.beginPath(); g.roundRect(x * px, level - 2.75 * around, 0.25 * px, 0.36 * around, 5); g.fill() }
  })
  // The name reads correctly from both sides, so the far side is turned rather than mirrored.
  if (name) for (const r of [0, 1]) {
    g.save()
    if (r) { g.translate(0, H); g.rotate(Math.PI) }
    const x = (start + 0.7) * px + (T.hump ? T.length * T.hump * px * 0.62 : 0), y = level - (T.decks ? 0.55 : 0.6) * around
    if (art?.name && art.ratio > 1.8) {
      // Wide names are set smaller, so a short one and a long one weigh the same.
      const tall = Math.min(T.tall * Math.min(0.31, 0.8 / Math.sqrt(art.ratio)) * (T.decks || T.hump ? 0.72 : 1), (T.length * 0.44) / art.ratio), w = tall * art.ratio * px, h = tall * around
      g.drawImage(art.name, r ? -x - w : x, y - h, w, h)
    } else {
      const size = T.tall * around * (T.decks || T.hump ? 0.172 : 0.215)
      g.font = `650 ${size}px -apple-system, "Helvetica Neue", Arial, sans-serif`; g.fillStyle = L.title; g.textBaseline = 'alphabetic'; g.textAlign = r ? 'right' : 'left'
      g.fillText(name, r ? -x : x, y - size * 0.2)
    }
    g.restore()
  }
  flightDeck(g, T, shape, noseLen, px * detail, H * detail)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16
  return t
}

const white = (i: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = i.width * 3; c.height = i.height * 3; const g = c.getContext('2d')!; g.drawImage(i, 0, 0, c.width, c.height); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return c }

function finPaint(L: Livery, ribs: Rib[], art?: Art) {
  const x1 = Math.max(...ribs.map((r) => r.x)), x0 = Math.min(...ribs.map((r) => r.x - r.chord)), y0 = ribs[0].y, y1 = ribs.at(-1)!.y
  const s = 900 / (y1 - y0), W = Math.ceil((x1 - x0) * s), H = 900, N = 1024
  // The straight part of the fin, leading and trailing edge, at any height.
  const lo = ribs[2], hi = ribs[4], at = (y: number) => { const k = (y - lo.y) / (hi.y - lo.y); return { lead: (x1 - mix(lo.x, hi.x, k)) * s, chord: mix(lo.chord, hi.chord, k) * s } }
  const up = (y: number) => (y1 - y) * s, foot = mix(ribs[0].y, lo.y, 0.45)
  /** One side, drawn flat with the nose to the left. */
  const flat = (far: boolean) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d')!, F = art?.fin
    g.fillStyle = art?.tail ? '#fbfbfc' : (F?.bg ?? L.fin); g.fillRect(0, 0, W, H)
    if (art?.tail) {
      // Every design is drawn on the same fin outline in a 24-unit square. Its corners go to this fin's corners.
      const a = at(foot), b = at(y1), S = document.createElement('canvas'); S.width = S.height = 720
      const q = S.getContext('2d', { willReadFrequently: true })!; q.drawImage(art.tail, 0, 0, 720, 720)
      const d = q.getImageData(15 * 30, 20.6 * 30, 1, 1).data; if (d[3] > 200) { g.fillStyle = `rgb(${d[0]},${d[1]},${d[2]})`; g.fillRect(0, 0, W, H) }
      // Some designs are cut out of the outline, and it is white that shows through.
      g.fillStyle = '#fbfbfc'; g.beginPath(); g.moveTo(a.lead + 6, up(foot) - 6); g.lineTo(a.lead + a.chord - 6, up(foot) - 6); g.lineTo(b.lead + b.chord - 6, 12); g.lineTo(b.lead + 6, 12); g.fill()
      const X = a.chord / 16.3, k = (b.lead - a.lead) / 17.4, down = up(foot) / 18.75
      // x = lead + X·u + slant, y grows downward from the tip.
      g.save(); g.transform(X, 0, (17.4 * X - 17.4 * k) / 18.75, down, a.lead - ((17.4 * X - 17.4 * k) / 18.75) * 21.35, -2.6 * down); g.drawImage(S, 0, 0, 24, 24); g.restore()
    } else if (F?.bands) {
      const m = at(mix(foot, y1, 0.5)), cx = m.lead + m.chord / 2, cy = up(mix(foot, y1, 0.5)), wide = 940, n = F.bands.length
      g.translate(cx, cy); g.rotate((F.lean ?? 0) * rad)
      F.bands.forEach((color, i) => { g.fillStyle = color; g.fillRect((i / n - 0.5) * wide - (i ? 1 : wide), -1500, wide / n + (i === n - 1 ? wide : 2) + (i ? 0 : wide), 3000) })
    } else if (F && art?.finArt) {
      const y = mix(foot, y1, F.up ?? 0.47), m = at(y), i = F.art === 'w' ? white(art.finArt) : art.finArt, r = i.width / i.height, names = 'nlw'.includes(F.art!)
      let h = (y1 - foot) * s * (F.size ?? 0.55), w = h * r
      const most = m.chord * (names ? 0.84 : 0.98); if (w > most) { w = most; h = w / r }
      g.translate(m.lead + m.chord * 0.5, up(y)); if (far && (LETTERS.test(art.code) || names)) g.scale(-1, 1)
      g.drawImage(i, -w / 2, -h / 2, w, h)
    } else if (!art?.code) {
      const m = at(mix(foot, y1, 0.5)); g.fillStyle = L.accent; g.translate(m.lead + m.chord / 2, up(mix(foot, y1, 0.42))); g.rotate(-14 * rad); g.fillRect(-1200, -60, 2400, 120)
    }
    return c
  }
  const c = document.createElement('canvas'); c.width = N * 2; c.height = N
  const g = c.getContext('2d')!, along = ribs.map((r) => (r.y - y0) / (y1 - y0))
  for (const side of [0, 1]) {
    const from = flat(!!side)
    for (let row = 0; row < N; row++) {
      const v = 1 - (row + 0.5) / N; let i = 1; while (i < ribs.length - 1 && along[i] < v) i++
      const k = (v - along[i - 1]) / (along[i] - along[i - 1]), x = mix(ribs[i - 1].x, ribs[i].x, k), chord = mix(ribs[i - 1].chord, ribs[i].chord, k)
      g.setTransform(side ? 1 : -1, 0, 0, 1, N, 0)
      g.drawImage(from, (x1 - x) * s, Math.min(H - 1, (1 - v) * H), Math.max(1, chord * s), 1, 0, row, N, 1)
    }
    // The rudder's hinge, and its two halves.
    g.strokeStyle = 'rgba(20,28,40,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(N * 0.69, 20); g.lineTo(N * 0.69, N * 0.86); g.moveTo(N * 0.69, N * 0.46); g.lineTo(N, N * 0.46); g.stroke()
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16
  return t
}

/** Flaps, slats and spoilers, as thin lines and a slightly darker trailing edge. */
function wingPaint() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024
  const g = c.getContext('2d')!
  g.fillStyle = '#bcc3cb'; g.fillRect(0, 0, 512, 1024)
  g.fillStyle = '#d9dee3'; g.fillRect(0, 0, 60, 1024)
  g.fillStyle = '#b0b8c1'; g.fillRect(372, 60, 140, 880)
  g.fillStyle = 'rgba(120,130,142,.28)'; for (const y of [300, 385, 470, 555, 640]) g.fillRect(318, 1024 - y - 72, 50, 72)
  g.strokeStyle = 'rgba(60,70,82,.55)'; g.lineWidth = 3
  for (const [x, a, b] of [[60, 0, 1024], [372, 60, 940]]) { g.beginPath(); g.moveTo(x, a); g.lineTo(x, b); g.stroke() }
  for (const y of [90, 330, 420, 690, 720, 910]) { g.beginPath(); g.moveTo(372, 1024 - y); g.lineTo(512, 1024 - y); g.stroke() }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16
  return t
}

function fanFace() {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const g = c.getContext('2d')!
  g.translate(128, 128); g.fillStyle = '#15181c'; g.fillRect(-128, -128, 256, 256)
  for (let i = 0; i < 22; i++) { g.rotate((Math.PI * 2) / 22); const b = g.createLinearGradient(0, 0, 20, 0); b.addColorStop(0, '#5c646d'); b.addColorStop(1, '#1d2126'); g.fillStyle = b; g.beginPath(); g.moveTo(3, -26); g.quadraticCurveTo(24, -76, 11, -127); g.lineTo(28, -124); g.quadraticCurveTo(38, -70, 9, -26); g.fill() }
  g.fillStyle = '#2b3036'; g.beginPath(); g.arc(0, 0, 32, 0, 7); g.fill()
  g.strokeStyle = '#e9ecef'; g.lineWidth = 5; g.beginPath(); g.arc(4, 0, 15, 0.4, 3.6); g.stroke()
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Nose toward +x, up is +y, one unit is one metre. */
export function buildAircraft(T: Type, L: Livery, name = '', art?: Art, detail = 1, lit = false) {
  const plane = new THREE.Group()
  const gloss = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial({ roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.18, side: THREE.DoubleSide, ...o })
  const R = T.tall / 2, half = T.span / 2, nose = T.length / 2
  const noseLen = T.tall * 1.55, tailLen = T.tall * (T.length / T.tall > 9 ? 3.3 : 2.9)
  const wingMat = gloss({ map: wingPaint(), roughness: 0.45, clearcoat: 0.3 }), metal = new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: 0.95, roughness: 0.24, side: THREE.DoubleSide })
  const cowl = gloss({ color: L.engine }), trim = gloss({ color: '#dfe3e8' }), dark = new THREE.MeshStandardMaterial({ color: '#23272c', roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide })

  // Body
  const body = shapeOf(T, noseLen, tailLen)
  const points: number[] = [], uv: number[] = [], S = 110 * detail, A = 72 * detail
  for (let i = 0; i <= S; i++) {
    const k = i / S, s = k < 0.3 ? (noseLen * 1.1 * (1 - Math.cos((k / 0.3) * Math.PI / 2))) / T.length : mix((noseLen * 1.1) / T.length, 1, (k - 0.3) / 0.7)
    const { r, y } = body(s * T.length)
    const hump = T.hump ? 0.26 * ease(0.015, 0.075, s) * (1 - ease(T.hump - 0.1, T.hump + 0.03, s)) : 0
    for (let j = 0; j <= A; j++) {
      const a = (j / A) * 2 * Math.PI, up = -Math.cos(a)
      points.push(nose - s * T.length, (y + r * up * (up > 0 ? 1 + hump * up : 1)) * R, -Math.sin(a) * r * T.wide / 2)
      uv.push(s, j / A)
    }
  }
  const glow = lit ? document.createElement('canvas') : undefined, coat = gloss({ map: skin(T, L, name, art, noseLen, tailLen, body, detail, glow) })
  if (glow) { coat.emissive.set('#ffffff'); coat.emissiveMap = new THREE.CanvasTexture(glow) }
  plane.add(mesh(points, uv, S + 1, A + 1, coat))

  // Wings
  const high = T.mount === 'prop', rear = T.mount === 'tail'
  const tan = Math.tan(T.sweep * rad)
  const rootX = nose - T.length * (high ? 0.41 : rear ? 0.45 : 0.345), rootY = high ? R * 0.93 : -R * 0.62
  const root = half * (high ? 0.19 : rear ? 0.42 : 0.44), kink = high ? root : root - 0.36 * half * tan * 0.86, tipChord = half * (high ? 0.11 : 0.105)
  const wingAt = (t: number) => ({
    x: rootX - t * half * tan, y: rootY + t * half * (high ? 0.01 : 0.085) + half * T.flex * t * t, z: t * half,
    chord: t < 0.36 ? mix(root, kink, t / 0.36) : mix(kink, tipChord, (t - 0.36) / 0.64),
  })
  const reach = T.tip === 'plain' || T.tip === 'fence' ? 1 : T.tip === 'rake' ? 0.9 : 0.955
  const ribs: Rib[] = Array.from({ length: 15 }, (_, i) => { const t = (i / 14) * reach, w = wingAt(t); return { ...w, thick: mix(0.135, 0.095, t), lean: Math.atan((high ? 0.01 : 0.085) + 2 * T.flex * t) } })
  const last = ribs.at(-1)!
  const wing = new THREE.Group()
  const curve = (o: { height: number; lean: number; sweep: number; end: number; down?: boolean; round: number }) => {
    const out: Rib[] = []
    let { x, y, z } = last
    const n = 12, step = o.height / n
    for (let i = 1; i <= n; i++) {
      const t = i / n, lean = mix(last.lean, o.lean, Math.min(1, t / o.round) ** 1.25)
      y += Math.sin(lean) * step; z += Math.cos(lean) * step; x -= step * Math.tan(mix(T.sweep, o.sweep, Math.min(1, t * 1.6)) * rad)
      out.push({ x, y, z, chord: mix(last.chord, o.end, t ** 1.15), thick: mix(last.thick, 0.08, t), lean })
    }
    return out
  }
  if (T.tip === 'blend') ribs.push(...curve({ height: half * 0.155, lean: 80 * rad, sweep: 40, end: tipChord * 0.38, round: 0.5 }))
  if (T.tip === 'cant') ribs.push(...curve({ height: half * 0.09, lean: 62 * rad, sweep: 46, end: tipChord * 0.4, round: 0.25 }))
  if (T.tip === 'curl') ribs.push(...curve({ height: half * 0.15, lean: 78 * rad, sweep: 50, end: tipChord * 0.2, round: 1 }))
  if (T.tip === 'rake') ribs.push(...curve({ height: half * 0.11, lean: last.lean + 0.1, sweep: 56, end: tipChord * 0.12, round: 1 }))
  if (T.tip === 'split') {
    ribs.push(...curve({ height: half * 0.14, lean: 74 * rad, sweep: 42, end: tipChord * 0.34, round: 0.4 }))
    const from = { ...last, x: last.x - last.chord * 0.25, chord: last.chord * 0.6 }
    wing.add(loft([from, { x: from.x - half * 0.055, y: from.y - half * 0.065, z: from.z + half * 0.035, chord: tipChord * 0.25, thick: 0.07, lean: -62 * rad }], wingMat))
  }
  if (T.tip === 'fence') wing.add(loft([-1, 0, 1].map((k) => ({ x: last.x - Math.abs(k) * 1.1, y: last.y + k * 1.15, z: last.z, chord: last.chord * (k ? 0.45 : 0.95), thick: 0.05, lean: 90 * rad })), wingMat))
  wing.add(loft(ribs, wingMat))

  // The pods under the trailing edge that the flaps slide out on.
  if (!high) for (const t of rear ? [0.3, 0.6] : [0.2, 0.42, 0.58, 0.73]) {
    const w = wingAt(t), len = Math.max(1.6, w.chord * 0.36), pod = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), trim)
    pod.scale.set(len, len * 0.115, len * 0.085); pod.rotation.z = 0.05
    pod.position.set(w.x - w.chord * 0.86, w.y - w.chord * 0.035 - len * 0.05, w.z); pod.castShadow = pod.receiveShadow = true; wing.add(pod)
  }

  // Engines
  const D = T.engine
  const engine = () => {
    const g = new THREE.Group(), v = (p: number[][]) => p.map(([r, x]) => new THREE.Vector2(r * D / 2, x * D))
    const turn = (p: number[][], m: THREE.Material) => { const o = new THREE.Mesh(new THREE.LatheGeometry(v(p), 56), m); o.rotation.z = -Math.PI / 2; o.castShadow = o.receiveShadow = true; g.add(o) }
    turn([[0.86, 0.02], [0.9, 0.035], [0.945, 0.02], [0.985, -0.045], [1.01, -0.12]], metal)
    turn([[1.01, -0.12], [1.06, -0.35], [1.075, -0.7], [1.04, -1.05], [0.94, -1.38], [0.84, -1.55]], cowl)
    turn([[0.86, 0.02], [0.83, -0.12], [0.85, -0.34]], dark)
    turn([[0.84, -1.55], [0.78, -1.5], [0.62, -1.4]], dark)
    turn([[0.62, -1.3], [0.6, -1.6], [0.46, -1.92]], metal)
    turn([[0.36, -1.7], [0.3, -1.95], [0.02, -2.2]], dark)
    const fan = new THREE.Mesh(new THREE.CircleGeometry(D * 0.425, 48), new THREE.MeshStandardMaterial({ map: fanFace(), roughness: 0.5, metalness: 0.3 }))
    fan.rotation.y = Math.PI / 2; fan.position.x = -0.3 * D; g.add(fan)
    turn([[0.24, -0.3], [0.2, -0.22], [0.11, -0.13], [0.001, -0.08]], dark)
    return g
  }
  if (T.mount === 'wing') for (const t of T.engines === 4 ? [0.37, 0.66] : [D > 2.8 ? 0.305 : 0.29]) {
    const w = wingAt(t), e = engine(), low = Math.max(0.6, 0.57 * D + 0.1 * D)
    e.position.set(w.x + D * 1.3, w.y - low, w.z); wing.add(e)
    const pylon = loft([{ x: w.x + D * 0.75, y: w.y - low + D * 0.42, z: w.z, chord: D * 2, thick: 0.1, lean: 90 * rad }, { x: w.x + D * 0.12, y: w.y + w.chord * 0.03, z: w.z, chord: w.chord * 0.7, thick: 0.05, lean: 90 * rad }], trim)
    wing.add(pylon)
  }
  if (high) {
    const w = wingAt(0.3), g = new THREE.Group(), len = D * 4.6
    const pod = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), cowl); pod.scale.set(len / 2, D * 0.52, D * 0.5); pod.castShadow = true; g.add(pod)
    const hub = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), metal); hub.scale.set(D * 0.5, D * 0.26, D * 0.26); hub.position.x = len / 2; g.add(hub)
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.95, 0.26), dark); b.geometry.translate(0, 0.98, 0); b.rotation.x = (i * Math.PI) / 3 + 0.25; b.position.x = len / 2 + 0.05; g.add(b) }
    g.position.set(w.x + len * 0.12, w.y - D * 0.18, w.z); wing.add(g)
  }
  plane.add(wing, mirror(wing))
  // Fairing where the wing meets the body.
  if (!high) { const f = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), gloss({ color: '#b9c0c8' })); f.scale.set(root * 0.88, R * 0.42, T.wide * 0.5); f.position.set(rootX - root * 0.52, -R * 0.72, 0); f.receiveShadow = true; plane.add(f) }

  // Aerials.
  for (const [k, s] of [[0.2, 1], [0.47, 1], [0.3, -1], [0.62, -1]]) { const h = R * 0.1, a = loft([{ x: nose - T.length * k, y: s * R * 0.98, z: 0, chord: h * 1.5, thick: 0.08, lean: 90 * rad }, { x: nose - T.length * k - h * 0.7, y: s * (R + h), z: 0, chord: h * 0.7, thick: 0.06, lean: 90 * rad }], trim); if (T.length > 30) plane.add(a) }

  // Tail
  const fh = T.span * (rear ? 0.155 : high ? 0.165 : 0.16), end = -nose, top = R * 0.72
  const fin = (t: number, chord: number): Rib => ({ x: end + fh * (high ? 1.15 : 1.22) - t * fh * (high ? 0.62 : 0.84), y: top + t * fh, z: 0, chord: chord * fh, thick: 0.095, lean: 90 * rad })
  const base = fin(0, 1.1)
  const finRibs = [{ ...base, x: base.x + fh * 0.42, y: top - R * 0.1, chord: fh * 1.52, thick: 0.05 }, { ...fin(0.09, 1.02), x: base.x + fh * 0.05, chord: fh * 1.16 }, fin(0.2, 0.965), fin(0.6, 0.675), fin(1, 0.38), { ...fin(1.02, 0.3), thick: 0.02 }]
  plane.add(loft(finRibs, gloss({ map: finPaint(L, finRibs, art) }), true))
  const sb = T.span * (rear || high ? 0.15 : 0.198), sx = rear || high ? end + fh * 0.42 : end + sb * 0.98, sy = rear || high ? top + fh * 0.985 : R * 0.42
  const stab = new THREE.Group()
  stab.add(loft([0, 0.5, 1, 1.02].map((t) => ({ x: sx - t * sb * (high ? 0.2 : 0.66), y: sy + t * sb * (rear || high ? 0 : 0.11), z: t * sb, chord: mix(sb * 0.56, sb * 0.21, Math.min(1, t)), thick: t > 1 ? 0.02 : 0.09, lean: 0.1 })), wingMat))
  plane.add(stab, mirror(stab))

  if (rear) for (const s of [1, -1]) {
    const e = engine(); e.position.set(end + T.length * 0.285, R * 0.42, s * (T.wide / 2 + D * 0.62)); plane.add(e)
    const p = new THREE.Mesh(new THREE.BoxGeometry(D * 1.3, D * 0.16, D * 0.8), cowl); p.position.set(end + T.length * 0.285 - D * 0.85, R * 0.42, s * (T.wide / 2 + D * 0.1)); plane.add(p)
  }
  return plane
}

export type View = 'front' | 'side' | 'top' | 'tail'
const FROM: Record<View, [number, number]> = { front: [-38, 11], side: [-72, 7], top: [0, 90], tail: [-90, 1] }

export function studio(canvas?: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power', preserveDrawingBuffer: !canvas })
  renderer.debug.checkShaderErrors = import.meta.env.DEV
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.06
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
  const scene = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer)
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.5
  scene.add(new THREE.HemisphereLight('#e6f0fc', '#8d96a3', 0.55))
  const sun = new THREE.DirectionalLight('#fff4e4', 2.7)
  sun.position.set(38, 78, -34); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.12; sun.shadow.radius = 5
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 200 })
  scene.add(sun)
  // A long lens, so the nose doesn't balloon.
  const camera = new THREE.PerspectiveCamera(13, 1, 10, 2000)
  /** turn: 0 looks at the nose, -90 at the left side. metres: how much width the picture covers. */
  const aim = (turn: number, tilt: number, metres: number, w: number, h: number, at = new THREE.Vector3()) => {
    camera.aspect = w / h
    const far = metres / (2 * Math.tan((camera.fov * rad) / 2) * camera.aspect), a = turn * rad, b = tilt * rad
    camera.near = Math.max(10, far - 900); camera.far = far + 1200
    camera.up.set(tilt > 80 ? 1 : 0, tilt > 80 ? 0 : 1, 0)
    camera.position.set(Math.cos(a) * Math.cos(b) * far, Math.sin(b) * far, Math.sin(a) * Math.cos(b) * far).add(at)
    camera.lookAt(at); camera.updateProjectionMatrix()
  }
  /** Where to look and how wide, so the whole aircraft fits. Measured through the lens, since a near nose looks bigger. */
  const fit = (plane: THREE.Object3D, turn: number, tilt: number, w: number, h: number, room = 1.05) => {
    const at = new THREE.Vector3(), v = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), dots: THREE.Vector3[] = []
    let metres = 90
    plane.updateMatrixWorld(true)
    plane.traverse((m) => { if (m instanceof THREE.Mesh) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += 5) dots.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)) } })
    for (let k = 0; k < 4; k++) {
      aim(turn, tilt, metres, w, h, at); camera.updateMatrixWorld(true)
      let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity
      for (const d of dots) { v.copy(d).project(camera); l = Math.min(l, v.x); r = Math.max(r, v.x); b = Math.min(b, v.y); t = Math.max(t, v.y) }
      camera.matrixWorld.extractBasis(right, up, v)
      at.addScaledVector(right, ((l + r) / 4) * metres).addScaledVector(up, (((b + t) / 4) * metres * h) / w)
      metres *= Math.max(r - l, t - b) / 2 * room
    }
    return { at, metres }
  }
  return { renderer, scene, camera, aim, fit }
}

let shared: ReturnType<typeof studio> | undefined
/** A still that fits the aircraft, or covers `metres`. Two stills with the same metres are to scale with each other. */
/** Resolves when the card is done, since copying a picture before that holds the page up. */
async function drawn(gl: WebGL2RenderingContext) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!fence) return
  gl.flush()
  for (let i = 0; i < 200 && gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.UNSIGNALED; i++) await new Promise((r) => setTimeout(r, 8))
  gl.deleteSync(fence)
}
export async function photograph(T: Type, L: Livery, name: string, code: string | undefined, view: View, w: number, h: number, metres?: number) {
  const art = await artOf(code, L)
  const s = (shared ??= studio()), plane = buildAircraft(T, L, name, art), [turn, tilt] = FROM[view]
  s.renderer.setSize(w, h, false); s.scene.add(plane)
  const fit = s.fit(plane, turn, tilt, w, h)
  if (view === 'tail') {
    // The top of the fin is the highest point there is. The picture hangs from it.
    const v = new THREE.Vector3(), tip = new THREE.Vector3(0, -99, 0), wide = metres ?? 9
    plane.traverse((m) => { if (m instanceof THREE.Mesh) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (v.y > tip.y) tip.copy(v) } } })
    fit.at.set(tip.x + wide * 0.27, tip.y + wide * 0.02 - (wide * h) / w / 2, 0)
  }
  s.aim(turn, tilt, metres ?? fit.metres, w, h, fit.at)
  // The card gets its programs ready on its own time. Without this the page stands still for each of them.
  await s.renderer.compileAsync(s.scene, s.camera)
  s.renderer.render(s.scene, s.camera)
  await drawn(s.renderer.getContext() as WebGL2RenderingContext)
  const c = document.createElement('canvas'); c.width = w; c.height = h
  c.getContext('2d')!.drawImage(s.renderer.domElement, 0, 0)
  s.scene.remove(plane); dispose(plane, true)
  return c
}
/** With `again`, the materials stay, and with them the programs the next aircraft uses too. */
export function dispose(o: THREE.Object3D, again = false) {
  o.traverse((m) => { if (m instanceof THREE.Mesh) { m.geometry.dispose(); m.material.map?.dispose(); if (!again) m.material.dispose() } })
}
