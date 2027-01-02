import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { clipAfterCut, compositionDuration, dragTransitionLimit, isAudioKind, isLocked, mainTrack, MARKER_COLORS, MIN_TRANSITION_SECONDS, rollLimits, sequenceProject, type Element, type Marker, type Project, type Track, type Transition, withGroups } from "@jamcut/core";
import { additiveClick, live, useLive } from "./live.js";
import { droppedPaths } from "./Dock.js";
import { EditorIcon, type EditorIconName } from "./EditorIcon.js";
import { openPanel } from "./inspector/controls.js";
import { formatClock, formatTime, openCompoundSequence, popSequenceTo, showInspector, ui, useUi, capturePointer, seek, type TimelineTool } from "./uiStore.js";
import { EdgeFrames, TimelineFilmstrip } from "./TimelineFilmstrip.js";
import { t } from "./i18n.js";

const LANE_H: Record<string, number> = { main: 80, audio: 44, default: 38 };
const COLORS: Record<string, string> = {
  video: "var(--video)",
  image: "var(--image)",
  audio: "var(--audio)",
  text: "var(--text-el)",
  caption: "var(--caption)",
  shape: "var(--shape)",
  sticker: "var(--sticker)",
  adjustment: "var(--adjust)",
  compound: "repeating-linear-gradient(135deg, var(--compound) 0 10px, #93294d 10px 20px)",
};
const SNAP_PX = 8;
/** Holding a clip this long with a finger picks it up. A shorter touch selects, a swipe scrolls. */
const HOLD_MS = 380;
const HOLD_SLOP_PX = 9;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 800;
const OVERSCAN = 360;

/** Lanes top → bottom: overlays (top layer first), main, then audio. */
export function laneOrder(project: Project): Track[] {
  const visual = project.tracks.filter((t) => t.kind !== "main" && !isAudioKind(t.kind)).reverse();
  const audio = project.tracks.filter((t) => isAudioKind(t.kind));
  return [...visual, mainTrack(project), ...audio];
}

export function laneHeight(t: Track, phone = false) {
  // Phone rows are never lower than a fingertip.
  return t.kind === "main" ? LANE_H.main : isAudioKind(t.kind) || phone ? LANE_H.audio : LANE_H.default;
}

/** Ruler step (seconds) so labels are at least ~70 px apart. */
export function rulerStep(pxPerSecond: number) {
  for (const s of [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800]) if (s * pxPerSecond >= 70) return s;
  return 3600;
}

/** Nearest snap target within SNAP_PX, else the time unchanged. */
export function snapTime(t: number, targets: number[], pxPerSecond: number) {
  let best = t;
  let dist = SNAP_PX / pxPerSecond;
  for (const s of targets) {
    const d = Math.abs(s - t);
    if (d < dist) {
      dist = d;
      best = s;
    }
  }
  return best;
}

type Drag =
  | { kind: "move"; id: string; startX: number; startY: number; origStart: number; dx: number; laneId: string; moved: boolean; held?: boolean; /** Everything that moves with it, when that is more than this clip. */ ids?: string[]; /** It was already selected. */ again?: boolean }
  | { kind: "slip"; id: string; startX: number; dx: number }
  | { kind: "trim"; id: string; side: "l" | "r"; startX: number; dx: number }
  | { kind: "transition"; id: string; side: "l" | "r"; startX: number; dx: number }
  /** The cut between two clips; dx is where it may really go. */
  | { kind: "roll"; from: string; to: string; startX: number; dx: number }
  | { kind: "pan"; startX: number; startY: number; left: number; top: number }
  | { kind: "scrub" };

/** The names are in the shortcut list too, which has them translated. */
const TOOLS: [TimelineTool, EditorIconName, string][] = [
  ["select", "toolSelect", "Select tool"],
  ["trim", "toolTrim", "Trim tool"],
  ["blade", "toolBlade", "Blade tool"],
  ["hand", "toolHand", "Hand tool"],
];

/** How a drag changes one clip. Rolling a cut trims the clips on both sides of it. */
function clipDrag(drag: Drag | null, id: string): Drag | null {
  if (drag?.kind === "roll") return id === drag.from ? { ...drag, kind: "trim", id, side: "r" } : id === drag.to ? { ...drag, kind: "trim", id, side: "l" } : null;
  return drag && "id" in drag && (drag.id === id || (drag.kind === "move" && drag.ids?.includes(id))) ? drag : null;
}

/** Source seconds a slip of that many timeline seconds means, within the footage there is. */
function slipSeconds(project: Project, el: Element, seconds: number): number {
  if (el.type !== "video" && el.type !== "audio") return 0;
  const rate = el.sourceDurationSourceSeconds / el.duration;
  const spare = Math.max(0, (project.media[el.mediaId]?.durationSourceSeconds ?? Infinity) - el.sourceDurationSourceSeconds);
  const next = el.sourceInSourceSeconds + (el.reversed ? 1 : -1) * seconds * rate;
  return Math.max(0, Math.min(spare, next)) - el.sourceInSourceSeconds;
}

export function Timeline({ onSeek, phone = false }: { onSeek: (t: number) => void; phone?: boolean }) {
  const s = useLive();
  const sequenceStack = useUi("sequenceStack");
  const innerSelection = useUi("innerSelection");
  const rawProject = s.project!;
  const activeCrumb = sequenceStack[sequenceStack.length - 1];
  const activeSeq = activeCrumb ? rawProject.sequences?.[activeCrumb.sequenceId] : undefined;
  const inCompound = Boolean(activeCrumb && activeSeq);
  const project = useMemo(() => (activeSeq ? sequenceProject(rawProject, activeSeq) : rawProject), [rawProject, activeSeq]);
  const pps = useUi("pxPerSecond");
  const tool = useUi("timelineTool");
  const selectionIds = inCompound ? innerSelection : (s.appState?.selection.elementIds ?? []);
  const selection = new Set(selectionIds);
  const lanes = useMemo(() => laneOrder(project), [project]);
  const duration = useMemo(() => compositionDuration(project), [project]);
  const scroller = useRef<HTMLDivElement>(null);
  const trackHeads = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ left: 0, right: 800 });
  const [drag, setDragState] = useState<Drag | null>(null);
  // The transition that was tapped last: on touch screens only that one shows its ends.
  const [activeTransition, setActiveTransition] = useState<string | null>(null);
  // Pointer handlers read the ref: several events can arrive before React re-renders.
  const dragRef = useRef<Drag | null>(null);
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  const [dropX, setDropX] = useState<number | null>(null);
  const [snapX, setSnapX] = useState<number | null>(null);
  const [editingMarker, setEditingMarker] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; elementId: string } | null>(null);
  const rs = project.rippleSettings;
  const [trackMenu, setTrackMenu] = useState<{ trackId: string; top: number } | null>(null);
  /** A finger on the timeline that has not yet become a tap, a swipe or a picked-up clip. */
  const press = useRef<{ x: number; y: number; at: number; timer?: ReturnType<typeof setTimeout>; tap: () => void; hold?: () => void } | null>(null);
  const cancelPress = () => {
    clearTimeout(press.current?.timer);
    press.current = null;
  };
  useEffect(() => cancelPress, []);
  useEffect(() => {
    const onMenu = (e: Event) => setCtxMenu((e as CustomEvent<{ x: number; y: number; elementId: string }>).detail);
    window.addEventListener("jamcut-clip-menu", onMenu);
    return () => window.removeEventListener("jamcut-clip-menu", onMenu);
  }, []);

  const snapTargets = useMemo(() => {
    const t: number[] = [0];
    for (const el of Object.values(project.elements)) t.push(el.start, el.start + el.duration);
    for (const b of project.beatMarkers) t.push(b.timeSeconds);
    for (const m of project.markers) t.push(m.timeSeconds);
    return t;
  }, [project]);

  const timeAt = (clientX: number) => {
    const r = scroller.current!.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + scroller.current!.scrollLeft) / ui.get().pxPerSecond);
  };

  useLayoutEffect(() => {
    const el = scroller.current!;
    const heads = trackHeads.current!;
    const update = () => {
      heads.style.transform = `translateY(${-el.scrollTop}px)`;
      const left = Math.max(0, Math.floor(el.scrollLeft / OVERSCAN - 1) * OVERSCAN);
      const right = Math.ceil((el.scrollLeft + el.clientWidth) / OVERSCAN + 1) * OVERSCAN;
      setRange((prev) => prev.left === left && prev.right === right ? prev : { left, right });
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, []);

  function zoom(next: number, anchor?: number) {
    const el = scroller.current;
    if (!el) return;
    const before = ui.get().pxPerSecond;
    const scale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
    if (before === scale) return;
    const playhead = ui.get().playhead * before - el.scrollLeft;
    const offset = anchor ?? (playhead >= 0 && playhead < el.clientWidth ? playhead : el.clientWidth / 2);
    const time = (el.scrollLeft + offset) / before;
    ui.set({ pxPerSecond: scale });
    requestAnimationFrame(() => { el.scrollLeft = time * scale - offset; });
  }

  // Ctrl/Cmd + wheel zooms around the cursor; two-finger pinch zooms on touch screens.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom(ui.get().pxPerSecond * Math.exp(-e.deltaY * 0.01), e.clientX - el.getBoundingClientRect().left);
    };
    let pinchDist: number | null = null;
    let pinchBasePps = 60;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        cancelPress();
        setDrag(null);
        setSnapX(null);
        pinchDist = Math.hypot(e.touches[1].clientX - e.touches[0].clientX, e.touches[1].clientY - e.touches[0].clientY);
        pinchBasePps = ui.get().pxPerSecond;
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      // A picked-up clip follows the finger; the timeline must not scroll under it.
      if (dragRef.current) e.preventDefault();
      if (e.touches.length !== 2 || pinchDist === null) return;
      e.preventDefault();
      const d = Math.hypot(e.touches[1].clientX - e.touches[0].clientX, e.touches[1].clientY - e.touches[0].clientY);
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - el.getBoundingClientRect().left;
      zoom(pinchBasePps * (d / Math.max(10, pinchDist)), midX);
    };
    const onTouchEnd = () => { pinchDist = null; };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  const select = (id: string, additive: boolean) => {
    setActiveTransition(null);
    if (inCompound) {
      const next = additive ? (innerSelection.includes(id) ? innerSelection.filter((x) => x !== id) : [...innerSelection, id]) : [id];
      ui.set({ innerSelection: next });
      return;
    }
    const cur = s.appState?.selection.elementIds ?? [];
    const next = additive ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : withGroups(project, [id]);
    void live.call("setSelection", { elementIds: next }).catch(() => {});
  };
  /** A click or tap on a clip: all of its group, and on a second one only the clip itself. */
  const pick = (id: string) => {
    const all = inCompound ? [id] : withGroups(project, [id]);
    // What is selected now, which on a busy device can be newer than what is on screen.
    const now = live.state.appState?.selection.elementIds ?? [];
    if (all.length < 2 || all.length !== now.length || !all.every((x) => now.includes(x))) return select(id, false);
    setActiveTransition(null);
    void live.call("setSelection", { elementIds: [id] }).catch(() => {});
  };
  /** What a drag of this clip moves, when that is more than the clip: the selection it is in, or its group. */
  const movesWith = (id: string): string[] | undefined => {
    if (inCompound) return undefined;
    const all = (selection.has(id) ? selectionIds : withGroups(project, [id])).filter((x) => project.elements[x] && !isLocked(project, project.elements[x]));
    return all.length > 1 ? all : undefined;
  };
  const clearSelection = () => {
    setActiveTransition(null);
    if (inCompound) ui.set({ innerSelection: [] });
    else void live.call("setSelection", { elementIds: [] }).catch(() => {});
  };
  const editInner = (args: Record<string, unknown>) =>
    activeCrumb ? void live.run("editCompoundClip", { sequenceId: activeCrumb.sequenceId, ...args }) : undefined;

  const onPointerMove = (e: React.PointerEvent) => {
    const held = press.current;
    if (held) {
      // When the page is busy the hold's timer runs late, and several moves arrive as one. What counts
      // is how long the finger had waited when it set off.
      const moves = e.nativeEvent.getCoalescedEvents?.() ?? [];
      const off = (moves.length ? moves : [e.nativeEvent]).find((m) => Math.hypot(m.clientX - held.x, m.clientY - held.y) > HOLD_SLOP_PX);
      if (off) {
        cancelPress();
        if (off.timeStamp - held.at >= HOLD_MS) held.hold?.();
      }
    }
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === "scrub") return onSeek(timeAt(e.clientX));
    const dx = e.clientX - drag.startX;
    if (drag.kind === "pan") {
      scroller.current!.scrollLeft = drag.left - dx;
      scroller.current!.scrollTop = drag.top - (e.clientY - drag.startY);
      return;
    }
    if (drag.kind === "roll") {
      const [from, to] = [project.elements[drag.from], project.elements[drag.to]];
      if (!from || !to) return;
      const cut = from.start + from.duration;
      const raw = cut + dx / pps;
      const snapped = rs.snappingEnabled ? snapTime(raw, [...snapTargets.filter((x) => Math.abs(x - cut) > 1e-4), ui.get().playhead], pps) : raw;
      const { min, max } = rollLimits(project, from, to);
      const moved = Math.max(min, Math.min(max, snapped - cut));
      setSnapX(snapped !== raw && moved === snapped - cut ? snapped * pps : null);
      return setDrag({ ...drag, dx: moved * pps });
    }
    if (drag.kind === "transition") return setDrag({ ...drag, dx });
    const el = project.elements[drag.id];
    if (drag.kind === "slip") {
      setDrag({ ...drag, dx });
      setSnapX(null);
      return;
    }
    if (drag.kind === "move") {
      const lane = laneAtY(e.clientY);
      const moved = drag.moved || Math.abs(dx) > 3 || Math.abs(e.clientY - drag.startY) > 6;
      if (drag.ids) {
        // Several clips move sideways only; each stays on its track.
        setDrag({ ...drag, dx, moved });
        const to = moved ? groupStart(drag, dx) : undefined;
        setSnapX(to?.snapped ? to.start * pps : null);
        return;
      }
      setDrag({ ...drag, dx, laneId: lane?.id ?? drag.laneId, moved });
      if (moved && el && rs.snappingEnabled && lane && lane.kind !== "main") {
        const raw = Math.max(0, drag.origStart + dx / pps);
        const targets = [...snapTargets.filter((t) => t !== el.start && t !== el.start + el.duration), ui.get().playhead];
        const snapped = snapTime(raw, targets, pps);
        setSnapX(snapped !== raw ? snapped * pps : null);
      } else setSnapX(null);
    } else {
      setDrag({ ...drag, dx });
      if (el && rs.snappingEnabled) {
        const raw = drag.side === "l" ? el.start + dx / pps : el.start + el.duration + dx / pps;
        const snapped = snapTime(raw, [...snapTargets, ui.get().playhead], pps);
        setSnapX(snapped !== raw ? snapped * pps : null);
      } else setSnapX(null);
    }
  };

  /** Where the clip under the pointer goes when several move. */
  const groupStart = (d: Extract<Drag, { kind: "move" }>, dx: number): { start: number; snapped: boolean } => {
    const raw = Math.max(0, d.origStart + dx / pps);
    const onMagnet = rs.magnetEnabled && d.ids!.some((id) => mainTrack(project).elementIds.includes(id));
    if (!rs.snappingEnabled || onMagnet) return { start: raw, snapped: false };
    const still = Object.values(project.elements).filter((x) => !d.ids!.includes(x.id)).flatMap((x) => [x.start, x.start + x.duration]);
    const start = snapTime(raw, [0, ...still, ...[...project.beatMarkers, ...project.markers].map((m) => m.timeSeconds), ui.get().playhead], pps);
    return { start, snapped: start !== raw };
  };

  /** Cuts a clip where it was tapped, or at the playhead when that is a few pixels away. */
  const blade = (el: Element, clientX: number) => {
    const raw = timeAt(clientX);
    const time = rs.snappingEnabled ? snapTime(raw, [...project.beatMarkers, ...project.markers].map((m) => m.timeSeconds).concat(ui.get().playhead), pps) : raw;
    if (inCompound) editInner({ op: "split", elementId: el.id, time });
    else void live.run("splitAt", { times: [time], elementIds: [el.id] });
  };

  const laneAtY = (clientY: number): Track | undefined => {
    const inner = scroller.current?.querySelector(".lanes-inner");
    if (!inner) return undefined;
    for (const node of inner.querySelectorAll<HTMLElement>(".lane")) {
      const r = node.getBoundingClientRect();
      if (clientY >= r.top && clientY < r.bottom) return project.tracks.find((t) => t.id === node.dataset.track);
    }
    return undefined;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const touched = press.current;
    cancelPress();
    if (touched?.hold && e.timeStamp - touched.at >= HOLD_MS) touched.hold();
    else if (touched) return touched.tap();
    const d = dragRef.current;
    setDrag(null);
    setSnapX(null);
    if (!d || d.kind === "scrub" || d.kind === "pan") return;
    if (d.kind === "roll") {
      const from = project.elements[d.from];
      if (!from || Math.abs(d.dx) < 1) return;
      if (inCompound) editInner({ op: "roll", elementId: from.id, time: from.start + from.duration + d.dx / pps });
      else void live.run("rollEdit", { elementId: from.id, deltaSeconds: d.dx / pps });
      return;
    }
    if (d.kind === "transition") {
      const tr = project.transitions.find((x) => x.id === d.id);
      const seconds = tr && draggedLength(project, tr, d, pps);
      if (tr && seconds && Math.abs(d.dx) >= 2 && Math.abs(seconds - tr.durationSeconds) > 0.001) void live.run("addTransition", { fromElementId: tr.fromElementId, type: tr.type, durationSeconds: seconds });
      return;
    }
    const el = project.elements[d.id];
    if (!el) return;
    if (d.kind === "slip") {
      if (Math.abs(d.dx) < 2) return;
      const deltaSourceSeconds = slipSeconds(project, el, d.dx / pps);
      void live.run("slipClip", { elementId: el.id, deltaSourceSeconds });
      return;
    }
    if (d.kind === "trim") {
      if (Math.abs(d.dx) < 1) return;
      const raw = d.side === "l" ? el.start + d.dx / pps : el.start + el.duration + d.dx / pps;
      const time = rs.snappingEnabled ? snapTime(raw, [...snapTargets, ui.get().playhead], pps) : raw;
      if (inCompound) editInner({ op: d.side === "l" ? "trimStart" : "trimEnd", elementId: el.id, time });
      else void live.run(d.side === "l" ? "trimStart" : "trimEnd", { elementId: el.id, time });
      return;
    }
    if (!d.moved) {
      // Held and let go in place: the same menu as a right click.
      if (d.held) setCtxMenu({ x: d.startX, y: d.startY, elementId: d.id });
      else if (d.again) pick(d.id);
      return;
    }
    if (d.ids) {
      const deltaSeconds = groupStart(d, d.dx).start - d.origStart;
      if (Math.abs(deltaSeconds) > 1e-4) void live.run("moveElements", { elementIds: d.ids, deltaSeconds });
      return;
    }
    const main = mainTrack(project);
    const raw = Math.max(0, d.origStart + d.dx / pps);
    const canSitOnMain = el.type === "video" || el.type === "image" || el.type === "compound";
    if (el.trackId === main.id && d.laneId === main.id) {
      // Reorder on the magnetic main track: drop index from the clip midpoints.
      const center = raw + el.duration / 2;
      const others = main.elementIds.filter((id) => id !== el.id);
      let toIndex = others.findIndex((id) => center < project.elements[id].start + project.elements[id].duration / 2);
      if (toIndex < 0) toIndex = others.length;
      if (main.elementIds.indexOf(el.id) !== toIndex) {
        if (inCompound) editInner({ op: "reorder", elementId: el.id, toIndex });
        else void live.run("reorderClip", { elementId: el.id, toIndex });
      }
      return;
    }
    if (!inCompound && el.trackId === main.id && d.laneId !== main.id) return void live.run("convertToOverlay", { elementId: el.id, start: raw });
    if (!inCompound && el.trackId !== main.id && d.laneId === main.id && canSitOnMain) {
      const others = main.elementIds;
      let index = others.findIndex((id) => raw < project.elements[id].start + project.elements[id].duration / 2);
      if (index < 0) index = others.length;
      return void live.run("convertToMain", { elementId: el.id, index });
    }
    const targetTrackId = d.laneId === main.id && !canSitOnMain ? el.trackId : d.laneId;
    const start = rs.snappingEnabled ? snapTime(raw, [...snapTargets.filter((t) => t !== el.start && t !== el.start + el.duration), ui.get().playhead], pps) : raw;
    if (inCompound) editInner({ op: "move", elementId: el.id, start, ...(targetTrackId !== el.trackId ? { trackId: targetTrackId } : {}) });
    else void live.run("move", { elementId: el.id, start, ...(targetTrackId !== el.trackId ? { trackId: targetTrackId } : {}), snap: false });
  };

  /** Files dragged in from the desktop: import them, then place them where they were dropped. */
  const dropFiles = async (files: string[], track: Track, t: number) => {
    const r = await live.run<{ media?: { id: string }[] }>("importToMediaPanel", { paths: files });
    const ids = (r?.media ?? []).map((m) => m.id); // in the order they were dropped
    let at = t;
    for (const id of ids) {
      const media = live.state.project?.media[id];
      if (!media) continue;
      const placed = await placeMedia(id, track, at);
      const el = placed?.elementId ? live.state.project?.elements[placed.elementId] : undefined;
      if (el) at = el.start + el.duration;
    }
  };

  const placeMedia = (mediaId: string, track: Track, t: number) => {
    const p = live.state.project!;
    const media = p.media[mediaId];
    if (track.kind === "main" && media?.kind !== "audio") {
      const ids = mainTrack(p).elementIds;
      let index = ids.findIndex((id) => t < p.elements[id].start + p.elements[id].duration / 2);
      if (index < 0) index = ids.length;
      return live.run<{ elementId?: string }>("addMedia", { mediaId, index });
    }
    if (media?.kind === "audio") return live.run<{ elementId?: string }>("addMedia", { mediaId, start: t, role: track.kind === "sfx" || track.kind === "voiceover" ? track.kind : "music" });
    return live.run<{ elementId?: string }>("addMedia", { mediaId, start: t, asOverlay: true });
  };

  const onDrop = (e: React.DragEvent, track: Track) => {
    const mediaId = e.dataTransfer.getData("application/x-jamcut-media");
    setDropX(null);
    if (!mediaId) {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      const at = timeAt(e.clientX);
      void droppedPaths(e).then((files) => void (files.length && dropFiles(files, track, at)));
      return;
    }
    e.preventDefault();
    const t = timeAt(e.clientX);
    const target = (e.target as HTMLElement).closest<HTMLElement>(".clip")?.dataset.id;
    if (target && e.altKey) return void live.run("replaceElementMedia", { elementId: target, mediaId });
    const media = project.media[mediaId];
    if (track.kind === "main" && media?.kind !== "audio") {
      const ids = track.elementIds;
      let index = ids.findIndex((id) => t < project.elements[id].start + project.elements[id].duration / 2);
      if (index < 0) index = ids.length;
      return void live.run("addMedia", { mediaId, index });
    }
    if (media?.kind === "audio") return void live.run("addMedia", { mediaId, start: t, role: track.kind === "sfx" || track.kind === "voiceover" ? track.kind : "music" });
    void live.run("addMedia", { mediaId, start: t, asOverlay: true });
  };

  /** The frames that show what a roll or slip is doing. */
  const edgeFrames = () => {
    if (!drag || (drag.kind !== "roll" && drag.kind !== "slip")) return null;
    const r = scroller.current!.getBoundingClientRect();
    const at = (time: number) => r.left + time * pps - scroller.current!.scrollLeft;
    const signed = (seconds: number) => `${seconds < 0 ? "−" : "+"}${Math.abs(seconds).toFixed(2)}s`;
    const frame = 1 / project.canvas.fps;
    if (drag.kind === "roll") {
      const [from, to] = [project.elements[drag.from], project.elements[drag.to]];
      if (!from || !to) return null;
      const cut = from.start + from.duration + drag.dx / pps;
      return <EdgeFrames project={project} x={at(cut)} y={r.top} note={signed(drag.dx / pps)} frames={[{ el: from, time: cut - frame, label: t("Before the cut") }, { el: to, time: cut, label: t("After the cut") }]} />;
    }
    const el = project.elements[drag.id];
    if (!el || (el.type !== "video" && el.type !== "audio")) return null;
    const by = slipSeconds(project, el, drag.dx / pps);
    const slipped = { ...el, sourceInSourceSeconds: el.sourceInSourceSeconds + by };
    return <EdgeFrames project={project} x={at(el.start + el.duration / 2)} y={r.top} note={signed(by)} frames={el.type === "audio" ? [] : [{ el: slipped, time: el.start, label: t("First frame") }, { el: slipped, time: el.start + el.duration - frame, label: t("Last frame") }]} />;
  };

  const menuTrack = trackMenu && project.tracks.find((t) => t.id === trackMenu.trackId);
  const trackName = (lane: Track) => lane.kind === "main" ? t("Main") : lane.name;
  const trackButton = (lane: Track, icon: EditorIconName) => (
    <button
      className={`track-button${lane.locked || lane.muted || lane.hidden ? " flagged" : ""}`}
      aria-label={trackName(lane)}
      aria-haspopup="menu"
      onClick={(e) => setTrackMenu({ trackId: lane.id, top: e.currentTarget.getBoundingClientRect().top })}
    >
      <EditorIcon name={lane.hidden ? "eyeOff" : lane.muted ? "muted" : lane.locked ? "lock" : icon} size={18} />
    </button>
  );

  const step = rulerStep(pps);
  const width = Math.max(duration, 10) * pps + 100;
  const inRange = (start: number, end = start) => end * pps >= range.left && start * pps <= range.right;
  const ticks: number[] = [];
  const right = Math.min(Math.max(width, range.right - OVERSCAN), range.right);
  for (let n = Math.ceil(range.left / (pps * step)); n <= right / (pps * step); n++) ticks.push(n * step);

  return (
    <section className="timeline" aria-label={t("Timeline")}>
      {inCompound && activeSeq && (
        <nav className="sequence-breadcrumbs" aria-label={t("Compound clip navigation")}>
          <button type="button" className="ghost icon-btn" onClick={() => popSequenceTo(sequenceStack.length - 2)}>
            <EditorIcon name="back" size={14} /><span>{t("Back")}</span>
          </button>
          <span className="sep" aria-hidden="true" />
          <button type="button" className="ghost crumb" onClick={() => popSequenceTo(-1)}>{t("Main timeline")}</button>
          {sequenceStack.map((crumb, idx) => (
            <span key={crumb.sequenceId} className="crumb-wrap">
              <span className="crumb-sep" aria-hidden="true">›</span>
              {idx === sequenceStack.length - 1 ? (
                <strong className="crumb current"><EditorIcon name="layers" size={13} />{rawProject.sequences?.[crumb.sequenceId]?.name ?? crumb.name}</strong>
              ) : (
                <button type="button" className="ghost crumb" onClick={() => popSequenceTo(idx)}>
                  <EditorIcon name="layers" size={13} />{rawProject.sequences?.[crumb.sequenceId]?.name ?? crumb.name}
                </button>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="bar">
        <div className="timeline-edit">
          <strong><EditorIcon name={inCompound ? "layers" : "timeline"} />{inCompound && activeSeq ? activeSeq.name : t("Timeline")}</strong>
          <button className="icon ghost" title={t("Split at playhead")} aria-label={t("Split at playhead")} disabled={!duration} onClick={() => {
            const ph = ui.get().playhead;
            if (inCompound) {
              const target = selectionIds.find((id) => { const e = project.elements[id]; return e && ph > e.start && ph < e.start + e.duration; })
                ?? mainTrack(project).elementIds.find((id) => { const e = project.elements[id]; return e && ph > e.start && ph < e.start + e.duration; });
              if (target) editInner({ op: "split", elementId: target, time: ph });
            } else {
              void live.run("splitAt", { times: [ph], elementIds: selection.size ? [...selection] : mainTrack(project).elementIds });
            }
          }}>
            <EditorIcon name="split" />
          </button>
          <button className="icon ghost" title={t("Delete selection")} aria-label={t("Delete selection")} disabled={!selection.size} onClick={() => {
            if (inCompound) {
              editInner({ op: "delete", elementIds: selectionIds });
              ui.set({ innerSelection: [] });
            } else {
              void live.run("delete", { elementIds: [...selection] });
            }
          }}>
            <EditorIcon name="delete" />
          </button>
          <button className="icon ghost" aria-label={t("Undo")} title={s.history.undoLabel ? `${t("Undo")}: ${s.history.undoLabel}` : t("Undo")} disabled={!s.history.canUndo} onClick={() => void live.run("undo")}><EditorIcon name="undo" /></button>
          <button className="icon ghost" aria-label={t("Redo")} title={s.history.redoLabel ? `${t("Redo")}: ${s.history.redoLabel}` : t("Redo")} disabled={!s.history.canRedo} onClick={() => void live.run("redo")}><EditorIcon name="redo" /></button>
          <button className="icon ghost" aria-label={t("Add marker")} title={t("Add marker at playhead (M). Double-click a flag to rename it or make it a chapter.")} onClick={() => void live.run("addMarker", { timeSeconds: ui.get().playhead })}><EditorIcon name="marker" /></button>
          <span className="sep" />
          <div className="timeline-tools" role="radiogroup" aria-label={t("Timeline tools")}>
            {TOOLS.map(([id, icon, label]) => (
              <button key={id} className={`icon ghost${tool === id ? " on" : ""}`} role="radio" aria-checked={tool === id} aria-label={t(label)} title={t(label)} onClick={() => ui.set({ timelineTool: id })}><EditorIcon name={icon} /></button>
            ))}
          </div>
          <span className="sep" />
          <button className={`icon-btn short${rs.magnetEnabled ? " on" : ""}`} aria-label={t("Magnet")} aria-pressed={rs.magnetEnabled} title={t("Magnetic main track (no gaps)")} onClick={() => void live.run("setRippleTiers", { magnetEnabled: !rs.magnetEnabled })}>
            <EditorIcon name="magnet" size={14} /><span>{t("Magnet")}</span>
          </button>
          <button className={`icon-btn short${rs.snappingEnabled ? " on" : ""}`} aria-label={t("Snap")} aria-pressed={rs.snappingEnabled} title={t("Snap to edges, playhead and beats")} onClick={() => void live.run("setRippleTiers", { snappingEnabled: !rs.snappingEnabled })}>
            <EditorIcon name="snap" size={14} /><span>{t("Snap")}</span>
          </button>
          <button className={`icon-btn ripple${rs.tier1RippleEnabled ? " on" : ""}`} aria-pressed={rs.tier1RippleEnabled} title={t("Link visual clips and SFX: they follow the main clip they start on")} onClick={() => void live.run("setRippleTiers", { tier1RippleEnabled: !rs.tier1RippleEnabled })}>
            <EditorIcon name="link" size={14} /><span>{t("Link clips")}</span>
          </button>
          <button className={`icon-btn ripple${rs.linkAudioEnabled ? " on" : ""}`} aria-pressed={rs.linkAudioEnabled} title={t("Link audio clips: music and voice follow the main clip they start on")} onClick={() => void live.run("setRippleTiers", { linkAudioEnabled: !rs.linkAudioEnabled })}>
            <EditorIcon name="audio" size={14} /><span>{t("Link audio")}</span>
          </button>
          <button className={`icon-btn ripple${rs.tier2RippleEnabled ? " on" : ""}`} aria-pressed={rs.tier2RippleEnabled} title={t("Everything after an edit shifts with it")} onClick={() => void live.run("setRippleTiers", { tier2RippleEnabled: !rs.tier2RippleEnabled })}>
            <EditorIcon name="ripple" size={14} /><span>{t("Ripple all")}</span>
          </button>
        </div>
        <div className="timeline-zoom">
          <button className="icon ghost" aria-label={t("Zoom out")} title={t("Zoom out")} onClick={() => zoom(pps / 1.5)}>
            <EditorIcon name="zoomOut" size={16} />
          </button>
          <input type="range" aria-label={t("Timeline zoom")} min={Math.log(MIN_ZOOM)} max={Math.log(MAX_ZOOM)} step={0.01} value={Math.log(pps)} onChange={(e) => zoom(Math.exp(Number(e.target.value)))} />
          <button className="icon ghost" aria-label={t("Zoom in")} title={t("Zoom in")} onClick={() => zoom(pps * 1.5)}>
            <EditorIcon name="zoomIn" size={16} />
          </button>
          <button
            className="ghost icon-btn"
            title={t("Fit the whole timeline")}
            onClick={() => {
              const w = scroller.current?.clientWidth ?? 800;
              ui.set({ pxPerSecond: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (w - 32) / Math.max(1, duration))) });
              if (scroller.current) scroller.current.scrollLeft = 0;
            }}
          >
            <EditorIcon name="fit" size={14} /><span>{t("Fit")}</span>
          </button>
        </div>
      </div>
      <div className="body">
        <div className="track-heads">
          <div className="track-head-caption">{t("Tracks")}</div>
          <div className="track-head-scroll">
            <div ref={trackHeads}>
              {lanes.map((lane) => {
                const trackIcon: EditorIconName = lane.kind === "main" ? "video" : isAudioKind(lane.kind) ? "audio" : lane.kind === "text" ? "text" : lane.kind === "caption" ? "captions" : "layers";
                return (
                <div key={lane.id} className="track-head" style={{ height: laneHeight(lane, phone) }}>
                  {phone ? trackButton(lane, trackIcon) : <>
                  <EditorIcon name={trackIcon} size={13} />
                  <span className="grow" title={lane.name}>
                    {lane.kind === "main" ? t("Main") : lane.name}
                  </span>
                  <button className={lane.locked ? "flag-on lock" : ""} title={lane.locked ? t("Unlock") : t("Lock")} aria-label={lane.locked ? t("Unlock") : t("Lock")} aria-pressed={lane.locked} onClick={() => inCompound ? editInner({ op: "setTrackFlags", trackId: lane.id, locked: !lane.locked }) : void live.run("setTrackFlags", { trackId: lane.id, locked: !lane.locked })}>
                    <EditorIcon name={lane.locked ? "lock" : "unlock"} size={14} />
                  </button>
                  {isAudioKind(lane.kind) || lane.kind === "main" ? (
                    <button className={lane.muted ? "flag-on mute" : ""} title={lane.muted ? t("Unmute") : t("Mute")} aria-label={lane.muted ? t("Unmute") : t("Mute")} aria-pressed={lane.muted} onClick={() => inCompound ? editInner({ op: "setTrackFlags", trackId: lane.id, muted: !lane.muted }) : void live.run("setTrackFlags", { trackId: lane.id, muted: !lane.muted })}>
                      <EditorIcon name={lane.muted ? "muted" : "sound"} size={14} />
                    </button>
                  ) : null}
                  {!isAudioKind(lane.kind) && (
                    <button className={lane.hidden ? "flag-on hidden" : ""} title={lane.hidden ? t("Show") : t("Hide")} aria-label={lane.hidden ? t("Show") : t("Hide")} aria-pressed={lane.hidden} onClick={() => inCompound ? editInner({ op: "setTrackFlags", trackId: lane.id, hidden: !lane.hidden }) : void live.run("setTrackFlags", { trackId: lane.id, hidden: !lane.hidden })}>
                      <EditorIcon name={lane.hidden ? "eyeOff" : "eye"} size={14} />
                    </button>
                  )}
                  </>}
                </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className={`lanes tool-${tool}`} ref={scroller} onPointerDownCapture={(e) => {
          if (tool !== "hand" || e.button !== 0 || dragRef.current || (e.target as HTMLElement).closest(".ruler")) return;
          // The hand only scrolls, whatever is under it.
          e.stopPropagation();
          if (e.pointerType === "touch" && !e.isPrimary) return;
          const el = scroller.current!;
          capturePointer(el, e.pointerId);
          setDrag({ kind: "pan", startX: e.clientX, startY: e.clientY, left: el.scrollLeft, top: el.scrollTop });
        }} onClickCapture={(e) => {
          if (tool === "hand" && !(e.target as HTMLElement).closest(".ruler")) e.stopPropagation();
        }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => { cancelPress(); setDrag(null); setSnapX(null); }}>
          <div className="lanes-inner" style={{ width }}>
            <div
              className="ruler"
              style={{ backgroundSize: `${(step * pps) / 5}px 8px` }}
              onPointerDown={(e) => {
                if (e.button !== 0 || dragRef.current) return;
                capturePointer(scroller.current!, e.pointerId);
                setDrag({ kind: "scrub" });
                onSeek(timeAt(e.clientX));
              }}
            >
              {ticks.map((t) => (
                <div key={t} className="tick" style={{ left: t * pps }}>
                  {Math.abs(t - Math.round(t)) < 1e-6 ? formatClock(t) : formatTime(t, project.canvas.fps)}
                </div>
              ))}
              {project.markers.filter((m) => inRange(m.timeSeconds)).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`marker-flag${m.kind === "chapter" ? " chapter" : ""}`}
                  style={{ left: m.timeSeconds * pps, ...(m.color ? { "--marker": m.color } : {}) } as CSSProperties}
                  title={`${m.kind === "chapter" ? "Chapter" : "Marker"}: ${m.name} (${formatTime(m.timeSeconds, project.canvas.fps)}). Double-click to edit.`}
                  aria-label={`${m.kind === "chapter" ? "Chapter" : "Marker"} ${m.name}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onSeek(m.timeSeconds)}
                  onDoubleClick={() => setEditingMarker(m.id)}
                >
                  <span>{m.name}</span>
                </button>
              ))}
              {editingMarker && project.markers.some((m) => m.id === editingMarker) && (
                <MarkerEditor marker={project.markers.find((m) => m.id === editingMarker)!} left={project.markers.find((m) => m.id === editingMarker)!.timeSeconds * pps} onClose={() => setEditingMarker(null)} />
              )}
              {project.beatMarkers.filter((b) => inRange(b.timeSeconds)).map((b) => (
                <div key={b.id} className="beat" style={{ left: b.timeSeconds * pps, opacity: 0.4 + 0.6 * (b.strength ?? 1) }} title={`Beat ${b.timeSeconds.toFixed(2)}s`} />
              ))}
            </div>
            {lanes.map((t) => (
              <div
                key={t.id}
                data-track={t.id}
                className={`lane${t.kind === "main" ? " main" : ""}${drag?.kind === "move" && drag.moved && drag.laneId === t.id ? " target" : ""}`}
                style={{ height: laneHeight(t, phone), opacity: t.hidden ? 0.45 : 1 }}
                onPointerDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const pick = () => {
                    clearSelection();
                    onSeek(timeAt(e.clientX));
                  };
                  // A finger may be starting a swipe, so wait for it to lift.
                  if (e.pointerType !== "touch") pick();
                  else if (e.isPrimary) press.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, tap: pick };
                }}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes("application/x-jamcut-media") && !e.dataTransfer.types.includes("Files")) return;
                  e.preventDefault();
                  setDropX(timeAt(e.clientX) * pps);
                }}
                onDragLeave={() => setDropX(null)}
                onDrop={(e) => onDrop(e, t)}
              >
                {t.elementIds.map((id) => {
                  const el = project.elements[id];
                  if (!el || (!clipDrag(drag, id) && !inRange(el.start, el.start + el.duration))) return null;
                  return <Clip key={id} el={el} project={project} pps={pps} selected={selection.has(id)} locked={!!el.locked} resizingTransition={project.transitions.some((x) => x.id === activeTransition && x.fromElementId === id)} drag={clipDrag(drag, id)} onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    // Android also sends this while a finger is held; letting go opens the menu then.
                    if (press.current || dragRef.current) return;
                    if (!selection.has(id)) select(id, false);
                    setCtxMenu({ x: e.clientX, y: e.clientY, elementId: id });
                  }} onPointerDown={(e, kind) => {
                    e.stopPropagation();
                    if (e.button !== 0 || dragRef.current) return;
                    if (tool === "blade") {
                      const cut = () => blade(el, e.clientX);
                      if (e.pointerType !== "touch") cut();
                      else if (e.isPrimary) press.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, tap: cut };
                      return;
                    }
                    const locked = t.locked || !!el.locked;
                    const additive = additiveClick(e) || ui.get().selectMore;
                    const slips = tool === "trim" && !inCompound && (el.type === "video" || el.type === "audio");
                    if (e.pointerType === "touch" && kind === "body") {
                      if (!e.isPrimary) return;
                      cancelPress();
                      const { clientX, clientY, pointerId } = e;
                      const hold = locked || (tool === "trim" && !slips) ? undefined : () => {
                        press.current = null;
                        if (!selection.has(id)) select(id, false);
                        navigator.vibrate?.(15);
                        capturePointer(scroller.current!, pointerId);
                        if (slips) return setDrag({ kind: "slip", id, startX: clientX, dx: 0 });
                        setDrag({ kind: "move", id, startX: clientX, startY: clientY, origStart: el.start, dx: 0, laneId: t.id, moved: false, held: true, ids: movesWith(id) });
                      };
                      press.current = { x: clientX, y: clientY, at: e.timeStamp, tap: () => (additive ? select(id, true) : pick(id)), hold, timer: hold && setTimeout(hold, HOLD_MS) };
                      return;
                    }
                    if (additive) return select(id, true);
                    if (locked) return pick(id);
                    const again = inCompound ? selection.has(id) : !!live.state.appState?.selection.elementIds.includes(id);
                    if (!again) select(id, false);
                    if (tool === "trim") {
                      if (kind === "body" && !slips) return again ? pick(id) : undefined;
                      const [from, to] = kind === "r" ? [el, clipAfterCut(project, el)] : kind === "l" ? [t.elementIds.map((x) => project.elements[x]).find((x) => x && x.id !== id && clipAfterCut(project, x)?.id === id), el] : [];
                      capturePointer(scroller.current!, e.pointerId);
                      if (from && to) return setDrag({ kind: "roll", from: from.id, to: to.id, startX: e.clientX, dx: 0 });
                      if (kind === "body") return setDrag({ kind: "slip", id, startX: e.clientX, dx: 0 });
                    }
                    capturePointer(scroller.current!, e.pointerId);
                    if (kind === "body" && e.altKey && !inCompound && (el.type === "video" || el.type === "audio")) {
                      setDrag({ kind: "slip", id, startX: e.clientX, dx: 0 });
                    } else if (kind === "body") setDrag({ kind: "move", id, startX: e.clientX, startY: e.clientY, origStart: el.start, dx: 0, laneId: t.id, moved: false, ids: movesWith(id), again });
                    else setDrag({ kind: "trim", id, side: kind, startX: e.clientX, dx: 0 });
                  }} />;
                })}
                {t.kind === "main" &&
                  project.transitions.map((tr) => {
                    const from = project.elements[tr.fromElementId];
                    if (!from) return null;
                    const cut = from.start + from.duration;
                    const resizing = drag?.kind === "transition" && drag.id === tr.id ? drag : null;
                    const seconds = resizing ? draggedLength(project, tr, resizing, pps) : tr.durationSeconds;
                    if (!resizing && !inRange(cut - seconds / 2, cut + seconds / 2)) return null;
                    const width = Math.max(12, seconds * pps);
                    const grab = (side: "l" | "r") => (
                      <TransitionEnd side={side} active={(activeTransition === tr.id && selection.has(tr.fromElementId)) || !!resizing} x={cut * pps + (side === "l" ? -width / 2 : width / 2)} onGrab={(e) => {
                        capturePointer(scroller.current!, e.pointerId);
                        setDrag({ kind: "transition", id: tr.id, side, startX: e.clientX, dx: 0 });
                      }} />
                    );
                    return (
                      <Fragment key={tr.id}>
                      <button
                        type="button"
                        className="tr"
                        aria-label={`${tr.type} transition`}
                        title={`${tr.type} ${seconds.toFixed(2)}s`}
                        style={{ position: "absolute", top: 3, bottom: 3, left: cut * pps - width / 2, width }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          // The transition lies over the cut, so the Trim tool takes the cut through it.
                          if (tool !== "trim" || t.locked || e.button !== 0 || !e.isPrimary || dragRef.current) return;
                          capturePointer(scroller.current!, e.pointerId);
                          setDrag({ kind: "roll", from: tr.fromElementId, to: tr.toElementId, startX: e.clientX, dx: 0 });
                        }}
                        onClick={() => {
                          if (tool === "trim") return;
                          setActiveTransition(tr.id);
                          void live.call("setSelection", { elementIds: [from.id] }).catch(() => {});
                          openPanel(from.type, "transitions");
                          showInspector();
                        }}
                      >
                        {resizing && <span className="tr-length">{seconds.toFixed(2)}s</span>}
                      </button>
                      {!t.locked && !inCompound && grab("l")}
                      {!t.locked && !inCompound && grab("r")}
                      </Fragment>
                    );
                  })}
              </div>
            ))}
            {dropX !== null && <div className="drop-line" style={{ left: dropX }} />}
            {snapX !== null && <div className="snap-line" style={{ left: snapX }} />}
            <TimelinePlayhead scroller={scroller} pps={pps} fps={project.canvas.fps} />
          </div>
        </div>
      </div>
      {edgeFrames()}
      {phone && menuTrack && (
        <TrackMenu track={menuTrack} top={trackMenu!.top} onClose={() => setTrackMenu(null)} onFlags={(flags) => {
          if (inCompound) editInner({ op: "setTrackFlags", trackId: menuTrack.id, ...flags });
          else void live.run("setTrackFlags", { trackId: menuTrack.id, ...flags });
        }} />
      )}
      {ctxMenu && project.elements[ctxMenu.elementId] && (
        <ClipContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          el={project.elements[ctxMenu.elementId]}
          project={project}
          sequenceId={activeCrumb?.sequenceId}
          selectionIds={selection.has(ctxMenu.elementId) ? [...selection] : [ctxMenu.elementId]}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </section>
  );
}

/** One end of a transition, to drag it longer or shorter. */
function TransitionEnd({ side, active, x, onGrab }: { side: "l" | "r"; active: boolean; x: number; onGrab: (e: React.PointerEvent) => void }) {
  return (
    <div
      className={`tr-end ${side}${active ? " on" : ""}`}
      title={t("Drag to change the length")}
      style={{ left: x }}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button === 0) onGrab(e);
      }}
    />
  );
}

/** How long a transition is while one of its ends is dragged. It stays centred on the cut, so both ends move. */
function draggedLength(project: Project, tr: Transition, drag: { side: "l" | "r"; dx: number }, pps: number): number {
  const [from, to] = [project.elements[tr.fromElementId], project.elements[tr.toElementId]];
  if (!from || !to) return tr.durationSeconds;
  const wanted = tr.durationSeconds + ((drag.side === "r" ? 2 : -2) * drag.dx) / pps;
  return Math.max(MIN_TRANSITION_SECONDS, Math.min(dragTransitionLimit(project, from, to, tr.durationSeconds), wanted));
}

function TimelinePlayhead({ scroller, pps, fps }: { scroller: RefObject<HTMLDivElement | null>; pps: number; fps: number }) {
  const marker = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    let previous = ui.get().playhead;
    const update = () => {
      const { playhead, playing } = ui.get();
      const x = playhead * pps;
      marker.current!.style.transform = `translateX(${x}px)`;
      // Updated in place: the playhead moves every frame and must not re-render the timeline.
      label.current!.textContent = formatTime(playhead, fps);
      // Keep the label inside the timeline near 0.
      label.current!.style.transform = x < 32 ? `translateX(${-Math.min(x, 32)}px)` : "translateX(-50%)";
      const el = scroller.current;
      if (el && playing && previous !== playhead && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 24)) {
        el.scrollLeft = Math.max(0, x - Math.min(80, el.clientWidth / 3));
      }
      previous = playhead;
    };
    update();
    return ui.subscribe(update);
  }, [pps, fps, scroller]);
  return <div className="playhead" ref={marker}><span className="playhead-time" ref={label} /></div>;
}

function Clip({ el, project, pps, selected, locked, resizingTransition, drag, onPointerDown, onContextMenu }: { el: Element; project: Project; pps: number; selected: boolean; locked: boolean; resizingTransition: boolean; drag: Drag | null; onPointerDown: (e: React.PointerEvent, kind: "body" | "l" | "r") => void; onContextMenu: (e: React.MouseEvent) => void }) {
  let left = el.start * pps;
  let width = el.duration * pps;
  if (drag?.kind === "move" && drag.moved) left += drag.dx;
  if (drag?.kind === "trim") {
    if (drag.side === "l") {
      left += drag.dx;
      width -= drag.dx;
    } else width += drag.dx;
  }
  const label = el.name ?? (el.type === "text" ? el.text : el.type === "caption" ? el.words.map((w) => w.text).join(" ") : "mediaId" in el ? project.media[el.mediaId]?.name : el.type);
  const kfOffsets = [...new Set(Object.values(el.keyframes ?? {}).flatMap((k) => (k ?? []).map((x) => x.offsetSeconds)))];
  const speed = (el.type === "video" || el.type === "audio") && (el.speed.mode === "curve" || el.speed.rate !== 1) ? (el.speed.mode === "curve" ? " · ramp" : ` · ${el.speed.rate}×`) : "";
  const hasWaveform = (el.type === "video" || el.type === "audio") && project.media[el.mediaId]?.hasAudio && (el.type === "audio" || !el.audioDetached);
  const isMuted = (el.type === "video" || el.type === "audio") && el.muted;
  const hasEffects = "effects" in el && el.effects.length > 0;
  const isMulticam = el.type === "video" && !!el.multicam;
  // Finger-sized trim handles reach past the clip's ends, so a short clip still has a middle to hold.
  const inner = Math.min(18, width / 3);
  // One set of handles at a time: a tapped transition shows its own instead.
  const trimmable = selected && !resizingTransition && !locked;
  return (
    <>
    <div
      className={`clip clip-${el.type}${selected ? " selected" : ""}${drag?.kind === "move" && drag.held ? " held" : ""}${hasWaveform ? " has-waveform" : ""}${locked ? " locked" : ""}`}
      data-id={el.id}
      style={{ left, width: Math.max(2, width), background: COLORS[el.type], opacity: drag?.kind === "move" && (drag.moved || drag.held) ? 0.8 : 1 }}
      onPointerDown={(e) => onPointerDown(e, "body")}
      onContextMenu={onContextMenu}
      onDoubleClick={() => {
        if (el.type === "compound") {
          openCompoundSequence({ sequenceId: el.sequenceId, elementId: el.id, name: el.name ?? project.sequences?.[el.sequenceId]?.name ?? "Compound clip" });
          return;
        }
        seek(el.start);
        if (el.type === "text") openPanel(el.type, "textEdit");
        if (el.type === "caption") openPanel(el.type, "captionsTranscript");
        if (el.type === "text" || el.type === "caption") showInspector();
      }}
    >
      {(el.type === "video" || el.type === "image") && <TimelineFilmstrip el={el} project={project} pps={pps} />}
      {hasWaveform && (el.type === "video" || el.type === "audio") && <Waveform el={el} project={project} pps={pps} />}
      <div className="name">
        {locked && <EditorIcon name="lock" size={12} />}
        {el.groupId && <EditorIcon name="group" size={12} />}
        {el.type === "compound" && <EditorIcon name="layers" size={12} />}
        {isMulticam && <EditorIcon name="camera" size={12} />}
        {hasEffects && <EditorIcon name="effects" size={12} />}
        {isMuted && <EditorIcon name="muted" size={12} />}
        {el.type === "video" && width >= 92 && <span className="clip-duration">{formatClock(el.duration)}</span>}
        <span className="clip-label-text">{label}{speed}</span>
      </div>
      {kfOffsets.map((o) => (
        <button
          key={o}
          type="button"
          className="kf"
          aria-label={`Keyframe at ${(el.start + o).toFixed(2)}s`}
          title={`${t("Go to keyframe")} (${(el.start + o).toFixed(2)}s)`}
          style={{ left: o * pps }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            seek(el.start + o);
          }}
        />
      ))}
      {!locked && <div className="trim l" onPointerDown={(e) => onPointerDown(e, "l")} />}
      {!locked && <div className="trim r" onPointerDown={(e) => onPointerDown(e, "r")} />}
    </div>
    {trimmable && <div className="touch-trim l" style={{ left: Math.max(0, left + inner - 44) }} onPointerDown={(e) => onPointerDown(e, "l")} />}
    {trimmable && <div className="touch-trim r" style={{ left: left + width - inner }} onPointerDown={(e) => onPointerDown(e, "r")} />}
    </>
  );
}

const peaksCache = new Map<string, Promise<{ pointsPerSecond: number; peaks: number[] }>>();

/** Peak waveform for the clip's source span (linear mapping; speed ramps are approximated). */
function Waveform({ el, project, pps }: { el: Extract<Element, { type: "video" | "audio" }>; project: Project; pps: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const media = project.media[el.mediaId];
  useEffect(() => {
    if (!media?.hasAudio || (el.type === "video" && el.audioDetached)) return;
    let p = peaksCache.get(el.mediaId);
    if (!p) {
      p = live.call<{ pointsPerSecond: number; peaks: number[] }>("waveform", { mediaId: el.mediaId, pointsPerSecond: 50 });
      peaksCache.set(el.mediaId, p);
      if (peaksCache.size > 64) peaksCache.delete(peaksCache.keys().next().value!);
      p.catch(() => peaksCache.delete(el.mediaId));
    }
    let cancelled = false;
    void p.then((w) => {
      const c = canvas.current;
      if (cancelled || !c || !w.peaks.length) return;
      const r = c.getBoundingClientRect();
      c.width = Math.min(2048, Math.max(1, Math.round(r.width * devicePixelRatio)));
      c.height = Math.max(1, Math.round(r.height * Math.min(2, devicePixelRatio)));
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, c.width, c.height);
      g.fillStyle = el.type === "audio" ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.3)";
      const gain = el.muted ? 0 : Math.min(2, el.volume);
      const h = c.height;
      for (let x = 0; x < c.width; x++) {
        const frac = x / c.width;
        const src = el.sourceInSourceSeconds + (el.reversed ? 1 - frac : frac) * el.sourceDurationSourceSeconds;
        const v = (w.peaks[Math.floor(src * w.pointsPerSecond)] ?? 0) * gain;
        const bh = Math.max(1, v * h * 0.8);
        g.fillRect(x, el.type === "audio" ? (h - bh) / 2 : h - bh, 1, bh);
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [el.mediaId, el.sourceInSourceSeconds, el.sourceDurationSourceSeconds, el.duration, el.reversed, el.volume, el.muted, project.id, pps, (el as { audioDetached?: boolean }).audioDetached]);
  return <canvas ref={canvas} />;
}

/** Small popover under a ruler flag: rename, make it a chapter, pick a color, or remove it. */
function MarkerEditor({ marker, left, onClose }: { marker: Marker; left: number; onClose: () => void }) {
  const [name, setName] = useState(marker.name);
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => {
    box.current?.querySelector("input")?.select();
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [onClose]);
  const update = (patch: Record<string, unknown>) => void live.run("updateMarker", { markerId: marker.id, ...patch });
  return (
    <form
      ref={box}
      className="marker-editor"
      style={{ left }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() && name !== marker.name) update({ name });
        onClose();
      }}
    >
      <input aria-label={t("Marker name")} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      <div className="row">
        <label className="row"><input type="checkbox" checked={marker.kind === "chapter"} onChange={(e) => update({ kind: e.target.checked ? "chapter" : "note" })} /> {t("YouTube chapter")}</label>
      </div>
      <div className="row marker-colors" role="group" aria-label={t("Marker color")}>
        {MARKER_COLORS.map((c) => (
          <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={(marker.color ?? MARKER_COLORS[0]) === c} style={{ background: c }} onClick={() => update({ color: c === MARKER_COLORS[0] ? null : c })} />
        ))}
        <span className="spacer" />
        <button type="button" className="icon ghost danger" aria-label={t("Remove marker")} title={t("Remove marker")} onClick={() => {
          void live.run("removeMarker", { markerId: marker.id });
          onClose();
        }}><EditorIcon name="delete" /></button>
      </div>
    </form>
  );
}

/** Lock, mute and hide for one track, opened from its button on a phone. */
function TrackMenu({ track, top, onFlags, onClose }: { track: Track; top: number; onFlags: (flags: { locked?: boolean; muted?: boolean; hidden?: boolean }) => void; onClose: () => void }) {
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [onClose]);
  const sound = isAudioKind(track.kind);
  const item = (icon: EditorIconName, label: string, flags: Parameters<typeof onFlags>[0]) => (
    <button role="menuitem" onClick={() => { onFlags(flags); onClose(); }}><EditorIcon name={icon} size={16} /><span>{label}</span></button>
  );
  return (
    <div ref={menu} className="editor-menu clip-context-menu" role="menu" aria-label={track.name} style={{ left: 50, top: Math.min(top, window.innerHeight - 220) }}>
      <div className="muted small track-menu-name">{track.kind === "main" ? t("Main") : track.name}</div>
      {item(track.locked ? "lock" : "unlock", track.locked ? t("Unlock") : t("Lock"), { locked: !track.locked })}
      {(sound || track.kind === "main") && item(track.muted ? "muted" : "sound", track.muted ? t("Unmute") : t("Mute"), { muted: !track.muted })}
      {!sound && item(track.hidden ? "eyeOff" : "eye", track.hidden ? t("Show") : t("Hide"), { hidden: !track.hidden })}
    </div>
  );
}

/** Context menu for timeline clips: right click, or hold with a finger and let go. */
function ClipContextMenu({ x, y, el, project, sequenceId, selectionIds, onClose }: {
  x: number;
  y: number;
  el: Element;
  project: Project;
  sequenceId?: string;
  selectionIds: string[];
  onClose: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const ph = ui.get().playhead;
  const inside = ph > el.start && ph < el.start + el.duration;
  const onMain = mainTrack(project).elementIds.includes(el.id);
  const inCompound = Boolean(sequenceId);
  const members = selectionIds.map((id) => project.elements[id]).filter(Boolean);
  const oneGroup = !!el.groupId && members.every((m) => m.groupId === el.groupId);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [onClose]);
  const act = (fn: () => void) => {
    fn();
    onClose();
  };
  const left = Math.min(x, Math.max(8, window.innerWidth - 220));
  const [height, setHeight] = useState(320);
  useLayoutEffect(() => setHeight(menu.current!.offsetHeight + 8), []);
  const top = Math.max(8, Math.min(y, window.innerHeight - height));
  return (
    <div ref={menu} className="editor-menu clip-context-menu" role="menu" style={{ left, top }} onPointerDown={(e) => e.stopPropagation()}>
      {el.type === "compound" && (
        <button role="menuitem" onClick={() => act(() => openCompoundSequence({ sequenceId: el.sequenceId, elementId: el.id, name: el.name ?? project.sequences?.[el.sequenceId]?.name ?? "Compound clip" }))}>
          <EditorIcon name="edit" size={14} /><span>{t("Edit inside")}</span>
        </button>
      )}
      <button role="menuitem" disabled={!inside} onClick={() => act(() => inCompound ? void live.run("editCompoundClip", { sequenceId, op: "split", elementId: el.id, time: ph }) : void live.run("split", { elementId: el.id, time: ph }))}>
        <EditorIcon name="split" size={14} /><span>{t("Split at playhead")}</span>
      </button>
      <button role="menuitem" disabled={!inside} onClick={() => act(() => inCompound ? void live.run("editCompoundClip", { sequenceId, op: "trimStart", elementId: el.id, time: ph }) : void live.run("trimStart", { elementId: el.id, time: ph }))}>
        <EditorIcon name="trimStart" size={14} /><span>{t("Trim start to playhead")}</span>
      </button>
      <button role="menuitem" disabled={!inside} onClick={() => act(() => inCompound ? void live.run("editCompoundClip", { sequenceId, op: "trimEnd", elementId: el.id, time: ph }) : void live.run("trimEnd", { elementId: el.id, time: ph }))}>
        <EditorIcon name="trimEnd" size={14} /><span>{t("Trim end to playhead")}</span>
      </button>
      {!inCompound && (
        <button role="menuitem" onClick={() => act(() => void live.call("copyElements", { elementIds: selectionIds, cut: false }).catch((err: Error) => live.toast("error", err.message)))}>
          <EditorIcon name="copy" size={14} /><span>{t("Copy")}</span>
        </button>
      )}
      {!inCompound && (
        <button role="menuitem" onClick={() => act(() => void live.call("copyElements", { elementIds: selectionIds, cut: true }).catch((err: Error) => live.toast("error", err.message)))}>
          <EditorIcon name="cut" size={14} /><span>{t("Cut")}</span>
        </button>
      )}
      <button role="menuitem" onClick={() => act(() => inCompound ? void live.run("editCompoundClip", { sequenceId, op: "duplicate", elementId: el.id }) : void live.run("duplicate", { elementIds: selectionIds }))}>
        <EditorIcon name="overlay" size={14} /><span>{t("Duplicate")}</span>
      </button>
      {!inCompound && el.type === "video" && onMain && (
        <button role="menuitem" disabled={ph < el.start - 1e-3 || ph > el.start + el.duration + 1e-3} onClick={() => act(() => void live.run("freezeFrame", { elementId: el.id, atSeconds: ph }))}>
          <EditorIcon name="freeze" size={14} /><span>{t("Freeze frame")}</span>
        </button>
      )}
      {!inCompound && el.type === "video" && (
        <button role="menuitem" onClick={() => act(() => {
          live.toast("info", "Detecting scene cuts…");
          void live.run<{ splits?: number; cuts?: unknown[] }>("detectCuts", { elementId: el.id, splitAtCuts: true }).then((r) => {
            if (r) live.toast("info", r.splits ? `Split at ${r.splits} detected cut${r.splits === 1 ? "" : "s"}` : "No scene cuts detected");
          });
        })}>
          <EditorIcon name="cut" size={14} /><span>{t("Split at scene cuts")}</span>
        </button>
      )}
      {!inCompound && onMain && (
        <button role="menuitem" onClick={() => act(() => void live.run("convertToOverlay", { elementId: el.id }))}>
          <EditorIcon name="overlay" size={14} /><span>{t("Move to overlay")}</span>
        </button>
      )}
      {!inCompound && !onMain && (el.type === "video" || el.type === "image" || el.type === "compound") && (
        <button role="menuitem" onClick={() => act(() => void live.run("convertToMain", { elementId: el.id }))}>
          <EditorIcon name="video" size={14} /><span>{t("Move to main track")}</span>
        </button>
      )}
      {!inCompound && !onMain && (
        <>
          <button role="menuitem" onClick={() => act(() => void live.run("moveToLayer", { elementId: el.id, direction: "up" }))}>
            <EditorIcon name="layerUp" size={14} /><span>{t("Move layer up")}</span>
          </button>
          <button role="menuitem" onClick={() => act(() => void live.run("moveToLayer", { elementId: el.id, direction: "down" }))}>
            <EditorIcon name="layerDown" size={14} /><span>{t("Move layer down")}</span>
          </button>
        </>
      )}
      {!inCompound && selectionIds.length >= 2 && !oneGroup && (
        <button role="menuitem" onClick={() => act(() => void live.run("groupClips", { elementIds: selectionIds }))}>
          <EditorIcon name="group" size={14} /><span>{t("Group")}</span>
        </button>
      )}
      {!inCompound && members.some((m) => m.groupId) && (
        <button role="menuitem" onClick={() => act(() => void live.run("ungroupClips", { elementIds: selectionIds }))}>
          <EditorIcon name="group" size={14} /><span>{t("Ungroup")}</span>
        </button>
      )}
      {!inCompound && (
        <button role="menuitem" onClick={() => act(() => void live.run("setClipLock", { elementIds: selectionIds, locked: !el.locked }))}>
          <EditorIcon name={el.locked ? "unlock" : "lock"} size={14} /><span>{el.locked ? t("Unlock clip") : t("Lock clip")}</span>
        </button>
      )}
      {!inCompound && selectionIds.length >= 2 && (
        <button role="menuitem" onClick={() => act(() => void live.run("createCompoundClip", { elementIds: selectionIds }))}>
          <EditorIcon name="layers" size={14} /><span>{t("Group into compound clip")}</span>
        </button>
      )}
      <button role="menuitem" className="danger" onClick={() => act(() => {
        if (inCompound) {
          void live.run("editCompoundClip", { sequenceId, op: "delete", elementIds: selectionIds });
          ui.set({ innerSelection: [] });
        } else {
          void live.run("delete", { elementIds: selectionIds });
        }
      })}>
        <EditorIcon name="delete" size={14} /><span>{t("Delete")}</span>
      </button>
    </div>
  );
}
