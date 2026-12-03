import type { Project } from "../schema.js";

export type SubtitleFormat = "srt" | "vtt";

export interface SubtitleCue {
  /** Timeline seconds. */
  start: number;
  end: number;
  /** One or two lines. */
  lines: string[];
}

/** Longest line before a cue wraps onto a second line (a common broadcast limit). */
export const SUBTITLE_LINE_CHARS = 42;

/**
 * The project's captions as subtitle cues, in timeline order. Each caption element is one cue;
 * captions on hidden tracks are left out. `from`/`to` keep only cues that overlap the range and
 * shift them so `from` is 0, matching an export of that range.
 */
export function subtitleCues(project: Project, range: { from?: number; to?: number } = {}): SubtitleCue[] {
  const from = range.from ?? 0;
  const to = range.to ?? Infinity;
  const hidden = new Set(project.tracks.filter((t) => t.hidden).map((t) => t.id));
  const cues: SubtitleCue[] = [];
  for (const el of Object.values(project.elements)) {
    if (el.type !== "caption" || hidden.has(el.trackId)) continue;
    const start = Math.max(el.start, from);
    const end = Math.min(el.start + el.duration, to);
    if (end - start < 0.001) continue;
    const text = el.words.map((w) => w.text.trim()).filter(Boolean).join(" ").replace(/\s+([,.!?;:])/g, "$1");
    if (!text) continue;
    cues.push({ start: start - from, end: end - from, lines: wrapLines(text) });
  }
  return cues.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Split into at most two balanced lines when longer than SUBTITLE_LINE_CHARS. */
export function wrapLines(text: string): string[] {
  if (text.length <= SUBTITLE_LINE_CHARS) return [text];
  const words = text.split(" ");
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
    if (diff < bestDiff) [best, bestDiff] = [i, diff];
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")].filter(Boolean);
}

function timestamp(seconds: number, sep: "," | "."): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor(ms / 60_000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}${sep}${pad(ms % 1000, 3)}`;
}

/** SubRip (.srt) or WebVTT (.vtt) text for the cues. */
export function formatSubtitles(cues: SubtitleCue[], format: SubtitleFormat): string {
  const sep = format === "srt" ? "," : ".";
  const blocks = cues.map((c, i) => {
    const time = `${timestamp(c.start, sep)} --> ${timestamp(c.end, sep)}`;
    const body = format === "vtt" ? c.lines.map((l) => l.replace(/-->/g, "→")) : c.lines;
    return (format === "srt" ? [String(i + 1), time, ...body] : [time, ...body]).join("\n");
  });
  return (format === "vtt" ? ["WEBVTT", ...blocks] : blocks).join("\n\n") + "\n";
}

/** A caption segment parsed from a subtitle file, ready for addCaptions (timeline seconds). */
export interface ParsedSubtitle {
  start: number;
  end: number;
  words: { text: string; start: number; end: number }[];
}

function parseTimestamp(t: string): number | null {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})$/.exec(t.trim());
  if (!m) return null;
  const [, h = "0", min, s, frac] = m;
  return Number(h) * 3600 + Number(min) * 60 + Number(s) + Number(frac.padEnd(3, "0")) / 1000;
}

/**
 * Read SubRip (.srt) or WebVTT (.vtt) text. Words get evenly spread times within each cue, since
 * subtitle files carry no word timing. Styling tags (<i>, <b>, {\an8}, <c.x>) are removed.
 */
export function parseSubtitles(text: string, offsetSeconds = 0): ParsedSubtitle[] {
  const out: ParsedSubtitle[] = [];
  const blocks = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    const timeIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeIdx < 0) continue;
    const [a, b] = lines[timeIdx].split("-->");
    const start = parseTimestamp(a);
    const end = parseTimestamp(b.trim().split(/\s+/)[0]);
    if (start === null || end === null || end <= start) continue;
    const body = lines
      .slice(timeIdx + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/\{\\[^}]*\}/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .trim();
    const tokens = body.split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    const s = start + offsetSeconds;
    const e = end + offsetSeconds;
    const step = (e - s) / tokens.length;
    out.push({ start: s, end: e, words: tokens.map((t, i) => ({ text: t, start: s + i * step, end: s + (i + 1) * step })) });
  }
  return out.sort((x, y) => x.start - y.start);
}
