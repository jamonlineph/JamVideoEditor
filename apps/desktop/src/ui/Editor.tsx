import { shareFile, useDeviceFeatures } from "./device.js";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { refreshUserFonts } from "./userFonts.js";
import { compositionDuration, exactFps, isLocked, mainTrack, clipBoundaries, ASPECT_RATIOS, FRAME_RATES, RESOLUTIONS, estimateExportBytes } from "@jamcut/core";
import { FILE_MANAGER, live, selectedElements, useLive, WEB } from "./live.js";
import { setActiveJob, popSequenceTo, ui, useUi, useMedia, PHONE_LAYOUT, type TimelineTool, type UiState } from "./uiStore.js";
import { PhoneToolbar, SheetHeader } from "./PhoneToolbar.js";
import { Dock, DOCK_LABEL, DOCK_RAIL, importFiles } from "./Dock.js";
import { Viewport, type ViewportApi } from "./Viewport.js";
import { Inspector } from "./Inspector.js";
import { Timeline } from "./Timeline.js";
import { actionFor, keyLabel, shortcutKeys } from "./shortcuts.js";
import type { SettingsSection } from "./SettingsDialog.js";
import { TrimImportDialog } from "./TrimImportDialog.js";
import { cutToAngle, multicamPieceAt } from "./multicam.js";
import { SnapshotsDialog } from "./SnapshotsDialog.js";
import { recorder } from "./recorder.js";
import { EditorIcon, type EditorIconName } from "./EditorIcon.js";
import { storageSize } from "./CacheSettings.js";
import { t } from "./i18n.js";

const compactEditor = "(max-width: 1000px)";
type SidePanel = "library" | "inspector";

type PaneSizes = { library: number | null; inspector: number | null; timeline: number | null };
/** Which panel gets the full height: the timeline is then beside it instead of below everything. */
type Layout = "timeline" | "libraries" | "attributes";
const LAYOUTS: Layout[] = ["timeline", "libraries", "attributes"];
type Panes = { layout: Layout; sizes: Record<Layout, PaneSizes> };
const PANE_RANGE = { library: [220, 540], inspector: [220, 500], timeline: [140, 540] } as const;
const PANES_KEY = "jamcut.panes";

function readSizes(raw: unknown): PaneSizes {
  const one = (pane: keyof PaneSizes) => {
    const value = (raw as Partial<PaneSizes> | undefined)?.[pane];
    return typeof value === "number" ? Math.max(PANE_RANGE[pane][0], Math.min(PANE_RANGE[pane][1], value)) : null;
  };
  return { library: one("library"), inspector: one("inspector"), timeline: one("timeline") };
}
function loadPanes(): Panes {
  let raw: (Partial<Panes> & Partial<PaneSizes>) | null = null;
  try {
    raw = JSON.parse(localStorage.getItem(PANES_KEY) ?? "null");
  } catch {
    /* private mode, or not readable */
  }
  return {
    layout: LAYOUTS.find((l) => l === raw?.layout) ?? "timeline",
    // Before there were layouts, the sizes were saved on their own.
    sizes: { timeline: readSizes(raw?.sizes?.timeline ?? raw), libraries: readSizes(raw?.sizes?.libraries), attributes: readSizes(raw?.sizes?.attributes) },
  };
}
function savePanes(next: Panes) {
  try {
    localStorage.setItem(PANES_KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
}

export function Editor({ onHome, onOpenSettings }: { onHome: () => void; onOpenSettings: (section: SettingsSection) => void }) {
  const s = useLive();
  const showGuides = useUi("showGuides");
  const reelsGuide = useUi("reelsGuide");
  const profileGuide = useUi("profileGuide");
  const trimImport = useUi("trimImport");
  const recordingTools = useUi("recorder");
  const exportOpen = useUi("exportOpen");
  const dockTab = useUi("dockTab");
  const project = s.project!;
  const viewport = useRef<ViewportApi>(null);
  const [compact, setCompact] = useState(() => matchMedia(compactEditor).matches);
  const [compactPanel, setCompactPanel] = useState<SidePanel | null>(null);
  const phone = useMedia(PHONE_LAYOUT) && compact;
  /** Share of the editor a phone panel covers. Dragging its header changes it. */
  const [sheetShare, setSheetShare] = useState(0.52);
  const [widePanels, setWidePanels] = useState({ library: true, inspector: true });
  const libraryOpen = compact ? compactPanel === "library" : widePanels.library;
  const inspectorOpen = compact ? compactPanel === "inspector" : widePanels.inspector;
  const [job, setJob] = useState<ExportJob | null>(null);
  const [exportPending, setExportPending] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [panes, setPanes] = useState<Panes>(loadPanes);
  const paneSizes = panes.sizes[panes.layout];
  const activeJobs = useUi("activeJobs");
  const libraryToggle = useRef<HTMLButtonElement>(null);
  const inspectorToggle = useRef<HTMLButtonElement>(null);
  const recorderBusy = useSyncExternalStore(recorder.subscribe, () => recorder.state.phase !== "idle");
  const exportActive = job?.status === "running" || job?.status === "queued";
  const seek = useCallback((time: number) => viewport.current?.player?.seek(time), []);

  useEffect(() => {
    if (s.connected) void refreshUserFonts().catch(() => {});
  }, [s.connected]);

  useEffect(() => {
    const media = matchMedia(compactEditor);
    const update = () => setCompact(media.matches);
    media.addEventListener("change", update);
    update();
    return () => media.removeEventListener("change", update);
  }, []);

  function showPanel(panel: SidePanel, open: boolean) {
    if (compact) setCompactPanel((current) => open ? panel : current === panel ? null : current);
    else setWidePanels((current) => ({ ...current, [panel]: open }));
  }

  function openTool(tab: UiState["dockTab"], toggle = false) {
    ui.set({ dockTab: tab });
    showPanel("library", !(toggle && libraryOpen && dockTab === tab));
  }

  function importMedia() {
    openTool("media");
    void importFiles().catch((error: Error) => live.toast("error", error.message));
  }

  const runExport = async (tool: "export" | "cancelRender", args: Record<string, unknown>) => {
    setExportPending(true);
    try {
      const result = await live.run<ExportJob>(tool, args);
      if (result) setJob(result);
    } finally {
      setExportPending(false);
    }
  };

  useEffect(() => {
    ui.set({ playhead: s.appState?.playheadSeconds ?? 0, sequenceStack: [], innerSelection: [] });
    return () => ui.set({ exportOpen: false, recorder: false, trimImport: null, sequenceStack: [], innerSelection: [] });
  }, []);

  useEffect(() => {
    let mounted = true;
    void live.call<ExportJob>("exportStatus").then((latest) => {
      if (mounted) setJob((current) => current ?? latest);
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (exportActive && job) {
      setActiveJob("export", { label: t("Export"), progress: job.progress, kind: "export" });
    } else {
      setActiveJob("export", null);
    }
    return () => { if (!exportActive) setActiveJob("export", null); };
  }, [exportActive, job?.progress]);

  useEffect(() => {
    if (!exportActive || !job) return;
    const { jobId } = job;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const status = await live.call<ExportJob>("exportStatus", { jobId }).catch(() => null);
      if (!active) return;
      if (status) setJob((current) => current?.jobId === jobId && (current.status === "running" || current.status === "queued") ? status : current);
      if (!status || status.status === "queued" || status.status === "running") timer = setTimeout(poll, 750);
    };
    timer = setTimeout(poll, 750);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [exportActive, job?.jobId]);

  // Follow playhead moves made by agents (or another window) while not playing.
  const enginePlayhead = s.appState?.playheadSeconds;
  useEffect(() => {
    if (enginePlayhead === undefined || ui.get().playing) return;
    if (Math.abs(enginePlayhead - ui.get().playhead) > 1e-4) ui.set({ playhead: enginePlayhead });
  }, [enginePlayhead]);

  // Keyboard shortcuts (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        if (ui.get().sequenceStack.length) {
          e.preventDefault();
          popSequenceTo(ui.get().sequenceStack.length - 2);
          return;
        }
        ui.set({ timelineTool: "select" });
        setCompactPanel(null);
      }
      if (t?.closest("input, textarea, select, [contenteditable=true]")) return;
      if ((e.key === " " || e.key === "Enter") && t?.closest("button, summary")) return;
      // 1-9 cut a multicam clip to that angle at the playhead (live switching while playing).
      if (/^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey && live.state.project) {
        const piece = multicamPieceAt(live.state.project, ui.get().playhead);
        if (piece) {
          e.preventDefault();
          void cutToAngle(Number(e.key) - 1, piece);
          return;
        }
      }
      const action = actionFor(live.state.appState?.shortcutMap ?? "edits", e, live.state.appState?.shortcutChanges);
      if (!action) return;
      e.preventDefault();
      const st = live.state;
      const p = st.project;
      if (!p) return;
      const fps = exactFps(p.canvas.fps);
      const sel = st.appState?.selection.elementIds ?? [];
      const ph = ui.get().playhead;
      const player = viewport.current?.player;
      switch (action) {
        case "playPause":
          player?.toggle();
          break;
        case "split": {
          const stack = ui.get().sequenceStack;
          const activeCrumb = stack[stack.length - 1];
          const activeSeq = activeCrumb ? p.sequences?.[activeCrumb.sequenceId] : undefined;
          if (activeCrumb && activeSeq) {
            const innerSel = ui.get().innerSelection;
            const target = innerSel.find((id) => { const el = activeSeq.elements[id]; return el && ph > el.start && ph < el.start + el.duration; })
              ?? activeSeq.tracks[0]?.elementIds.find((id) => { const el = activeSeq.elements[id]; return el && ph > el.start && ph < el.start + el.duration; });
            if (target) void live.run("editCompoundClip", { sequenceId: activeCrumb.sequenceId, op: "split", elementId: target, time: ph });
            break;
          }
          // Split the selection at the playhead, or everything under it on the main track.
          const targets = sel.length ? sel : mainTrack(p).elementIds;
          void live.run("splitAt", { times: [ph], elementIds: targets });
          break;
        }
        case "delete": {
          const stack = ui.get().sequenceStack;
          const activeCrumb = stack[stack.length - 1];
          if (activeCrumb) {
            const innerSel = ui.get().innerSelection;
            if (innerSel.length) {
              void live.run("editCompoundClip", { sequenceId: activeCrumb.sequenceId, op: "delete", elementIds: innerSel });
              ui.set({ innerSelection: [] });
            }
            break;
          }
          if (sel.length) void live.run("delete", { elementIds: sel });
          break;
        }
        case "undo":
          void live.run("undo");
          break;
        case "redo":
          void live.run("redo");
          break;
        case "stepBack":
          player?.seek(ph - 1 / fps);
          break;
        case "stepForward":
          player?.seek(ph + 1 / fps);
          break;
        case "prevEdit": {
          const b = clipBoundaries(p).filter((x) => x < ph - 1e-3);
          player?.seek(b.length ? b[b.length - 1] : 0);
          break;
        }
        case "nextEdit": {
          const b = clipBoundaries(p).find((x) => x > ph + 1e-3);
          if (b !== undefined) player?.seek(b);
          break;
        }
        case "duplicate":
          if (sel.length) void live.run("duplicate", { elementIds: sel });
          break;
        case "zoomIn":
          ui.set({ pxPerSecond: Math.min(800, ui.get().pxPerSecond * 1.25) });
          break;
        case "zoomOut":
          ui.set({ pxPerSecond: Math.max(0.05, ui.get().pxPerSecond / 1.25) });
          break;
        case "toggleSnapping":
          void live.run("setRippleTiers", { snappingEnabled: !p.rippleSettings.snappingEnabled });
          break;
        case "toggleMagnet":
          void live.run("setRippleTiers", { magnetEnabled: !p.rippleSettings.magnetEnabled });
          break;
        case "goToStart":
          player?.seek(0);
          break;
        case "goToEnd":
          player?.seek(compositionDuration(p));
          break;
        case "play":
          player?.shuttle(1);
          break;
        case "pause":
          player?.pause();
          break;
        case "jumpBack":
          player?.shuttle(-1);
          break;
        case "jumpForward":
          player?.seek(Math.min(compositionDuration(p), ph + 1));
          break;
        case "copy":
        case "cut":
          if (sel.length) void live.call<{ count: number }>("copyElements", { elementIds: sel, cut: action === "cut" })
            .then((r) => live.toast("info", `${action === "cut" ? "Cut" : "Copied"} ${r.count} item${r.count === 1 ? "" : "s"}`))
            .catch((error: Error) => live.toast("error", error.message));
          break;
        case "paste":
          void live.run("pasteElements", { atSeconds: ph });
          break;
        case "selectAll":
          void live.run("setSelection", { elementIds: p.tracks.filter((t) => !t.hidden).flatMap((t) => t.elementIds).filter((id) => !isLocked(p, p.elements[id])) });
          break;
        case "trimStartToPlayhead":
        case "trimEndToPlayhead": {
          // The selected clip, or the main clip under the playhead.
          const target = sel.find((id) => { const el = p.elements[id]; return el && el.start < ph && el.start + el.duration > ph; })
            ?? mainTrack(p).elementIds.find((id) => { const el = p.elements[id]; return el.start < ph && el.start + el.duration > ph; });
          if (target) void live.run(action === "trimStartToPlayhead" ? "trimStart" : "trimEnd", { elementId: target, time: ph });
          break;
        }
        case "addMarker":
          void live.run("addMarker", { timeSeconds: ph });
          break;
        case "toolSelect":
        case "toolTrim":
        case "toolBlade":
        case "toolHand":
          ui.set({ timelineTool: action.slice(4).toLowerCase() as TimelineTool });
          break;
        case "group":
          if (sel.length > 1 && !ui.get().sequenceStack.length) void live.run("groupClips", { elementIds: sel });
          break;
        case "ungroup":
          if (sel.length && !ui.get().sequenceStack.length) void live.run("ungroupClips", { elementIds: sel });
          break;
        case "loop":
          ui.set({ loop: !ui.get().loop });
          break;
        case "export":
          ui.set({ exportOpen: true });
          break;
        case "playFromStart":
          player?.pause();
          player?.seek(0);
          player?.shuttle(1);
          break;
        case "showShortcuts":
          onOpenSettings("shortcuts");
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    const onMenu = (e: Event) => {
      const a = (e as CustomEvent<string>).detail;
      if (a === "export") ui.set({ exportOpen: true });
      if (a === "import") void importFiles();
      if (a === "undo") void live.run("undo");
      if (a === "redo") void live.run("redo");
    };
    window.addEventListener("menu", onMenu);
    const onSeek = (e: Event) => viewport.current?.player?.seek((e as CustomEvent<number>).detail);
    window.addEventListener("jamcut-seek", onSeek);
    const onBack = () => {
      const openDialog = document.querySelector<HTMLDialogElement>("dialog[open]");
      if (openDialog) { openDialog.close(); return; }
      if (ui.get().sequenceStack.length) { popSequenceTo(ui.get().sequenceStack.length - 2); return; }
      if (compactPanel) { setCompactPanel(null); return; }
      if (!recorderBusy) {
        viewport.current?.player?.pause();
        onHome();
      }
    };
    window.addEventListener("jamcut-back", onBack);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("menu", onMenu);
      window.removeEventListener("jamcut-seek", onSeek);
      window.removeEventListener("jamcut-back", onBack);
    };
  }, [compactPanel, recorderBusy, onHome, onOpenSettings]);

  const [agentActive, setAgentActive] = useState(false);
  useEffect(() => {
    const lc = s.lastChange;
    if (!lc || lc.source === "ui") {
      setAgentActive(false);
      return;
    }
    const remaining = 8000 - (Date.now() - lc.at);
    if (remaining <= 0) {
      setAgentActive(false);
      return;
    }
    setAgentActive(true);
    const timer = setTimeout(() => setAgentActive(false), remaining);
    return () => clearTimeout(timer);
  }, [s.lastChange]);
  const selected = selectedElements(s);
  // On a phone a clip's settings close with its selection; the project's own are opened from the toolbar.
  const hadSelection = useRef(false);
  useEffect(() => {
    if (phone && hadSelection.current && !selected.length) setCompactPanel((current) => current === "inspector" ? null : current);
    hadSelection.current = selected.length > 0;
  }, [phone, selected.length]);
  useEffect(() => {
    const onInspect = () => showPanel("inspector", true);
    window.addEventListener("jamcut-inspect", onInspect);
    return () => window.removeEventListener("jamcut-inspect", onInspect);
  }, [compact]);
  const shortcutsKey = shortcutKeys(s.appState?.shortcutMap ?? "edits", s.appState?.shortcutChanges).showShortcuts;
  const jobEntries = Object.entries(activeJobs);
  const primaryJob = jobEntries[0];

  const setPaneSize = (pane: keyof PaneSizes, size: number | null, save = false) => setPanes((cur) => {
    const next = { ...cur, sizes: { ...cur.sizes, [cur.layout]: { ...cur.sizes[cur.layout], [pane]: size } } };
    if (save) savePanes(next);
    return next;
  });
  const chooseLayout = (layout: Layout) => {
    const next = { ...panes, layout };
    setPanes(next);
    savePanes(next);
    // The panel a layout is about has to be open.
    if (layout !== "timeline") showPanel(layout === "libraries" ? "library" : "inspector", true);
  };
  const layouts: [Layout, EditorIconName, string][] = [
    ["timeline", "layoutTimeline", t("Timeline layout")],
    ["libraries", "layoutLibraries", t("Libraries layout")],
    ["attributes", "layoutAttributes", t("Attributes layout")],
  ];
  const tall = compact ? "" : panes.layout === "libraries" && libraryOpen ? " tall-library" : panes.layout === "attributes" && inspectorOpen ? " tall-inspector" : "";

  const startPaneResize = (pane: keyof PaneSizes) => (e: React.PointerEvent) => {
    if (e.button !== 0 || compact) return;
    e.preventDefault();
    const root = e.currentTarget.parentElement;
    const measured = pane === "timeline"
      ? root?.querySelector<HTMLElement>(".timeline")?.getBoundingClientRect().height
      : root?.querySelector<HTMLElement>(pane === "library" ? "#editor-library" : "#editor-inspector")?.getBoundingClientRect().width;
    const initial = paneSizes[pane] ?? measured ?? (pane === "library" ? 300 : pane === "inspector" ? 280 : 250);
    const origin = pane === "timeline" ? e.clientY : e.clientX;
    const [min, max] = PANE_RANGE[pane];
    const sign = pane === "library" ? 1 : -1;
    let latest = Math.round(initial);
    const move = (ev: PointerEvent) => {
      const delta = ((pane === "timeline" ? ev.clientY : ev.clientX) - origin) * sign;
      latest = Math.round(Math.max(min, Math.min(max, initial + delta)));
      setPaneSize(pane, latest);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setPaneSize(pane, latest, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const resetPane = (pane: keyof PaneSizes) => setPaneSize(pane, null, true);
  const sheetOpen = phone && compactPanel !== null;
  const editorStyle: CSSProperties | undefined = sheetOpen
    ? ({ "--sheet-height": `${sheetShare * 100}%` } as CSSProperties)
    : compact
    ? undefined
    : ({
        ...(libraryOpen && paneSizes.library !== null ? { "--library-width": `${paneSizes.library}px` } : {}),
        ...(inspectorOpen && paneSizes.inspector !== null ? { "--inspector-width": `${paneSizes.inspector}px` } : {}),
        ...(paneSizes.timeline !== null ? { "--timeline-height": `${paneSizes.timeline}px` } : {}),
      } as CSSProperties);

  return (
    <>
      <div className={`editor-shell${phone ? " phone" : ""}`}>
        <header className="titlebar editor-titlebar">
          <button className="ghost back-projects" disabled={recorderBusy} onClick={() => {
            viewport.current?.player?.pause();
            onHome();
          }} aria-label={t("Home · Projects")} title={recorderBusy ? "Finish the voiceover to return to Home" : "Home · Projects"}>
            <EditorIcon name="home" /><span>{t("Home")}</span>
          </button>
          <div className="project-heading">
            <span className="name" title={project.name}>{project.name}</span>
            <span className="project-format muted small">{project.canvas.resolution} · {project.canvas.fps} fps</span>
          </div>
          <div className="spacer" />
          {primaryJob && (
            <button
              type="button"
              className="job-pill"
              title={jobEntries.map(([, j]) => `${j.label}${j.progress >= 0 ? ` ${Math.round(j.progress * 100)}%` : "…"}`).join(" · ")}
              onClick={() => {
                if (primaryJob[1].kind === "export") ui.set({ exportOpen: true });
                else if (primaryJob[1].kind === "proxies") onOpenSettings("storage");
              }}
            >
              <span className="job-dot" aria-hidden="true" />
              <span>{primaryJob[1].label}{primaryJob[1].progress >= 0 ? ` ${Math.round(primaryJob[1].progress * 100)}%` : "…"}</span>
              {jobEntries.length > 1 && <span className="job-count">+{jobEntries.length - 1}</span>}
            </button>
          )}
          <span className="connection-status" role="status" title={s.lastChange?.label}>
            <i className={`status-dot ${s.connected ? "" : "off"}`} />
            <span>{!s.connected ? t("Reconnecting") : agentActive ? `${s.lastChange!.source.replace(/^mcp:/, "")} is editing` : t("Connected")}</span>
          </span>
          <div className="editor-header-actions">
            {!compact && <div className="segmented editor-layouts" role="radiogroup" aria-label={t("Layout of the window")}>
              {layouts.map(([id, icon, label]) => <button key={id} role="radio" aria-checked={panes.layout === id} aria-label={label} title={label} onClick={() => chooseLayout(id)}><EditorIcon name={icon} /></button>)}
            </div>}
            <div className="editor-layout-actions">
              <button ref={libraryToggle} className={libraryOpen ? "on" : "ghost"} title={t("Library")} aria-label={t("Library")} aria-pressed={libraryOpen} aria-controls="editor-library" onClick={() => showPanel("library", !libraryOpen)}><EditorIcon name="library" /><span>{t("Library")}</span></button>
              <button ref={inspectorToggle} className={inspectorOpen ? "on" : "ghost"} title={t("Inspector")} aria-label={t("Inspector")} aria-pressed={inspectorOpen} aria-controls="editor-inspector" onClick={() => showPanel("inspector", !inspectorOpen)}><EditorIcon name="inspector" /><span>{t("Inspector")}</span></button>
            </div>
            <button className="ghost editor-mcp" aria-haspopup="dialog" aria-label={t("MCP settings")} title={t("MCP settings")} onClick={() => onOpenSettings("automation")}><EditorIcon name="plug" /><span>{t("MCP")}</span></button>
            <details className="editor-more" onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
            }} onKeyDown={(e) => {
              if (e.key !== "Escape" || !e.currentTarget.open) return;
              e.preventDefault();
              e.currentTarget.open = false;
              e.currentTarget.querySelector("summary")?.focus();
            }}>
              <summary title={t("Editor tools")} aria-label={t("Editor tools")}><EditorIcon name="more" /></summary>
              <div className="editor-menu">
                <label className="editor-format">Canvas aspect ratio
                  <select value={project.canvas.aspectRatio} onChange={(e) => void live.run("setCanvas", { aspectRatio: e.target.value })}>
                    {ASPECT_RATIOS.map((a) => <option key={a}>{a}</option>)}
                  </select>
                </label>
                <button aria-pressed={showGuides} onClick={() => ui.set({ showGuides: !showGuides })}><EditorIcon name="grid" size={15} /><span>{t("Grid guides")}</span></button>
                <button aria-pressed={reelsGuide} title={t("Roughly what the Reels interface covers. Never in the export.")} onClick={() => ui.set({ reelsGuide: !reelsGuide })}><EditorIcon name="safeZone" size={15} /><span>{t("Reels safe zone")}</span></button>
                <button aria-pressed={profileGuide} title={t("The part a 3:4 profile grid shows. Never in the export.")} onClick={() => ui.set({ profileGuide: !profileGuide })}><EditorIcon name="crop" size={15} /><span>{t("3:4 profile crop")}</span></button>
                <button aria-pressed={Boolean(s.appState?.teleprompterOpen)} onClick={(e) => {
                  e.currentTarget.closest("details")!.open = false;
                  setCompactPanel(null);
                  void live.run("openTeleprompter", { open: !s.appState?.teleprompterOpen });
                }}><EditorIcon name="teleprompter" size={15} /><span>{t("Teleprompter")}</span></button>
                <button onClick={(e) => {
                  e.currentTarget.closest("details")!.open = false;
                  setSnapshotsOpen(true);
                }}><EditorIcon name="history" size={15} /><span>{t("Snapshots")}</span></button>
                <button onClick={(e) => {
                  e.currentTarget.closest("details")!.open = false;
                  onOpenSettings("storage");
                }}><EditorIcon name="storage" size={15} /><span>{t("Editing cache")}</span></button>
                <button onClick={(e) => {
                  e.currentTarget.closest("details")!.open = false;
                  onOpenSettings("shortcuts");
                }}><EditorIcon name="keyboard" size={15} /><span>{t("Keyboard shortcuts")}</span>{shortcutsKey && <> <kbd>{keyLabel(shortcutsKey)}</kbd></>}</button>
                <button onClick={(e) => {
                  e.currentTarget.closest("details")!.open = false;
                  onOpenSettings("general");
                }}><EditorIcon name="settings" size={15} /><span>{t("Settings")}</span></button>
              </div>
            </details>
            <button className="primary editor-export" onClick={() => ui.set({ exportOpen: true })}>
              <EditorIcon name="export" /> {exportActive ? `${t("Export")} ${Math.round(job.progress * 100)}%` : t("Export")}
            </button>
          </div>
        </header>
        {!phone && <div className="editor-tools">
          <button className="import-media" disabled={!s.connected} onClick={importMedia} title={t("Import media")} aria-label={t("Import media")}><EditorIcon name="import" /><span>{t("Import media")}</span></button>
          <nav className="tool-rail" aria-label={t("Media and effects")}>
            {DOCK_RAIL.map((tool) => {
              const active = libraryOpen && (dockTab === tool || (tool === "filters" && dockTab === "luts"));
              return <button key={tool} className={active ? "selected-tool" : "ghost"} title={t(DOCK_LABEL[tool])} aria-label={t(DOCK_LABEL[tool])} aria-pressed={active} aria-controls="editor-library" onClick={() => openTool(tool, true)}><EditorIcon name={tool} /><span>{t(DOCK_LABEL[tool])}</span></button>;
            })}
            <button className={recordingTools ? "selected-tool" : "ghost"} title={t("Voiceover")} aria-label={t("Voiceover")} aria-pressed={recordingTools} onClick={() => {
              setCompactPanel(null);
              ui.set({ recorder: !recordingTools });
            }}><EditorIcon name="voice" /><span>{t("Voiceover")}</span></button>
          </nav>
          <ToolSearch onOpen={openTool} />
        </div>}
        <div className={`editor${libraryOpen ? " with-library" : ""}${inspectorOpen ? " with-inspector" : ""}${sheetOpen ? " with-sheet" : ""}${tall}`} style={editorStyle}>
          <aside id="editor-library" className="editor-library" aria-label={t("Library")} hidden={!libraryOpen}>
            {phone && libraryOpen && <SheetHeader title={t(DOCK_LABEL[dockTab])} icon={dockTab} share={sheetShare} onShare={setSheetShare} onClose={() => setCompactPanel(null)} />}
            {libraryOpen && <Dock onClose={() => { showPanel("library", false); libraryToggle.current?.focus(); }} />}
          </aside>
          {!compact && libraryOpen && (
            <div className="pane-resizer vertical library-resizer" role="separator" aria-orientation="vertical" aria-label={t("Resize library")} title={t("Drag to resize · double-click to reset")} onPointerDown={startPaneResize("library")} onDoubleClick={() => resetPane("library")} />
          )}
          <Viewport ref={viewport} blocked={compact && !phone && compactPanel !== null} onOpenEditingCache={() => onOpenSettings("storage")} onImportMedia={importMedia} />
          {!compact && inspectorOpen && (
            <div className="pane-resizer vertical inspector-resizer" role="separator" aria-orientation="vertical" aria-label={t("Resize inspector")} title={t("Drag to resize · double-click to reset")} onPointerDown={startPaneResize("inspector")} onDoubleClick={() => resetPane("inspector")} />
          )}
          <aside id="editor-inspector" className="editor-inspector" aria-label={t("Inspector")} hidden={!inspectorOpen}>
            {phone && inspectorOpen && <SheetHeader title={selected.length ? t("Clip settings") : t("Project")} icon="sliders" share={sheetShare} onShare={setSheetShare} onClose={() => setCompactPanel(null)} />}
            {compact && !phone && inspectorOpen && <button className="icon ghost close-inspector" aria-label={t("Close inspector")} title={t("Close inspector")} onClick={() => {
              showPanel("inspector", false);
              inspectorToggle.current?.focus();
            }}><EditorIcon name="close" /></button>}
            {inspectorOpen && <Inspector key={selected.map((e) => e.id).join(",")} settingsFirst={phone} />}
          </aside>
          {compact && !phone && compactPanel && <button className="panel-scrim" tabIndex={-1} aria-hidden="true" onClick={() => setCompactPanel(null)} />}
          {!compact && (
            <div className="pane-resizer horizontal timeline-resizer" role="separator" aria-orientation="horizontal" aria-label={t("Resize timeline")} title={t("Drag to resize · double-click to reset")} onPointerDown={startPaneResize("timeline")} onDoubleClick={() => resetPane("timeline")} />
          )}
          <Timeline onSeek={seek} phone={phone} />
        </div>
        {phone && (
          <PhoneToolbar
            panel={compactPanel}
            onPanel={(panel, open) => showPanel(panel, open)}
            onTool={(tab) => openTool(tab, true)}
            onImport={importMedia}
          />
        )}
      </div>
      {exportOpen && <ExportDialog job={job} pending={exportPending} runJob={runExport} onClose={() => ui.set({ exportOpen: false })} />}
      {trimImport && <TrimImportDialog ids={trimImport} onClose={() => ui.set({ trimImport: null })} />}
      <SnapshotsDialog open={snapshotsOpen} onClose={() => setSnapshotsOpen(false)} />
    </>
  );
}

function ToolSearch({ onOpen }: { onOpen: (tab: UiState["dockTab"]) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const available = [...DOCK_RAIL, "luts" as const].filter((tool) => t(DOCK_LABEL[tool]).toLowerCase().includes(query.toLowerCase().trim()));
  function pick(tab: UiState["dockTab"]) {
    onOpen(tab);
    setQuery("");
    setOpen(false);
  }
  return (
    <div className="editor-tool-search" onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
    }}>
      <EditorIcon name="search" />
      <input
        type="search"
        placeholder={t("Find a tool")}
        aria-label={t("Find a tool")}
        aria-expanded={open}
        aria-controls="editor-tool-results"
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key === "Enter" && open && available[0]) pick(available[0]);
        }}
      />
      <div id="editor-tool-results" className="editor-menu" hidden={!open}>
        {available.map((tool) => <button key={tool} onClick={() => pick(tool)}><EditorIcon name={tool} /> {t(DOCK_LABEL[tool])}</button>)}
        {!available.length && <div className="muted small">{t("No tools found")}</div>}
      </div>
    </div>
  );
}

type ExportJob = { jobId: string; status: string; progress: number; message?: string; output?: { path: string }; error?: { message: string } };

const EXPORT_FORMATS = [
  { id: "video", label: "Video", icon: "video", hint: "MP4 or MOV", ready: "Video", note: "MP4 (H.264 or HEVC) or MOV (ProRes) with audio." },
  { id: "gif", label: "GIF", icon: "spark", hint: "Looping animation, no sound", ready: "GIF", note: "Loops, no sound. Capped at 15 fps and 720 px on the long side to keep the file small." },
  { id: "webm", label: "WebM", icon: "globe", hint: "VP9 video with Opus audio", ready: "WebM", note: "VP9 video with Opus audio, for the web." },
  { id: "audio", label: "Audio", icon: "audio", hint: "The sound mix only", ready: "Audio", note: "The full sound mix, without picture." },
  { id: "still", label: "Still", icon: "media", hint: "The frame under the playhead", ready: "Image", note: "A PNG of the frame under the playhead." },
] as const;

function ExportDialog({ job, pending, runJob, onClose }: {
  job: ExportJob | null;
  pending: boolean;
  runJob: (tool: "export" | "cancelRender", args: Record<string, unknown>) => Promise<void>;
  onClose: () => void;
}) {
  const s = useLive();
  const settings = s.project!.exportSettings;
  const format = settings.format;
  const [preset, setPreset] = useState<"custom" | "fast-720p" | "fast-1080p">("custom");
  const dialog = useRef<HTMLDialogElement>(null);
  const working = job?.status === "queued" || job?.status === "running";
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const set = (patch: Record<string, unknown>) => void live.run("setExportSettings", patch);
  const captionCount = Object.values(s.project!.elements).filter((e) => e.type === "caption").length;
  const [subtitles, setSubtitles] = useState<{ path: string; cues: number } | null>(null);
  const chapterCount = s.project!.markers.filter((m) => m.kind === "chapter").length;
  const [chapterWarnings, setChapterWarnings] = useState<string[]>([]);
  const [chaptersText, setChaptersText] = useState<string | null>(null);
  const copyChapters = () =>
    void live.call<{ text: string; warnings: string[] }>("exportChapters")
      .then(async (r) => {
        setChapterWarnings(r.warnings);
        try {
          await navigator.clipboard.writeText(r.text);
          setChaptersText(null);
          live.toast("info", "Chapters copied. Paste them into your YouTube description.");
        } catch {
          // Clipboard access can be blocked (browser permissions); show the text to copy by hand.
          setChaptersText(r.text);
        }
      })
      .catch((error: Error) => live.toast("error", error.message));
  const saveSubtitles = (format: "srt" | "vtt") =>
    void live.call<{ path: string; cues: number }>("exportSubtitles", { format })
      .then((r) => setSubtitles(r))
      .catch((error: Error) => live.toast("error", error.message));
  const device = useDeviceFeatures();
  const estimate = estimateExportBytes(s.project!, preset === "custom" || format !== "video" ? undefined : preset);
  const reveal = (file: string) => void import("electron").then(({ ipcRenderer }) => ipcRenderer.invoke("reveal", file)).catch((error: Error) => live.toast("error", error.message));
  return (
    <dialog className="dialog export-dialog" ref={dialog} onClose={onClose} aria-labelledby="export-title">
      <h3 id="export-title">{t("Export")}</h3>
      <fieldset disabled={working || pending}>
        <label className="field wide">
          <span>{t("File name")}</span>
          <input
            type="text"
            placeholder={s.project!.name}
            defaultValue={settings.fileName ?? ""}
            maxLength={120}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v !== (settings.fileName ?? "")) set({ fileName: v || undefined });
            }}
          />
        </label>
        <div className="field wide">
          <span>{t("Format")}</span>
          <div className="segmented export-formats" role="radiogroup" aria-label={t("Export format")}>
            {EXPORT_FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={format === f.id}
                title={f.hint}
                onClick={() => {
                  const needsValidVideoFps = (f.id === "video" || f.id === "webm") && !(FRAME_RATES as readonly number[]).includes(settings.fps);
                  set(needsValidVideoFps ? { format: f.id, fps: s.project!.canvas.fps } : { format: f.id });
                }}
              >
                <EditorIcon name={f.icon} size={14} />
                <span>{f.label}</span>
              </button>
            ))}
          </div>
        </div>
        {format === "video" && (
          <label className="field wide">
            <span>{t("Preset")}</span>
            <select value={preset} onChange={(e) => setPreset(e.target.value as typeof preset)}>
              <option value="custom">{t("Project settings")}</option>
              <option value="fast-720p">{t("Fast Export · 720p")}</option>
              <option value="fast-1080p">{t("Fast Export · 1080p")}</option>
            </select>
          </label>
        )}
        {format === "video" && preset !== "custom" ? <p className="muted small">{t("H.264 MP4 at 30 fps with faster encoding.")}</p> : <>
        {format !== "audio" && (
        <label className="field wide">
          <span>{t("Resolution")}</span>
          <select value={settings.resolution} onChange={(e) => set({ resolution: e.target.value })}>
            {RESOLUTIONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        )}
        {(format === "video" || format === "webm" || format === "gif") && (
        <label className="field wide">
          <span>{t("Frame rate")}</span>
          <select value={format === "gif" ? Math.min(settings.fps, 15) : settings.fps} onChange={(e) => set({ fps: Number(e.target.value) })}>
            {(format === "gif" ? [10, 12, 15] : FRAME_RATES).map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        )}
        {format === "video" && (
        <label className="field wide">
          <span>{t("Codec")}</span>
          <select value={settings.codec} onChange={(e) => set({ codec: e.target.value })}>
            <option value="h264">H.264</option>
            <option value="hevc">{t("HEVC")}</option>
            <option value="prores">{t("ProRes")}</option>
          </select>
        </label>
        )}
        {(format === "video" || format === "webm") && (
        <label className="field wide">
          <span>{t("Quality")}</span>
          <select value={settings.quality} onChange={(e) => set({ quality: e.target.value })}>
            {["low", "medium", "high", "max"].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        )}
        {format === "audio" && (
          <label className="field wide">
            <span>{t("File type")}</span>
            <select value={settings.audioFormat} onChange={(e) => set({ audioFormat: e.target.value })}>
              <option value="mp3">{t("MP3")}</option>
              <option value="wav">{t("WAV (uncompressed)")}</option>
            </select>
          </label>
        )}
        <p className="muted small export-format-note">{EXPORT_FORMATS.find((f) => f.id === format)!.note}</p>
        </>}
        <div className="field wide">
          <span>{t("Captions")}</span>
          <div className="row export-captions">
            {format !== "audio" && (
              <label className="row">
                <input type="checkbox" checked={settings.burnInCaptions} onChange={(e) => set({ burnInCaptions: e.target.checked })} /> Burn in
              </label>
            )}
            <span className="spacer" />
            <button type="button" disabled={!captionCount} title={captionCount ? "Save the captions as a SubRip file (YouTube, Facebook, most players)" : "Add captions first"} onClick={() => saveSubtitles("srt")}>{t("Save .srt")}</button>
            <button type="button" disabled={!captionCount} title={captionCount ? "Save the captions as a WebVTT file (web players)" : "Add captions first"} onClick={() => saveSubtitles("vtt")}>{t("Save .vtt")}</button>
          </div>
        </div>
        {chapterCount > 0 && (
          <div className="field wide">
            <span>{t("Chapters")}</span>
            <div className="row export-captions">
              <span className="muted small">{chapterCount} chapter marker{chapterCount === 1 ? "" : "s"}</span>
              <span className="spacer" />
              <button type="button" title={t("Copy chapter timestamps to paste into a YouTube description")} onClick={copyChapters}>{t("Copy for YouTube")}</button>
            </div>
          </div>
        )}
        {chaptersText !== null && (
          <textarea className="export-chapters-text" aria-label={t("Chapter text")} readOnly value={chaptersText} onFocus={(e) => e.currentTarget.select()} />
        )}
        {chapterWarnings.length > 0 && (
          <ul className="export-warnings small" role="status">
            {chapterWarnings.map((w) => <li key={w}>{w}</li>)}
          </ul>
        )}
        {subtitles && (
          <div className="export-subtitles muted small" role="status">
            Saved {subtitles.cues} subtitle{subtitles.cues === 1 ? "" : "s"} to {subtitles.path.split(/[\\/]/).pop()}
            <button type="button" className="ghost" onClick={() => reveal(subtitles.path)}>{WEB ? "Download" : "Show"}</button>
          </div>
        )}
      </fieldset>
      {job && (
        <div className="export-status">
          {working && <progress aria-label={t("Export progress")} max={1} value={job.progress} />}
          <span role="status">
            {job.status === "done" ? `${EXPORT_FORMATS.find((f) => f.id === format)?.ready ?? "Export"} ready` : job.status === "failed" ? job.error?.message ?? "Export failed" : job.status === "cancelled" ? "Export cancelled" : job.message ?? "Preparing export…"}
          </span>
        </div>
      )}
      {!working && estimate !== null && estimate > 0 && <p className="muted small export-estimate" title={t("From the quality and the length. Still or very plain videos come out smaller.")}>{t("Estimated file size: about {size}", { size: storageSize(estimate) })}</p>}
      <div className="row export-actions">
        <button onClick={() => dialog.current?.close()}>{working ? t("Hide") : t("Close")}</button>
        {working && <button className="danger" disabled={pending} onClick={() => void runJob("cancelRender", { jobId: job.jobId })}>{t("Cancel export")}</button>}
        {!working && <button className={job?.status === "done" ? "" : "primary"} disabled={pending} onClick={() => void runJob("export", preset === "custom" || format !== "video" ? {} : { preset })}>{t("Export")}</button>}
        {job?.status === "done" && job.output && <button className="primary" onClick={() => reveal(job.output!.path)}>{WEB ? "Download" : `Show in ${FILE_MANAGER}`}</button>}
        {job?.status === "done" && job.output && device.includes("share") && <button className="primary" onClick={() => void shareFile(job.output!.path)}>{t("Share")}</button>}
      </div>
    </dialog>
  );
}
