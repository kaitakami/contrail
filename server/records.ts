// Looks flights up in the US Department of Transportation's on-time records.
// It downloads whole months of everyone's flights, so the request reveals nothing about yours.
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createInterface } from 'node:readline'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createInflateRaw } from 'node:zlib'

const FILE = (y: number, m: number) => `https://transtats.bts.gov/PREZIP/On_Time_Marketing_Carrier_On_Time_Performance_Beginning_January_2018_${y}_${m}.zip`

const CACHE = join(tmpdir(), 'contrail-records')

interface Ask { id: string; date: string; airline: string; number: string; from: string; to: string }
export interface Record_ { id: string; delay?: number; canceled?: boolean; tail?: string; minutes?: number; depTime?: string; arrTime?: string }

/** Skips the zip's first local header; what follows is the raw compressed CSV. */
function skipZipHeader() {
  let head: Buffer | undefined = Buffer.alloc(0)
  return new Transform({
    transform(chunk, _enc, done) {
      if (!head) return done(null, chunk)
      head = Buffer.concat([head, chunk])
      if (head.length < 30) return done()
      if (head.readUInt32LE(0) !== 0x04034b50) return done(new Error('Unexpected file from the records server.'))
      const start = 30 + head.readUInt16LE(26) + head.readUInt16LE(28)
      if (head.length <= start) return done()
      const rest = head.subarray(start)
      head = undefined
      done(null, rest)
    },
  })
}

const cells = (line: string) => [...line.matchAll(/"([^"]*)"|([^,]+)|(?<=,)(?=,|$)/g)].map((m) => m[1] ?? m[2] ?? '')
const clock = (s?: string) => (s && /^\d{4}$/.test(s) ? `${s.slice(0, 2) === '24' ? '00' : s.slice(0, 2)}:${s.slice(2)}` : undefined)

/** Fetches a month once and keeps it in the system's temp folder. Undefined when it isn't published yet. */
async function monthFile(y: number, m: number, signal: AbortSignal, onBytes: (n: number) => void): Promise<string | undefined> {
  const file = join(CACHE, `${y}-${m}.zip`)
  if (await stat(file).catch(() => undefined)) return file
  const res = await fetch(FILE(y, m), { signal })
  if (res.status === 404) return undefined
  if (!res.ok || !res.body) throw new Error(`The records server answered ${res.status}. Try again later.`)
  await mkdir(CACHE, { recursive: true })
  const part = `${file}.${process.pid}.${Date.now()}`
  try {
    const source = Readable.fromWeb(res.body as any)
    source.on('data', (c: Buffer) => onBytes(c.length))
    await pipeline(source, createWriteStream(part))
    await rename(part, file)
  } catch (e) { await rm(part, { force: true }); throw e }
  return file
}

async function month(y: number, m: number, asks: Ask[], signal: AbortSignal, onBytes: (n: number) => void): Promise<Record_[] | undefined> {
  const file = await monthFile(y, m, signal, onBytes)
  if (!file) return undefined
  const want = new Map<string, Ask[]>()
  for (const a of asks) { const k = `${a.date}|${a.airline}|${a.number}`; want.set(k, [...(want.get(k) ?? []), a]) }
  const source = createReadStream(file)
  const strip = skipZipHeader(), inflate = createInflateRaw()
  const fail = new Promise<never>((_, no) => { for (const s of [source, strip, inflate]) s.on('error', no) })
  const work = (async () => {
    const out: Record_[] = []
    let head: string[] | undefined
    for await (const line of createInterface({ input: source.pipe(strip).pipe(inflate) })) {
      if (!head) { head = cells(line).map((h) => h.trim()); continue }
      // The first columns never contain commas, so this cheap split decides most lines.
      const c = line.split(',', 11)
      const hit = want.get(`${c[5]?.replaceAll('"', '')}|${c[9]?.replaceAll('"', '')}|${c[10]?.replaceAll('"', '')}`)
      if (!hit) continue
      const v = cells(line), r = Object.fromEntries(head.map((h, i) => [h, v[i]]))
      for (const a of hit) {
        if (r.Origin !== a.from || r.Dest !== a.to) continue
        const n = (s?: string) => (s ? Math.round(+s) : undefined)
        out.push(+r.Cancelled ? { id: a.id, canceled: true } : { id: a.id, delay: n(r.ArrDelay), tail: r.Tail_Number || undefined, minutes: n(r.ActualElapsedTime), depTime: clock(r.CRSDepTime), arrTime: clock(r.CRSArrTime) })
      }
    }
    return out
  })()
  work.catch(() => {})
  return Promise.race([work, fail])
}

export async function handleRecords(body: { flights: Ask[] }, req: IncomingMessage, res: ServerResponse) {
  const asks = (Array.isArray(body.flights) ? body.flights : []).filter((f) => /^\d{4}-\d\d-\d\d$/.test(f.date)).slice(0, 2000)
  const groups = [...Map.groupBy(asks, (f) => f.date.slice(0, 7))]
  const stop = new AbortController()
  res.on('close', () => stop.abort())
  const send = (o: object) => void res.write(JSON.stringify(o) + '\n')
  let bytes = 0, told = 0, done = 0
  const missing: string[] = []
  const queue = [...groups]
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let g; (g = queue.shift()); ) {
      const [ym, flights] = g
      const rows = await month(+ym.slice(0, 4), +ym.slice(5), flights, stop.signal, (n) => {
        bytes += n
        if (bytes - told > 2e6) { told = bytes; send({ type: 'status', megabytes: Math.round(bytes / 1e6), done, total: groups.length }) }
      })
      done++
      if (rows) send({ type: 'records', rows }); else missing.push(ym)
      send({ type: 'status', megabytes: Math.round(bytes / 1e6), done, total: groups.length })
    }
  }))
  send({ type: 'done', missing })
}
