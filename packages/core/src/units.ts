/**
 * Global unit conventions.
 *
 * - Timeline time is float64 seconds; 0 = start of composition.
 * - Source asset timestamps are always named `*SourceSeconds`.
 * - Audio volume is a linear gain fraction in [0, 10] (1 = unity / 0 dB, 10 = +20 dB).
 */

/** Tolerance used for all time comparisons (1 microsecond). */
export const EPS = 1e-6;

/** Maximum linear gain (+20 dB). */
export const MAX_GAIN = 10;

/** Minimum element duration on the timeline (seconds). */
export const MIN_DURATION = 1 / 240;

export function approxEq(a: number, b: number, eps = EPS): boolean {
  return Math.abs(a - b) <= eps;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Rounds away binary floating noise (nanosecond resolution) without changing meaningful precision. */
export function cleanTime(seconds: number): number {
  const r = Math.round(seconds * 1e9) / 1e9;
  return Object.is(r, -0) ? 0 : r;
}

/** Linear gain -> decibels. Gain 0 returns -Infinity. */
export function gainToDb(gain: number): number {
  if (gain <= 0) return Number.NEGATIVE_INFINITY;
  return 20 * Math.log10(gain);
}

/** Decibels -> linear gain, clamped to [0, MAX_GAIN]. */
export function dbToGain(db: number): number {
  if (!Number.isFinite(db)) return db < 0 ? 0 : MAX_GAIN;
  return clamp(Math.pow(10, db / 20), 0, MAX_GAIN);
}

/**
 * The exact rate behind a frame rate label: 29.97 (or 29.97003) is 30000/1001, and likewise
 * 23.976 and 59.94. Other rates are returned as they are. Idempotent.
 */
export function exactFps(fps: number): number {
  const base = ntscBase(fps);
  return base ? (base * 1000) / 1001 : fps;
}

/** The nominal rate (24, 30, 60...) when `fps` is an NTSC rate such as 29.97, else undefined. */
function ntscBase(fps: number): number | undefined {
  return [24, 30, 48, 60, 120].find((base) => Math.abs(fps - (base * 1000) / 1001) < 0.02);
}

/** Frame rate as FFmpeg expects it: "30000/1001" for NTSC rates, otherwise the number. */
export function fpsRational(fps: number): string {
  const base = ntscBase(fps);
  return base ? `${base * 1000}/1001` : String(Math.round(fps * 1000) / 1000);
}

/** Whether a rate uses drop-frame timecode (29.97 and 59.94). */
export function isDropFrame(fps: number): boolean {
  const base = ntscBase(fps);
  return base === 30 || base === 60;
}

/**
 * SMPTE-style timecode MM:SS:FF for a time (minutes are not wrapped into hours). 29.97 and 59.94
 * use drop-frame (MM:SS;FF): frame labels 0-1 (0-3 at 59.94) are skipped at each minute except
 * every tenth, so the timecode keeps up with the clock. Other rates count frames within the second.
 */
export function formatTimecode(seconds: number, fps: number): string {
  const t = Math.max(0, seconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (!isDropFrame(fps)) {
    const whole = Math.floor(t + 1e-9);
    const f = Math.min(Math.ceil(exactFps(fps)) - 1, Math.floor((t - whole) * exactFps(fps) + 1e-6));
    return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}:${pad(f)}`;
  }
  const nominal = Math.round(fps);
  const drop = nominal / 15; // 2 at 29.97, 4 at 59.94
  const per10 = nominal * 600 - drop * 9;
  const perMin = nominal * 60 - drop;
  let frame = Math.floor(t * exactFps(fps) + 1e-6);
  const tens = Math.floor(frame / per10);
  const rem = frame % per10;
  frame += drop * 9 * tens + (rem > drop ? drop * Math.floor((rem - drop) / perMin) : 0);
  const ff = frame % nominal;
  const ss = Math.floor(frame / nominal) % 60;
  const mm = Math.floor(frame / (nominal * 60));
  return `${pad(mm)}:${pad(ss)};${pad(ff)}`;
}

/** Nearest frame index for a time at a given frame rate. */
export function toFrame(seconds: number, fps: number): number {
  return Math.round(seconds * exactFps(fps) + 1e-9);
}

export function frameToSeconds(frame: number, fps: number): number {
  return cleanTime(frame / exactFps(fps));
}

/** Snap a timeline time to the nearest project frame boundary. */
export function snapProjectFrame(seconds: number, fps: number): number {
  return frameToSeconds(toFrame(seconds, fps), fps);
}

/** Round a source time up to the next source frame boundary (no-op when already on a boundary). */
export function sourceFrameCeil(sourceSeconds: number, sourceFps: number): number {
  const fps = exactFps(sourceFps);
  return cleanTime(Math.ceil(sourceSeconds * fps - 1e-6) / fps);
}

/** Duration of one frame at the given rate. */
export function frameDuration(fps: number): number {
  return 1 / exactFps(fps);
}
