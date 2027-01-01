import { useEffect, useMemo, useRef, useState } from "react";
import fs from "node:fs";
import path from "node:path";
import { ipcRenderer, webUtils } from "electron";
import { CAPTION_STYLES, EFFECTS_CATALOG, FILTERS_CATALOG, LUTS_CATALOG, STICKERS_CATALOG, TEXT_PRESETS, TRANSITIONS_CATALOG, allElements, compositionDuration, fontStack, mainTrack, type Element, type MediaAsset } from "@jamcut/core";
import { fileUrl, live, selectedElements, useFeatures, useLive, WEB, WORKSPACE } from "./live.js";
import { ui, useUi, type UiState } from "./uiStore.js";
import { groupName, Library, SaveButton, type LibraryItem } from "./Library.js";
import { PreviewTile } from "./PreviewTile.js";
import { EditorIcon } from "./EditorIcon.js";
import { MediaThumbnail } from "./TimelineFilmstrip.js";
import { t } from "./i18n.js";

type DockTab = UiState["dockTab"];
type LookTab = "effects" | "transitions" | "filters" | "luts" | "stickers";
type Look = LibraryItem & { data: { svgPath?: string; requiresSubjectMask?: boolean } };
export const DOCK_LABEL: Record<DockTab, string> = {
  media: "Media", audio: "Audio", text: "Text", captions: "Captions",
  effects: "Effects", transitions: "Transitions", filters: "Filters", luts: "LUTs", stickers: "Stickers",
};
export const DOCK_RAIL = ["media", "audio", "text", "captions", "effects", "transitions", "filters", "stickers"] as const;

function fmt(sec?: number) {
  if (sec === undefined) return "";
  const m = Math.floor(sec / 60);
  return `${m}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
}

/** Import files into the media panel (asks with the file picker when no paths are given). */
export async function importFiles(paths?: string[]) {
  const files = paths ?? ((await ipcRenderer.invoke("pick-files", {})) as string[]);
  if (files.length) await live.run("importToMediaPanel", { paths: files });
}

/**
 * Paths of files dropped from the desktop (Electron no longer puts them on File objects). In the
 * browser the files are uploaded to the workspace first. Call it before the drop handler returns.
 */
export async function droppedPaths(e: React.DragEvent): Promise<string[]> {
  const files = [...e.dataTransfer.files];
  if (WEB) return files.length ? ((await ipcRenderer.invoke("upload-files", files)) as string[]) : [];
  return files
    .map((f) => {
      try {
        return webUtils.getPathForFile(f);
      } catch {
        return "";
      }
    })
    .filter(Boolean);
}

export function Dock({ onClose }: { onClose: () => void }) {
  const tab = useUi("dockTab");
  return (
    <div className="dock">
      <div className="dock-heading">
        <h2><EditorIcon name={tab} />{t(DOCK_LABEL[tab])}</h2>
        <button className="icon ghost" title={t("Close library")} aria-label={t("Close library")} onClick={onClose}><EditorIcon name="close" /></button>
      </div>
      <div className="pane">
        {tab === "media" && <MediaTab />}
        {tab === "audio" && <AudioTab />}
        {(tab === "text" || tab === "captions") && <TextTab captions={tab === "captions"} />}
        {tab !== "media" && tab !== "audio" && tab !== "text" && tab !== "captions" && <EffectsTab tab={tab} />}
      </div>
    </div>
  );
}

function MediaTab() {
  const s = useLive();
  const project = s.project!;
  const [filter, setFilter] = useState<"all" | "video" | "audio" | "image">("all");
  const [unused, setUnused] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"date_imported" | "name" | "duration" | "type">("date_imported");
  const used = useMemo(() => new Set(allElements(project).flatMap((e) => ("mediaId" in e ? [e.mediaId] : []))), [s.revision]);
  const q = query.trim().toLowerCase();
  const items = Object.values(project.media)
    .filter((m) => !m.name.startsWith("Subject mask") && !m.name.startsWith("Stabilized: ") && (filter === "all" || m.kind === filter) && (!unused || !used.has(m.id)) && (!q || m.name.toLowerCase().includes(q)))
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : sort === "duration" ? (a.durationSourceSeconds ?? 0) - (b.durationSourceSeconds ?? 0) : sort === "type" ? a.kind.localeCompare(b.kind) : a.importedAt - b.importedAt));
  const add = (m: MediaAsset, overlay = false) => void live.run("addMedia", overlay ? { mediaId: m.id, asOverlay: true, start: ui.get().playhead } : m.kind === "audio" ? { mediaId: m.id, start: ui.get().playhead, role: "music" } : { mediaId: m.id });
  const unusedCount = Object.keys(project.media).filter((id) => !used.has(id)).length;
  const isOffline = (m: MediaAsset) => !WEB && m.path && !fs.existsSync(m.path);
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void droppedPaths(e).then((files) => void (files.length && importFiles(files)));
      }}
      style={{ minHeight: "100%" }}
    >
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="primary icon-btn" onClick={() => void importFiles()}>
          <EditorIcon name="import" size={14} /><span>{t("Import")}</span>
        </button>
        <select aria-label={t("Sort media")} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} style={{ flex: 1 }}>
          <option value="date_imported">{t("Date imported")}</option>
          <option value="name">{t("Name")}</option>
          <option value="duration">{t("Duration")}</option>
          <option value="type">{t("Type")}</option>
        </select>
      </div>
      <label className="dock-search">
        <EditorIcon name="search" size={14} />
        <input type="search" aria-label={t("Search media")} placeholder={t("Search media")} value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="chips">
        {(["all", "video", "audio", "image"] as const).map((f) => (
          <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
            {f === "image" ? "Images" : f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
        <button className={unused ? "on" : ""} onClick={() => setUnused(!unused)}>
          {t("Unused")}
        </button>
        {unusedCount > 0 && (
          <button
            className="ghost danger icon-btn"
            title={t("Remove all unused media from this project")}
            onClick={() => void live.run<{ count: number }>("purgeUnusedMedia").then((r) => r && live.toast("info", `Removed ${r.count} unused item${r.count === 1 ? "" : "s"}`))}
          >
            <EditorIcon name="delete" size={13} /><span>{t("Purge")}</span>
          </button>
        )}
      </div>
      {items.length === 0 && <div className="library-empty">
        <EditorIcon name={filter === "audio" ? "audio" : "media"} />
        <span>{Object.keys(project.media).length ? t("No matching media") : t("Drop files here or click Import")}</span>
      </div>}
      {items.map((m) => (
        <div
          key={m.id}
          className="media-item"
          draggable
          onDragStart={(e) => e.dataTransfer.setData("application/x-jamcut-media", m.id)}
          onDoubleClick={() => add(m)}
          title={t("Double-click to add · drag onto the timeline · drop on a clip to replace")}
        >
          <div className="kind">
            <EditorIcon name={m.kind === "audio" ? "audio" : "media"} />
            {m.kind !== "audio" && <MediaThumbnail media={m} />}
          </div>
          <div className="info">
            <div>{m.name}</div>
            <div className="muted small">
              {isOffline(m) && <span className="offline-badge">{t("Offline")} · </span>}
              {m.kind === "image" ? `${m.width}×${m.height}` : `${fmt(m.durationSourceSeconds)}${m.width ? ` · ${m.width}×${m.height}` : ""}`}
              {used.has(m.id) ? "" : " · unused"}
            </div>
          </div>
          {isOffline(m) && (
            <button
              className="icon ghost"
              title={t("Relink missing file…")}
              aria-label={t("Relink missing file…")}
              onClick={() =>
                void ipcRenderer.invoke("pick-files", { title: `Locate ${m.name}`, multi: false }).then((files: string[]) => {
                  if (files[0]) void live.run("relinkMedia", { mediaId: m.id, path: files[0] }).then((r) => r && live.toast("info", "Media relinked"));
                })
              }
            >
              <EditorIcon name="link" size={15} />
            </button>
          )}
          <button className="icon ghost" title={t("Add to the main track")} aria-label={t("Add to the main track")} onClick={() => add(m)}>
            <EditorIcon name="plus" size={16} />
          </button>
          {m.kind !== "audio" && (
            <button className="icon ghost" title={t("Add as overlay at the playhead")} aria-label={t("Add as overlay at the playhead")} onClick={() => add(m, true)}>
              <EditorIcon name="overlay" size={16} />
            </button>
          )}
          {!used.has(m.id) && (
            <button
              className="icon ghost danger"
              title={t("Remove unused media")}
              aria-label={t("Remove unused media")}
              onClick={() => void live.run("removeMedia", { mediaId: m.id })}
            >
              <EditorIcon name="delete" size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function AudioTab() {
  const s = useLive();
  const project = s.project!;
  const [library, setLibrary] = useState<(LibraryItem & { path: string })[]>([]);
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef(new Audio());
  useEffect(() => {
    const out: (LibraryItem & { path: string })[] = [];
    for (const category of ["music", "sfx"]) {
      const dir = path.join(WORKSPACE, "brand", category);
      try {
        for (const f of fs.readdirSync(dir)) if (/\.(mp3|m4a|wav|aiff?|flac|ogg)$/i.test(f)) out.push({ id: `${category}/${f}`, name: f, category, path: path.join(dir, f) });
      } catch {
        /* folder missing */
      }
    }
    setLibrary(out);
  return () => audio.current.pause();
  }, []);
  const preview = (file: string) => {
    if (playing === file) {
      audio.current.pause();
      setPlaying(null);
      return;
    }
    audio.current.src = fileUrl(file);
    void audio.current.play();
    setPlaying(file);
  };
  const imported = Object.values(project.media).filter((m) => m.kind === "audio");
  const selectedAudio = selectedElements(s).find((e) => e.type === "audio" || e.type === "video");
  return (
    <>
      <Library
        kind="sounds"
        items={library}
        actions={!library.length && <div className="muted small">{t("Add files to {folder}.", { folder: path.join(WORKSPACE, "brand", "music") })}</div>}
      >
        {(sounds) => sounds.map((l) => (
          <div key={l.id} className="list-row">
            <button className="icon ghost" aria-label={playing === l.path ? t("Pause") : t("Play")} onClick={() => preview(l.path)}>
              <EditorIcon name={playing === l.path ? "pause" : "play"} size={14} filled />
            </button>
            <span className="grow">{l.name}</span>
            <SaveButton kind="sounds" id={l.id} name={l.name} />
            <button className="icon ghost" title={t("Add at the playhead")} aria-label={t("Add at the playhead")} onClick={() => void live.run("addMedia", { path: l.path, start: ui.get().playhead, role: l.category === "music" ? "music" : "sfx" })}>
              <EditorIcon name="plus" size={15} />
            </button>
          </div>
        ))}
      </Library>
      <div className="section-title">{t("In this project")}</div>
      {imported.map((m) => (
        <div key={m.id} className="list-row">
          <button className="icon ghost" aria-label={playing === m.path ? t("Pause") : t("Play")} onClick={() => preview(m.path)}>
            <EditorIcon name={playing === m.path ? "pause" : "play"} size={14} filled />
          </button>
          <span className="grow">{m.name}</span>
          <button className="icon ghost" aria-label={t("Add at the playhead")} onClick={() => void live.run("addMedia", { mediaId: m.id, start: ui.get().playhead, role: "music" })}>
            <EditorIcon name="plus" size={15} />
          </button>
        </div>
      ))}
      <div className="section-title">{t("Beats")}</div>
      <div className="row">
        <select value={project.beatDensity} onChange={(e) => void live.run("setBeatDensity", { density: e.target.value })}>
          {["off", "lowest", "low", "medium", "high", "extreme"].map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <button disabled={!selectedAudio} title={selectedAudio ? t("Detect beats in the selected clip") : t("Select a music clip first")} onClick={() => void live.run("audioOnsets", { elementId: selectedAudio!.id, addBeatMarkers: true })}>
          {t("Detect beats")}
        </button>
      </div>
      <div className="muted small" style={{ marginTop: 6 }}>
        {project.beatMarkers.length} beat markers. Moves and trims snap to them.
      </div>
    </>
  );
}

function TextTab({ captions }: { captions: boolean }) {
  const s = useLive();
  const features = useFeatures();
  const add = (presetId: string, text = "Your text") => void live.run("addText", { text, start: ui.get().playhead, duration: 3, presetId });
  const hasMain = mainTrack(s.project!).elementIds.length > 0;
  return (
    <>
      <div className="dock-subhead">
        <strong>{captions ? t("Caption styles") : t("Styles")}</strong>
        {!captions ? (
          <button className="ghost icon-btn" onClick={() => add("classic")}><EditorIcon name="plus" size={14} /><span>{t("Add title")}</span></button>
        ) : (
          <button
            className="ghost icon-btn"
            title={t("Import subtitles from an .srt or .vtt file")}
            onClick={() =>
              void ipcRenderer.invoke("pick-files", { title: "Import subtitles", extensions: ["srt", "vtt"], multi: false }).then((files: string[]) => {
                if (files[0]) void live.run("importSubtitles", { path: files[0] }).then((r) => r && live.toast("info", "Subtitles imported"));
              })
            }
          >
            <EditorIcon name="import" size={14} /><span>{t("Import .srt/.vtt")}</span>
          </button>
        )}
      </div>
      {!captions && <Library kind="textPresets" items={TEXT_PRESETS}>{(presets) => <div className="tiles text-style-grid">
        {presets.map((p) => {
          const st = p.data.style;
  return (
            <div key={p.id} className="with-star">
            <button className="tile text-style" onClick={() => add(p.id)} title={`Add "${p.name}" text at the playhead`}>
              <span
                style={{
                  fontFamily: fontStack(st.fontFamily),
                  fontWeight: st.fontWeight,
                  fontStyle: st.italic ? "italic" : undefined,
                  color: st.color ?? "#fff",
                  background: st.backgroundColor,
                  padding: st.backgroundColor ? "2px 6px" : undefined,
                  borderRadius: 4,
                  textTransform: st.uppercase ? "uppercase" : undefined,
                  WebkitTextStroke: st.strokeColor ? `1px ${st.strokeColor}` : undefined,
                  textShadow: st.shadowColor ? `0 0 6px ${st.shadowColor}` : undefined,
                }}
              >
                {p.name}
              </span>
            </button>
            <SaveButton kind="textPresets" id={p.id} name={p.name} />
            </div>
          );
        })}
      </div>}</Library>}
      {captions && <>
      <div className="muted small" style={{ marginBottom: 6 }}>
        {features && !features.transcription
          ? "Captions need transcription (whisper.cpp or the built-in ONNX Whisper model), which is not available on this device. Run `jamcut doctor` for setup details."
          : hasMain
            ? "Transcribes the main track (on-device) and adds captions in this style."
            : "Add a talking clip first."}
      </div>
      <Library kind="captionStyles" items={CAPTION_STYLES}>{(styles) => <div className="tiles">
        {styles.map((c) => (
          <div key={c.id} className="with-star">
          <button
            className="tile"
            onClick={() => {
              if (features && !features.transcription) return live.toast("info", "Captions need transcription (whisper.cpp or the built-in ONNX Whisper model). Run `jamcut doctor` for setup details.");
              if (!hasMain) return live.toast("info", "Add a talking clip to the main track first");
              live.toast("info", "Transcribing and adding captions…");
              void live.run("generateCaptions", { style: c.id }).then((r) => r && live.toast("info", "Captions added"));
            }}
            title={`Captions: ${c.name} (${c.data.mode})`}
          >
            <span style={{ fontFamily: fontStack(c.data.style.fontFamily), fontWeight: c.data.style.fontWeight, textTransform: c.data.style.uppercase ? "uppercase" : undefined, fontSize: 13 }}>
              word <span style={{ color: c.data.mode === "box" ? "#fff" : c.data.highlightColor, background: c.data.mode === "box" ? c.data.highlightColor : undefined, padding: "0 3px", borderRadius: 3 }}>by</span> word
            </span>
            <span className="label">{c.name}</span>
          </button>
          <SaveButton kind="captionStyles" id={c.id} name={c.name} />
          </div>
        ))}
      </div>}</Library>
      </>}
    </>
  );
}

/** Default length of an adjustment layer added by picking a look with no clip selected. */
const LOOK_LAYER_SECONDS = 5;

function EffectsTab({ tab }: { tab: Extract<DockTab, LookTab> }) {
  const s = useLive();
  const project = s.project!;
  const [picked, setPicked] = useState<string | null>(null);
  const unlocked = (e: Element) => !project.tracks.find((tr) => tr.id === e.trackId)?.locked;
  const selected = selectedElements(s);
  const takes = (e: Element) => (tab === "effects" ? "effects" in e : "color" in e);
  const targets = selected.filter(takes);
  const sel = tab === "transitions" ? selected[0] : targets[0];
  // Everything "Apply to all" reaches: the clips themselves, not the layers that grade what is below them.
  const everyClip = allElements(project).filter((e) => "color" in e && e.type !== "adjustment" && unlocked(e));
  const items = (tab === "filters" ? FILTERS_CATALOG : tab === "effects" ? EFFECTS_CATALOG : tab === "transitions" ? TRANSITIONS_CATALOG : tab === "luts" ? LUTS_CATALOG : STICKERS_CATALOG) as unknown as Look[];
  const subject = (id: string) => items.find((i) => i.id === id)?.data.requiresSubjectMask === true;
  const need = (text: string) => live.toast("info", text);
  const apply = async (id: string) => {
    if (tab === "stickers") return void live.run("addSticker", { stickerId: id, start: ui.get().playhead, duration: 3 });
    if (tab === "transitions") {
      if (!sel || !mainTrack(project).elementIds.includes(sel.id)) return need(t("Select a main-track clip first"));
      if (await live.run("addTransition", { fromElementId: sel.id, type: id })) setPicked(id);
      return;
    }
    if (subject(id)) {
      if (!sel) return need(t("Select a video clip first"));
      return void live.run("applySubjectEffect", { elementId: sel.id, effectId: id, waitSeconds: 0 }).then((r) => r && live.toast("info", "Tracking the subject… the effect appears when it finishes"));
    }
    if (tab === "luts" && id === "custom") {
      if (!sel) return need(t("Select a clip first"));
      const files = (await ipcRenderer.invoke("pick-files", { title: "Choose a .cube LUT", extensions: ["cube"], multi: false })) as string[];
      if (files[0]) void live.run("applyLUT", { elementIds: targets.map((e) => e.id), lutId: "custom", cubePath: files[0] });
      return;
    }
    const key = tab === "filters" ? "filterId" : tab === "luts" ? "lutId" : "effectId";
    if (sel) {
      if (await live.run(tab === "filters" ? "applyFilter" : tab === "luts" ? "applyLUT" : "applyEffect", { elementIds: targets.map((e) => e.id), [key]: id })) setPicked(id);
      return;
    }
    if (selected.length) return need(t("Select a clip first"));
    if (id === "none") return;
    // Nothing selected: the look goes on a layer over everything at the playhead, and that layer is
    // selected so the next pick changes it instead of stacking another one.
    const start = ui.get().playhead;
    const left = compositionDuration(project) - start;
    const layer = await live.run<{ elementId: string }>("addAdjustmentLayer", { start, duration: left > 0.5 ? Math.min(LOOK_LAYER_SECONDS, left) : LOOK_LAYER_SECONDS, [key]: id });
    if (!layer) return;
    setPicked(id);
    await live.run("setSelection", { elementIds: [layer.elementId] });
    live.toast("info", t("Added on a layer over your clips"));
  };
  const current = sel && "color" in sel ? (tab === "filters" ? sel.color.filter : tab === "luts" ? sel.color.lut : undefined) : undefined;
  const look = tab === "filters" || tab === "luts" ? current?.id : tab === "transitions" ? project.transitions.find((x) => x.fromElementId === sel?.id)?.type : (picked ?? undefined);
  const toAll = async () => {
    if (!look) return;
    if (tab === "transitions") {
      const tr = project.transitions.find((x) => x.fromElementId === sel?.id);
      return void live.run("addTransition", { everyCut: true, type: look, durationSeconds: tr?.durationSeconds, params: tr?.params, easing: tr?.easing });
    }
    if (tab === "effects") {
      // Clips that have it already keep theirs.
      const from = sel && "effects" in sel ? sel.effects.findLast((x) => x.effectId === look) : undefined;
      const ids = everyClip.filter((e) => "effects" in e && !e.effects.some((x) => x.effectId === look)).map((e) => e.id);
      if (!ids.length) return need(t("Every clip has it already"));
      return void live.run("applyEffect", { elementIds: ids, effectId: look, intensity: from?.intensity, params: from?.params, timing: from?.timing });
    }
    const elementIds = everyClip.map((e) => e.id);
    return void live.run(tab === "filters" ? "applyFilter" : "applyLUT", { elementIds, [tab === "filters" ? "filterId" : "lutId"]: look, intensity: current?.intensity, ...(current && "cubePath" in current && { cubePath: current.cubePath }) });
  };
  const hasCuts = mainTrack(project).elementIds.length > 1;
  const canApplyAll = !!look && !subject(look) && (tab === "transitions" ? hasCuts : everyClip.length > 0);
  return (
    <>
      <div className="chips">
        {(["filters", "effects", "transitions", "luts", "stickers"] as const).map((id) => (
          <button key={id} className={tab === id ? "on" : ""} aria-pressed={tab === id} onClick={() => ui.set({ dockTab: id })}>
            {t(DOCK_LABEL[id])}
          </button>
        ))}
      </div>
      {tab === "stickers" && (
        <>
          <div className="section-title" style={{ marginTop: 4 }}>{t("Shapes")}</div>
          <div className="tiles" style={{ marginBottom: 10 }}>
            {([
              ["rectangle", "Rectangle", "shapeRect", { widthNorm: 0.4, heightNorm: 0.22, fillColor: "#BC243C" }],
              ["ellipse", "Ellipse", "shapeEllipse", { widthNorm: 0.3, heightNorm: 0.3, fillColor: "#BC243C" }],
              ["line", "Line", "shapeLine", { widthNorm: 0.5, heightNorm: 0.02, fillColor: "#FFFFFF" }],
              ["scrim", "Gradient scrim", "shapeScrim", { widthNorm: 1, heightNorm: 0.4, fillColor: "#00000000", gradientToColor: "#000000CC" }],
            ] as const).map(([shape, label, icon, extra]) => (
              <button
                key={shape}
                className="tile"
                title={label}
                onClick={() => void live.run("addShape", { shape, start: ui.get().playhead, duration: 3, ...extra })}
              >
                <EditorIcon name={icon} size={20} />
                <span className="label">{label}</span>
              </button>
            ))}
          </div>
          <div className="section-title">{t("Stickers")}</div>
        </>
      )}
      <Library
        key={tab}
        kind={tab}
        items={items}
        actions={tab !== "stickers" && (
          <div className="library-target">
            <div className="muted small">
              {sel ? t("Applies to: {name}", { name: targets.length > 1 ? t("{n} clips", { n: targets.length }) : (sel.name ?? sel.type) }) : tab === "transitions" ? t("Select a clip to apply.") : t("Nothing selected: looks go on a layer over your clips.")}
            </div>
            <div className="row">
              <button className="ghost" disabled={!sel} onClick={() => void apply("none")}>{t("None")}</button>
              <button className="ghost" disabled={!canApplyAll} title={tab === "transitions" ? t("Put this transition on every cut") : t("Put this look on every clip")} onClick={() => void toAll()}>{t("Apply to all")}</button>
              {(tab === "filters" || tab === "effects") && (
                <button
                  className="icon ghost"
                  title={t("Add adjustment layer")}
                  aria-label={t("Add adjustment layer")}
                  onClick={() => void live.run("addAdjustmentLayer", { start: ui.get().playhead, duration: LOOK_LAYER_SECONDS })}
                >
                  <EditorIcon name="adjust" size={15} />
                </button>
              )}
            </div>
          </div>
        )}
      >
        {(shown) => (
          <div className="tiles">
            {shown.map((i) => {
              const star = <SaveButton kind={tab} id={i.id} name={i.name} />;
              if (tab === "stickers" || i.id === "custom") {
                return (
                  <div key={i.id} className="with-star">
                    <button className="tile" onClick={() => void apply(i.id)} title={i.name}>
                      {i.data.svgPath ? (
                        <svg viewBox="0 0 24 24" width="22" height="22">
                          <path d={i.data.svgPath} fill="white" />
                        </svg>
                      ) : (
                        <span style={{ fontWeight: 600, fontSize: 12 }}>{i.name}…</span>
                      )}
                      <span className="label">{tab === "stickers" ? i.name : groupName(i.category)}</span>
                    </button>
                    {star}
                  </div>
                );
              }
              const kind = tab === "filters" ? "filter" : tab === "transitions" ? "transition" : tab === "luts" ? "lut" : i.data.requiresSubjectMask ? "subject" : "effect";
              return (
                <PreviewTile
                  key={i.id}
                  kind={kind}
                  id={i.id}
                  name={i.name}
                  label={groupName(i.category)}
                  active={tab === "effects" ? !!sel && "effects" in sel && sel.effects.some((x) => x.effectId === i.id) : look === i.id}
                  title={kind === "subject" ? `${i.name} (follows the subject)` : i.name}
                  badge={kind === "subject" ? <span className="badge">subject</span> : undefined}
                  corner={star}
                  onPick={() => void apply(i.id)}
                />
              );
            })}
          </div>
        )}
      </Library>
    </>
  );
}
