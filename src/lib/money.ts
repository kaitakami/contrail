import { locale } from './i18n.ts'
import type { Money } from './types.ts'

/** Units of each currency per US dollar, by day (working days only). */
export type Rates = Record<string, Record<string, number>>

const REGION: Record<string, string> = { MX: 'MXN', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', JP: 'JPY', BR: 'BRL', CH: 'CHF', IN: 'INR', SG: 'SGD', HK: 'HKD', KR: 'KRW', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', PT: 'EUR', IE: 'EUR', AT: 'EUR', BE: 'EUR', FI: 'EUR', GR: 'EUR' }
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'MXN', 'CAD', 'AUD', 'NZD', 'JPY', 'BRL', 'CHF', 'INR', 'SGD', 'HKD', 'KRW', 'SEK', 'NOK', 'DKK', 'PLN']
export const homeCurrency = () => REGION[navigator.language.split('-')[1]] ?? 'USD'

export function convert(m: Money, to: string, date: string, rates?: Rates): number | undefined {
  if (m.currency === to) return m.amount
  // Weekends and holidays have no rate: use the last one before.
  const days = Object.keys(rates ?? {}).sort()
  const r = rates?.[days.findLast((d) => d <= date) ?? days[0]]
  const a = m.currency === 'USD' ? 1 : r?.[m.currency], b = to === 'USD' ? 1 : r?.[to]
  return a && b ? (m.amount / a) * b : undefined
}

export const cash = (n: number, currency: string) => new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0, currencyDisplay: 'narrowSymbol' }).format(n)

/** European Central Bank reference rates for the years asked. The request holds nothing but dates. */
export async function loadRates(years: string[]): Promise<Rates> {
  const now = new Date().toISOString().slice(0, 10)
  const all = await Promise.all(years.map(async (y) => {
    const key = `contrail:rates:${y}`
    const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as { on: string; rates: Rates } | null
    if (kept && (kept.on === now || kept.on > `${y}-12-31`)) return kept.rates
    const r = await fetch(`https://api.frankfurter.dev/v1/${+y - 1}-12-28..${now < `${y}-12-31` ? now : `${y}-12-31`}?base=USD`)
    if (!r.ok) return kept?.rates ?? {}
    const { rates } = await r.json()
    // A rate a week is plenty, and keeps this small enough to store.
    const thin = Object.fromEntries(Object.entries(rates as Rates).filter((_, i) => i % 5 === 0))
    try { localStorage.setItem(key, JSON.stringify({ on: now, rates: thin })) } catch { /* no room: ask again next time */ }
    return thin
  }))
  return Object.assign({}, ...all)
}
