import { effectEase } from "./recipes.js";

/**
 * Animations that move a title as a whole. One function serves coming in and going out:
 * it gets how far the title has arrived, 0 (not there) to 1 (at rest), and going out runs it backward.
 */
export interface BlockState {
  /** Fractions of the canvas. */
  dx: number;
  dy: number;
  zoomX: number;
  zoomY: number;
  rotation: number;
  opacity: number;
  /** As a fraction of the font size. */
  blur: number;
  /** Part of the title uncovered, from its left edge. */
  wipe: number;
  /** How much of the highlight color covers the letters. */
  tint: number;
  /** 0: none, otherwise the strength of the color split and which slices move. */
  glitch: { amount: number; seed: number } | null;
}

interface BlockClock { seconds: number; angle: number }
type Block = (p: number, clock: BlockClock) => Partial<BlockState>;

const TAU = Math.PI * 2;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const easeIn = (p: number) => effectEase("easeIn", clamp(p));
const easeOut = (p: number) => effectEase("easeOut", clamp(p));
const even = (zoom: number) => ({ zoomX: Math.max(0, zoom), zoomY: Math.max(0, zoom) });

/** Random 0..1 that is the same for the same numbers, so preview and export agree. */
export function steady(a: number, b = 0): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}
const around = (a: number, b: number) => steady(a, b) * 2 - 1;

/** Far enough that a title is off the canvas wherever it stands. */
const OFF_SCREEN = 1.5;
const leave = (distance: number, angle: number) => ({ dx: Math.cos((angle * Math.PI) / 180) * distance, dy: Math.sin((angle * Math.PI) / 180) * distance });

const bounce: Block = (p) => {
  const s = effectEase("spring", p);
  return { ...even(0.4 + 0.6 * s), dy: (1 - s) * 0.22, opacity: clamp(p * 5) };
};

/** In and out animations by catalog id. */
export const TEXT_BLOCKS: Record<string, Block> = {
  scale_in: (p) => even(easeOut(p)),
  shrink: (p) => even(easeOut(p)),
  stamp: (p) => {
    const landed = clamp((p - 0.55) / 0.45);
    const shake = p < 0.55 ? 0 : (1 - landed) ** 2;
    return { ...even(3 - 2 * easeIn(p / 0.55)), opacity: clamp(p * 4), dx: 0.008 * shake * Math.sin(landed * 28), dy: 0.006 * shake * Math.cos(landed * 23), rotation: 1.5 * shake * Math.sin(landed * 19) };
  },
  zoom_bounce: (p) => ({ ...even(0.1 + 0.9 * effectEase("overshoot", p)), opacity: clamp(p * 4) }),
  bounce_in: bounce,
  bounce_out: bounce,
  reveal: (p) => ({ wipe: effectEase("easeInOut", p) }),
  landing: (p) => {
    if (p < 0.5) return { dy: -0.32 * (1 - easeIn(p / 0.5)), zoomX: 0.94, zoomY: 1.08, opacity: clamp(p * 5) };
    const q = (p - 0.5) / 0.5;
    const squash = (1 - q) ** 2 * Math.cos(q * Math.PI * 2.5);
    return { zoomX: 1 + 0.2 * squash, zoomY: 1 - 0.34 * squash, dy: 0.012 * squash };
  },
  snap: (p, { seconds }) => {
    // Arrives early, sits two frames too far, and is in place.
    const late = Math.min(0.5, 2 / 30 / seconds);
    const rest = 1 - late;
    if (p >= rest) return p < 1 ? { dx: 0.018, zoomX: 1.05 } : {};
    return { dx: -0.4 * (1 - easeIn(p / rest)), zoomX: 1.1, opacity: clamp(p * 5) };
  },
  flicker_out: (p) => {
    const gone = 1 - p;
    return { opacity: p <= 0 ? 0 : steady(Math.floor(gone * 14), 5) < 1.05 - gone * 0.8 ? 1 : 0.08 };
  },
  slide_out: (p, { angle }) => leave(OFF_SCREEN * easeIn(1 - p), angle),
  slide_away: (p, { angle }) => {
    // Leans back a little before it goes.
    const q = 1 - p;
    const away = q < 0.3 ? -0.03 * Math.sin((q / 0.3) * (Math.PI / 2)) : -0.03 + (OFF_SCREEN + 0.03) * easeIn((q - 0.3) / 0.7);
    return { ...leave(away, angle), rotation: 6 * easeIn(q) * (Math.cos((angle * Math.PI) / 180) < 0 ? -1 : 1) };
  },
  vanish: (p) => ({ opacity: p, blur: 0.3 * (1 - p), ...even(1 + 0.06 * (1 - p)) }),
};

/** Animations that keep going, by catalog id: `turns` counts loops since the start. */
export const TEXT_BLOCK_LOOPS: Record<string, (turns: number) => Partial<BlockState>> = {
  loud: (turns) => {
    const beat = Math.sin(Math.PI * turns) ** 2;
    return { ...even(1 + 0.22 * beat), tint: beat };
  },
  emphasize: (turns) => even(1 + 0.05 * Math.sin(Math.PI * turns) ** 2),
  twitchy: (turns) => {
    const n = Math.floor(turns * 12 + 1e-6);
    return { dx: 0.009 * around(n, 1), dy: 0.007 * around(n, 2), rotation: 3.5 * around(n, 3) };
  },
  seesaw: (turns) => {
    const s = Math.sin(TAU * turns);
    return { rotation: 8 * Math.sign(s) * Math.abs(s) ** 0.6 };
  },
  // Keeps moving closer, always a little slower: a title can stay on screen for as long as it likes.
  slow_push: (turns) => even(1 + 0.16 * (1 - Math.exp(-turns * 0.8))),
  neon_flicker: (turns) => {
    // A tube with a loose contact: lit, with a few short dips, never more than two in a row.
    const p = ((turns % 1) + 1) % 1;
    const dips: [number, number, number][] = [[0.1, 0.13, 0.25], [0.17, 0.19, 0.5], [0.63, 0.66, 0.35]];
    return { opacity: dips.find(([from, to]) => p >= from && p < to)?.[2] ?? 0.94 + 0.06 * steady(Math.floor(turns * 40 + 1e-6), 3) };
  },
  glitchy: (turns) => {
    // Short bursts between calm moments.
    const n = Math.floor(turns * 12 + 1e-6);
    const burst = n % 12 < 5 || n % 12 === 8;
    return { glitch: { amount: burst ? 1 : 0.25, seed: n }, dx: burst ? 0.006 * around(n, 4) : 0 };
  },
};
