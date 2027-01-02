import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { produce } from "immer";
import { baselineFit, canvasPixelSize, canvasShortSide, clipBoundaries, frameDuration, compositionDuration, evaluateProperty, isLocked, mediaElementPixelRect, sequenceProject, withGroups, type Crop, type DrawLayer, type Element, type Project } from "@jamcut/core";
import { CROP_ASPECTS, dragCrop, fitAspect, lockRatio, toScreenCrop, type CropAspect, type CropHandle } from "./cropMath.js";
import { useEditingCache } from "./editingCache.js";
import { EditorIcon } from "./EditorIcon.js";
import { live, useLive, WEB } from "./live.js";
import { Player, Preview } from "./preview.js";
import { formatTime, ui, useUi, capturePointer, type UiState } from "./uiStore.js";
import { recorder } from "./recorder.js";
import { t } from "./i18n.js";

export interface ViewportApi {
  player: Player | null;
}

type Drag = { mode: "move" | "scale" | "rotate"; startX: number; startY: number; cx: number; cy: number; base: { x: number; y: number; scale: number; rotationDegrees: number }; elementId: string; /** Everything that moves, when that is more than one clip. */ ids?: string[] };
const ANDROID_PREVIEW = WEB && window.__jamcut?.android === true;

/** A box around a drawn layer, in canvas pixels. Text sizes are estimated (the compositor rasterizes them). */
function layerBox(l: DrawLayer): { cx: number; cy: number; w: number; h: number; rot: number } {
  if (l.kind === "text" || l.kind === "caption") {
    const text = l.kind === "text" ? l.text : l.words.slice(0, l.maxWords).map((w) => w.text).join(" ");
    const est = Math.min(l.maxWidthPx, text.length * l.fontPx * 0.56);
    const lines = Math.max(1, Math.ceil((text.length * l.fontPx * 0.56) / Math.max(1, l.maxWidthPx)));
    return { cx: l.cx, cy: l.cy, w: est + l.fontPx * 0.6, h: lines * l.fontPx * l.style.lineHeight + l.fontPx * 0.4, rot: l.rotationDegrees };
  }
  return { cx: l.cx, cy: l.cy, w: l.width, h: l.height, rot: l.rotationDegrees };
}

const NO_CROP: Crop = { left: 0, top: 0, right: 0, bottom: 0 };

/**
 * The whole, uncropped picture of a video or image clip, in canvas pixels: where its source frame
 * would be drawn if the crop were removed without moving what is kept. Keyframes are not applied.
 */
function cropFrame(project: Project, id: string) {
  const el = project.elements[id];
  if (!el || (el.type !== "video" && el.type !== "image")) return null;
  const media = project.media[el.mediaId];
  if (!media?.width || !media.height) return null;
  const crop = el.crop ?? NO_CROP;
  const canvas = canvasPixelSize(project.canvas);
  const r = mediaElementPixelRect(project.canvas, el.transform, { width: media.width, height: media.height }, el.crop);
  const w = r.width / Math.max(0.01, 1 - crop.left - crop.right);
  const h = r.height / Math.max(0.01, 1 - crop.top - crop.bottom);
  const sc = toScreenCrop(crop, el.flip);
  const ox = ((sc.left - sc.right) / 2) * w;
  const oy = ((sc.top - sc.bottom) / 2) * h;
  const a = (r.rotationDegrees * Math.PI) / 180;
  return {
    canvas,
    cx: r.cx - (ox * Math.cos(a) - oy * Math.sin(a)),
    cy: r.cy - (ox * Math.sin(a) + oy * Math.cos(a)),
    w,
    h,
    rot: r.rotationDegrees,
    media: media.width / media.height,
    flip: el.flip,
    screenCrop: sc,
    fullScale: w / Math.max(1, baselineFit(canvas, { width: media.width, height: media.height }, el.transform.fit).width),
  };
}

/** While cropping, draw the clip uncropped over its whole frame so the handles can show what is cut. */
function withCropFrame(project: Project, id: string | null): Project {
  const frame = id ? cropFrame(project, id) : null;
  if (!id || !frame) return project;
  return produce(project, (copy) => {
    const el = copy.elements[id];
    if (el.type !== "video" && el.type !== "image") return;
    delete el.crop;
    Object.assign(el.transform, { x: frame.cx / frame.canvas.width, y: frame.cy / frame.canvas.height, scale: frame.fullScale });
    delete el.keyframes.x;
    delete el.keyframes.y;
    delete el.keyframes.scale;
  });
}

function withInspectorDraft(project: Project, draft: UiState["inspectorDraft"]): Project {
  if (!draft) return project;
  return produce(project, (copy) => {
    const el = copy.elements[draft.elementId];
    if (!el) return;
    if (draft.kind === "transform" && "transform" in el) {
      Object.assign(el.transform, draft.patch);
      for (const k of Object.keys(draft.patch)) delete el.keyframes[k];
    } else if (draft.kind === "opacity" && "opacity" in el) {
      el.opacity = draft.value;
      delete el.keyframes.opacity;
    } else if (draft.kind === "grade" && "color" in el) {
      (el.color.grade as Record<string, number>)[draft.key] = draft.value;
      delete el.keyframes[`grade.${draft.key}`];
    } else if (draft.kind === "filter" && "color" in el && el.color.filter) {
      el.color.filter.intensity = draft.intensity;
    } else if (draft.kind === "lut" && "color" in el && el.color.lut) {
      el.color.lut.intensity = draft.intensity;
    } else if (draft.kind === "effect" && "effects" in el) {
      const fx = el.effects.find((f) => f.instanceId === draft.instanceId);
      if (fx) {
        if (draft.param === "intensity") fx.intensity = draft.value;
        else fx.params[draft.param] = draft.value;
        delete el.keyframes[`effect.${draft.instanceId}.${draft.param}`];
      }
    }
  });
}

function withTextStyleDraft(project: Project, draft: UiState["textStyleDraft"]): Project {
  if (!draft) return project;
  return produce(project, (copy) => {
    for (const id of draft.elementIds) {
      const element = copy.elements[id];
      if (element?.type === "text") Object.assign(element.style, draft.patch);
      if (element?.type === "caption") {
        Object.assign(element.styleOverrides, draft.patch);
        if (draft.highlightColor !== undefined) element.highlightColor = draft.highlightColor;
      }
    }
  });
}

/** How near the middle, in screen pixels, dragged text settles on it. */
const SNAP_PX = 8;

/** The whole picture, in the middle. x and y are how far it is moved, in screen pixels. */
const FITTED = { zoom: 1, x: 0, y: 0 };
const MAX_ZOOM = 8;

export const Viewport = forwardRef<ViewportApi, { blocked: boolean; onImportMedia: () => void; onOpenEditingCache: () => void }>(function Viewport({ blocked, onImportMedia, onOpenEditingCache }, ref) {
  const s = useLive();
  const playing = useUi("playing");
  const loop = useUi("loop");
  const showGuides = useUi("showGuides");
  const reelsGuide = useUi("reelsGuide");
  const profileGuide = useUi("profileGuide");
  const showRecorder = useUi("recorder");
  const eyedropper = useUi("eyedropper");
  const cropping = useUi("cropping");
  const [cropAspect, setCropAspect] = useState<CropAspect>("free");
  const [cropDraft, setCropDraft] = useState<Crop | null>(null);
  const quality = useUi("previewQuality");
  const sequenceStack = useUi("sequenceStack");
  const rawProject = s.project!;
  const activeCrumb = sequenceStack[sequenceStack.length - 1];
  const activeSeq = activeCrumb ? rawProject.sequences?.[activeCrumb.sequenceId] : undefined;
  const project = useMemo(() => (activeSeq ? sequenceProject(rawProject, activeSeq) : rawProject), [rawProject, activeSeq]);
  useEffect(() => {
    if (activeCrumb && !rawProject.sequences?.[activeCrumb.sequenceId]) {
      ui.set({ sequenceStack: [], innerSelection: [] });
    }
  }, [activeCrumb, rawProject.sequences]);
  const textStyleDraft = useUi("textStyleDraft");
  const inspectorDraft = useUi("inspectorDraft");
  const shuttleRate = useUi("shuttleRate");
  const previewProject = useMemo(() => withCropFrame(withInspectorDraft(withTextStyleDraft(project, textStyleDraft), inspectorDraft), cropping), [project, textStyleDraft, inspectorDraft, cropping]);
  const cache = useEditingCache();
  const proxies = cache.enabled && cache.projectId === project.id ? cache.proxies : undefined;
  const wrap = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<{ preview: Preview; player: Player } | null>(null);
  /** Size of the whole picture at 100%, when it just fits. */
  const [fit, setFit] = useState({ w: 0, h: 0 });
  const [view, setView] = useState(FITTED);
  const box = { w: fit.w * view.zoom, h: fit.h * view.zoom };
  const hand = useUi("timelineTool") === "hand" && view.zoom > 1;
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  /** Two fingers, or the hand, are moving the view. */
  const moving = useRef(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** Text being dragged is on the middle of the picture, across or down. */
  const [centred, setCentred] = useState({ x: false, y: false });
  const [drawnShortSide, setDrawnShortSide] = useState(0);
  const previousShortSide = useRef(0);
  const [androidMediaCodec, setAndroidMediaCodec] = useState(false);
  const [, force] = useState(0);
  const dragProject = useRef<Project | null>(null);

  useLayoutEffect(() => {
    const preview = new Preview(canvasRef.current!);
    const player = new Player(preview);
    preview.onDrawn = (scene) => {
      const shortSide = Math.min(scene.width, scene.height);
      if (shortSide !== previousShortSide.current) {
        previousShortSide.current = shortSide;
        setDrawnShortSide(shortSide);
      }
      if (!ui.get().playing) force((n) => n + 1);
    };
    let previous = ui.get();
    const unsubscribe = ui.subscribe(() => {
      const next = ui.get();
      if (!next.playing && (next.playhead !== previous.playhead || previous.playing)) {
        void preview.draw(next.playhead, "seek");
        player.warmPausedAudio();
      }
      previous = next;
    });
    setEngine({ preview, player });
    return () => {
      unsubscribe();
      player.dispose();
      preview.dispose();
    };
  }, []);
  useImperativeHandle(ref, () => ({ player: engine?.player ?? null }), [engine]);
  useEffect(() => {
    if (!ui.get().playing) engine?.player.warmPausedAudio();
  }, [engine, project, s.connected]);

  // Fit the canvas into the viewport, preserving the project aspect ratio.
  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => {
      const [width, height] = project.canvas.aspectRatio.split(":").map(Number);
      const aspect = width / height;
      const availW = Math.max(0, el.clientWidth - 24);
      const availH = Math.max(0, el.clientHeight - 24);
      const w = Math.min(availW, availH * aspect);
      setFit((previous) => previous.w === w && previous.h === w / aspect ? previous : { w, h: w / aspect });
    });
    ro.observe(el);
    setView(FITTED);
    return () => ro.disconnect();
  }, [project.canvas.aspectRatio]);

  /** Zoom by a factor around a point on the screen, or the middle, and move by some pixels. */
  const look = (factor: number, at?: { x: number; y: number }, by = { x: 0, y: 0 }) => {
    const r = wrap.current!.getBoundingClientRect();
    const p = at ? { x: at.x - r.left - r.width / 2, y: at.y - r.top - r.height / 2 } : { x: 0, y: 0 };
    setView((v) => {
      const zoom = Math.max(1, Math.min(MAX_ZOOM, v.zoom * factor));
      if (zoom < 1.01) return FITTED;
      // The middle of the picture can go as far as its edges reach the middle of the panel.
      const keep = (pan: number, mid: number, move: number, size: number) => Math.max(-size / 2, Math.min(size / 2, mid - (mid - pan) * (zoom / v.zoom) + move));
      return { zoom, x: keep(v.x, p.x, by.x, fit.w * zoom), y: keep(v.y, p.y, by.y, fit.h * zoom) };
    });
  };
  const lookNow = useRef(look);
  lookNow.current = look;
  useEffect(() => {
    // React listens to the wheel passively, and then the whole page would zoom too.
    const el = wrap.current!;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      lookNow.current(Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.007), { x: e.clientX, y: e.clientY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  // These see the pointer before the picture's handles do.
  const viewDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, input, select, textarea")) return;
    if (e.pointerType === "touch") fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size < 2 && !(hand && e.button === 0)) return;
    if (drag) clearDrag();
    moving.current = true;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    capturePointer(e.currentTarget as HTMLElement, e.pointerId);
    e.stopPropagation();
  };
  const viewMove = (e: React.PointerEvent) => {
    const before = fingers.current.get(e.pointerId);
    if (!before) return;
    const now = { x: e.clientX, y: e.clientY };
    fingers.current.set(e.pointerId, now);
    if (!moving.current) return;
    e.stopPropagation();
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (!other) return look(1, undefined, { x: now.x - before.x, y: now.y - before.y });
    const apart = (p: { x: number; y: number }) => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y));
    look(apart(now) / apart(before), { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }, { x: (now.x - before.x) / 2, y: (now.y - before.y) / 2 });
  };
  const viewUp = (e: React.PointerEvent) => {
    if (!fingers.current.delete(e.pointerId) || !moving.current) return;
    e.stopPropagation();
    // The mouse events that follow a press come after this.
    if (!fingers.current.size) setTimeout(() => { moving.current = false; });
  };

  const maxShortSide = quality === "draft" ? 360 : quality === "high" || !WEB ? 1080 : 720;
  const shortSide = Math.max(180, Math.min(maxShortSide, canvasShortSide(project.canvas), Math.round(Math.min(box.w, box.h) * Math.min(2, devicePixelRatio) / 90) * 90));
  useLayoutEffect(() => {
    if (!engine) return;
    engine.preview.quality.configure(shortSide, quality === "auto");
    engine.preview.androidMediaCodec = androidMediaCodec;
    engine.preview.setProject(dragProject.current ?? previewProject, proxies);
    if (!ui.get().playing) void engine.preview.draw(ui.get().playhead);
  }, [engine, previewProject, shortSide, quality, proxies, androidMediaCodec]);

  const scene = engine?.preview.scene;
  const scale = scene ? box.w / scene.width : 1;
  const selectedId = s.appState?.selection.elementIds[0];
  const layer = scene?.layers.find((l): l is DrawLayer => "elementId" in l && l.elementId === selectedId && l.kind !== "adjustment" && l.kind !== "transition") as DrawLayer | undefined;
  const el: Element | undefined = selectedId ? project.elements[selectedId] : undefined;

  /** The selected clips that a drag on the picture moves. */
  const together = activeSeq ? [] : (s.appState?.selection.elementIds ?? []).filter((id) => project.elements[id] && "transform" in project.elements[id] && !isLocked(project, project.elements[id]));
  const begin = (mode: Drag["mode"]) => (e: React.PointerEvent) => {
    if (!layer || !el || !("transform" in el) || isLocked(project, el)) return;
    e.stopPropagation();
    capturePointer(e.target as Element & HTMLElement, e.pointerId);
    const r = canvasRef.current!.getBoundingClientRect();
    const b = layerBox(layer);
    setDrag({
      mode,
      startX: e.clientX,
      startY: e.clientY,
      cx: r.left + b.cx * scale,
      cy: r.top + b.cy * scale,
      base: { x: el.transform.x, y: el.transform.y, scale: el.transform.scale, rotationDegrees: el.transform.rotationDegrees },
      elementId: el.id,
      ids: mode === "move" && together.length > 1 ? together : undefined,
    });
  };

  const nextTransform = (d: Drag, e: React.PointerEvent) => {
    if (d.mode === "move") {
      const to = { x: d.base.x + (e.clientX - d.startX) / box.w, y: d.base.y + (e.clientY - d.startY) / box.h };
      const kind = project.elements[d.elementId]?.type;
      // Text settles on the middle of the picture; Alt moves it freely.
      if ((kind === "text" || kind === "caption") && !e.altKey) {
        if (Math.abs(to.x - 0.5) * box.w < SNAP_PX) to.x = 0.5;
        if (Math.abs(to.y - 0.5) * box.h < SNAP_PX) to.y = 0.5;
      }
      return to;
    }
    if (d.mode === "scale") {
      const d0 = Math.hypot(d.startX - d.cx, d.startY - d.cy);
      const d1 = Math.hypot(e.clientX - d.cx, e.clientY - d.cy);
      return { scale: Math.max(0.02, d.base.scale * (d1 / Math.max(1, d0))) };
    }
    const a0 = Math.atan2(d.startY - d.cy, d.startX - d.cx);
    const a1 = Math.atan2(e.clientY - d.cy, e.clientX - d.cx);
    let r = d.base.rotationDegrees + ((a1 - a0) * 180) / Math.PI;
    if (e.shiftKey) r = Math.round(r / 15) * 15;
    return { rotationDegrees: Math.round(r * 10) / 10 };
  };

  const onMove = (e: React.PointerEvent) => {
    if (!drag || !engine) return;
    const patch = nextTransform(drag, e);
    const kind = project.elements[drag.elementId]?.type;
    const text = drag.mode === "move" && (kind === "text" || kind === "caption") && "x" in patch;
    setCentred({ x: text && patch.x === 0.5, y: text && patch.y === 0.5 });
    // Live preview of the drag on a local copy; the engine gets one edit on release.
    dragProject.current = produce(previewProject, (p) => {
      if (drag.ids && "x" in patch) {
        for (const id of drag.ids) {
          const member = p.elements[id];
          if (!member || !("transform" in member)) continue;
          for (const axis of ["x", "y"] as const) {
            member.transform[axis] = evaluateProperty(member, axis, ui.get().playhead) + patch[axis]! - drag.base[axis];
            delete member.keyframes[axis];
          }
        }
        return;
      }
      const target = p.elements[drag.elementId];
      if (target && "transform" in target) Object.assign(target.transform, patch);
    });
    engine.preview.setProject(dragProject.current, proxies);
    void engine.preview.draw(ui.get().playhead);
  };

  const clearDrag = () => {
    setCentred({ x: false, y: false });
    dragProject.current = null;
    setDrag(null);
    if (engine) {
      const latest = live.state.project;
      engine.preview.setProject(latest && withTextStyleDraft(latest, ui.get().textStyleDraft), proxies);
      if (!ui.get().playing) void engine.preview.draw(ui.get().playhead);
    }
  };

  const onUp = (e: React.PointerEvent) => {
    if (!drag) return;
    const patch = nextTransform(drag, e);
    const moved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 2;
    setDrag(null);
    const target = project.elements[drag.elementId];
    if (moved && drag.ids && "x" in patch) {
      void live.run("moveElements", { elementIds: drag.ids, dx: patch.x! - drag.base.x, dy: patch.y! - drag.base.y, time: ui.get().playhead }).finally(clearDrag);
    } else if (!moved && drag.mode === "move" && groupSelected(drag.elementId)) {
      // A second tap on a group takes only the one that was tapped.
      void live.run("setSelection", { elementIds: [drag.elementId] }).finally(clearDrag);
    } else if (moved && target) {
      const keyed = Object.keys(patch).some((k) => target.keyframes[k as keyof typeof target.keyframes]?.length);
      void live.run("setTransform", { elementId: drag.elementId, ...patch, ...(keyed ? { time: ui.get().playhead } : {}) }).finally(clearDrag);
    } else clearDrag();
  };

  /** The selection is this clip's group, no more and no less. */
  const groupSelected = (id: string) => {
    const ids = s.appState?.selection.elementIds ?? [];
    const all = withGroups(project, [id]);
    return all.length > 1 && all.length === ids.length && all.every((x) => ids.includes(x));
  };

  /** Click on the picture: select the top-most layer under the pointer. */
  const pick = (e: React.MouseEvent) => {
    if (!scene || moving.current || hand) return;
    const r = canvasRef.current!.getBoundingClientRect();
    const px = (e.clientX - r.left) / scale;
    const py = (e.clientY - r.top) / scale;
    const hit = [...scene.layers].reverse().find((l): l is DrawLayer => {
      if (!("cx" in l)) return false;
      const b = layerBox(l as DrawLayer);
      const a = (-b.rot * Math.PI) / 180;
      const dx = px - b.cx;
      const dy = py - b.cy;
      const lx = dx * Math.cos(a) - dy * Math.sin(a);
      const ly = dx * Math.sin(a) + dy * Math.cos(a);
      return Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2;
    });
    if (hit && ui.get().selectMore) {
      const ids = s.appState?.selection.elementIds ?? [];
      return void live.run("setSelection", { elementIds: ids.includes(hit.elementId) ? ids.filter((id) => id !== hit.elementId) : [...ids, hit.elementId] });
    }
    void live.run("setSelection", { elementIds: !hit ? [] : activeSeq ? [hit.elementId] : withGroups(project, [hit.elementId]) });
  };

  /** Eyedropper: sample the clip's own (unkeyed) pixels under the pointer and store them in the effect. */
  const sampleColor = (e: React.MouseEvent) => {
    const target = ui.get().eyedropper;
    if (!scene || !target) return;
    const r = canvasRef.current!.getBoundingClientRect();
    const px = (e.clientX - r.left) / scale;
    const py = (e.clientY - r.top) / scale;
    const l = scene.layers.find((x): x is Extract<DrawLayer, { kind: "media" }> => "kind" in x && x.kind === "media" && x.elementId === target.elementId);
    if (!l) {
      live.toast("error", "The clip is not on screen at the playhead. Move the playhead over it and try again.");
      return;
    }
    const a = (-l.rotationDegrees * Math.PI) / 180;
    const dx = px - l.cx;
    const dy = py - l.cy;
    let u = (dx * Math.cos(a) - dy * Math.sin(a)) / l.width + 0.5;
    let v = (dx * Math.sin(a) + dy * Math.cos(a)) / l.height + 0.5;
    if (u < 0 || u > 1 || v < 0 || v > 1) {
      live.toast("error", "Click inside the clip to pick its color.");
      return;
    }
    if (l.flip.horizontal) u = 1 - u;
    if (l.flip.vertical) v = 1 - v;
    u = l.crop.left + u * (1 - l.crop.left - l.crop.right);
    v = l.crop.top + v * (1 - l.crop.top - l.crop.bottom);
    ui.set({ eyedropper: null });
    void live.call<{ color: string }>("sampleSourceColor", { mediaId: l.mediaId, u, v, sourceSeconds: l.sourceSeconds })
      .then((res) => live.run("applyEffect", { elementId: target.elementId, effectId: target.effectId, instanceId: target.instanceId, params: { [target.param]: res.color } }))
      .catch((error: Error) => live.toast("error", error.message));
  };
  useEffect(() => {
    if (!eyedropper) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      ui.set({ eyedropper: null });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [eyedropper]);

  // Crop mode ends when the clip is deselected, playback starts, or on Esc / Enter.
  useEffect(() => {
    if (cropping && (selectedId !== cropping || playing || !project.elements[cropping])) ui.set({ cropping: null });
  }, [cropping, selectedId, playing, project]);
  useEffect(() => {
    if (!cropping) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Enter") return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select")) return;
      e.preventDefault();
      e.stopPropagation();
      ui.set({ cropping: null });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [cropping]);
  const frame = cropping && layer ? cropFrame(project, cropping) : null;
  const commitCrop = (screen: Crop) => {
    if (!frame || !cropping) return Promise.resolve();
    return live.run("setCrop", { elementId: cropping, ...toScreenCrop(screen, frame.flip), keepInPlace: true });
  };
  const beginCrop = (handle: CropHandle) => (e: React.PointerEvent) => {
    if (!frame || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const start = frame.screenCrop;
    const k = box.w / frame.canvas.width;
    const a = (-frame.rot * Math.PI) / 180;
    const ratio = lockRatio(cropAspect, frame.media);
    const x0 = e.clientX;
    const y0 = e.clientY;
    let next = start;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      const lx = dx * Math.cos(a) - dy * Math.sin(a);
      const ly = dx * Math.sin(a) + dy * Math.cos(a);
      next = dragCrop(start, handle, lx / (frame.w * k), ly / (frame.h * k), ratio, frame.media);
      setCropDraft(next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const changed = (Object.keys(next) as (keyof Crop)[]).some((key) => Math.abs(next[key] - start[key]) > 1e-4);
      if (changed) void commitCrop(next).finally(() => setCropDraft(null));
      else setCropDraft(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const chooseAspect = (aspect: CropAspect) => {
    setCropAspect(aspect);
    const ratio = frame && lockRatio(aspect, frame.media);
    if (ratio) void commitCrop(fitAspect(ratio, frame.media));
  };

  const duration = compositionDuration(project);
  const b = layer && !eyedropper && !cropping ? layerBox(layer) : null;
  const reducedQuality = quality === "auto" && drawnShortSide > 0 && drawnShortSide < shortSide;
  function jumpToEdit(direction: -1 | 1) {
    const time = ui.get().playhead;
    const edges = clipBoundaries(project);
    const target = direction < 0 ? edges.findLast((edge) => edge < time - 1e-3) ?? 0 : edges.find((edge) => edge > time + 1e-3) ?? duration;
    engine?.player.seek(target);
  }
  return (
    <section className="stage" aria-label={t("Preview")} inert={blocked}>
      <div className="preview-bar">
        <strong><EditorIcon name="video" size={16} />{t("Preview")}</strong>
        <div className="preview-controls">
          {ANDROID_PREVIEW && <label title={t("Experimental Android hardware preview decoding. Unsupported clips fall back to software.")}>
            <input type="checkbox" checked={androidMediaCodec} onChange={(e) => setAndroidMediaCodec(e.target.checked)} />
            <span className="muted">{t("Try MediaCodec")}</span>
          </label>}
          <label>
            <span className="muted preview-quality-label">{t("Quality")}</span>
            <select aria-label={t("Preview quality")} title={reducedQuality ? t("Auto lowered the preview resolution to keep playback smooth") : t("Affects preview playback only")} value={quality} onChange={(e) => {
              const value = e.target.value;
              if (value === "auto" || value === "draft" || value === "high") ui.set({ previewQuality: value });
            }}>
              <option value="auto">{reducedQuality ? `Auto · ${drawnShortSide}p` : "Auto"}</option>
              <option value="draft">{t("Draft")}</option>
              <option value="high">{t("High")}</option>
            </select>
          </label>
          <div className="preview-zoom" role="group" aria-label={t("Preview zoom")}>
            <button className="ghost icon" aria-label={t("Zoom out of the preview")} title={t("Zoom out of the preview")} disabled={view.zoom === 1} onClick={() => look(1 / 1.5)}><EditorIcon name="zoomOut" size={16} /></button>
            <button className="ghost preview-fit" title={t("Show the whole picture")} disabled={view.zoom === 1} onClick={() => setView(FITTED)}>{view.zoom === 1 ? t("Fit") : `${t("Fit")} · ${Math.round(view.zoom * 100)}%`}</button>
            <button className="ghost icon" aria-label={t("Zoom into the preview")} title={t("Zoom into the preview (Ctrl + wheel). Move it with the hand tool.")} disabled={view.zoom === MAX_ZOOM} onClick={() => look(1.5)}><EditorIcon name="zoomIn" size={16} /></button>
          </div>
          <button className="ghost icon preview-proxies" aria-label={t("Editing proxies")} aria-haspopup="dialog" title={t("Manage smaller video copies for smoother playback")} onClick={onOpenEditingCache}>
            <EditorIcon name="storage" />
            <span>{t("Proxies")}</span>
          </button>
        </div>
      </div>
      <div
        className={`viewport${hand ? " hand" : ""}`}
        ref={wrap}
        onPointerDownCapture={viewDown}
        onPointerMoveCapture={viewMove}
        onPointerUpCapture={viewUp}
        onPointerCancelCapture={viewUp}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={clearDrag}
      >
        <div className="picture" style={{ width: box.w, height: box.h, transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px)` }}>
        <canvas ref={canvasRef} className="preview" style={{ width: box.w, height: box.h }} onMouseDown={pick} />
        {eyedropper && (
          <div className="eyedropper-overlay" style={{ width: box.w, height: box.h }} onMouseDown={sampleColor}>
          </div>
        )}
        {showGuides && <div className="guides" style={{ width: box.w, height: box.h, backgroundSize: `${box.w / 10}px ${box.h / 10}px` }} />}
        {reelsGuide && (
          <div className="guide-clip" style={{ width: box.w, height: box.h }}>
            <div className="reels-guide"><i className="top" /><i className="side" /><i className="bottom" /><span>{t("Keep words and faces inside")}</span></div>
          </div>
        )}
        {profileGuide && <div className="guide-clip" style={{ width: box.w, height: box.h }}><div className="profile-guide" style={box.w * 4 > box.h * 3 ? { height: "100%" } : { width: "100%" }}><span>3:4</span></div></div>}
        {drag && (centred.x || centred.y) && (
          <div className="center-guides" style={{ width: box.w, height: box.h }}>
            {centred.x && <span className="v" />}
            {centred.y && <span className="h" />}
          </div>
        )}
        {b && !playing && (
          <div
            className={`gizmo${el?.locked ? " locked" : ""}`}
            style={{ width: b.w * scale, height: b.h * scale, transform: `translate(${(b.cx - b.w / 2) * scale - box.w / 2}px, ${(b.cy - b.h / 2) * scale - box.h / 2}px) rotate(${b.rot}deg)`, left: "50%", top: "50%" }}
            onPointerDown={begin("move")}
            onDoubleClick={() => {
              if ((el?.type === "video" || el?.type === "image") && !el.locked) ui.set({ cropping: el.id });
            }}
          >
            {!el?.locked && [
              [0, 0],
              [1, 0],
              [0, 1],
              [1, 1],
            ].map(([x, y]) => (
              <div key={`${x}${y}`} className="h" style={{ left: `calc(${x * 100}% - 5px)`, top: `calc(${y * 100}% - 5px)`, cursor: x === y ? "nwse-resize" : "nesw-resize" }} onPointerDown={begin("scale")} />
            ))}
            {!el?.locked && <div className="rot" onPointerDown={begin("rotate")} title="Rotate (Shift snaps to 15°)" />}
          </div>
        )}
        {frame && !playing && (() => {
          const k = box.w / frame.canvas.width;
          const c = cropDraft ?? frame.screenCrop;
          const pct = (v: number) => `${v * 100}%`;
          return (
              <div
                className="crop-frame"
                style={{ width: frame.w * k, height: frame.h * k, transform: `translate(${(frame.cx - frame.w / 2) * k - box.w / 2}px, ${(frame.cy - frame.h / 2) * k - box.h / 2}px) rotate(${frame.rot}deg)`, left: "50%", top: "50%" }}
              >
                <div className="crop-window" style={{ left: pct(c.left), top: pct(c.top), right: pct(c.right), bottom: pct(c.bottom) }} onPointerDown={beginCrop("move")}>
                  <span className="crop-third v" style={{ left: "33.333%" }} />
                  <span className="crop-third v" style={{ left: "66.667%" }} />
                  <span className="crop-third h" style={{ top: "33.333%" }} />
                  <span className="crop-third h" style={{ top: "66.667%" }} />
                  {(["tl", "t", "tr", "r", "br", "b", "bl", "l"] as const).map((h) => (
                    <span key={h} className={`crop-handle ${h}`} aria-label={`Crop ${h}`} onPointerDown={beginCrop(h)} />
                  ))}
                </div>
              </div>
          );
        })()}
        </div>
        {!duration && !showRecorder && !s.appState?.teleprompterOpen && (
          <div className="preview-empty">
            <span>{t("Your timeline is empty")}</span>
            <button className="ghost" disabled={!s.connected} onClick={onImportMedia}>{t("Import media")}</button>
          </div>
        )}
        {eyedropper && <span className="eyedropper-hint" role="status">{t("Click the background color to key it out · Esc to cancel")}</span>}
        {frame && !playing && (
              <div className="crop-bar" role="toolbar" aria-label={t("Crop")}>
                <div className="segmented" role="radiogroup" aria-label={t("Crop aspect")}>
                  {CROP_ASPECTS.map((a) => (
                    <button key={a.id} role="radio" aria-checked={cropAspect === a.id} onClick={() => chooseAspect(a.id)}>{a.label}</button>
                  ))}
                </div>
                <button className="ghost" onClick={() => void commitCrop(NO_CROP)}>{t("Reset")}</button>
                <button className="primary" onClick={() => ui.set({ cropping: null })}>{t("Done")}</button>
              </div>
        )}
        {s.appState?.teleprompterOpen && <Teleprompter />}
        {showRecorder && <RecorderPanel />}
      </div>
      <div className="transport">
        <div className="left">
          <button className={loop ? "on icon" : "icon"} aria-label={t("Loop")} aria-pressed={loop} onClick={() => ui.set({ loop: !loop })} title={t("Loop")}>
            <EditorIcon name="loop" size={16} />
          </button>
          {playing && shuttleRate !== 1 && <span className="shuttle-badge" aria-live="polite">{shuttleRate}×</span>}
        </div>
        <div className="center">
          <button className="icon ghost jump-edit" aria-label={t("Previous edit")} title={t("Previous edit")} onClick={() => jumpToEdit(-1)}>
            <EditorIcon name="prevEdit" size={16} filled />
          </button>
          <button className="icon ghost" aria-label={t("Back one frame")} title={t("Back one frame")} onClick={() => engine?.player.seek(ui.get().playhead - frameDuration(project.canvas.fps))}>
            <EditorIcon name="stepBack" size={16} filled />
          </button>
          <button className="icon play" disabled={!duration} onClick={() => engine?.player.toggle()} aria-label={playing ? t("Pause") : t("Play")} title={t("Play / pause (Space)")}>
            <EditorIcon name={playing ? "pause" : "play"} size={17} filled />
          </button>
          <button className="icon ghost" aria-label={t("Forward one frame")} title={t("Forward one frame")} onClick={() => engine?.player.seek(ui.get().playhead + frameDuration(project.canvas.fps))}>
            <EditorIcon name="stepForward" size={16} filled />
          </button>
          <button className="icon ghost jump-edit" aria-label={t("Next edit")} title={t("Next edit")} onClick={() => jumpToEdit(1)}>
            <EditorIcon name="nextEdit" size={16} filled />
          </button>
        </div>
        <div className="transport-right">
          {playing && engine && <AudioVuMeter player={engine.player} />}
          <Timecode duration={duration} fps={project.canvas.fps} />
        </div>
      </div>
    </section>
  );
});

function Timecode({ duration, fps }: { duration: number; fps: number }) {
  const playhead = useUi("playhead");
  return <span className="time" title={t("Playhead and total duration")}><strong>{formatTime(playhead, fps)}</strong><span> / {formatTime(duration, fps)}</span></span>;
}

function AudioVuMeter({ player }: { player: Player }) {
  const bar = useRef<HTMLDivElement>(null);
  const clip = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    let clipUntil = 0;
    const tick = () => {
      const { peak } = player.audioLevel();
      const dbVal = peak <= 1e-5 ? -60 : 20 * Math.log10(peak);
      const pct = Math.max(0, Math.min(100, ((dbVal + 60) / 60) * 100));
      if (bar.current) bar.current.style.width = `${pct}%`;
      if (peak >= 0.99) clipUntil = performance.now() + 900;
      if (clip.current) clip.current.classList.toggle("on", performance.now() < clipUntil);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [player]);
  return (
    <div className="vu-meter" aria-hidden="true" title={t("Live audio level")}>
      <div className="vu-track"><div className="vu-fill" ref={bar} /></div>
      <span className="vu-clip" ref={clip} />
    </div>
  );
}

function Teleprompter() {
  const s = useLive();
  const tp = s.project!.teleprompter;
  const [running, setRunning] = useState(false);
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState(!tp.text);
  const scroll = useRef<HTMLDivElement>(null);
  const rec = useSyncExternalStore(recorder.subscribe, () => recorder.state);
  const active = running || rec.phase === "recording";
  useEffect(() => {
    if (!active) return;
    let last = performance.now();
    let raf = 0;
    const words = Math.max(1, tp.text.split(/\s+/).filter(Boolean).length);
    const tick = (now: number) => {
      const height = scroll.current?.scrollHeight ?? 1000;
      // Pixels per second so the whole script takes words / (wpm / 60) seconds.
      const pxPerSec = (height * 0.5) / (words / (tp.scrollSpeed / 60));
      let reachedEnd = false;
      setOffset((o) => {
        const next = Math.min(height, o + ((now - last) / 1000) * pxPerSec);
        if (next >= height) reachedEnd = true;
        return next;
      });
      last = now;
      if (reachedEnd) {
        setRunning(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, tp.text, tp.scrollSpeed]);
  return (
    <div className="teleprompter">
      <div className="controls">
        <button className="icon" aria-label={running ? t("Pause") : t("Play")} onClick={() => setRunning(!running)}>
          <EditorIcon name={running ? "pause" : "play"} size={14} filled />
        </button>
        <button className="icon" aria-label={t("Back to the top")} onClick={() => setOffset(0)} title={t("Back to the top")}>
          <EditorIcon name="toTop" size={14} />
        </button>
        <button className="icon" onClick={() => void live.run("openTeleprompter", { fontSize: Math.max(12, tp.fontSize - 4) })}>
          A−
        </button>
        <button className="icon" onClick={() => void live.run("openTeleprompter", { fontSize: Math.min(160, tp.fontSize + 4) })}>
          A+
        </button>
        <select value={tp.scrollSpeed} onChange={(e) => void live.run("openTeleprompter", { scrollSpeed: Number(e.target.value) })} title={t("Words per minute")}>
          {[100, 120, 140, 160, 180, 200].map((v) => (
            <option key={v} value={v}>
              {v} wpm
            </option>
          ))}
        </select>
        <button className="icon" aria-label={t("Edit")} title={t("Edit")} onClick={() => setEditing(!editing)}>
          <EditorIcon name="edit" size={14} />
        </button>
        <button className="icon" aria-label={t("Close")} title={t("Close")} onClick={() => void live.run("openTeleprompter", { open: false })}>
          <EditorIcon name="close" size={14} />
        </button>
      </div>
      {editing ? (
        <textarea
          defaultValue={tp.text}
          placeholder={t("Paste your script…")}
          style={{ position: "absolute", inset: 0, height: "100%", fontSize: 16, background: "rgba(0,0,0,0.6)", border: "none", padding: 40 }}
          onBlur={(e) => {
            setEditing(false);
            if (e.target.value !== tp.text) void live.run("setTeleprompterText", { text: e.target.value });
          }}
        />
      ) : (
        <div className="scroll" ref={scroll} style={{ fontSize: tp.fontSize / 2, transform: `translateY(${-offset}px)` }}>
          {tp.text || "No script yet."}
        </div>
      )}
    </div>
  );
}

function RecorderPanel() {
  const r = useSyncExternalStore(recorder.subscribe, () => recorder.state);
  useEffect(() => {
    void recorder.ensureOpen().catch(() => {});
    return () => {
      if (recorder.state.phase === "idle") recorder.close();
    };
  }, []);
  const pct = Math.max(0, Math.min(100, ((r.levelDb + 60) / 60) * 100));
  return (
    <>
      {r.phase === "countdown" && <div className="countdown">{r.count}</div>}
      <div className="recorder">
        {r.phase === "recording" && <span className="rec-dot" />}
        <select value={r.deviceId ?? ""} onChange={(e) => void recorder.open(e.target.value)} disabled={r.phase !== "idle"} style={{ maxWidth: 160 }}>
          {r.devices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        <div className="meter" title={`${r.levelDb.toFixed(1)} dBFS`}>
          <div style={{ width: `${pct}%` }} />
        </div>
        <span className="muted small" style={{ minWidth: 60 }}>
          {r.phase === "recording" ? `${r.elapsed.toFixed(1)} s` : r.phase === "saving" ? "Saving…" : `${r.levelDb.toFixed(0)} dB`}
        </span>
        {r.phase === "recording" ? (
          <button className="primary" onClick={() => void recorder.stop().catch((e) => live.toast("error", (e as Error).message))}>
            {t("Stop")}
          </button>
        ) : (
          <button className="primary" disabled={r.phase !== "idle"} onClick={() => void recorder.start({ start: ui.get().playhead }).catch((e) => live.toast("error", (e as Error).message))}>
            {t("Record")}
          </button>
        )}
        <button className="ghost icon" aria-label={t("Close")} title={t("Close")} onClick={() => ui.set({ recorder: false })} disabled={r.phase !== "idle"}>
          <EditorIcon name="close" size={15} />
        </button>
        {r.error && <span className="small" style={{ color: "var(--accent)" }}>{r.error}</span>}
      </div>
    </>
  );
}
