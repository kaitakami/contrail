// Signing in, and keeping the passport the same on every device. Without an account none of this runs.
import { useSyncExternalStore } from 'react'
import { helpers } from './sources.ts'
import { current, onChange, update } from './store.ts'
import { mergePassports, same, type Passport } from './sync.ts'

/** `off` when this copy of Contrail has no accounts */
export interface Account { state: 'off' | 'out' | 'in'; email: string; saved: 'yes' | 'saving' | 'late' }
let account: Account = { state: 'off', email: '', saved: 'yes' }
let user = ''
const listeners = new Set<() => void>()
const set = (a: Partial<Account>) => { account = { ...account, ...a }; listeners.forEach((l) => l()) }
export const useAccount = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => account)

const passport = (): Passport => { const { flights, name, units, currency, removed, ignored } = current(); return { flights, name, units, currency, removed, ignored } }
const post = (path: string, body: object) => fetch(`./api/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-lang': current().lang }, body: JSON.stringify(body) }).catch(() => undefined)

async function round(): Promise<void> {
  for (let tries = 0; tries < 5; tries++) {
    const r = await fetch('./api/passport')
    if (r.status === 401) return set({ state: 'out', email: '' })
    if (!r.ok) throw new Error('late')
    const { version, data } = (await r.json()) as { version: number; data?: Passport }
    const mine = passport(), next = mergePassports(current().synced?.base, mine, data)
    if (!same(next, mine)) update(next)
    if (data && same(next, data)) return update({ synced: { user, base: next } })
    const w = await fetch('./api/passport', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version, data: next }) })
    if (w.ok) return update({ synced: { user, base: next } })
    if (w.status !== 409) throw new Error('late')
  }
  throw new Error('late')
}

let running: Promise<void> | undefined, timer = 0
/** One at a time, and again for as long as something changed meanwhile. */
export function sync(): Promise<void> {
  clearTimeout(timer)
  if (account.state !== 'in') return Promise.resolve()
  if (running) return running
  set({ saved: 'saving' })
  running = (async () => {
    try {
      do await round(); while (dirty())
      set({ saved: 'yes' })
    } catch { set({ saved: 'late' }); timer = window.setTimeout(sync, 15_000) }
    running = undefined
  })()
  return running
}
const dirty = () => account.state === 'in' && !same(passport(), current().synced?.base)

async function enter(): Promise<boolean> {
  const r = await fetch('./api/auth/get-session').catch(() => undefined)
  const who = r?.ok ? (await r.json())?.user : undefined
  if (!who) { set({ state: 'out' }); return false }
  user = who.id
  // Someone else's passport is still here from before. It is in their account, and none of this one's business.
  if (current().synced && current().synced!.user !== user) update({ flights: [], name: '', removed: [], ignored: [], synced: undefined })
  set({ state: 'in', email: who.email })
  await sync()
  return true
}

let begun = false
export async function begin() {
  if (begun) return
  begun = true
  if (!(await helpers()).account) return
  onChange(() => { if (!running && dirty()) { clearTimeout(timer); timer = window.setTimeout(sync, 800) } })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void sync() })
  addEventListener('online', () => void sync())
  await enter()
}

const LOST = 'The email could not be sent. Try again in a minute.'
export async function sendCode(email: string): Promise<void> {
  const r = await post('email-otp/send-verification-otp', { email, type: 'sign-in' })
  if (r?.ok) return
  const { code } = (await r?.json().catch(() => ({}))) ?? {}
  throw new Error(code === 'ENOUGH_TODAY' ? 'Too many codes for one day. Try again tomorrow.' : LOST)
}
export async function signIn(email: string, otp: string): Promise<void> {
  const r = await post('sign-in/email-otp', { email, otp })
  if (r?.ok && (await enter())) return
  const { code } = (await r?.json().catch(() => ({}))) ?? {}
  throw new Error(code === 'TOO_MANY_ATTEMPTS' ? 'Too many tries. Ask for a new code.' : code === 'INVALID_OTP' || code === 'OTP_EXPIRED' ? 'That code is wrong or too old.' : 'That did not work. Try again.')
}
/** Leaves nothing behind on this device, so everything has to be in the account first. */
export async function signOut(): Promise<void> {
  await sync()
  if (account.saved !== 'yes' || dirty()) throw new Error("Your latest changes aren't saved yet, so you're still signed in.")
  if (account.state === 'in' && !(await post('sign-out', {}))?.ok) throw new Error('That did not work. Try again.')
  set({ state: 'out', email: '' })
  update({ flights: [], name: '', removed: [], ignored: [], synced: undefined })
}
export async function deleteAccount(): Promise<void> {
  if (!(await post('delete-user', {}))?.ok) throw new Error('That did not work. Try again.')
  set({ state: 'out', email: '' })
  update({ synced: undefined })
}
