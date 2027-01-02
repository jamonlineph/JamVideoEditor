const paths = {
  media: "M4 5h16v14H4z M4 16l5-5 4 4 2-2 5 5 M15 9h.01",
  audio: "M9 18V6l11-2v12 M9 17c0 2-4 3-5 1s2-4 5-3 M20 15c0 2-4 3-5 1s2-4 5-3",
  text: "M5 18l5-12 5 12 M7 14h6 M20 18v-7 M17 11h6",
  captions: "M3 6h18v12H3z M10 10H7v4h3 M17 10h-3v4h3",
  effects: "M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z",
  transitions: "M4 6l8 6-8 6z M20 6l-8 6 8 6z",
  filters: "M12 9a4.5 4.5 0 1 0 0 .01 M8.2 14.5a4.5 4.5 0 1 0 0 .01 M15.8 14.5a4.5 4.5 0 1 0 0 .01",
  luts: "M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 12l8-4.5 M12 12v9 M12 12L4 7.5",
  stickers: "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7l-7 7H6a2 2 0 0 1-2-2z M13 20v-5a2 2 0 0 1 2-2h5 M8 8h.01 M15 8h.01 M8 12c1.2 1 2.4 1.3 3 1",
  voice: "M9 6a3 3 0 1 1 6 0v5a3 3 0 1 1-6 0z M5 11a7 7 0 0 0 14 0 M12 18v3 M8 21h8",
  inspector: "M3 5h18v14H3z M14 5v14 M17 9h1 M17 12h1",
  library: "M3 5h18v14H3z M9 5v14 M6 9h.01 M6 12h.01",
  back: "M14 5l-7 7 7 7",
  home: "M3 10l9-7 9 7 M5 9v11h14V9 M9 20v-6h6v6",
  projects: "M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 11l6 3-6 3z",
  inbox: "M3 13l3-8h12l3 8v6H3z M3 13h5l2 3h4l2-3h5",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  sliders: "M4 7h16 M4 12h16 M4 17h16 M9 5v4 M15 10v4 M10 15v4",
  plug: "M8 3v5 M16 3v5 M5 8h14 M7 8v3a5 5 0 0 0 10 0V8 M12 16v5",
  import: "M12 3v12 M8 11l4 4 4-4 M4 15v5h16v-5",
  plus: "M12 5v14 M5 12h14",
  minus: "M5 12h14",
  more: "M5 12h.01 M12 12h.01 M19 12h.01",
  play: "M7 5l12 7-12 7z",
  pause: "M7 5h3.5v14H7z M13.5 5H17v14h-3.5z",
  loop: "M17 2l4 4-4 4 M3 11V9a3 3 0 0 1 3-3h15 M7 22l-4-4 4-4 M21 13v2a3 3 0 0 1-3 3H3",
  prevEdit: "M6 5v14 M18 6l-9 6 9 6z",
  nextEdit: "M18 5v14 M6 6l9 6-9 6z",
  stepBack: "M15 6l-8 6 8 6z",
  stepForward: "M9 6l8 6-8 6z",
  pin: "M15 3l6 6-3 1-4 4 1 5-2 2-4-5-5 5-1-1 5-5-5-4 2-2 5 1 4-4z",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z",
  check: "M5 12l4 4L19 6",
  copy: "M8 8h12v12H8z M16 8V4H4v12h4",
  overlay: "M4 10h10v10H4z M10 4h10v10",
  warning: "M12 4L2.5 20h19L12 4z M12 10v5 M12 17.5v.01",
  close: "M6 6l12 12 M18 6L6 18",
  edit: "M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z M13.5 6.5l4 4",
  toTop: "M5 4h14 M12 20V8 M7 13l5-5 5 5",
  search: "M15 15l5 5 M10.5 16a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11Z",
  zoomIn: "M15 15l5 5 M10.5 16a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11Z M10.5 8v5 M8 10.5h5",
  zoomOut: "M15 15l5 5 M10.5 16a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11Z M8 10.5h5",
  export: "M12 15V3 M8 7l4-4 4 4 M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7",
  timeline: "M4 5h16v14H4z M4 10h16 M8 13v3 M12 13v3 M16 13v3",
  undo: "M9 6l-4 4 4 4 M5 10h10a4 4 0 0 1 0 8",
  redo: "M15 6l4 4-4 4 M19 10H9a4 4 0 0 0 0 8",
  split: "M7.5 8.5l9 10 M16.5 5.5l-9 10 M8 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z M8 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  delete: "M5 6h14 M9 6V3h6v3 M7 6l1 14h8l1-14 M10 10v6 M14 10v6",
  lock: "M6 10h12v10H6z M9 10V7a3 3 0 1 1 6 0v3 M12 14v2",
  unlock: "M6 10h12v10H6z M9 10V7a3 3 0 0 1 5.8-1 M12 14v2",
  eye: "M3 12s3-5 9-5 9 5 9 5-3 5-9 5-9-5-9-5z M12 12h.01",
  eyeOff: "M3 12s3-5 9-5c2 0 4 .7 5.5 1.6 M21 12s-3 5-9 5c-2 0-4-.7-5.5-1.6 M4 4l16 16",
  sound: "M4 10h3l4-4v12l-4-4H4z M15 9a5 5 0 0 1 0 6 M18 6a9 9 0 0 1 0 12",
  muted: "M4 10h3l4-4v12l-4-4H4z M15 10l5 5 M20 10l-5 5",
  storage: "M5 5h14l2 9v5H3v-5z M3 14h18 M7 17h.01 M11 17h.01",
  replace: "M4 8h12 M13 5l3 3-3 3 M20 16H8 M11 13l-3 3 3 3",
  transform: "M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5 M9 9h6v6H9z",
  crop: "M6 2v14a2 2 0 0 0 2 2h14 M18 22V8a2 2 0 0 0-2-2H2",
  mask: "M4 4h16v16H4z M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  flip: "M12 3v18 M8 7l-4 5 4 5z M16 7l4 5-4 5",
  opacity: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 3v18 M12 8h8 M12 12h9 M12 16h8",
  blend: "M9.5 14.5a5 5 0 1 0 0-10 5 5 0 0 0 0 10z M14.5 19.5a5 5 0 1 0 0-10 5 5 0 0 0 0 10z",
  splitScreen: "M4 5h16v14H4z M12 5v14",
  speed: "M12 14l4-5 M4 18a8 8 0 1 1 16 0",
  color: "M12 3a9 9 0 1 0 0 18c1.2 0 1.8-1 1.3-2-.6-1.1.2-2 1.3-2H18a3 3 0 0 0 3-3c0-6-4-11-9-11Z M7.5 11h.01 M10 7.5h.01 M15 7.5h.01",
  curve: "M4 20c4-1 5-14 16-16 M4 20h16 M4 4v16",
  waveform: "M4 12v0 M8 8v8 M12 4v16 M16 9v6 M20 12v0",
  animate: "M12 4l5 8-5 8-5-8z M3 12h2 M19 12h2",
  keyframe: "M12 4l8 8-8 8-8-8z",
  keyboard: "M3 7h18v11H3z M7 11h.01 M11 11h.01 M15 11h.01 M8 15h8",
  freeze: "M12 3v18 M4.5 7.5l15 9 M19.5 7.5l-15 9",
  marker: "M6 21V4h11l-2 4 2 4H6",
  magnet: "M6 4v7a6 6 0 0 0 12 0V4 M6 8h4 M14 8h4 M6 4h4 M14 4h4",
  snap: "M12 3v18 M5 9l4 3-4 3 M19 9l-4 3 4 3",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5",
  ripple: "M4 6v12 M9 9v6 M14 12h7 M18 9l3 3-3 3",
  fit: "M3 9V5a1 1 0 0 1 1-1h4 M21 9V5a1 1 0 0 0-1-1h-4 M3 15v4a1 1 0 0 0 1 1h4 M21 15v4a1 1 0 0 1-1 1h-4",
  grid: "M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18",
  teleprompter: "M4 5h16v14H4z M7 9h10 M7 13h7 M7 16h10",
  layers: "M12 3l9 5-9 5-9-5z M3 13l9 5 9-5",
  camera: "M3 7h12v10H3z M15 11l6-3v8l-6-3",
  video: "M4 6h16v12H4z M10 9.5l5 2.5-5 2.5z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3 12h18 M12 3a14 14 0 0 1 0 18 M12 3a14 14 0 0 0 0 18",
  spark: "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M5.6 5.6l2.8 2.8 M15.6 15.6l2.8 2.8 M18.4 5.6l-2.8 2.8 M8.4 15.6l-2.8 2.8",
  eyedropper: "M14.5 4.5l5 5 M17 3l4 4-3 3-4-4z M15 8l-9 9-2 4 4-2 9-9",
  cut: "M6 6a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M6 13a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M8 10l12 8 M8 14l12-8",
  trimStart: "M5 5v14 M9 12h11 M13 8l-4 4 4 4",
  trimEnd: "M19 5v14 M4 12h11 M11 8l4 4-4 4",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l3 2",
  adjust: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 3v18",
  shapeRect: "M4 6h16v12H4z",
  shapeEllipse: "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z",
  shapeLine: "M5 19L19 5",
  shapeScrim: "M4 5h16v14H4z M4 12h16 M4 15.5h16",
  layerUp: "M12 19V5 M6 11l6-6 6 6",
  layerDown: "M12 5v14 M6 13l6 6 6-6",
  gauge: "M12 14l3.5-3.5 M5 18a8 8 0 1 1 14 0",
} satisfies Record<string, string>;

export type EditorIconName = keyof typeof paths;

export function EditorIcon({ name, filled, size }: { name: EditorIconName; filled?: boolean; size?: number }) {
  return (
    <svg
      className="editor-icon"
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled ? "1.4" : "1.8"}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={size ? { width: size, height: size } : undefined}
    >
      <path d={paths[name]} />
    </svg>
  );
}
