import type { CatalogItem } from "./types.js";

/** Simple original vector stickers (24x24 viewBox SVG paths). */
const STICKERS: [string, string, string, string][] = [
  ["arrow_right", "Arrow Right", "arrows", "M4 11h12.2l-4.6-4.6L13 5l7 7-7 7-1.4-1.4 4.6-4.6H4z"],
  ["arrow_down", "Arrow Down", "arrows", "M11 4v12.2l-4.6-4.6L5 13l7 7 7-7-1.4-1.4-4.6 4.6V4z"],
  ["arrow_curved", "Curved Arrow", "arrows", "M5 18c0-6 4-10 10-10h1.2l-3-3L14.6 3.6 20 9l-5.4 5.4-1.4-1.4 3-3H15c-4.9 0-8 3.1-8 8z"],
  ["circle", "Circle", "shapes", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16z"],
  ["star", "Star", "shapes", "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"],
  ["heart", "Heart", "shapes", "M12 21s-7.5-4.6-10-9.3C.3 8.3 2.4 4 6.3 4 8.6 4 10.4 5.3 12 7.2 13.6 5.3 15.4 4 17.7 4c3.9 0 6 4.3 4.3 7.7C19.5 16.4 12 21 12 21z"],
  ["sparkle", "Sparkle", "shapes", "M12 2c.6 4.8 2.2 6.4 7 7-4.8.6-6.4 2.2-7 7-.6-4.8-2.2-6.4-7-7 4.8-.6 6.4-2.2 7-7z"],
  ["check", "Check", "marks", "M9 16.2l-3.5-3.5L4 14.2l5 5 11-11-1.5-1.5z"],
  ["cross", "Cross", "marks", "M6.4 5L5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z"],
  ["exclaim", "Exclamation", "marks", "M11 3h2v12h-2zm0 15h2v3h-2z"],
  ["question", "Question", "marks", "M12 3a5 5 0 0 1 5 5c0 2.5-2 3.4-3 4.4-.6.6-1 1.1-1 2.6h-2c0-2.4.9-3.3 1.8-4.1.9-.8 2.2-1.5 2.2-2.9a3 3 0 0 0-6 0H7a5 5 0 0 1 5-5zm-1 15h2v3h-2z"],
  ["speech", "Speech Bubble", "callouts", "M4 4h16v11H9l-5 4z"],
  ["thought", "Thought Bubble", "callouts", "M12 4c4.4 0 8 2.7 8 6s-3.6 6-8 6c-.8 0-1.6-.1-2.3-.3L6 18l1-3.2C5.2 13.7 4 12 4 10c0-3.3 3.6-6 8-6z"],
  ["burst", "Burst", "callouts", "M12 1l2.2 5.3 5.6-1.6-2.4 5.3 5.1 2.9-5.6 1.8 1 5.7-5-3-3.9 4.3-1-5.7-5.8.4 3.6-4.5L1.6 8.3l5.7-.7z"],
  ["underline", "Underline Swoosh", "doodles", "M2 16c6-3 14-3 20-1l-.4 1.6C15.8 15 8.4 15 2.6 17.6z"],
  ["circle_scribble", "Scribble Circle", "doodles", "M12 4C6 4 3 7.5 3 11s3.5 8 9.5 8S21 15 21 11.5 18 4.5 12.5 4.5l-.1 1.4C17 6 19.5 8.5 19.5 11.5S16.8 17.5 12 17.5 4.5 14 4.5 11 7 5.5 12 5.5z"],
  ["play", "Play Button", "ui", "M8 5v14l11-7z"],
  ["bell", "Bell", "ui", "M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11c0-3.1-1.6-5.6-4.5-6.3V4a1.5 1.5 0 0 0-3 0v.7C7.6 5.4 6 7.9 6 11v5l-2 2v1h16v-1z"],
  ["thumb_up", "Thumbs Up", "ui", "M2 21h4V9H2zm20-11a2 2 0 0 0-2-2h-6.3l1-4.6v-.3c0-.4-.2-.8-.4-1.1L13.2 1 6.6 7.6C6.2 8 6 8.5 6 9v10a2 2 0 0 0 2 2h9c.8 0 1.5-.5 1.8-1.2l3-7.1c.1-.2.2-.5.2-.7z"],
  ["location_pin", "Location Pin", "ui", "M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"],
];

export const STICKERS_CATALOG: CatalogItem<{ svgPath: string; viewBox: string; defaultColor: string }>[] = STICKERS.map(([id, name, category, svgPath]) => ({
  id,
  name,
  category,
  data: { svgPath, viewBox: "0 0 24 24", defaultColor: "#FFFFFF" },
}));
