import { strFromU8, unzipSync } from 'fflate'
import { airport, toLocal } from './airports.ts'
import type { Found } from './types.ts'

const CABIN: Record<string, string> = { F: 'First', J: 'Business', C: 'Business', D: 'Business', W: 'Premium economy' }

/** IATA bar-coded boarding pass: fixed-width fields, the day given only as day-of-year. */
export function parseBoardingPass(code: string, near: number, origin: string): Found[] {
  if (!/^M[1-9]/.test(code)) return []
  const out: Found[] = []
  let at = 23
  for (let i = 0; i < +code[1]; i++) {
    const leg = code.slice(at)
    const from = leg.slice(7, 10), to = leg.slice(10, 13)
    const day = parseInt(leg.slice(21, 24), 10)
    if (!airport(from) || !airport(to) || !day) break
    // Pick the year that puts this day closest to when the pass was issued.
    const y = new Date(near).getUTCFullYear()
    const t = [y - 1, y, y + 1].map((yy) => Date.UTC(yy, 0, day)).sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0]
    out.push({
      date: new Date(t).toISOString().slice(0, 10), from, to, airline: leg.slice(13, 16).trim(),
      number: String(parseInt(leg.slice(16, 21), 10) || '') || undefined,
      cabin: CABIN[leg[24]], seat: leg.slice(25, 29).replace(/^0+/, '').match(/^\d{1,2}[A-Z]$/)?.[0],
      pnr: leg.slice(0, 7).trim(), origin,
    })
    at += 37 + (parseInt(leg.slice(35, 37), 16) || 0)
  }
  return out
}

export function parsePkpass(bytes: Uint8Array, origin: string): Found[] {
  const files = unzipSync(bytes, { filter: (f) => /pass\.json$|\.pkpass$/.test(f.name) })
  const out: Found[] = []
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('.pkpass')) { out.push(...parsePkpass(data, origin)); continue }
    const pass = JSON.parse(strFromU8(data))
    if (!pass.boardingPass) continue
    const at = Date.parse(pass.relevantDate ?? pass.relevantDates?.[0]?.date ?? '') || Date.now()
    const codes: string[] = [pass.barcode, ...(pass.barcodes ?? [])].map((b) => b?.message).filter(Boolean)
    const found = codes.map((c) => parseBoardingPass(c, at, origin)).find((f) => f.length) ?? []
    if (found.length === 1 && pass.relevantDate) {
      const local = toLocal(at, airport(found[0].from)!.tz)
      if (local.date === found[0].date) found[0].depTime = local.time
    }
    out.push(...found)
  }
  return out
}
