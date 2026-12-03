import type { Crop } from "@jamcut/core";

/** Crop handles on the preview: the window itself, its edges and its corners. */
export type CropHandle = "move" | "l" | "r" | "t" | "b" | "tl" | "tr" | "bl" | "br";

/** Aspect locks offered while cropping. "original" keeps the media's own shape. */
export const CROP_ASPECTS = [
  { id: "free", label: "Free" },
  { id: "original", label: "Original" },
  { id: "1:1", label: "1:1" },
  { id: "9:16", label: "9:16" },
  { id: "16:9", label: "16:9" },
] as const;
export type CropAspect = (typeof CROP_ASPECTS)[number]["id"];

/** Smallest crop window, as a fraction of the frame. */
export const MIN_CROP = 0.05;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Insets as seen on screen. A flipped clip shows its source's left inset on the right, so the
 * handles work in screen space and convert back. The conversion is its own inverse.
 */
export function toScreenCrop(crop: Crop, flip: { horizontal: boolean; vertical: boolean }): Crop {
  return {
    left: flip.horizontal ? crop.right : crop.left,
    right: flip.horizontal ? crop.left : crop.right,
    top: flip.vertical ? crop.bottom : crop.top,
    bottom: flip.vertical ? crop.top : crop.bottom,
  };
}

/** Window width / height in pixels for an aspect lock, or null when free. `media` is the frame's width / height. */
export function lockRatio(aspect: CropAspect, media: number): number | null {
  if (aspect === "free") return null;
  if (aspect === "original") return media;
  const [w, h] = aspect.split(":").map(Number);
  return w / h;
}

/** The largest window of `ratio` centered in the frame. */
export function fitAspect(ratio: number, media: number): Crop {
  // Window fractions w, h of the frame have pixel ratio (w * media) / h.
  let w = 1;
  let h = media / ratio;
  if (h > 1) {
    h = 1;
    w = ratio / media;
  }
  return { left: (1 - w) / 2, right: (1 - w) / 2, top: (1 - h) / 2, bottom: (1 - h) / 2 };
}

/**
 * Drag a handle by (du, dv), fractions of the frame's on-screen width and height (unrotated).
 * With a ratio the window keeps its shape: corners pivot on the opposite corner, edges on the
 * opposite edge's middle. Everything stays inside the frame.
 */
export function dragCrop(start: Crop, handle: CropHandle, du: number, dv: number, ratio: number | null, media: number): Crop {
  const s = start;
  if (handle === "move") {
    const w = 1 - s.left - s.right;
    const h = 1 - s.top - s.bottom;
    const left = clamp(s.left + du, 0, 1 - w);
    const top = clamp(s.top + dv, 0, 1 - h);
    return { left, right: 1 - w - left, top, bottom: 1 - h - top };
  }
  const hasL = handle.includes("l");
  const hasR = handle.includes("r");
  const hasT = handle.includes("t");
  const hasB = handle.includes("b");
  // Free edges first.
  let left = hasL ? clamp(s.left + du, 0, 1 - s.right - MIN_CROP) : s.left;
  let right = hasR ? clamp(s.right - du, 0, 1 - s.left - MIN_CROP) : s.right;
  let top = hasT ? clamp(s.top + dv, 0, 1 - s.bottom - MIN_CROP) : s.top;
  let bottom = hasB ? clamp(s.bottom - dv, 0, 1 - s.top - MIN_CROP) : s.bottom;
  if (!ratio) return { left, right, top, bottom };

  const k = media / ratio; // h = w * k
  const horizontal = hasL || hasR;
  const vertical = hasT || hasB;
  if (horizontal && vertical) {
    // Corner: pivot on the opposite corner; the larger change wins, then fit inside the frame.
    const ax = hasL ? 1 - s.right : s.left; // anchor x
    const ay = hasT ? 1 - s.bottom : s.top;
    let w = 1 - left - right;
    let h = 1 - top - bottom;
    if (w * k < h) w = h / k;
    h = w * k;
    const maxW = hasL ? ax : 1 - ax;
    const maxH = hasT ? ay : 1 - ay;
    w = Math.max(MIN_CROP, Math.min(w, maxW, maxH / k));
    h = w * k;
    left = hasL ? ax - w : ax;
    right = 1 - left - w;
    top = hasT ? ay - h : ay;
    bottom = 1 - top - h;
    return { left, right, top, bottom };
  }
  if (horizontal) {
    // Edge: the other dimension follows, centered on the window's middle.
    const cy = (s.top + 1 - s.bottom) / 2;
    const ax = hasL ? 1 - s.right : s.left;
    let w = 1 - left - right;
    w = Math.max(MIN_CROP, Math.min(w, (2 * Math.min(cy, 1 - cy)) / k, hasL ? ax : 1 - ax));
    const h = w * k;
    left = hasL ? ax - w : ax;
    return { left, right: 1 - left - w, top: cy - h / 2, bottom: 1 - (cy + h / 2) };
  }
  const cx = (s.left + 1 - s.right) / 2;
  const ay = hasT ? 1 - s.bottom : s.top;
  let h = 1 - top - bottom;
  h = Math.max(MIN_CROP, Math.min(h, 2 * Math.min(cx, 1 - cx) * k, hasT ? ay : 1 - ay));
  const w = h / k;
  top = hasT ? ay - h : ay;
  return { left: cx - w / 2, right: 1 - (cx + w / 2), top, bottom: 1 - top - h };
}
