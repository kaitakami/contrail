// What the landing page shows. scripts/stills.html makes the pictures of it.
export const FLEET = [['Airbus A350-1000', 'VS'], ['Boeing 777-300ER', 'UA'], ['Airbus A330-900', 'TP'], ['Boeing 757-200', 'DL'], ['Boeing 737-800', 'AM'], ['Airbus A220-300', 'AC']] as const
export const AIRLINER = { type: 'Airbus A350-900', livery: { fin: '#10243f', accent: '#ffffff', body: '#fcfcfd', engine: '#f4f6f8', title: '#10243f' } }
export const still = (name: string) => `./stills/${name.toLowerCase().replaceAll(' ', '-')}.webp`
