// Rebuilds src/data/airports.json from OurAirports (public domain).
import { writeFile } from 'node:fs/promises'
import tzlookup from '@photostructure/tz-lookup'
import { parseCsv } from '../src/lib/csv.ts'

const SOURCE = 'https://davidmegginson.github.io/ourairports-data/airports.csv'
const rank: Record<string, number> = { large_airport: 0, medium_airport: 1, small_airport: 2 }

// The register lists the town a runway sits in. Travelers know the city.
const CITY: Record<string, string> = {
  PTY: 'Panama City', NRT: 'Tokyo', HND: 'Tokyo', DFW: 'Dallas', IAD: 'Washington', MXP: 'Milan', LIN: 'Milan', BGY: 'Milan', KUL: 'Kuala Lumpur',
  TPE: 'Taipei', LTN: 'London', STN: 'London', BRU: 'Brussels', CRL: 'Brussels', ATH: 'Athens', SAW: 'Istanbul', BVA: 'Paris', SJD: 'Los Cabos',
  CVG: 'Cincinnati', GIG: 'Rio de Janeiro', SDU: 'Rio de Janeiro', KOA: 'Kona', LYS: 'Lyon', MRS: 'Marseille', NCE: 'Nice', VCE: 'Venice', NAP: 'Naples',
  PMO: 'Palermo', CTA: 'Catania', OPO: 'Porto', AGP: 'Málaga', BIO: 'Bilbao', SVQ: 'Seville', DPS: 'Bali', CNF: 'Belo Horizonte', VCP: 'Campinas',
  SAL: 'San Salvador', TGU: 'Tegucigalpa', BLR: 'Bengaluru', HYD: 'Hyderabad', KEF: 'Reykjavik', GOT: 'Gothenburg', TLV: 'Tel Aviv', NGO: 'Nagoya',
}

const rows = parseCsv(await (await fetch(SOURCE)).text())
const airports = rows
  .filter((r) => /^[A-Z]{3}$/.test(r.iata_code) && r.type in rank && (r.scheduled_service === 'yes' || r.type === 'large_airport'))
  .sort((a, b) => rank[a.type] - rank[b.type] || a.iata_code.localeCompare(b.iata_code))
  .map((r) => {
    const lat = +(+r.latitude_deg).toFixed(3)
    const lon = +(+r.longitude_deg).toFixed(3)
    // Some cities are stored as "Paris (Roissy-en-France, Val-d'Oise)".
    const city = CITY[r.iata_code] ?? (r.municipality || r.name).replace(/\s*[(/,].*$/, '')
    return [r.iata_code, r.icao_code || r.ident, r.name, city, r.iso_country, lat, lon, tzlookup(lat, lon)]
  })

await writeFile(new URL('../src/data/airports.json', import.meta.url), '[\n' + airports.map((a) => JSON.stringify(a)).join(',\n') + '\n]\n')
console.log(`${airports.length} airports`)
