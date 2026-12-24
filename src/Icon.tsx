/** Line icons on a 16 by 16 grid, drawn with one stroke width so they sit together. */
const PATHS = {
  back: 'M10 3 5 8l5 5',
  play: 'M5 3.2v9.6L12.5 8z',
  pause: 'M5.5 3.5v9M10.5 3.5v9',
  toStart: 'M4 3.5v9M12 3.5 6.5 8l5.5 4.5z',
  toEnd: 'M12 3.5v9M4 3.5 9.5 8 4 12.5z',
  undo: 'M3 6.5h6.5a3.5 3.5 0 0 1 0 7H6M3 6.5l3-3M3 6.5l3 3',
  redo: 'M13 6.5H6.5a3.5 3.5 0 0 0 0 7H10M13 6.5l-3-3M13 6.5l-3 3',
  plus: 'M8 3v10M3 8h10',
  check: 'M3 8.5l3.2 3.2L13 4.8',
  minus: 'M3 8h10',
  close: 'M4 4l8 8M12 4l-8 8',
  copy: 'M6 6h7v7H6zM10 6V3H3v7h3',
  trash: 'M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5',
  keyboard: 'M2 4.5h12v7H2zM4.5 7h.01M7 7h.01M9.5 7h.01M11.8 7h.01M5 9.3h6',
  phone: 'M4.5 2h7v12h-7zM4.5 11h7',
  link: 'M6.8 9.2a2.4 2.4 0 0 0 3.4 0l2-2a2.4 2.4 0 0 0-3.4-3.4l-.7.7M9.2 6.8a2.4 2.4 0 0 0-3.4 0l-2 2a2.4 2.4 0 0 0 3.4 3.4l.7-.7',
  dialogue: 'M2.5 3.5h11v7.5H8L5 13.5V11H2.5z',
  action: 'M9.2 3.2h.01M4 7.2l3-1.7 2.2 1.3 1 2 2.3.7M7.3 6l-.8 3.5 2 1.6.4 2.9M6.3 10.2 3.8 13',
  expression: 'M8 2.2a5.8 5.8 0 1 1 0 11.6A5.8 5.8 0 0 1 8 2.2M5.6 9.4c1.3 1.8 3.5 1.8 4.8 0M6 6.3v.4M10 6.3v.4',
  camera: 'M2 4.5h8v7H2zM10 7.3l4-2v5.4l-4-2',
  sound: 'M2.5 6.3v3.4h2.3L8 12.5v-9L4.8 6.3zM10.3 6a3 3 0 0 1 0 4M12 4.2a5.4 5.4 0 0 1 0 7.6',
  music: 'M6 12V3.5l7-1.3v8.5M6 12a1.8 1.8 0 1 1-3.6 0A1.8 1.8 0 0 1 6 12M13 10.7a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0',
  scene: 'M2.5 6h11v7.5h-11zM2.5 6l-.4-2.2 10.8-1.9.4 2M5.4 5.4 5 3.3M9 4.8l-.4-2.1',
  ai: 'M6.5 3.5 7.8 7l3.5 1.3-3.5 1.3-1.3 3.6-1.3-3.6-3.5-1.3L5.2 7zM12 2.2v3M10.5 3.7h3',
  character: 'M8 2.3a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4M3 13.7c.3-3 2.3-4.3 5-4.3s4.7 1.3 5 4.3',
  narrator: 'M8 2.2a2 2 0 0 1 2 2v3.6a2 2 0 0 1-4 0V4.2a2 2 0 0 1 2-2M3.8 7.5a4.2 4.2 0 0 0 8.4 0M8 11.7v2.1M5.8 13.8h4.4',
  thing: 'M8 2.2l5.2 2.9v5.8L8 13.8l-5.2-2.9V5.1zM2.8 5.1 8 8l5.2-2.9M8 8v5.8',
  picture: 'M2.2 3.2h11.6v9.6H2.2zM2.5 11l3.3-3.6 2.6 2.6 1.9-1.9 3.2 3.1M10.6 5.8h.01',
  text: 'M3.2 5V3.2h9.6V5M8 3.2v9.6M6.2 12.8h3.6',
  show: 'M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8M8 6.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6',
  move: 'M2 8h11M9.8 4.8 13 8l-3.2 3.2M2 5v6',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
