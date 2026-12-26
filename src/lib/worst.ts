// Development only: open ?data=worst, one, big or bare to see the pages under stress.
import type { Flight } from './types.ts'

const pick = 'LLANFAIR SFO MEX NRT HND LHR JFK CDG SIN SYD GRU JNB DXB ICN YYZ AKL EZE KEF BOM DOH IST LAX ORD MIA'.split(' ').slice(1)
const year = new Date().getFullYear()
const make = (i: number, x: Partial<Flight> = {}): Flight => {
  const d = new Date(Date.UTC(year, 0, 1 + ((i * 7) % 350)))
  return { id: `w${i}`, date: d.toISOString().slice(0, 10), from: pick[i % 23], to: pick[(i * 5 + 1) % 23] === pick[i % 23] ? 'MAD' : pick[(i * 5 + 1) % 23], ...x }
}
export const WORST: Record<string, () => Flight[]> = {
  one: () => [make(0, { price: { amount: 1, currency: 'USD' }, delay: 15 })],
  bare: () => [make(0), make(1)],
  worst: () => [
    { id: 'a', date: `${year}-01-03`, from: 'SIN', to: 'JFK', airline: 'SQ', number: '9999', depTime: '23:59', arrTime: '05:30', aircraft: 'Airbus A350-900ULR (Ultra Long Range)', seat: '61K', delay: 1874, price: { amount: 24_875_300, currency: 'KRW' } },
    { id: 'b', date: `${year}-02-28`, from: 'JFK', to: 'GRU', airline: 'LA', number: '8181', aircraft: 'Embraer E195-E2', seat: '30B', delay: 899, price: { amount: 18450.55, currency: 'USD' } },
    { id: 'c', date: `${year}-02-28`, from: 'JFK', to: 'YYZ', airline: 'ZZ', number: '1' },
    { id: 'd', date: `${year}-12-01`, from: 'GRU', to: 'EZE', status: 'canceled', price: { amount: 9120, currency: 'BRL' } },
    ...Array.from({ length: 6 }, (_, i) => make(i + 30, { status: i % 2 ? 'changed' : 'canceled' })),
  ],
  big: () => Array.from({ length: 1000 }, (_, i) => make(i, { airline: ['AA', 'UA', 'DL', 'BA', 'AF', 'NH', 'QF', 'AM'][i % 8], number: String(i + 1), delay: (i * 37) % 200 - 30, price: { amount: 100 + ((i * 53) % 900), currency: 'USD' }, seat: `${1 + (i % 50)}${'ABCDEF'[i % 6]}`, aircraft: ['Boeing 737-800', 'Airbus A380-800', 'ATR 72-600', 'Embraer E190', 'Boeing 777-300ER', 'Airbus A220-300'][i % 6] })),
}
