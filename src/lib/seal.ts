// Locks an email so that only one browser can open it. The server uses `seal` with the browser's public key,
// throws the email away, and keeps what comes out. ECDH on P-256, then HKDF and AES-256-GCM.
const CURVE = { name: 'ECDH', namedCurve: 'P-256' }
const POINT = 65, IV = 12

export const toText = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const toBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
export const readKey = (raw: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey('raw', raw, CURVE, true, [])

/** The private half can be used by this browser but not read out of it. */
export const newKeys = () => crypto.subtle.generateKey(CURVE, false, ['deriveBits']) as Promise<CryptoKeyPair>

async function lock(mine: CryptoKey, theirs: CryptoKey, salt: Uint8Array<ArrayBuffer>, use: 'encrypt' | 'decrypt') {
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs } as any, mine, 256)
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode('contrail mail v1') }, base, { name: 'AES-GCM', length: 256 }, false, [use])
}

/** One throwaway key for each email. `box` is the inbox it was meant for, and it can't be opened as another's. */
export async function seal(mail: ArrayBuffer, to: Uint8Array<ArrayBuffer>, box: string): Promise<Uint8Array<ArrayBuffer>> {
  const once = (await crypto.subtle.generateKey(CURVE, true, ['deriveBits'])) as CryptoKeyPair
  const point = new Uint8Array((await crypto.subtle.exportKey('raw', once.publicKey)) as ArrayBuffer), iv = crypto.getRandomValues(new Uint8Array(IV))
  const key = await lock(once.privateKey, await readKey(to), point, 'encrypt')
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(box) }, key, mail))
  const out = new Uint8Array(POINT + IV + body.length)
  out.set(point); out.set(iv, POINT); out.set(body, POINT + IV)
  return out
}

export async function unseal(sealed: Uint8Array<ArrayBuffer>, mine: CryptoKey, box: string): Promise<Uint8Array> {
  const point = sealed.slice(0, POINT)
  const key = await lock(mine, await readKey(point), point, 'decrypt')
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(POINT, POINT + IV), additionalData: new TextEncoder().encode(box) }, key, sealed.slice(POINT + IV)))
}
