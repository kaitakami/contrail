// The hosted copy of Contrail: the static site, optional accounts (auth.ts), and an optional address for
// forwarding flight emails to.
// An email is locked with its owner's public key as it arrives. What is stored can only be opened by the browser
// that asked for the address. Nothing is logged.
import { DurableObject } from 'cloudflare:workers'
import { handleAuth, handlePassport, type AuthEnv } from './auth.ts'
import { readKey, seal, toBytes } from '../src/lib/seal.ts'

interface Env extends AuthEnv {
  INBOX: DurableObjectNamespace<Inbox>
  ASK: RateLimit
  READ: RateLimit
  /** The address Email Routing hands to this Worker, like flights@example.com. Empty turns forwarding off. */
  MAIL_TO: string
}
interface Box { key: string; token: string; opened: number }
interface Head { size: number; at: number; parts: number }

const DAY = 864e5
const KEEP_MAIL = 90 * DAY, KEEP_BOX = 365 * DAY
const MAX_MAIL = 10_000_000, MAX_BOX = 50_000_000, MAX_COUNT = 300
/** A stored value can be 2 MB at most. */
const PART = 1_500_000

const ID = /^[a-z2-7]{16}$/
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => 'abcdefghijklmnopqrstuvwxyz234567'[b & 31]).join('')
const hash = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, '0')).join('')

/** One address and the locked mail waiting in it. */
export class Inbox extends DurableObject<Env> {
  async open(key: string, token: string): Promise<boolean> {
    if (await this.ctx.storage.get('box')) return false
    await this.ctx.storage.put<Box>('box', { key, token, opened: Date.now() })
    await this.ctx.storage.setAlarm(Date.now() + DAY)
    return true
  }

  async deliver(mail: ArrayBuffer, id: string): Promise<'ok' | 'gone' | 'full'> {
    const box = await this.ctx.storage.get<Box>('box')
    if (!box) return 'gone'
    const heads = [...(await this.#heads()).values()]
    if (heads.length >= MAX_COUNT || heads.reduce((n, h) => n + h.size, mail.byteLength) > MAX_BOX) return 'full'
    const locked = await seal(mail, toBytes(box.key), id), name = crypto.randomUUID()
    const parts = Math.ceil(locked.length / PART)
    await this.ctx.storage.transaction(async (tx) => {
      for (let i = 0; i < parts; i++) await tx.put(`mail:${name}:${i}`, locked.slice(i * PART, (i + 1) * PART))
      await tx.put<Head>(`head:${name}`, { size: locked.length, at: Date.now(), parts })
    })
    return 'ok'
  }

  async list(token: string): Promise<{ id: string; at: number }[] | undefined> {
    const box = await this.#owner(token)
    if (!box) return undefined
    if (Date.now() - box.opened > DAY) await this.ctx.storage.put<Box>('box', { ...box, opened: Date.now() })
    return [...(await this.#heads())].map(([k, h]) => ({ id: k.slice(5), at: h.at }))
  }

  async read(token: string, name: string): Promise<Uint8Array | undefined> {
    if (!(await this.#owner(token))) return undefined
    const head = await this.ctx.storage.get<Head>(`head:${name}`)
    if (!head) return undefined
    const out = new Uint8Array(head.size)
    for (let i = 0; i < head.parts; i++) out.set((await this.ctx.storage.get<Uint8Array>(`mail:${name}:${i}`))!, i * PART)
    return out
  }

  /** Without a name, the whole address goes. */
  async remove(token: string, name?: string): Promise<boolean> {
    if (!(await this.#owner(token))) return false
    if (name) await this.#drop(name)
    else { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll() }
    return true
  }

  async alarm() {
    const box = await this.ctx.storage.get<Box>('box')
    if (!box || Date.now() - box.opened > KEEP_BOX) return this.ctx.storage.deleteAll()
    for (const [k, h] of await this.#heads()) if (Date.now() - h.at > KEEP_MAIL) await this.#drop(k.slice(5))
    await this.ctx.storage.setAlarm(Date.now() + DAY)
  }

  #heads() { return this.ctx.storage.list<Head>({ prefix: 'head:' }) }
  async #drop(name: string) {
    const head = await this.ctx.storage.get<Head>(`head:${name}`)
    if (head) await this.ctx.storage.delete([`head:${name}`, ...Array.from({ length: head.parts }, (_, i) => `mail:${name}:${i}`)])
  }
  async #owner(token: string) {
    const box = await this.ctx.storage.get<Box>('box')
    return box && box.token === (await hash(token)) ? box : undefined
  }
}

const SAFE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" }
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: SAFE })
const no = (status: number) => new Response(null, { status, headers: SAFE })

async function api(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url), [, , what, id, name, ...rest] = url.pathname.split('/')
  // Opening mailboxes over IMAP would mean sending passwords here, so the hosted copy doesn't offer it.
  if (what === 'health') return json({ mailbox: false, forward: !!env.MAIL_TO, account: !!env.LOGIN_FROM })
  if (env.LOGIN_FROM && (what === 'auth' || what === 'passport')) {
    const res = what === 'auth' ? await handleAuth(req, env) : await handlePassport(req, env)
    const out = new Response(res.body, res)
    for (const [k, v] of Object.entries(SAFE)) out.headers.set(k, v)
    return out
  }
  if (what !== 'inbox' || rest.length || !env.MAIL_TO) return no(404)
  const who = req.headers.get('cf-connecting-ip') ?? 'local'

  if (!id) {
    if (req.method !== 'POST') return no(405)
    if (req.headers.get('origin') !== url.origin) return no(403)
    if (!(await env.ASK.limit({ key: who })).success) return no(429)
    if (!(+(req.headers.get('content-length') ?? Infinity) < 1000)) return no(413)
    const { key, token } = await req.json<any>().catch(() => ({}))
    if (typeof key !== 'string' || typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return no(400)
    try { await readKey(toBytes(key)) } catch { return no(400) }
    const fresh = newId()
    if (!(await env.INBOX.getByName(fresh).open(key, await hash(token)))) return no(503)
    return json({ id: fresh, address: env.MAIL_TO.replace('@', `+${fresh}@`) })
  }

  const token = req.headers.get('authorization')?.match(/^Bearer ([\w-]{43})$/)?.[1]
  if (!ID.test(id) || !token || (name && !/^[\da-f-]{36}$/.test(name))) return no(404)
  if (!(await env.READ.limit({ key: who })).success) return no(429)
  const box = env.INBOX.getByName(id)
  if (req.method === 'DELETE') return no((await box.remove(token, name)) ? 204 : 404)
  if (req.method !== 'GET') return no(405)
  if (!name) { const mail = await box.list(token); return mail ? json({ mail }) : no(404) }
  const mail = await box.read(token, name)
  return mail ? new Response(mail as Uint8Array<ArrayBuffer>, { headers: { ...SAFE, 'content-type': 'application/octet-stream' } }) : no(404)
}

export default {
  fetch: (req, env) => api(req, env),

  async email(message, env) {
    const id = message.to.toLowerCase().match(/\+([a-z2-7]{16})@/)?.[1]
    if (!id || !env.MAIL_TO) return message.setReject('No such address.')
    if (message.rawSize > MAX_MAIL) return message.setReject('Too big. Send fewer emails at a time.')
    const result = await env.INBOX.getByName(id).deliver(await new Response(message.raw).arrayBuffer(), id)
    if (result === 'gone') message.setReject('No such address.')
    if (result === 'full') message.setReject('This address is full. Open Contrail and add the flights waiting there.')
  },
} satisfies ExportedHandler<Env>
