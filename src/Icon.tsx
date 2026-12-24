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
  more: 'M8 3.6a.4.4 0 1 1 0 .01M8 8a.4.4 0 1 1 0 .01M8 12.4a.4.4 0 1 1 0 .01',
  flip: 'M8 2.5v11M5.7 4.5v7H2zM10.3 4.5v7H14z',
  toFront: 'M6 6h7.5v7.5H6zM3.5 10h-1V2.5H10v1M8.2 9.8h3M9.7 8.3v3',
  toBack: 'M2.5 2.5H10V10H2.5zM12.5 6h1v7.5H6v-1M4.7 6.2h3.2',
  edit: 'M3 13l.7-3L10.8 3l2.2 2.2L6 12.3zM9.4 4.4l2.2 2.2',
  style: 'M2 12.5 5.2 4h.6L9 12.5M3.2 9.6h4.6M14 8.6v3.9M14 10.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  place: 'M8 2.5v11M5.5 5 8 2.5 10.5 5M5.5 11 8 13.5l2.5-2.5',
  nearer: 'M2.5 6.5V2.5h4M13.5 9.5v4h-4M2.5 2.5 6.8 6.8M13.5 13.5 9.2 9.2',
  farther: 'M6.8 2.8v4h-4M9.2 13.2v-4h4M6.8 6.8 2.5 2.5M9.2 9.2l4.3 4.3',
  next: 'M6 3l5 5-5 5',
  earlier: 'M13 8H3M6.8 4.2 3 8l3.8 3.8',
  later: 'M3 8h10M9.2 4.2 13 8l-3.8 3.8',
  hide: 'M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8M3 13 13 3',
  goTo: 'M8 14S3.5 10 3.5 6.5a4.5 4.5 0 0 1 9 0C12.5 10 8 14 8 14M8 5.2a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
