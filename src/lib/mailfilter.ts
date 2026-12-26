// Decides from the envelope alone whether an email could describe a flight.
// Shared by the browser (mbox, folders) and the local mailbox helper.
import { airlineDomains } from './airlines.ts'

const WORDS =
  /\b(flights?|itinerar\w*|boarding|e-?tickets?|airlines?|airways|airfare|check-?in|trip|reservation|booking|travel|vuelos?|itinerario|pase de abordar|tarjeta de embarque|boleto|billete|reservaci[oó]n|reserva|viaje|voos?|cart[aã]o de embarque|passagem|bilhete|viagem|vols?|billet|carte d.embarquement|voyage|fl[uü]ge?|bordkarte|buchung|reise\w*|volo|voli|biglietto|carta d.imbarco|viaggio|vlucht\w*|instapkaart)\b/i
const AGENTS =
  /[@.](expedia|kayak|trip|booking|despegar|decolar|kiwi|navan|tripactions|tripit|orbitz|travelocity|priceline|cheapoair|edreams|opodo|gotogate|mytrip|hopper|flighthub|skyscanner|concur|egencia|travelperk|chasetravel|amextravel|capitalone|lastminute|bravofly|agoda|ctrip|google|amadeus|sabre|checkmytrip)\./i

export function mayDescribeFlight(subject: string, from: string): boolean {
  const domain = from.toLowerCase().match(/@([\w.-]+)/)?.[1] ?? ''
  if (airlineDomains.some((d) => domain === d || domain.endsWith('.' + d))) return true
  return WORDS.test(subject) || (AGENTS.test('@' + domain + '.') && /confirm|receipt|recibo/i.test(subject))
}

/** Gmail's search box and API understand this. */
export function gmailQuery(year?: number): string {
  const range = year ? `after:${year - 1}/06/01 before:${year + 1}/01/01 ` : ''
  return `${range}{"boarding pass" "e-ticket" "eticket" "flight confirmation" "flight itinerary" "your flight" "travel itinerary" "pase de abordar" "tarjeta de embarque" "tu vuelo" "cartão de embarque" "seu voo" "carte d'embarquement" "votre vol" "flight canceled" "flight cancelled" "flight is delayed" "vuelo cancelado" "schedule change" "bordkarte" "ihr flug"}`
}
