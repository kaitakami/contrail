const P = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  plane: 'M12 3c.9 0 1.500 1.200 1.500 2.800V10l7 4.200v1.800l-7-2.200v4l2.200 1.700V21L12 20l-3.700 1v-1.500l2.200-1.700v-4l-7 2.200v-1.800l7-4.200V5.800C10.500 4.200 11.100 3 12 3z',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  share: 'M12 15V4M8 7.5L12 3.5l4 4M6 11.5H5v9h14v-9h-1',
  tune: 'M4 8h9M18 8h2M4 16h2M11 16h9M15.500 8m-2.500 0a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0M8.500 16m-2.500 0a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0',
  mail: 'M3.5 6.5h17v11h-17zM4 7l8 6 8-6',
  shield: 'M12 3.5l7 2.5v5.5c0 4.2-2.8 7.3-7 9-4.2-1.7-7-4.8-7-9V6z',
  server: 'M4.5 5h15v5.5h-15zM4.5 13.5h15V19h-15zM8 7.75h.01M8 16.25h.01',
  calendar: 'M4.5 6h15v13.5h-15zM4.5 10h15M8.5 3.5V7M15.5 3.5V7',
  list: 'M4.5 5h15v14h-15zM4.5 9.7h15M4.5 14.3h15M10 5v14',
  pencil: 'M5 19l1-4L16.5 4.5l3 3L9 18z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  drop: 'M12 4v11M7.5 11L12 15.5 16.5 11M5 20h14',
  globe: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16M4 12h16M12 4c-5 4.500-5 11.500 0 16c5-4.500 5-11.500 0-16',
  play: 'M8 5.500v13l10.500-6.500z',
  pause: 'M9 6v12M15 6v12',
  trash: 'M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7',
  copy: 'M9 9h10.5v10.5H9zM15 9V4.5H4.5V15H9',
}
export type IconName = keyof typeof P
export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>
)
