import { useSyncExternalStore } from "react";
import { formatTimecode, type TextStyle } from "@jamcut/core";

/** View state that only this window cares about (not shared with agents). */
export interface UiState {
  playhead: number;
  playing: boolean;
  loop: boolean;
  pxPerSecond: number;
  dockTab: "media" | "audio" | "text" | "captions" | "effects" | "transitions" | "filters" | "luts" | "stickers";
  panel: string | null;
  showGuides: boolean;
  previewQuality: "auto" | "draft" | "high";
  recorder: boolean;
  exportOpen: boolean;
  textStyleDraft: { elementIds: string[]; patch: Partial<TextStyle>; highlightColor?: string } | null;
  /** Picking a color from the preview for an effect parameter (green screen key). */
  eyedropper: { elementId: string; effectId: string; instanceId: string; param: string } | null;
  /** Element being cropped with the handles on the preview. */
  cropping: string | null;
}

let state: UiState = { playhead: 0, playing: false, loop: false, pxPerSecond: 60, dockTab: "media", panel: null, showGuides: false, previewQuality: "auto", recorder: false, exportOpen: false, textStyleDraft: null, eyedropper: null, cropping: null };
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
