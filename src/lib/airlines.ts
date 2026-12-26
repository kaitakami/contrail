// iata | icao | name | sender domains. One line per airline: add yours and send a PR.
const TABLE = `
AA|AAL|American Airlines|aa.com
AC|ACA|Air Canada|aircanada.com,aircanada.ca
AD|AZU|Azul|voeazul.com.br
AF|AFR|Air France|airfrance.com,airfrance.fr
AI|AIC|Air India|airindia.com,airindia.in
AK|AXM|AirAsia|airasia.com
AM|AMX|Aeroméxico|aeromexico.com
AR|ARG|Aerolíneas Argentinas|aerolineas.com.ar
AS|ASA|Alaska Airlines|alaskaair.com
AT|RAM|Royal Air Maroc|royalairmaroc.com
AV|AVA|Avianca|avianca.com
AY|FIN|Finnair|finnair.com
AZ|ITY|ITA Airways|ita-airways.com
A3|AEE|Aegean|aegeanair.com
B6|JBU|JetBlue|jetblue.com
BA|BAW|British Airways|ba.com,britishairways.com
BR|EVA|EVA Air|evaair.com
BT|BTI|airBaltic|airbaltic.com
CA|CCA|Air China|airchina.com
CI|CAL|China Airlines|china-airlines.com
CM|CMP|Copa Airlines|copaair.com
CX|CPA|Cathay Pacific|cathaypacific.com
CZ|CSN|China Southern|csair.com
D7|XAX|AirAsia X|airasia.com
D8|IBK|Norwegian Air International|norwegian.com
DE|CFG|Condor|condor.com
DL|DAL|Delta Air Lines|delta.com
DM|DWI|Arajet|arajet.com
DY|NOZ|Norwegian|norwegian.com,norwegian.no
EI|EIN|Aer Lingus|aerlingus.com
EK|UAE|Emirates|emirates.com,emirates.email
ET|ETH|Ethiopian Airlines|ethiopianairlines.com
EW|EWG|Eurowings|eurowings.com
EY|ETD|Etihad Airways|etihad.com
F9|FFT|Frontier Airlines|flyfrontier.com
FI|ICE|Icelandair|icelandair.is,icelandair.com
FR|RYR|Ryanair|ryanair.com
FZ|FDB|flydubai|flydubai.com
G3|GLO|GOL|voegol.com.br
G4|AAY|Allegiant Air|allegiantair.com
GA|GIA|Garuda Indonesia|garuda-indonesia.com
GF|GFA|Gulf Air|gulfair.com
H2|SKU|SKY Airline|skyairline.com
HA|HAL|Hawaiian Airlines|hawaiianairlines.com
HO|DKH|Juneyao Air|juneyaoair.com
HU|CHH|Hainan Airlines|hnair.com
HV|TRA|Transavia|transavia.com
HX|CRK|Hong Kong Airlines|hongkongairlines.com
IB|IBE|Iberia|iberia.com,iberia.es
I2|IBS|Iberia Express|iberiaexpress.com
IX|AXB|Air India Express|airindiaexpress.com
JA|JAT|JetSMART|jetsmart.com
JL|JAL|Japan Airlines|jal.com,jal.co.jp
JQ|JST|Jetstar|jetstar.com
JU|ASL|Air Serbia|airserbia.com
KE|KAL|Korean Air|koreanair.com
KL|KLM|KLM|klm.com
KQ|KQA|Kenya Airways|kenya-airways.com
KU|KAC|Kuwait Airways|kuwaitairways.com
LA|LAN|LATAM|latam.com
LH|DLH|Lufthansa|lufthansa.com
LJ|JNA|Jin Air|jinair.com
LO|LOT|LOT Polish Airlines|lot.com,lot.pl
LS|EXS|Jet2|jet2.com
LX|SWR|SWISS|swiss.com
LY|ELY|El Al|elal.co.il,elal.com
ME|MEA|Middle East Airlines|mea.com.lb
MF|CXA|XiamenAir|xiamenair.com
MH|MAS|Malaysia Airlines|malaysiaairlines.com
MM|APJ|Peach|flypeach.com
MS|MSR|EgyptAir|egyptair.com
MU|CES|China Eastern|ceair.com
MX|MXY|Breeze Airways|flybreeze.com
NH|ANA|All Nippon Airways|ana.co.jp
NK|NKS|Spirit Airlines|spirit.com,spirit-airlines.com
NZ|ANZ|Air New Zealand|airnz.co.nz,airnewzealand.com
OD|MXD|Batik Air Malaysia|batikair.com
OK|CSA|Czech Airlines|csa.cz
OS|AUA|Austrian Airlines|austrian.com
OU|CTN|Croatia Airlines|croatiaairlines.hr
OZ|AAR|Asiana Airlines|flyasiana.com
P5|RPB|Wingo|wingo.com
PC|PGT|Pegasus|flypgs.com
PD|POE|Porter Airlines|flyporter.com
PG|BKP|Bangkok Airways|bangkokair.com
PR|PAL|Philippine Airlines|philippineairlines.com
QF|QFA|Qantas|qantas.com,qantas.com.au
QR|QTR|Qatar Airways|qatarairways.com,qatarairways.com.qa
QS|TVS|Smartwings|smartwings.com
RJ|RJA|Royal Jordanian|rj.com
RO|ROT|TAROM|tarom.ro
SA|SAA|South African Airways|flysaa.com
SK|SAS|SAS|flysas.com,sas.se
SL|TLM|Thai Lion Air|lionairthai.com
SN|BEL|Brussels Airlines|brusselsairlines.com
SQ|SIA|Singapore Airlines|singaporeair.com
SU|AFL|Aeroflot|aeroflot.ru
SV|SVA|Saudia|saudia.com
SY|SCX|Sun Country|suncountry.com
TG|THA|Thai Airways|thaiairways.com
TK|THY|Turkish Airlines|thy.com,turkishairlines.com
TN|THT|Air Tahiti Nui|airtahitinui.com
TO|TVF|Transavia France|transavia.com
TP|TAP|TAP Air Portugal|flytap.com,tap.pt
TR|TGW|Scoot|flyscoot.com
TS|TSC|Air Transat|airtransat.com
TW|TWB|T'way Air|twayair.com
TX|FWI|Air Caraïbes|aircaraibes.com
UA|UAL|United Airlines|united.com
UK|VTI|Vistara|airvistara.com
UL|ALK|SriLankan Airlines|srilankan.com
U2|EZY|easyJet|easyjet.com
UX|AEA|Air Europa|aireuropa.com,air-europa.com
VA|VOZ|Virgin Australia|virginaustralia.com
VB|VIV|Viva|vivaaerobus.com,viva.com
VJ|VJC|VietJet Air|vietjetair.com
VN|HVN|Vietnam Airlines|vietnamairlines.com
VS|VIR|Virgin Atlantic|virginatlantic.com,virgin-atlantic.com
VY|VLG|Vueling|vueling.com
W6|WZZ|Wizz Air|wizzair.com
WF|WIF|Widerøe|wideroe.no
WN|SWA|Southwest Airlines|southwest.com,iluv.southwest.com
WS|WJA|WestJet|westjet.com
WY|OMA|Oman Air|omanair.com
XP|CXP|Avelo Airlines|aveloair.com
XQ|SXS|SunExpress|sunexpress.com
Y4|VOI|Volaris|volaris.com,volaris.mx
ZG|TZP|ZIPAIR|zipair.net
Z0|UBT|Norse Atlantic|flynorse.com
5J|CEB|Cebu Pacific|cebupacificair.com
6E|IGO|IndiGo|goindigo.in
7C|JJA|Jeju Air|jejuair.net
`

export interface Airline { iata: string; icao: string; name: string; domains: string[] }

export const airlines: Airline[] = TABLE.trim().split('\n').map((l) => {
  const [iata, icao, name, domains] = l.split('|')
  return { iata, icao, name, domains: domains.split(',') }
})
const byIata = new Map(airlines.map((a) => [a.iata, a]))
const byIcao = new Map(airlines.map((a) => [a.icao, a]))
const byName = new Map(airlines.map((a) => [a.name.toLowerCase(), a]))

export function findAirline(q?: string | null): Airline | undefined {
  if (!q) return undefined
  const s = q.trim()
  return byIata.get(s.toUpperCase()) ?? byIcao.get(s.toUpperCase()) ?? byName.get(s.toLowerCase())
}
export const airlineName = (code?: string) => (code ? (byIata.get(code)?.name ?? code) : 'Unknown airline')
export const isAirlineCode = (code: string) => byIata.has(code)
export const airlineDomains = [...new Set(airlines.flatMap((a) => a.domains))]
