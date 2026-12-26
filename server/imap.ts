// Reads flight emails over IMAP and streams them to the page as NDJSON.
// Credentials live in memory for the length of one request. Nothing is written to disk or logged.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { ImapFlow } from 'imapflow'
import { handleRecords } from './records.ts'
import { gmailQuery, mayDescribeFlight } from '../src/lib/mailfilter.ts'

const LOCAL = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])
const MAX_MESSAGE = 3_000_000

interface ScanRequest { host: string; port: number; user: string; pass: string; year?: number }

/** Only this page, on this machine, may ask. Blocks other websites and DNS rebinding. */
function trusted(req: IncomingMessage): boolean {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '')
  const origin = req.headers.origin
  return LOCAL.has(host) && !!origin && new URL(origin).host === req.headers.host
}

async function readJson(req: IncomingMessage): Promise<any> {
  let body = ''
  for await (const chunk of req) if ((body += chunk).length > 400_000) throw new Error('Request too large')
  return JSON.parse(body)
}

function explain(e: any, host: string): string {
  if (e?.authenticationFailed) return /gmail/.test(host) ? 'Gmail said no to that password. It needs an app password, not your normal one.' : LOCAL.has(host) ? 'Bridge said no to that password. Use the one Bridge shows, not your Proton password.' : 'That email and password were not accepted.'
  if (e?.code === 'ECONNREFUSED' && LOCAL.has(host)) return 'Proton Mail Bridge is not answering. Open Bridge, sign in, and try again.'
  if (/ENOTFOUND|EAI_AGAIN/.test(e?.code)) return `Couldn't find ${host}. Check the server name.`
  return e?.responseText || e?.message || 'The mailbox closed the connection.'
}

export async function handleApi(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = req.url?.split('?')[0]
  if (path === '/api/health') {
    res.setHeader('content-type', 'application/json')
    res.end('{"mailbox":true}')
    return true
  }
  if (path !== '/api/scan' && path !== '/api/records') return false
  if (req.method !== 'POST' || !trusted(req)) { res.statusCode = 403; res.end(); return true }

  res.setHeader('content-type', 'application/x-ndjson')
  res.setHeader('cache-control', 'no-store')
  const send = (o: object) => new Promise<void>((ok) => (res.write(JSON.stringify(o) + '\n') ? ok() : res.once('drain', ok)))
  if (path === '/api/records') {
    try { await handleRecords(await readJson(req), req, res) } catch (e) { if (!res.destroyed) await send({ type: 'error', message: e instanceof Error ? e.message : 'The lookup failed.' }) }
    res.end()
    return true
  }
  let host = ''
  let client: ImapFlow | undefined
  let gone = false
  try {
    const q = (await readJson(req)) as ScanRequest
    host = String(q.host).trim()
    const bridge = LOCAL.has(host)
    const port = Number(q.port) || 993
    client = new ImapFlow({
      host, port, secure: port === 993, auth: { user: String(q.user).trim(), pass: String(q.pass) }, logger: false,
      // Never fall back to plain text. Bridge signs its own certificate, which is fine on loopback only.
      doSTARTTLS: port === 993 ? undefined : true, tls: { rejectUnauthorized: !bridge },
    })
    client.on('error', () => {})
    res.on('close', () => { gone = true; client?.close() })
    await send({ type: 'status', stage: 'connecting' })
    await client.connect()

    const boxes = await client.list()
    const all = boxes.find((b) => b.specialUse === '\\All') ?? boxes.find((b) => /^all mail$/i.test(b.name))
    await client.mailboxOpen(all?.path ?? 'INBOX', { readOnly: true })

    const year = q.year ? Number(q.year) : undefined
    const range = year ? { since: new Date(Date.UTC(year - 1, 5, 1)), before: new Date(Date.UTC(year + 1, 0, 8)) } : { all: true }
    const uids = new Set((await client.search(range, { uid: true })) || [])
    const picked = new Set<number>()
    // Gmail can search message bodies on its side, which finds confirmations with vague subjects.
    if (/gmail|googlemail/.test(host)) for (const u of (await client.search({ gmraw: gmailQuery(year) }, { uid: true })) || []) picked.add(u)

    let seen = 0
    const list = [...uids]
    for (let i = 0; i < list.length && !gone; i += 500) {
      for await (const m of client.fetch(list.slice(i, i + 500), { envelope: true }, { uid: true })) {
        const from = m.envelope?.from?.[0]?.address ?? ''
        if (mayDescribeFlight(m.envelope?.subject ?? '', from)) picked.add(m.uid)
      }
      seen = Math.min(list.length, i + 500)
      await send({ type: 'status', stage: 'searching', done: seen, total: list.length })
    }

    const wanted = [...picked]
    for (let i = 0; i < wanted.length && !gone; i += 20) {
      for await (const m of client.fetch(wanted.slice(i, i + 20), { source: { maxLength: MAX_MESSAGE } }, { uid: true }))
        if (m.source) await send({ type: 'mail', source: m.source.toString('base64') })
      await send({ type: 'status', stage: 'reading', done: Math.min(wanted.length, i + 20), total: wanted.length })
    }
    await send({ type: 'done', scanned: uids.size, read: wanted.length })
    await client.logout().catch(() => {})
  } catch (e) {
    if (!gone) await send({ type: 'error', message: explain(e, host) })
    client?.close()
  }
  res.end()
  return true
}
