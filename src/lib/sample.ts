// What the landing page shows. scripts/stills.html makes the pictures of it.
export const FLEET = [['Airbus A350-1000', 'VS'], ['Boeing 777-300ER', 'UA'], ['Airbus A330-900', 'TP'], ['Boeing 757-200', 'DL'], ['Boeing 737-800', 'AM'], ['Airbus A220-300', 'AC']] as const
export const AIRLINER = { type: 'Airbus A350-900', livery: { fin: '#a9d9b3', accent: '#ffffff', body: '#fcfcfd', engine: '#eceef1', title: '#1d1d1f' } }
export const still = (name: string) => `./stills/${name.toLowerCase().replaceAll(' ', '-')}.webp`
