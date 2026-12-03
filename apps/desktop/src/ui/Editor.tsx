import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { refreshUserFonts } from "./userFonts.js";
import { compositionDuration, exactFps, mainTrack, clipBoundaries, ASPECT_RATIOS, FRAME_RATES } from "@jamcut/core";
import { FILE_MANAGER, live, selectedElements, useLive, WEB } from "./live.js";
import { ui, useUi, type UiState } from "./uiStore.js";
import { Dock, DOCK_LABEL, DOCK_RAIL, importFiles } from "./Dock.js";
import { Viewport, type ViewportApi } from "./Viewport.js";
import { Inspector } from "./Inspector.js";
import { Timeline } from "./Timeline.js";
import { actionFor, type ShortcutMapId } from "./shortcuts.js";
import { cutToAngle, multicamPieceAt } from "./multicam.js";
import { ShortcutsDialog } from "./ShortcutsDialog.js";
import { recorder } from "./recorder.js";
import { EditorIcon } from "./EditorIcon.js";
import { EditingCacheDialog } from "./EditingCacheDialog.js";
import { t } from "./i18n.js";

const compactEditor = "(max-width: 1000px)";
type SidePanel = "library" | "inspector";

export function Editor({ onHome, onOpenMcp }: { onHome: () => void; onOpenMcp: () => void }) {
  const s = useLive();
  const showGuides = useUi("showGuides");
  const recordingTools = useUi("recorder");
  const exportOpen = useUi("exportOpen");
  const dockTab = useUi("dockTab");
  const project = s.project!;
  const viewport = useRef<ViewportApi>(null);
  const [shortcutMap, setShortcutMap] = useState<ShortcutMapId>("edits");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [compact, setCompact] = useState(() => matchMedia(compactEditor).matches);
  const [compactPanel, setCompactPanel] = useState<SidePanel | null>(null);
  const [widePanels, setWidePanels] = useState({ library: true, inspector: true });
  const libraryOpen = compact ? compactPanel === "library" : widePanels.library;
  const inspectorOpen = compact ? compactPanel === "inspector" : widePanels.inspector;
  const [job, setJob] = useState<ExportJob | null>(null);
  const [exportPending, setExportPending] = useState(false);
  const [cacheOpen, setCacheOpen] = useState(false);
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
    void live.call<{ shortcutMap: ShortcutMapId }>("getSettings").then((r) => setShortcutMap(r.shortcutMap)).catch(() => {});
    ui.set({ playhead: s.appState?.playheadSeconds ?? 0 });
    return () => ui.set({ exportOpen: false, recorder: false });
  }, []);

  useEffect(() => {
    let mounted = true;
    void live.call<ExportJob>("exportStatus").then((latest) => {
      if (mounted) setJob((current) => current ?? latest);
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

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
      if (e.key === "Escape") setCompactPanel(null);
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
      const action = actionFor(shortcutMap, e);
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
          // Split the selection at the playhead, or everything under it on the main track.
          const targets = sel.length ? sel : mainTrack(p).elementIds;
          void live.run("splitAt", { times: [ph], elementIds: targets });
          break;
        }
        case "delete":
          if (sel.length) void live.run("delete", { elementIds: sel });
          break;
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
          if (sel.length === 1) void live.run("duplicate", { elementId: sel[0] });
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
          if (!ui.get().playing) player?.toggle();
          break;
        case "pause":
          if (ui.get().playing) player?.toggle();
          break;
        case "jumpBack":
          player?.seek(Math.max(0, ph - 1));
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
          void live.run("setSelection", { elementIds: p.tracks.filter((t) => !t.hidden && !t.locked).flatMap((t) => t.elementIds) });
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
        case "showShortcuts":
          setShortcutsOpen(true);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    const onMenu = (e: Event) => {
      const a = (e as CustomEvent<string>).detail;
      if (a === "export") ui.set({ exportOpen: true });
      if (a === "import") void importFiles();
    };
    window.addEventListener("menu", onMenu);
    const onSeek = (e: Event) => viewport.current?.player?.seek((e as CustomEvent<number>).detail);
    window.addEventListener("jamcut-seek", onSeek);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("menu", onMenu);
      window.removeEventListener("jamcut-seek", onSeek);
    };
  }, [shortcutMap]);

  const agentActive = s.lastChange && s.lastChange.source !== "ui" && Date.now() - s.lastChange.at < 8000;
  const selected = selectedElements(s);

  return (
    <>
      <div className="editor-shell">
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
          <span className="connection-status" role="status" title={s.lastChange?.label}>
            <i className={`status-dot ${s.connected ? "" : "off"}`} />
            <span>{!s.connected ? "Reconnecting" : agentActive ? `${s.lastChange!.source.replace(/^mcp:/, "")} is editing` : "Connected"}</span>
          </span>
          <div className="editor-header-actions">
            <div className="editor-layout-actions">
              <button ref={libraryToggle} className={libraryOpen ? "on" : "ghost"} title={t("Library")} aria-label={t("Library")} aria-pressed={libraryOpen} aria-controls="editor-library" onClick={() => showPanel("library", !libraryOpen)}><EditorIcon name="library" /><span>{t("Library")}</span></button>
              <button ref={inspectorToggle} className={inspectorOpen ? "on" : "ghost"} title={t("Inspector")} aria-label={t("Inspector")} aria-pressed={inspectorOpen} aria-controls="editor-inspector" onClick={() => showPanel("inspector", !inspectorOpen)}><EditorIcon name="inspector" /><span>{t("Inspector")}</span></button>
            </div>
            <button className="ghost editor-mcp" aria-haspopup="dialog" aria-label={t("MCP settings")} title={t("MCP settings")} onClick={onOpenMcp}><EditorIcon name="plug" /><span>{t("MCP")}</span></button>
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
                <button aria-pressed={showGuides} onClick={() => ui.set({ showGuides: !showGuides })}>{t("Grid guides")}</button>
                <button aria-pressed={Boolean(s.appState?.teleprompterOpen)} onClick={(e) => {
                  e.currentTarget.closest("details")!.open = false;
                  setCompactPanel(null);
                  void live.run("openTeleprompter", { open: !s.appState?.teleprompterOpen });
                }}>{t("Teleprompter")}</button>
                <button onClick={(e) => {
                  e.currentTarget.closest("details")!.open = false;
                  setCacheOpen(true);
                }}>{t("Editing cache")}</button>
                <button onClick={(e) => {
                  e.currentTarget.closest("details")!.open = false;
                  setShortcutsOpen(true);
                }}>{t("Keyboard shortcuts")} <kbd>?</kbd></button>
              </div>
            </details>
            <button className="primary editor-export" onClick={() => ui.set({ exportOpen: true })}>
              <EditorIcon name="export" /> {exportActive ? `${t("Export")} ${Math.round(job.progress * 100)}%` : t("Export")}
            </button>
          </div>
        </header>
        <div className="editor-tools">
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
        </div>
        <div className={`editor${libraryOpen ? " with-library" : ""}${inspectorOpen ? " with-inspector" : ""}`}>
          <aside id="editor-library" className="editor-library" aria-label={t("Library")} hidden={!libraryOpen}>
            {libraryOpen && <Dock onClose={() => { showPanel("library", false); libraryToggle.current?.focus(); }} />}
          </aside>
          <Viewport ref={viewport} blocked={compact && compactPanel !== null} onOpenEditingCache={() => setCacheOpen(true)} onImportMedia={importMedia} />
          <aside id="editor-inspector" className="editor-inspector" aria-label={t("Inspector")} hidden={!inspectorOpen}>
            {compact && inspectorOpen && <button className="icon ghost close-inspector" aria-label={t("Close inspector")} title={t("Close inspector")} onClick={() => {
              showPanel("inspector", false);
              inspectorToggle.current?.focus();
            }}><EditorIcon name="close" /></button>}
            {inspectorOpen && <Inspector key={selected.map((e) => e.id).join(",")} />}
          </aside>
          {compact && compactPanel && <button className="panel-scrim" tabIndex={-1} aria-hidden="true" onClick={() => setCompactPanel(null)} />}
          <Timeline onSeek={seek} />
        </div>
      </div>
      {exportOpen && <ExportDialog job={job} pending={exportPending} runJob={runExport} onClose={() => ui.set({ exportOpen: false })} />}
      <EditingCacheDialog open={cacheOpen} onClose={() => setCacheOpen(false)} />
      <ShortcutsDialog open={shortcutsOpen} map={shortcutMap} onClose={() => setShortcutsOpen(false)} />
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
        {available.map((tool) => <button key={tool} onClick={() => pick(tool)}><EditorIcon name={tool === "luts" ? "filters" : tool} /> {t(DOCK_LABEL[tool])}</button>)}
        {!available.length && <div className="muted small">{t("No tools found")}</div>}
      </div>
    </div>
  );
}

type ExportJob = { jobId: string; status: string; progress: number; message?: string; output?: { path: string }; error?: { message: string } };

const EXPORT_FORMATS = [
  { id: "video", label: "Video", hint: "MP4 or MOV", ready: "Video", note: "MP4 (H.264 or HEVC) or MOV (ProRes) with audio." },
  { id: "gif", label: "GIF", hint: "Looping animation, no sound", ready: "GIF", note: "Loops, no sound. Capped at 15 fps and 720 px on the long side to keep the file small." },
  { id: "webm", label: "WebM", hint: "VP9 video with Opus audio", ready: "WebM", note: "VP9 video with Opus audio, for the web." },
  { id: "audio", label: "Audio", hint: "The sound mix only", ready: "Audio", note: "The full sound mix, without picture." },
  { id: "still", label: "Still", hint: "The frame under the playhead", ready: "Image", note: "A PNG of the frame under the playhead." },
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
  const reveal = (file: string) => void import("electron").then(({ ipcRenderer }) => ipcRenderer.invoke("reveal", file)).catch((error: Error) => live.toast("error", error.message));
  return (
    <dialog className="dialog export-dialog" ref={dialog} onClose={onClose} aria-labelledby="export-title">
      <h3 id="export-title">{t("Export")}</h3>
      <fieldset disabled={working || pending}>
        <div className="field wide">
          <span>{t("Format")}</span>
          <div className="segmented export-formats" role="radiogroup" aria-label={t("Export format")}>
            {EXPORT_FORMATS.map((f) => (
              <button key={f.id} type="button" role="radio" aria-checked={format === f.id} title={f.hint} onClick={() => set({ format: f.id })}>{f.label}</button>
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
            {["720p", "1080p", "4K"].map((r) => (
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
      <div className="row export-actions">
        <button onClick={() => dialog.current?.close()}>{working ? t("Hide") : t("Close")}</button>
        {working && <button className="danger" disabled={pending} onClick={() => void runJob("cancelRender", { jobId: job.jobId })}>{t("Cancel export")}</button>}
        {!working && <button className={job?.status === "done" ? "" : "primary"} disabled={pending} onClick={() => void runJob("export", preset === "custom" || format !== "video" ? {} : { preset })}>{t("Export")}</button>}
        {job?.status === "done" && job.output && <button className="primary" onClick={() => reveal(job.output!.path)}>{WEB ? "Download" : `Show in ${FILE_MANAGER}`}</button>}
      </div>
    </dialog>
  );
}
