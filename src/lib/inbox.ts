// The forwarding address, seen from the browser that owns it. Mail arrives locked and is opened here.
import { newKeys, toText, unseal } from './seal.ts'
import { readLetter } from './sources.ts'
import type { Found } from './types.ts'

interface Box { id: string; address: string; token: string; key: CryptoKey }
export interface Letter { id: string; found: Found[]; /** Gmail's, asked for before it forwards by itself */ code?: string }

/** IndexedDB, because it can keep a key that nothing can read back out. */
function shelf<T>(mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, no) => {
    const db = indexedDB.open('contrail', 1)
    db.onupgradeneeded = () => db.result.createObjectStore('box')
    db.onerror = () => no(db.error)
    db.onsuccess = () => {
      const tx = db.result.transaction('box', mode), r = use(tx.objectStore('box'))
      tx.oncomplete = () => { ok(r.result); db.result.close() }
      tx.onerror = tx.onabort = () => { no(tx.error); db.result.close() }
    }
  })
}
export const myBox = () => shelf<Box | undefined>('readonly', (s) => s.get('mine')).catch(() => undefined)
const forget = () => shelf('readwrite', (s) => s.delete('mine'))

const LOST = 'The forwarding address could not be reached. Try again in a minute.'
async function ask(box: Box, path = '', method = 'GET'): Promise<Response> {
  const r = await fetch(`./api/inbox/${box.id}${path}`, { method, headers: { authorization: `Bearer ${box.token}` } }).catch(() => { throw new Error(LOST) })
  if (!r.ok && r.status !== 404) throw new Error(LOST)
  return r
}

export async function openBox(): Promise<Box> {
  const { publicKey, privateKey } = await newKeys()
  const token = toText(crypto.getRandomValues(new Uint8Array(32)))
  const key = toText(new Uint8Array(await crypto.subtle.exportKey('raw', publicKey)))
  const r = await fetch('./api/inbox', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, token }) }).catch(() => undefined)
  if (!r?.ok) throw new Error(LOST)
  const box: Box = { ...(await r.json()), token, key: privateKey }
  await shelf('readwrite', (s) => s.put(box, 'mine'))
  return box
}

const read = new Map<string, Letter>()
/** Opens what is new. Undefined when the address is no longer there. */
export async function collect(box: Box): Promise<Letter[] | undefined> {
  const r = await ask(box)
  if (r.status === 404) { read.clear(); await forget(); return undefined }
  const { mail } = (await r.json()) as { mail: { id: string; at: number }[] }
  for (const { id, at } of mail) {
    if (read.has(id)) continue
    const m = await ask(box, `/${id}`)
    if (!m.ok) continue
    const letter = await unseal(new Uint8Array(await m.arrayBuffer()), box.key, box.id).then(readLetter).catch(() => ({ found: [], code: undefined }))
    // A code is only good for a while, and mail without flights has no reason to stay.
    const stale = Date.now() - at > 864e5
    if (letter.code && stale) letter.code = undefined
    if (!letter.found.length && !letter.code) await ask(box, `/${id}`, 'DELETE')
    read.set(id, { id, ...letter })
  }
  return [...read.values()]
}

/** Once the flights are saved here, the emails they came from can go. */
export async function clearRead(): Promise<void> {
  const box = read.size ? await myBox() : undefined
  if (!box) return
  const ids = [...read.keys()]
  read.clear()
  await Promise.all(ids.map((id) => ask(box, `/${id}`, 'DELETE').catch(() => {})))
}

export async function closeBox(box: Box): Promise<void> {
  await ask(box, '', 'DELETE')
  read.clear()
  await forget()
}
export type { Box }
