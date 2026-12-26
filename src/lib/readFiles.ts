// Turns whatever someone drops into flights. Runs inside the import worker.
import { unzipSync } from 'fflate'
import { mayDescribeFlight } from './mailfilter.ts'
import { parseFlightCsv } from './parseCsv.ts'
import { parseEml } from './parseEmail.ts'
import { parseIcs } from './parseIcs.ts'
import { parsePkpass } from './parsePass.ts'
import { parseText } from './parseText.ts'
import type { Found } from './types.ts'

export interface Progress { found: number; read: number; fraction: number }
type Report = (found: Found[], read: number, fraction: number) => void

const MAX_MESSAGE = 4_000_000
const utf8 = new TextDecoder()
const latin1 = new TextDecoder('latin1')
const bytesOf = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))

function headers(head: string) {
  const top = head.slice(0, head.search(/\r?\n\r?\n/) >>> 0).replace(/\r?\n[ \t]+/g, ' ')
  const get = (k: string) => top.match(new RegExp(`^${k}:\\s*(.*)$`, 'im'))?.[1] ?? ''
  const words = (s: string) => s.replace(/=\?[^?]+\?([QB])\?([^?]*)\?=\s*/gi, (_, enc, t) => {
    try { return enc.toUpperCase() === 'B' ? utf8.decode(bytesOf(atob(t))) : utf8.decode(bytesOf(t.replace(/_/g, ' ').replace(/=([\dA-F]{2})/gi, (_m: string, h: string) => String.fromCharCode(parseInt(h, 16))))) } catch { return t }
  })
  return { subject: words(get('Subject')), from: get('From') }
}
const relevant = (raw: string) => { const h = headers(raw.slice(0, 16_000)); return mayDescribeFlight(h.subject, h.from) }

/** Streams, so a multi-gigabyte Google Takeout never has to fit in memory. */
async function readMbox(file: Blob, report: Report) {
  const reader = file.stream().getReader()
  let buf = '', offset = 0, read = 0
  const flush = async (raw: string) => {
    if (!raw) return
    read++
    const body = raw.replace(/^From .*\r?\n/, '')
    if (relevant(body)) report(await parseEml(bytesOf(body.slice(0, MAX_MESSAGE).replace(/^>(>*From )/gm, '$1'))).catch(() => []), read, offset / file.size)
  }
  for (;;) {
    const { value, done } = await reader.read()
    if (value) { buf += latin1.decode(value); offset += value.length }
    let cut: number
    while ((cut = buf.indexOf('\nFrom ', 1)) > 0) { await flush(buf.slice(0, cut)); buf = buf.slice(cut + 1) }
    // Drop the tail of oversized attachments, keeping enough to notice the next message.
    if (buf.length > MAX_MESSAGE * 3) buf = buf.slice(0, MAX_MESSAGE) + buf.slice(-16)
    report([], read, offset / file.size)
    if (done) break
  }
  await flush(buf)
  report([], read, 1)
}

async function readOne(name: string, blob: Blob, picky: boolean, report: Report): Promise<void> {
  const ext = name.toLowerCase().match(/\.(\w+)$/)?.[1] ?? ''
  const done = (f: Found[]) => report(f, 1, 1)
  if (ext === 'mbox') return readMbox(blob, report)
  if (ext === 'eml') {
    if (picky && !relevant(latin1.decode(await blob.slice(0, 16_000).arrayBuffer()))) return done([])
    return done(await parseEml(new Uint8Array(await blob.arrayBuffer())))
  }
  if (ext === 'zip') {
    if (blob.size > 800e6) throw new Error(`${name} is too big to open here. Unzip it, then drop the folder.`)
    const files = Object.entries(unzipSync(new Uint8Array(await blob.arrayBuffer()), { filter: (f) => /\.(ics|mbox|eml|csv|pkpass|pkpasses)$/i.test(f.name) }))
    if (!files.length) throw new Error(`Nothing in ${name} looked like mail, a calendar or a flight log.`)
    for (const [n, data] of files) await readOne(n, new Blob([data as BlobPart]), files.length > 60, report)
    return
  }
  if (ext === 'pkpass' || ext === 'pkpasses') return done(parsePkpass(new Uint8Array(await blob.arrayBuffer()), name))
  const text = await blob.text()
  if (ext === 'ics' || text.startsWith('BEGIN:VCALENDAR')) return done(parseIcs(text, name))
  if (ext === 'csv') return done(parseFlightCsv(text, name))
  if (ext === 'json') {
    const data = JSON.parse(text)
    // Proton's export tool leaves a metadata .json beside every .eml; only our own backup matters.
    return done(Array.isArray(data?.contrail) ? data.contrail.map(({ id: _, ...f }: any) => ({ ...f, origin: name })) : [])
  }
  if (/^(From |Return-Path:|Received:|Delivered-To:|MIME-Version:)/m.test(text.slice(0, 2000))) return text.startsWith('From ') ? readMbox(blob, report) : done(await parseEml(new Uint8Array(await blob.arrayBuffer())))
  if (ext === 'txt' || ext === 'html') return done(parseText(text, { origin: name }))
  throw new Error(`Contrail can't read ${name} yet.`)
}

export async function readFiles(files: File[], onProgress: (p: Progress) => void): Promise<{ found: Found[]; read: number; problems: string[] }> {
  const found: Found[] = [], problems: string[] = []
  const total = files.reduce((n, f) => n + f.size, 0) || 1
  let read = 0, before = 0, last = 0
  for (const file of files) {
    let inFile = 0
    try {
      await readOne(file.name, file, files.length > 60, (f, n, fraction) => {
        found.push(...f)
        inFile = Math.max(inFile, n)
        if (performance.now() - last > 60) { last = performance.now(); onProgress({ found: found.length, read: read + inFile, fraction: (before + file.size * fraction) / total }) }
      })
    } catch (e) {
      if (problems.length < 5) problems.push(e instanceof Error ? e.message : `Couldn't read ${file.name}.`)
    }
    read += inFile
    before += file.size
  }
  return { found, read, problems }
}
