import { useEffect, useMemo, useRef, useState } from "react";
import fs from "node:fs";
import path from "node:path";
import { ipcRenderer, webUtils } from "electron";
import { CAPTION_STYLES, EFFECTS_CATALOG, FILTERS_CATALOG, GENERATORS_CATALOG, LUTS_CATALOG, SFX_CATALOG, STICKERS_CATALOG, TEXT_PRESETS, TRANSITIONS_CATALOG, allElements, fontStack, mainTrack, type MediaAsset } from "@jamcut/core";
import { fileUrl, live, selectedElements, useFeatures, useLive, WEB, WORKSPACE } from "./live.js";
import { ui, useUi, type UiState } from "./uiStore.js";
import { PreviewTile } from "./PreviewTile.js";
import { EditorIcon } from "./EditorIcon.js";
import { MediaThumbnail } from "./TimelineFilmstrip.js";
import { t } from "./i18n.js";

type DockTab = UiState["dockTab"];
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
  const [library, setLibrary] = useState<{ name: string; path: string; group: string }[]>([]);
  const [query, setQuery] = useState("");
  const [sfxCat, setSfxCat] = useState("all");
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef(new Audio());
  useEffect(() => {
    const out: { name: string; path: string; group: string }[] = [];
    for (const [group, dir] of [
      ["Music", path.join(WORKSPACE, "brand", "music")],
      ["Sound effects", path.join(WORKSPACE, "brand", "sfx")],
    ] as const) {
      try {
        for (const f of fs.readdirSync(dir)) if (/\.(mp3|m4a|wav|aiff?|flac|ogg)$/i.test(f)) out.push({ name: f, path: path.join(dir, f), group });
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
  const previewSfx = async (sfxId: string) => {
    const key = `sfx:${sfxId}`;
    if (playing === key) {
      audio.current.pause();
      setPlaying(null);
      return;
    }
    try {
      const r = await live.call<{ path: string }>("previewSoundEffect", { sfxId });
      audio.current.src = fileUrl(r.path);
      audio.current.onended = () => setPlaying((cur) => (cur === key ? null : cur));
      void audio.current.play();
      setPlaying(key);
    } catch (e) {
      live.toast("error", (e as Error).message);
    }
  };
  const q = query.trim().toLowerCase();
  const sfxCategories = ["all", ...new Set(SFX_CATALOG.map((i) => i.category))];
  const builtinSfx = SFX_CATALOG.filter((i) => (sfxCat === "all" || i.category === sfxCat) && (!q || `${i.name} ${i.category} ${i.description ?? ""}`.toLowerCase().includes(q)));
  const imported = Object.values(project.media).filter((m) => m.kind === "audio" && (!q || m.name.toLowerCase().includes(q)));
  const selectedAudio = selectedElements(s).find((e) => e.type === "audio" || e.type === "video");
  return (
    <>
      <input placeholder={t("Search audio")} value={query} onChange={(e) => setQuery(e.target.value)} style={{ width: "100%", marginBottom: 8 }} />
      <div className="row" style={{ alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
        <div className="section-title" style={{ margin: 0 }}>{t("Built-in SFX")}</div>
        {project.transitions.length > 0 && (
          <button
            className="ghost icon-btn"
            title={t("Add matching whoosh/glitch/riser SFX on every main-track transition")}
            onClick={() => void live.run("addTransitionSfx", {}).then((r) => r && live.toast("info", "Added transition SFX"))}
          >
            <EditorIcon name="spark" size={13} /><span>{t("Auto-SFX on transitions")}</span>
          </button>
        )}
      </div>
      <div className="chips" style={{ marginBottom: 6 }}>
        {sfxCategories.map((c) => (
          <button key={c} className={sfxCat === c ? "on" : ""} aria-pressed={sfxCat === c} onClick={() => setSfxCat(c)}>
            {c === "all" ? t("All") : c}
          </button>
        ))}
      </div>
      <div style={{ maxHeight: 220, overflowY: "auto", marginBottom: 8 }}>
        {builtinSfx.map((item) => (
          <div key={item.id} className="list-row" title={item.description}>
            <button className="icon ghost" aria-label={playing === `sfx:${item.id}` ? t("Pause") : t("Play")} onClick={() => void previewSfx(item.id)}>
              <EditorIcon name={playing === `sfx:${item.id}` ? "pause" : "play"} size={14} filled />
            </button>
            <span className="grow">{item.name}</span>
            <span className="muted small" style={{ marginRight: 4 }}>{item.data.defaultDurationSeconds.toFixed(1)}s</span>
            <button className="icon ghost" title={t("Add at the playhead")} aria-label={t("Add at the playhead")} onClick={() => void live.run("addSoundEffect", { sfxId: item.id, start: ui.get().playhead })}>
              <EditorIcon name="plus" size={15} />
            </button>
          </div>
        ))}
      </div>
      {["Music", "Sound effects"].map((group) => (
        <div key={group}>
          <div className="section-title">{group}</div>
          {library.filter((l) => l.group === group && (!query || l.name.toLowerCase().includes(query.toLowerCase()))).length === 0 && (
            <div className="muted small">Add files to {path.join(WORKSPACE, "brand", group === "Music" ? "music" : "sfx")}.</div>
          )}
          {library
            .filter((l) => l.group === group && (!query || l.name.toLowerCase().includes(query.toLowerCase())))
            .map((l) => (
              <div key={l.path} className="list-row">
                <button className="icon ghost" aria-label={playing === l.path ? t("Pause") : t("Play")} onClick={() => preview(l.path)}>
                  <EditorIcon name={playing === l.path ? "pause" : "play"} size={14} filled />
                </button>
                <span className="grow">{l.name}</span>
                <button className="icon ghost" title={t("Add at the playhead")} aria-label={t("Add at the playhead")} onClick={() => void live.run("addMedia", { path: l.path, start: ui.get().playhead, role: group === "Music" ? "music" : "sfx" })}>
                  <EditorIcon name="plus" size={15} />
                </button>
              </div>
            ))}
        </div>
      ))}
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
      {!captions && <div className="tiles text-style-grid">
        {TEXT_PRESETS.map((p) => {
          const st = p.data.style;
  return (
            <button key={p.id} className="tile text-style" onClick={() => add(p.id)} title={`Add "${p.name}" text at the playhead`}>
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
          );
        })}
      </div>}
      {captions && <>
      <div className="muted small" style={{ marginBottom: 6 }}>
        {features && !features.transcription
          ? "Captions need transcription (whisper.cpp or the built-in ONNX Whisper model), which is not available on this device. Run `jamcut doctor` for setup details."
          : hasMain
            ? "Transcribes the main track (on-device) and adds captions in this style."
            : "Add a talking clip first."}
      </div>
      <div className="tiles">
        {CAPTION_STYLES.map((c) => (
          <button
            key={c.id}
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
        ))}
      </div>
      </>}
    </>
  );
}

function EffectsTab({ tab }: { tab: Extract<DockTab, "effects" | "transitions" | "filters" | "luts" | "stickers"> }) {
  const s = useLive();
  const sel = selectedElements(s)[0];
  const [cat, setCat] = useState("all");
  useEffect(() => { setCat("all"); }, [tab]);
  const need = (what: string) => live.toast("info", `Select ${what} first`);
  const rawItems =
    tab === "filters" ? FILTERS_CATALOG : tab === "effects" ? EFFECTS_CATALOG : tab === "transitions" ? TRANSITIONS_CATALOG : tab === "luts" ? LUTS_CATALOG : STICKERS_CATALOG;
  const categories = tab === "effects" || tab === "transitions" || tab === "filters" ? ["all", ...new Set(rawItems.map((i) => i.category))] : [];
  const items = categories.length && cat !== "all" ? rawItems.filter((i) => i.category === cat) : rawItems;
  const apply = (id: string) => {
    const p = s.project!;
    if (tab === "stickers") return void live.run("addSticker", { stickerId: id, start: ui.get().playhead, duration: 3 });
    if (!sel) return need(tab === "transitions" ? "a main-track clip" : "a clip");
    if (tab === "filters") return void live.run("applyFilter", { elementId: sel.id, filterId: id });
    if (tab === "luts") {
      if (id === "custom")
        return void ipcRenderer.invoke("pick-files", { title: "Choose a .cube LUT", extensions: ["cube"], multi: false }).then((f: string[]) => {
          if (f[0]) void live.run("applyLUT", { elementId: sel.id, lutId: "custom", cubePath: f[0] });
        });
      return void live.run("applyLUT", { elementId: sel.id, lutId: id });
    }
    if (tab === "transitions") {
      if (!mainTrack(p).elementIds.includes(sel.id)) return need("a main-track clip");
      return void live.run("addTransition", { fromElementId: sel.id, type: id });
    }
    const fx = EFFECTS_CATALOG.find((e) => e.id === id)!;
    if (fx.data.requiresSubjectMask) return void live.run("applySubjectEffect", { elementId: sel.id, effectId: id, waitSeconds: 0 }).then((r) => r && live.toast("info", "Tracking the subject… the effect appears when it finishes"));
    return void live.run("applyEffect", { elementId: sel.id, effectId: id });
  };
  return (
    <>
      <div className="chips">
        {(["filters", "effects", "transitions", "luts", "stickers"] as const).map((id) => (
          <button key={id} className={tab === id ? "on" : ""} aria-pressed={tab === id} onClick={() => ui.set({ dockTab: id })}>
            {t(DOCK_LABEL[id])}
          </button>
        ))}
      </div>
      {categories.length > 0 && (
        <div className="chips" style={{ marginBottom: 6 }}>
          {categories.map((c) => (
            <button key={c} className={cat === c ? "on" : ""} aria-pressed={cat === c} onClick={() => setCat(c)}>
              {c === "all" ? t("All") : c}
            </button>
          ))}
        </div>
      )}
      {tab !== "stickers" && <div className="muted small" style={{ marginBottom: 8 }}>{sel ? t("Applies to: {name}", { name: sel.name ?? sel.type }) : t("Select a clip to apply.")}</div>}
      {(tab === "filters" || tab === "effects") && (
        <div className="row" style={{ marginBottom: 8 }}>
          <button
            className="ghost icon-btn"
            style={{ width: "100%", justifyContent: "center" }}
            title={t("Add a layer that grades or applies effects to everything underneath it")}
            onClick={() => void live.run("addAdjustmentLayer", { start: ui.get().playhead, duration: 5 })}
          >
            <EditorIcon name="adjust" size={14} /><span>{t("Add adjustment layer")}</span>
          </button>
        </div>
      )}
      {tab === "stickers" && (
        <>
          <div className="section-title" style={{ marginTop: 4 }}>{t("Generators")}</div>
          <div className="tiles" style={{ marginBottom: 10 }}>
            {GENERATORS_CATALOG.map((g) => (
              <button
                key={g.id}
                className="tile"
                title={g.description ?? g.name}
                onClick={() => void live.run("addGenerator", { generatorId: g.id, start: ui.get().playhead })}
              >
                <span style={{ fontWeight: 700, fontSize: 11, color: g.data.color1 === "#000000" ? "#FFFFFF" : g.data.color1 }}>{g.name}</span>
                <span className="label">{g.category}</span>
              </button>
            ))}
          </div>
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
      <div className="tiles">
        {(items as { id: string; name: string; category: string; data: { svgPath?: string; requiresSubjectMask?: boolean } }[]).map((i) => {
          if (tab === "stickers" || i.id === "custom") {
  return (
              <button key={i.id} className="tile" onClick={() => apply(i.id)} title={i.name}>
                {i.data.svgPath ? (
                  <svg viewBox="0 0 24 24" width="22" height="22">
                    <path d={i.data.svgPath} fill="white" />
                  </svg>
                ) : (
                  <span style={{ fontWeight: 600, fontSize: 12 }}>{i.name}…</span>
                )}
                <span className="label">{i.category}</span>
              </button>
            );
          }
          const kind = tab === "filters" ? "filter" : tab === "transitions" ? "transition" : tab === "luts" ? "lut" : i.data.requiresSubjectMask ? "subject" : "effect";
          const active = sel && tab === "filters" && "color" in sel ? (sel.color.filter?.id ?? "none") === i.id : sel && tab === "luts" && "color" in sel ? (sel.color.lut?.id ?? "none") === i.id : false;
  return (
            <PreviewTile
              key={i.id}
              kind={kind}
              id={i.id}
              name={i.name}
              label={i.category}
              active={active}
              title={kind === "subject" ? `${i.name} (follows the subject)` : i.name}
              badge={kind === "subject" ? <span className="badge">subject</span> : undefined}
              onPick={() => apply(i.id)}
            />
          );
        })}
      </div>
    </>
  );
}
