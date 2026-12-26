import { t } from './i18n.ts'
// The page-side half of importing: talks to the worker, the local helper and Gmail.
import { gmailQuery } from './mailfilter.ts'
import type { Progress } from './readFiles.ts'
import type { Found } from './types.ts'
import type { Job } from './worker.ts'

type Pending = { ok: (v: any) => void; fail: (e: Error) => void; progress?: (p: Progress) => void }
const pending = new Map<number, Pending>()
let worker: Worker | undefined
let nextId = 0

type NewJob = Job extends infer J ? (J extends Job ? Omit<J, 'id'> : never) : never
function run<T>(job: NewJob, progress?: (p: Progress) => void): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      const p = pending.get(data.id)
      if (!p) return
      if (data.progress) return p.progress?.(data.progress)
      pending.delete(data.id)
      data.error ? p.fail(new Error(data.error)) : p.ok(data.result)
    }
  }
  const id = nextId++
  return new Promise((ok, fail) => { pending.set(id, { ok, fail, progress }); worker!.postMessage({ ...job, id }) })
}

export const importFiles = (files: File[], progress: (p: Progress) => void) => run<{ found: Found[]; read: number; problems: string[] }>({ kind: 'files', files }, progress)
export const importText = (text: string, year?: number) => run<Found[]>({ kind: 'text', text, year })
export const readLetter = (source: Uint8Array) => run<{ found: Found[]; code?: string }>({ kind: 'letter', source })
const importMail = (source: Uint8Array) => run<Found[]>({ kind: 'mail', source }).catch(() => [] as Found[])

export interface ScanState { label: string; fraction?: number; found: number }

/** What the server behind this page can do: open mailboxes on your own computer, take forwarded mail on a hosted copy. */
export const helpers = (): Promise<{ mailbox: boolean; forward: boolean; account: boolean }> =>
  fetch('./api/health').then(async (r) => { const h = r.ok ? await r.json() : {}; return { mailbox: h.mailbox === true, forward: h.forward === true, account: h.account === true } }).catch(() => ({ mailbox: false, forward: false, account: false }))

export interface Mailbox { host: string; port: number; user: string; pass: string }

export async function scanMailbox(box: Mailbox, year: number | undefined, onState: (s: ScanState) => void, signal: AbortSignal): Promise<{ found: Found[]; scanned: number }> {
  const res = await fetch('./api/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...box, year }), signal })
  if (!res.ok || !res.body) throw new Error('The mailbox helper refused the request.')
  const found: Found[] = []
  const jobs: Promise<void>[] = []
  let scanned = 0, finished = false, buf = ''
  let state: ScanState = { label: t('scan.connect'), found: 0 }
  const show = (s: Partial<ScanState>) => onState((state = { ...state, ...s, found: found.length }))
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += value
    const lines = buf.split('\n')
    buf = lines.pop()!
    for (const line of lines) {
      const m = JSON.parse(line)
      if (m.type === 'error') throw new Error(m.message)
      if (m.type === 'mail') jobs.push(importMail(Uint8Array.from(atob(m.source), (c) => c.charCodeAt(0))).then((f) => { found.push(...f); show({}) }))
      if (m.type === 'done') { finished = true; scanned = m.scanned }
      if (m.type === 'status' && m.total)
        show(m.stage === 'searching'
          ? { label: t('scan.through', { n: m.total }), fraction: (m.done / m.total) * 0.5 }
          : { label: t('scan.travel', { n: m.total }), fraction: 0.5 + (m.done / m.total) * 0.5 })
    }
  }
  await Promise.all(jobs)
  if (!finished) throw new Error('The connection dropped before the scan finished. Try again.')
  return { found, scanned }
}

export const googleClientId: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined

async function googleToken(): Promise<string> {
  const w = window as any
  if (!w.google?.accounts?.oauth2)
    await new Promise((ok, fail) => {
      const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', onload: ok, onerror: () => fail(new Error("Couldn't reach Google. Check your connection or ad blocker.")) })
      document.head.append(s)
    })
  return new Promise((ok, fail) =>
    w.google.accounts.oauth2.initTokenClient({
      client_id: googleClientId, scope: 'https://www.googleapis.com/auth/gmail.readonly', prompt: 'select_account',
      callback: (r: any) => (r.access_token ? ok(r.access_token) : fail(new Error('Google sign-in was not completed.'))),
      error_callback: () => fail(new Error('Google sign-in was closed.')),
    }).requestAccessToken(),
  )
}

/** Straight from this browser to Gmail. No server sees the token or the mail. */
export async function scanGmail(year: number | undefined, onState: (s: ScanState) => void, signal: AbortSignal): Promise<{ found: Found[]; scanned: number; account: string }> {
  const token = await googleToken()
  const get = async (path: string, tries = 4): Promise<any> => {
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, { headers: { authorization: `Bearer ${token}` }, signal })
    if ((r.status === 429 || r.status >= 500) && tries) { await new Promise((ok) => setTimeout(ok, 800 * (5 - tries))); return get(path, tries - 1) }
    if (!r.ok) throw new Error(r.status === 403 ? 'Contrail needs the "read email" box ticked to find your flights.' : 'Gmail returned an error. Try again in a minute.')
    return r.json()
  }
  onState({ label: t('scan.gmail'), found: 0 })
  const account = (await get('profile')).emailAddress
  const ids: string[] = []
  let page = ''
  do {
    const r = await get(`messages?maxResults=500&q=${encodeURIComponent(gmailQuery(year))}${page && `&pageToken=${page}`}`)
    ids.push(...(r.messages ?? []).map((m: any) => m.id))
    page = r.nextPageToken ?? ''
  } while (page)
  const found: Found[] = []
  let at = 0, read = 0
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (at < ids.length) {
      const { raw } = await get(`messages/${ids[at++]}?format=raw`)
      found.push(...(await importMail(Uint8Array.from(atob(raw.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))))
      onState({ label: t('scan.items', { n: ids.length }), fraction: ++read / ids.length, found: found.length })
    }
  }))
  return { found, scanned: ids.length, account }
}

/** Files from a drop, walking into folders. */
export async function droppedFiles(dt: DataTransfer): Promise<File[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e)
  if (!entries.length) return [...dt.files]
  const out: File[] = []
  const walk = async (e: FileSystemEntry): Promise<void> => {
    if (e.isFile) return void out.push(await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)))
    const reader = (e as FileSystemDirectoryEntry).createReader()
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))
      if (!batch.length) return
      for (const b of batch) await walk(b)
    }
  }
  for (const e of entries) await walk(e)
  return usable(out)
}
export const usable = (files: File[]) => (files.length > 1 ? files.filter((f) => /\.(eml|mbox|ics|csv|zip|pkpass|pkpasses|txt|html|json)$/i.test(f.name)) : files)
