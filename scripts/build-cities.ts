// Rebuilds src/data/cities/*.json: city names per language, from Wikidata (CC0). Only names that differ from English are kept.
import { mkdir, writeFile } from 'node:fs/promises'
import { airports, fold } from '../src/lib/airports.ts'
import { parseCsv } from '../src/lib/csv.ts'

const LANGS: Record<string, string> = { es: 'es', fr: 'fr', de: 'de', it: 'it', pt: 'pt-br,pt', ja: 'ja', ko: 'ko', zh: 'zh-hans,zh-cn,zh' }
// Wikidata says "Tokyo Metropolis" and "Beijing Municipality" where people just say the name.
const SHORT: Record<string, RegExp> = { ja: /(?<=..)(特別市|[市都])$/, ko: /(?<=..)(특별자치시|특별시|광역시|시|(?<=도쿄)도)$/, zh: /(?<=..)[市都]$/ }
const FIX: Record<string, Record<string, string>> = { pt: { 'New York': 'Nova York' }, ja: { Bali: 'バリ島' }, ko: { Bali: '발리' }, zh: { Bali: '巴厘岛' } }
const plain = (s: string) => fold(s).replace(/ city$/, '')
const ours = new Map(airports.map((a) => [a.iata, a.city]))

await mkdir(new URL('../src/data/cities/', import.meta.url), { recursive: true })
await Promise.all(Object.entries(LANGS).map(async ([lang, tags]) => {
  const query = `SELECT DISTINCT ?iata ?en ?name WHERE { ?a wdt:P238 ?iata; wdt:P931 ?c. ?c rdfs:label ?en. FILTER(LANG(?en)='en') SERVICE wikibase:label { bd:serviceParam wikibase:language '${tags}'. ?c rdfs:label ?name. } }`
  const res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { accept: 'text/csv', 'user-agent': 'contrail-build/1.0', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ query }) })
  if (!res.ok) throw new Error(`${lang}: Wikidata answered ${res.status}`)
  const names: Record<string, string> = {}
  for (const r of parseCsv(await res.text())) {
    const city = ours.get(r.iata)
    if (!city || plain(city) !== plain(r.en) || /^Q\d+$/.test(r.name)) continue
    const name = r.name.replace(/\s*[(（].*$/, '').replace(SHORT[lang] ?? /$^/, '')
    if (name !== city && name !== r.en) names[city] = name
  }
  Object.assign(names, FIX[lang])
  await writeFile(new URL(`../src/data/cities/${lang}.json`, import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(names).sort()), null, 0) + '\n')
  console.log(lang, Object.keys(names).length)
}))
