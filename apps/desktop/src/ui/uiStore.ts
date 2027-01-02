import { useSyncExternalStore } from "react";
import { formatTimecode, type TextStyle } from "@jamcut/core";

export type InspectorDraft =
  | { kind: "transform"; elementId: string; patch: Partial<{ x: number; y: number; scale: number; rotationDegrees: number }> }
  | { kind: "opacity"; elementId: string; value: number }
  | { kind: "grade"; elementId: string; key: string; value: number }
  | { kind: "filter"; elementId: string; intensity: number }
  | { kind: "lut"; elementId: string; intensity: number }
  | { kind: "effect"; elementId: string; instanceId: string; param: string; value: number };

export type TimelineTool = "select" | "trim" | "blade" | "hand";

export interface ActiveJob {
  label: string;
  /** 0..1 when known, or -1 for indeterminate. */
  progress: number;
  kind: "export" | "stabilize" | "smooth" | "proxies" | "speakers" | "edit";
}

export interface SequenceCrumb {
  sequenceId: string;
  elementId: string;
  name: string;
}

/** View state that only this window cares about (not shared with agents). */
export interface UiState {
  playhead: number;
  playing: boolean;
  shuttleRate: number;
  loop: boolean;
  pxPerSecond: number;
  dockTab: "media" | "audio" | "text" | "captions" | "effects" | "transitions" | "filters" | "luts" | "stickers";
  panel: string | null;
  panelPicks: number;
  /** Touch: a tap on another clip adds it to the selection. */
  selectMore: boolean;
  /** What the pointer does on the timeline. */
  timelineTool: TimelineTool;
  /** Open part of the text settings. */
  textTab: "style" | "animation" | "effects" | "speech";
  showGuides: boolean;
  /** Outlines over the preview: what the Reels interface covers, and the 3:4 crop of a profile. */
  reelsGuide: boolean;
  profileGuide: boolean;
  /** Media just imported, while the person chooses which part of each to use. */
  trimImport: string[] | null;
  previewQuality: "auto" | "draft" | "high";
  recorder: boolean;
  exportOpen: boolean;
  textStyleDraft: { elementIds: string[]; patch: Partial<TextStyle>; highlightColor?: string } | null;
  inspectorDraft: InspectorDraft | null;
  activeJobs: Record<string, ActiveJob>;
  /** Nested compound clips currently opened in the timeline (empty = main timeline). */
  sequenceStack: SequenceCrumb[];
  /** Selected element IDs inside the active nested sequence. */
  innerSelection: string[];
  /** Picking a color from the preview for an effect parameter (green screen key). */
  eyedropper: { elementId: string; effectId: string; instanceId: string; param: string } | null;
  /** Element being cropped with the handles on the preview. */
  cropping: string | null;
}

let state: UiState = {
  playhead: 0,
  playing: false,
  shuttleRate: 1,
  loop: false,
  pxPerSecond: 60,
  dockTab: "media",
  panel: null,
  panelPicks: 0,
  textTab: "style",
  selectMore: false,
  timelineTool: "select",
  showGuides: false,
  reelsGuide: false,
  profileGuide: false,
  trimImport: null,
  previewQuality: "auto",
  recorder: false,
  exportOpen: false,
  textStyleDraft: null,
  inspectorDraft: null,
  activeJobs: {},
  sequenceStack: [],
  innerSelection: [],
  eyedropper: null,
  cropping: null,
};
const listeners = new Set<() => void>();

export const ui = {
  get: () => state,
  set(patch: Partial<UiState>) {
    state = { ...state, ...patch };
    for (const fn of listeners) fn();
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
};

export function setActiveJob(id: string, job: ActiveJob | null) {
  const next = { ...state.activeJobs };
  if (job) next[id] = job;
  else delete next[id];
  ui.set({ activeJobs: next });
}

export function openCompoundSequence(crumb: SequenceCrumb) {
  const exists = state.sequenceStack.findIndex((c) => c.sequenceId === crumb.sequenceId);
  const stack = exists >= 0 ? state.sequenceStack.slice(0, exists + 1) : [...state.sequenceStack, crumb];
  ui.set({ sequenceStack: stack, innerSelection: [], playhead: 0, cropping: null, eyedropper: null });
}

/** Return to a breadcrumb index (-1 = main timeline). */
export function popSequenceTo(index: number) {
  const stack = index < 0 ? [] : state.sequenceStack.slice(0, index + 1);
  ui.set({ sequenceStack: stack, innerSelection: [], playhead: 0, cropping: null, eyedropper: null });
}

/**
 * Move the playhead from anywhere in the UI: the viewport redraws and the engine (and agents) hear
 * about it. The editor routes this to the player.
 */
export function seek(seconds: number) {
  window.dispatchEvent(new CustomEvent("jamcut-seek", { detail: seconds }));
}

export function useUi<K extends keyof UiState>(key: K): UiState[K] {
  return useSyncExternalStore(ui.subscribe, () => ui.get()[key]);
}

/** Timecode MM:SS:FF (drop-frame MM:SS;FF at 29.97 and 59.94). */
export function formatTime(t: number, fps = 30): string {
  return formatTimecode(t, fps);
}

/** Wall-clock MM:SS, for ruler labels and durations. */
export function formatClock(t: number): string {
  const s = Math.floor(Math.max(0, t) + 1e-6);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Pointer capture for drags; tolerant of synthetic pointers (tests, accessibility tools). */
export function capturePointer(el: Element, pointerId: number) {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    /* not an active pointer */
  }
}

/** Narrow and tall enough for the phone layout: preview, timeline, then a toolbar at the bottom. */
export const PHONE_LAYOUT = "(max-width: 1000px) and (min-height: 496px)";

/** Whether a media query matches, kept up to date while the window is resized. */
export function useMedia(query: string) {
  return useSyncExternalStore((fn) => {
    const media = matchMedia(query);
    media.addEventListener("change", fn);
    return () => media.removeEventListener("change", fn);
  }, () => matchMedia(query).matches);
}

/** Show the selected clip's settings, also where they are closed by default (phones). */
export function showInspector() {
  window.dispatchEvent(new Event("jamcut-inspect"));
}
