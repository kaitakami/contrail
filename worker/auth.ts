// Accounts: type an email, get a six-digit code, done. Better Auth keeps users and sessions in D1.
// Only the few routes the page uses are let through.
import { betterAuth, type BetterAuthOptions } from 'better-auth'
import { emailOTP } from 'better-auth/plugins'
import { codeMail } from './mail.ts'

export interface AuthEnv {
  DB: D1Database
  EMAIL: SendEmail
  LOGIN: RateLimit
  /** Who the codes come from, like hello@example.com. Empty turns accounts off. */
  LOGIN_FROM: string
  BETTER_AUTH_SECRET: string
}

const DAY = 86400
/** Codes a day, to one address and to everyone. The second one caps what an attack can cost. */
const PER_ADDRESS = 10, PER_DAY = 1000
export const CODE_MINUTES = 10

type Send = (to: string, code: string) => Promise<void>
export const options = (database: unknown, secret: string, origin: string, send: Send) => ({
  appName: 'Contrail', baseURL: origin, basePath: '/api/auth', trustedOrigins: [origin], secret,
  database: database as BetterAuthOptions['database'],
  session: { expiresIn: 180 * DAY, updateAge: DAY, freshAge: 0 },
  user: { deleteUser: { enabled: true } },
  // The limits below count across the whole site, which a Worker's own memory can't.
  rateLimit: { enabled: false },
  advanced: { ipAddress: { disableIpTracking: true } },
  // Where someone signed in from is nobody's business.
  databaseHooks: { session: { create: { before: async (s) => ({ data: { ...s, ipAddress: null, userAgent: null } }) } } },
  plugins: [emailOTP({ otpLength: 6, expiresIn: CODE_MINUTES * 60, allowedAttempts: 3, storeOTP: 'hashed', sendVerificationOTP: ({ email, otp }) => send(email, otp) })],
} satisfies BetterAuthOptions)

const ROUTES: Record<string, string> = {
  '/api/auth/email-otp/send-verification-otp': 'POST', '/api/auth/sign-in/email-otp': 'POST',
  '/api/auth/get-session': 'GET', '/api/auth/sign-out': 'POST', '/api/auth/delete-user': 'POST',
}

async function digest(s: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, '0')).join('')
}
/** Counts one more and says how many that makes today. */
async function count(db: D1Database, key: string) {
  const day = new Date().toISOString().slice(0, 10)
  const [, row] = await db.batch<{ n: number }>([
    db.prepare('delete from sent where day < ?').bind(day),
    db.prepare('insert into sent (key, day, n) values (?, ?, 1) on conflict (key) do update set n = n + 1 returning n').bind(`${day}:${key}`, day),
  ])
  return row.results[0].n
}

const authFor = (req: Request, env: AuthEnv, send: Send) => betterAuth(options(env.DB, env.BETTER_AUTH_SECRET, new URL(req.url).origin, send))

/** Who is asking, or nobody. */
export const whoIs = async (req: Request, env: AuthEnv) => (await authFor(req, env, async () => {}).api.getSession({ headers: req.headers }))?.user.id

export async function handleAuth(req: Request, env: AuthEnv): Promise<Response> {
  const url = new URL(req.url), no = (status: number, code: string) => Response.json({ code }, { status })
  if (ROUTES[url.pathname] !== req.method) return no(404, 'NOT_FOUND')
  if (req.method === 'POST') {
    if (req.headers.get('origin') !== url.origin) return no(403, 'WRONG_ORIGIN')
    if (!(+(req.headers.get('content-length') ?? 0) < 2000)) return no(413, 'TOO_LONG')
    if (!(await env.LOGIN.limit({ key: req.headers.get('cf-connecting-ip') ?? 'local' })).success) return no(429, 'SLOW_DOWN')
  }
  let failed = false
  if (url.pathname.endsWith('/send-verification-otp')) {
    const { email, type } = await req.clone().json<any>().catch(() => ({}))
    if (type !== 'sign-in' || typeof email !== 'string' || email.length > 200) return no(400, 'BAD_REQUEST')
    if ((await count(env.DB, await digest(email.trim().toLowerCase()))) > PER_ADDRESS || (await count(env.DB, 'all')) > PER_DAY) return no(429, 'ENOUGH_TODAY')
  }
  const auth = authFor(req, env, async (to, code) => {
    try { await env.EMAIL.send({ to, from: { email: env.LOGIN_FROM, name: 'Contrail' }, ...codeMail(code, req.headers.get('x-lang') ?? 'en') }) } catch { failed = true }
  })
  const res = await auth.handler(req)
  return failed ? no(502, 'NOT_SENT') : res
}

// Passports. The whole thing is one document with a version, and the browser does the merging.
const MAX = 1_000_000
export async function handlePassport(req: Request, env: AuthEnv): Promise<Response> {
  const say = (o: object, status = 200) => Response.json(o, { status })
  const user = await whoIs(req, env)
  if (!user) return say({}, 401)
  if (req.method === 'GET') {
    const row = await env.DB.prepare('select version, data from passport where user_id = ?').bind(user).first<{ version: number; data: string }>()
    return say(row ? { version: row.version, data: JSON.parse(row.data) } : { version: 0 })
  }
  if (req.method !== 'PUT') return say({}, 405)
  if (req.headers.get('origin') !== new URL(req.url).origin) return say({}, 403)
  const text = +(req.headers.get('content-length') ?? Infinity) > MAX ? '' : await req.text()
  let body: any
  try { body = JSON.parse(text) } catch { return say({}, 400) }
  if (!Number.isInteger(body?.version) || !Array.isArray(body?.data?.flights)) return say({}, 400)
  const data = JSON.stringify(body.data)
  // Another device may have saved in the meantime. Then nothing is written, and the browser merges and tries again.
  const done = await (body.version
    ? env.DB.prepare('update passport set data = ?, version = version + 1 where user_id = ? and version = ?').bind(data, user, body.version)
    : env.DB.prepare('insert into passport (user_id, version, data) values (?, 1, ?) on conflict (user_id) do nothing').bind(user, data)
  ).run()
  return done.meta.changes ? say({ version: body.version + 1 }) : say({}, 409)
}
