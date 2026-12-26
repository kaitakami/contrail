// Real dimensions in metres, so every drawing is true to its type. Add a type or a livery here and send a PR.

type Tip = 'blend' | 'split' | 'curl' | 'rake' | 'fence' | 'cant' | 'plain'
export interface Type {
  length: number; span: number
  /** Fuselage width and height */
  wide: number; tall: number
  engine: number; engines: 2 | 4
  mount: 'wing' | 'tail' | 'prop'
  tip: Tip
  /** Upward bend of the wing in flight, as a share of half the span */
  flex: number; sweep: number
  /** Where a second deck ends, as a share of the length */
  hump?: number; decks?: 2
  /** Black mask around the cockpit windows */
  mask?: true
}

const narrow = { engines: 2, mount: 'wing', flex: 0.05, sweep: 27 } as const
const wide = { engines: 2, mount: 'wing', flex: 0.09, sweep: 33 } as const
const b737 = { ...narrow, wide: 3.76, tall: 4.01, span: 35.8, engine: 2, tip: 'blend' } as const
const max = { ...b737, span: 35.9, engine: 2.25, tip: 'split' } as const
const a320 = { ...narrow, wide: 3.95, tall: 4.14, span: 35.8, engine: 2.15, tip: 'blend' } as const
const neo = { ...a320, engine: 2.55 } as const
const b757 = { ...narrow, wide: 3.76, tall: 4, span: 41.1, engine: 2.6, tip: 'blend' } as const
const b767 = { ...wide, wide: 5.03, tall: 5.41, engine: 2.9, sweep: 32 } as const
const b777 = { ...wide, wide: 6.2, tall: 6.2 } as const
const b787 = { ...wide, wide: 5.77, tall: 5.94, span: 60.1, engine: 3.55, tip: 'rake', flex: 0.16 } as const
const a330 = { ...wide, wide: 5.64, tall: 5.64, span: 60.3, engine: 3.1, tip: 'cant' } as const
const a350 = { ...wide, wide: 5.96, tall: 6.09, span: 64.75, engine: 3.75, tip: 'curl', flex: 0.13, mask: true } as const
const a220 = { ...narrow, wide: 3.5, tall: 3.7, span: 35.1, engine: 2.3, tip: 'blend' } as const
const ejet = { ...narrow, wide: 3.01, tall: 3.35, engine: 1.75, tip: 'blend' } as const
const crj = { ...narrow, wide: 2.69, tall: 2.69, engine: 1.45, mount: 'tail', tip: 'blend' } as const
const turbo = { engines: 2, mount: 'prop', tip: 'plain', flex: 0.01, sweep: 3, engine: 1.15 } as const

// First match wins, so longer names come before the family they belong to.
const TYPES: [RegExp, Type][] = [
  [/737.*MAX ?10/i, { ...max, length: 43.8 }], [/737.*MAX ?9|737-9\b/i, { ...max, length: 42.2 }], [/737.*MAX ?7|737-7\b/i, { ...max, length: 35.6 }], [/737.*MAX|737-8\b/i, { ...max, length: 39.5 }],
  [/737-9/, { ...b737, length: 42.1 }], [/737-7/, { ...b737, length: 33.6 }], [/737-[3-6]/, { ...b737, length: 33.4, span: 28.9, tip: 'plain' }], [/737/, { ...b737, length: 39.5 }],
  [/747-8/, { ...wide, length: 76.3, span: 68.4, wide: 6.5, tall: 7, engine: 2.95, engines: 4, tip: 'rake', sweep: 38, hump: 0.42 }], [/747/, { ...wide, length: 70.7, span: 64.4, wide: 6.5, tall: 7, engine: 2.7, engines: 4, tip: 'cant', sweep: 38, hump: 0.33 }],
  [/757-3/, { ...b757, length: 54.4 }], [/757/, { ...b757, length: 47.3 }],
  [/767-4/, { ...b767, length: 61.4, span: 51.9, tip: 'rake' }], [/767-2/, { ...b767, length: 48.5, span: 47.6, tip: 'plain' }], [/767/, { ...b767, length: 54.9, span: 50.9, tip: 'blend' }],
  [/777-3|777-9/, { ...b777, length: 73.9, span: 64.8, engine: 4, tip: 'rake' }], [/777/, { ...b777, length: 63.7, span: 60.9, engine: 3.7, tip: 'plain' }],
  [/787-10/, { ...b787, length: 68.3 }], [/787-9/, { ...b787, length: 62.8 }], [/787/, { ...b787, length: 56.7 }],
  [/A2?20-1|A221|BCS1/i, { ...a220, length: 35 }], [/A220|A223|BCS3|CS300/i, { ...a220, length: 38.7 }],
  [/A318/, { ...a320, length: 31.4 }], [/A319.*neo/i, { ...neo, length: 33.8 }], [/A319/, { ...a320, length: 33.8 }], [/A321.*neo|A321.*(LR|XLR)/i, { ...neo, length: 44.5 }], [/A321/, { ...a320, length: 44.5 }], [/A320.*neo/i, { ...neo, length: 37.6 }], [/A320/, { ...a320, length: 37.6 }],
  [/A330-9/, { ...a330, length: 63.7, span: 64, engine: 3.6, tip: 'curl', mask: true }], [/A330-8/, { ...a330, length: 58.8, span: 64, engine: 3.6, tip: 'curl', mask: true }], [/A330-2/, { ...a330, length: 58.8 }], [/A330/, { ...a330, length: 63.7 }],
  [/A340-6/, { ...a330, length: 75.4, span: 63.5, engine: 2.8, engines: 4 }], [/A340/, { ...a330, length: 63.7, engine: 2.3, engines: 4 }],
  [/A350-10/, { ...a350, length: 73.8 }], [/A350/, { ...a350, length: 66.8 }],
  [/A380/, { ...wide, length: 72.7, span: 79.8, wide: 7.14, tall: 8.41, engine: 3.5, engines: 4, tip: 'fence', decks: 2 }],
  [/E195-?E2|E295/i, { ...ejet, length: 41.5, span: 35.1, engine: 2.2, tip: 'rake' }], [/E190-?E2|E290/i, { ...ejet, length: 36.2, span: 33.7, engine: 2.2, tip: 'rake' }],
  [/E-?170/i, { ...ejet, length: 29.9, span: 26 }], [/E-?175/i, { ...ejet, length: 31.7, span: 28.7 }], [/E-?195/i, { ...ejet, length: 38.7, span: 28.7 }], [/E-?190|Embraer 190/i, { ...ejet, length: 36.2, span: 28.7 }],
  [/ERJ|E-?1[34]\d/i, { ...crj, length: 29.9, span: 20, wide: 2.28, tall: 2.28, engine: 1.35, tip: 'plain' }],
  [/CRJ-?(9|10)/i, { ...crj, length: 36.2, span: 24.9 }], [/CRJ-?7/i, { ...crj, length: 32.3, span: 23.2 }], [/CRJ/i, { ...crj, length: 26.8, span: 21.2 }],
  [/ATR.*42/i, { ...turbo, length: 22.7, span: 24.6, wide: 2.87, tall: 2.87 }], [/ATR/i, { ...turbo, length: 27.2, span: 27.1, wide: 2.87, tall: 2.87 }], [/Dash|Q400|DHC/i, { ...turbo, length: 32.8, span: 28.4, wide: 2.69, tall: 2.69 }],
  [/MD-?[89]|717/i, { ...crj, length: 45, span: 32.9, wide: 3.34, tall: 3.6, engine: 1.7, tip: 'plain' }],
]
export const typeOf = (aircraft?: string): Type | undefined => (aircraft ? TYPES.find(([r]) => r.test(aircraft))?.[1] : undefined)

export interface Livery { fin: string; accent: string; body: string; engine: string; title: string; tail?: boolean }
// fin | second fin color | body | engines | name. A * carries the fin color down the rear of the body.
// The real name and tail design go on top of these, see logos.ts.
const PAINT = `
AA|#1c5a9c|#c4122e|#dfe3e8|#c9ced4|#5b6670
AC|#17181a|#d22630|#fbfbfb|#17181a|#17181a
AF|#f7f7f8|#d8142c|#fbfbfc|#eceef1|#0b2265
AI|#b3132b|#e0a33c|#fbf8f3|#8b1023|#b3132b*
AM|#0b2343|#d5162f|#fbfbfc|#0b2343|#0b2343
AS|#01426a|#48a9c5|#fbfbfc|#01426a|#01426a*
AV|#da291c|#ff8a4c|#fbfbfc|#e8e9eb|#da291c*
AY|#ffffff|#0b1560|#fbfbfc|#eceef1|#0b1560
AZ|#0b2d6b|#c9a86a|#2f7fd0|#0b2d6b|#ffffff
A3|#0d3b83|#7aa7d9|#fbfbfc|#eceef1|#0d3b83
B6|#0c2a63|#4c8fe0|#fbfbfc|#0c2a63|#0c2a63
BA|#0b2a5b|#d21f35|#fbfbfc|#0b2a5b|#0b2a5b
BR|#00693c|#f07d00|#fbfbfc|#eceef1|#00693c
CA|#f7f7f8|#d2122e|#fbfbfc|#eceef1|#1d1d1f
CI|#c9a6c4|#6f4a8e|#fbfbfc|#eceef1|#4a3f73
CM|#0a3a82|#c7a24f|#fbfbfc|#eceef1|#0a3a82
CX|#00594f|#ffffff|#f5f6f6|#d9dcde|#00594f
CZ|#0a7fc2|#d9252f|#fbfbfc|#eceef1|#0a5b9c
DE|#f2c230|#ffffff|#fbfbfc|#f2c230|#4a4a4c
DL|#0b2545|#c8102e|#fbfbfc|#0b2545|#0b2545
DY|#d7182a|#0a2150|#fbfbfc|#eceef1|#d7182a
EI|#00757a|#79c143|#fbfbfc|#eceef1|#00757a
EK|#c8102e|#0b7a3b|#fbfbfc|#eceef1|#b08a3c
ET|#0b7a3b|#f2c230|#fbfbfc|#eceef1|#c8102e
EW|#97104d|#3fa9d6|#fbfbfc|#97104d|#97104d
EY|#b99b62|#7c6238|#f1ece2|#e3dccc|#7a6338
F9|#0b6b3a|#7cc04b|#fbfbfc|#0b6b3a|#0b6b3a
FI|#0a1f4f|#f5c431|#fbfbfc|#0a1f4f|#0a1f4f
FR|#0a2c6e|#f2c230|#fbfbfc|#eceef1|#0a2c6e
G3|#ff6a13|#ffffff|#fbfbfc|#ff6a13|#ff6a13
GA|#0b7c8c|#59c1c7|#fbfbfc|#eceef1|#0b4f7a
HA|#5a2a82|#d4338a|#fbfbfc|#eceef1|#5a2a82
IB|#d2142a|#f5b31b|#fbfbfc|#d2142a|#d2142a
JL|#fbfbfc|#cc1126|#fbfbfc|#eceef1|#1d1d1f
JQ|#ff5115|#1d1d1f|#d9dcdf|#d9dcdf|#1d1d1f
KE|#7fb8de|#d2142a|#a7d0ea|#dfe5ea|#0b2f6b
KL|#ffffff|#0098d8|#2f9fd8|#ffffff|#ffffff
LA|#1b0f6b|#e0115f|#fbfbfc|#1b0f6b|#1b0f6b
LH|#05164d|#ffffff|#fbfbfc|#eceef1|#05164d*
LO|#0b2d6b|#ffffff|#fbfbfc|#eceef1|#0b2d6b
LX|#d8141e|#ffffff|#fbfbfc|#eceef1|#d8141e
MH|#0a2f6e|#c8102e|#fbfbfc|#eceef1|#0a2f6e
MU|#0b2f7a|#d2122e|#fbfbfc|#eceef1|#0b2f7a
NH|#13448f|#2f9fdc|#fbfbfc|#eceef1|#13448f
NK|#ffe600|#1d1d1f|#ffe600|#ffe600|#1d1d1f
NZ|#111214|#ffffff|#fbfbfc|#eceef1|#111214*
OZ|#7b8a94|#c8102e|#efeee9|#d9dcde|#5a4a42
PR|#0a3a8c|#d2142a|#fbfbfc|#eceef1|#0a3a8c
QF|#d8141e|#ffffff|#fbfbfc|#d9dcde|#d8141e*
QR|#5c0632|#8d8f94|#eceae8|#d9dcde|#5c0632
SK|#0a1a4a|#8fa7d8|#f3f2ee|#0a1a4a|#0a1a4a
SQ|#0b1f4b|#f0ab00|#fbfbfc|#eceef1|#0b1f4b
SV|#0b5c46|#c7a24f|#f6f1e6|#e6dfcf|#0b5c46
TG|#4b1c7d|#e05a9d|#fbfbfc|#eceef1|#4b1c7d
TK|#c8102e|#ffffff|#fbfbfc|#eceef1|#c8102e
TP|#d2142a|#0b7a3b|#fbfbfc|#eceef1|#d2142a
U2|#ff6600|#ffffff|#fbfbfc|#ff6600|#ff6600
UA|#0b3fa8|#6aa2e8|#fbfbfc|#0b3fa8|#0b2f7a
UX|#0b4da2|#3fb3e6|#fbfbfc|#eceef1|#0b4da2
VA|#d8141e|#ffffff|#fbfbfc|#eceef1|#d8141e
VB|#38a642|#a4d65e|#fbfbfc|#eceef1|#38a642
VN|#0b5a78|#d8a93a|#0f6c8c|#0b5a78|#ffffff
VS|#c8102e|#7a0a1c|#f4f4f6|#c8102e|#5c2a6b
VY|#ffd400|#ffffff|#f1f2f3|#ffd400|#4a4a4c
W6|#c6007e|#00a3e0|#fbfbfc|#c6007e|#c6007e
WN|#1b3fa0|#f9b612|#2349b4|#d5152e|#ffffff
WS|#0b7f8c|#0a2a55|#fbfbfc|#eceef1|#0a2a55
Y4|#1d1d1f|#a3238e|#fbfbfc|#1d1d1f|#1d1d1f
`
const LIVERY = new Map(PAINT.trim().split('\n').map((l) => {
  const [code, fin, accent, body, engine, title] = l.split('|')
  return [code, { fin, accent, body, engine, title: title.replace('*', ''), tail: title.endsWith('*') } as Livery]
}))
/** How a tail is painted when there is no ready-made design for it in public/airlines. */
export interface Fin {
  /** Bands across the fin, first color at the nose side, turned by `lean` degrees */
  bands?: string[]; lean?: number
  /** m: symbol, d: light symbol, n: name, l: light name, w: name in plain white */
  art?: 'm' | 'd' | 'n' | 'l' | 'w'
  bg?: string
  /** Share of the fin's height, and how far up it sits */
  size?: number; up?: number
}
const FIN: Record<string, Fin> = {
  AA: { bands: ['#1c5a9c', '#eef1f4', '#1c5a9c', '#eef1f4', '#1c5a9c', '#eef1f4', '#c4122e', '#eef1f4', '#c4122e', '#eef1f4', '#c4122e'], lean: 78 },
  AF: { bands: ['#fbfbfc', '#fbfbfc', '#fbfbfc', '#0b2265', '#fbfbfc', '#0b2265', '#0b2265', '#fbfbfc', '#d8142c', '#d8142c', '#fbfbfc'], lean: 28 },
  DE: { bands: ['#f2c230', '#fbfbfc', '#f2c230', '#fbfbfc', '#f2c230', '#fbfbfc', '#f2c230', '#fbfbfc', '#f2c230', '#fbfbfc'], lean: 0 },
  EK: { bands: ['#c8102e', '#c8102e', '#0b7a3b', '#0b7a3b', '#fbfbfc', '#fbfbfc', '#17181a', '#17181a'], lean: 52 },
  WN: { bands: ['#2349b4', '#2349b4', '#2349b4', '#d5152e', '#d5152e', '#f9b612', '#2349b4'], lean: 40 },
  SA: { bands: ['#e03c31', '#e03c31', '#fbfbfc', '#007749', '#007749', '#ffb81c', '#17181a', '#17181a'], lean: 40 },
  '6E': { bg: '#001b94', art: 'd' }, G3: { bg: '#ff6a13', art: 'd' }, TP: { bg: '#fbfbfc', art: 'm', size: 0.5 }, PR: { bg: '#fbfbfc', art: 'm', size: 0.8 }, RJ: { bg: '#2b2b2e', art: 'w', size: 0.4 },
  AY: { bg: '#fbfbfc', art: 'm', size: 0.42 }, BA: { bg: '#0b2a5b', art: 'd', size: 0.62 }, CI: { bg: '#eadcea', art: 'm', size: 0.5 }, CM: { bg: '#01409b', art: 'd', size: 0.62 },
  DL: { bg: '#0b2545', art: 'm', size: 0.5 }, FR: { bg: '#0a2c6e', art: 'm', size: 0.6 }, IB: { bg: '#fbfbfc', art: 'm', size: 0.7 }, JQ: { bg: '#d9dcdf', art: 'm', size: 0.55 },
  KL: { bg: '#fbfbfc', art: 'm', size: 0.5 }, LA: { bg: '#1b0088', art: 'd', size: 0.62 }, MH: { bg: '#fbfbfc', art: 'm', size: 0.55 }, OZ: { bg: '#efeee9', art: 'm', size: 0.5 },
  QR: { bg: '#d6d3cf', art: 'm', size: 0.62 }, UA: { bg: '#1414d2', art: 'm', size: 0.78, up: 0.5 }, UX: { bg: '#fbfbfc', art: 'm', size: 0.5 }, VN: { bg: '#0b5a78', art: 'm', size: 0.55 },
  VA: { bg: '#e10a0a', art: 'd', size: 0.55 }, VS: { bg: '#d1003a', art: 'd', size: 0.6 }, LX: { bg: '#d8141e', art: 'd', size: 0.6 }, QF: { bg: '#e40000', art: 'd', size: 0.8 },
  NH: { bg: '#13448f', art: 'w', size: 0.26 }, SK: { bg: '#0a1a4a', art: 'l', size: 0.26 }, U2: { bg: '#ff6600', art: 'l', size: 0.2 }, W6: { bg: '#c6007e', art: 'l', size: 0.34 }, AK: { bg: '#e11b22', art: 'w', size: 0.34 },
  NK: { bg: '#ffe600', art: 'n', size: 0.2 }, VY: { bg: '#ffd400', art: 'n', size: 0.18 }, B6: { bg: '#0c2a63', art: 'l', size: 0.26 }, AS: { bg: '#01426a', art: 'l', size: 0.32 }, EY: { bg: '#d9c7a3', art: 'n', size: 0.36 },
}
/** Symbols with letters in them, which aren't turned around on the other side of the tail. */
export const LETTERS = /^(KL|TP|G3|VA|VS|KQ|U2|LS|PC|UX|BA|F9|JL|BT|XP|HV)$/
export const isDark = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255 < 0.64 }
export const finOf = (code: string, L: Livery, logo: { mark: boolean; markLight: boolean; light: boolean }): Fin => FIN[code] ?? (!LIVERY.has(code) ? { bg: '#fbfbfc', art: logo.mark ? 'm' : 'n', size: logo.mark ? 0.5 : 0.26 } : isDark(L.fin) && logo.markLight ? { bg: L.fin, art: 'd' } : logo.mark ? { bg: '#fbfbfc', art: 'm' } : isDark(L.fin) && logo.light ? { bg: L.fin, art: 'l', size: 0.26 } : { bg: '#fbfbfc', art: 'n', size: 0.26 })

const PLAIN = ['#33557a', '#6b3f56', '#3e6b68', '#80603a', '#4b4f7a', '#8a4238']
/** Airlines without an entry get one steady color, so they still look like themselves from page to page. */
export function liveryOf(airline?: string): Livery {
  if (!airline) return { fin: '#8f979f', accent: '#c3c8cd', body: '#fbfbfc', engine: '#dfe2e6', title: '#4a4f55' }
  const fin = PLAIN[[...airline].reduce((s, c) => s + c.charCodeAt(0), 0) % PLAIN.length]
  return LIVERY.get(airline) ?? { fin, accent: '#ffffff', body: '#fbfbfc', engine: '#e6e9ec', title: fin }
}
