import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { ipcRenderer } from "electron";
import {
  ADJUST_PRESETS,
  ASPECT_RATIOS,
  FRAME_RATES,
  COLOR_GRADE_KEYS,
  EFFECTS_CATALOG,
  FILTERS_CATALOG,
  HSL_BANDS,
  LUTS_CATALOG,
  SPEED_PRESETS,
  TEXT_ANIMATIONS,
  TOOL_PANELS,
  TRANSITIONS_CATALOG,
  WHEELS,
  evaluateKeyframes,
  mainTrack,
  sequenceUsers,
  parseEffectProperty,
  type EffectInstance,
  type Element,
  type KeyframeProperty,
  type Project,
} from "@jamcut/core";
import { live, selectedElements, useFeatures, useLive, type Features } from "./live.js";
import { ui, useUi, capturePointer, seek } from "./uiStore.js";
import { PreviewTile } from "./PreviewTile.js";
import { EditorIcon, type EditorIconName } from "./EditorIcon.js";
import { TextStylePanel } from "./TextStylePanel.js";
import type { PreviewKind } from "./thumbs.js";
import { cutToAngle } from "./multicam.js";
import { SpeakersPanel } from "./SpeakersPanel.js";
import { t } from "./i18n.js";

type Args = Record<string, unknown>;
const run = (tool: string, args: Args) => void live.run(tool, args);
const db = (gain: number) => (gain <= 0 ? -60 : 20 * Math.log10(gain));

/** A slider that previews locally and commits once, on release (one undo step per gesture). */
export function Slider(props: { label: string; value: number; min: number; max: number; step?: number; format?: (v: number) => string; onCommit: (v: number) => void; keyframed?: boolean; onKeyframe?: () => void; /** Value a double-click restores (default: 0 when in range, else the minimum). */ reset?: number }) {
  const [local, setLocal] = useState<number | null>(null);
  const inputId = useId();
  const v = local ?? props.value;
  const commit = () => {
    if (local !== null && local !== props.value) props.onCommit(local);
    setLocal(null);
  };
  return (
    <div className="field">
      <div className="field-label">
        {props.onKeyframe && (
          <button
            type="button"
            className={`kf-btn${props.keyframed ? " on" : ""}`}
            aria-label={`${props.label}: ${props.keyframed ? "add or update a keyframe at the playhead (animated)" : "add a keyframe at the playhead"}`}
            aria-pressed={!!props.keyframed}
            title={props.keyframed ? "Animated: edits set a keyframe at the playhead" : "Add a keyframe at the playhead"}
            onClick={props.onKeyframe}
          >
            ◆
          </button>
        )}
        <label htmlFor={inputId} title={props.label}>{props.label}</label>
      </div>
      <input
        id={inputId}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? (props.max - props.min) / 200}
        value={v}
        onChange={(e) => setLocal(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        onDoubleClick={() => {
          const r = props.reset ?? (props.min <= 0 && props.max >= 0 ? 0 : props.min);
          setLocal(null);
          if (r !== props.value) props.onCommit(r);
        }}
      />
      <span className="val">{props.format ? props.format(v) : Math.abs(v) >= 10 || Number.isInteger(v) ? Math.round(v) : v.toFixed(2)}</span>
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="field wide">
      <label>{label}</label>
      <div>
        <button className={value ? "on" : ""} onClick={() => onChange(!value)}>
          {value ? t("On") : t("Off")}
        </button>
      </div>
    </div>
  );
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: (string | [string, string])[]; onChange: (v: string) => void }) {
  return (
    <div className="field wide">
      <label>{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => {
          const [id, name] = typeof o === "string" ? [o, o] : o;
          return (
            <option key={id} value={id}>
              {name}
            </option>
          );
        })}
      </select>
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string | undefined; onChange: (v: string) => void }) {
  return (
    <div className="field wide">
      <label>{label}</label>
      <input type="color" value={(value ?? "#ffffff").slice(0, 7)} onChange={(e) => onChange(e.target.value.toUpperCase())} />
    </div>
  );
}

function Tiles({ items, active, onPick }: { items: { id: string; name: string }[]; active?: string; onPick: (id: string) => void }) {
  return (
    <div className="tiles">
      {items.map((i) => (
        <div key={i.id} className={`tile${active === i.id ? " active" : ""}`} onClick={() => onPick(i.id)}>
          <span style={{ fontSize: 12, fontWeight: 600, textAlign: "center" }}>{i.name}</span>
        </div>
      ))}
    </div>
  );
}

/** Tiles that show a rendered preview of what each item does (hover to see it animate). */
function PreviewTiles({ kind, items, active, onPick }: { kind: PreviewKind; items: { id: string; name: string; category?: string }[]; active?: string; onPick: (id: string) => void }) {
  return (
    <div className="tiles">
      {items.map((i) =>
        i.id === "custom" ? (
          <div key={i.id} className={`tile${active === i.id ? " active" : ""}`} onClick={() => onPick(i.id)} title={t("Choose a .cube file")}>
            <span style={{ fontSize: 12, fontWeight: 600, textAlign: "center" }}>{i.name}…</span>
          </div>
        ) : (
          <PreviewTile key={i.id} kind={kind} id={i.id} name={i.name} active={active === i.id} onPick={() => onPick(i.id)} />
        ),
      )}
    </div>
  );
}

const Title = ({ children }: { children: ReactNode }) => <div className="section-title">{children}</div>;

/** Value of a (possibly keyframed) property at the playhead. */
function propAt(el: Element, prop: KeyframeProperty, fallback: number, playhead: number) {
  return evaluateKeyframes(el.keyframes?.[prop], Math.min(Math.max(playhead - el.start, 0), el.duration), fallback);
}

export function Inspector() {
  const s = useLive();
  const activePanel = useUi("panel");
  const project = s.project!;
  const sel = selectedElements(s);

  if (sel.length === 0) return <ProjectPanel project={project} />;
  if (sel.length > 1) return <MultiPanel project={project} ids={sel.map((e) => e.id)} />;

  const el = sel[0];
  const styleAliases = ["textFont", "textPreset", "captionStyle"];
  const panels = TOOL_PANELS.filter((p) => p.data.appliesTo.includes(el.type) && !styleAliases.includes(p.id) && !HEADER_ACTIONS.includes(p.id));
  const defaultPanel = el.type === "text" || el.type === "caption" ? "textStyle" : panels[0]?.id;
  // The panel you last opened for this kind of clip; another kind's choice does not carry over
  // (grading several videos keeps Color open, but selecting a title opens its text style).
  const chosen = activePanel && panelForType.get(el.type) === activePanel ? activePanel : undefined;
  const requestedPanel = chosen ?? s.appState?.activeTool ?? panelForType.get(el.type) ?? defaultPanel;
  const panel = panels.find((p) => p.id === (styleAliases.includes(requestedPanel) ? "textStyle" : requestedPanel)) ?? panels.find((p) => p.id === defaultPanel) ?? panels[0];
  const onMain = mainTrack(project).elementIds.includes(el.id);
  const tabs = INSPECTOR_TABS.map((t) => ({ ...t, panels: panels.filter((p) => tabOf(p.id, p.category) === t.id) })).filter((t) => t.panels.length);
  const tab = tabs.find((t) => t.panels.some((p) => p.id === panel?.id)) ?? tabs[0];
  if (panel) lastPanelInTab.set(tab.id, panel.id);
  const choose = (id: string) => openPanel(el.type, id);
  const openTab = (t: (typeof tabs)[number]) => choose(t.panels.find((p) => p.id === lastPanelInTab.get(t.id))?.id ?? t.panels[0].id);
  return (
    <div className="inspector">
      <div className="head">
        <div className="inspector-head-row">
          <div className="kind">
            {el.type}
            {onMain ? " · main track" : ""}
          </div>
          <ClipActions el={el} />
        </div>
        <div className="inspector-selection-name">{el.name ?? (el.type === "text" ? el.text : "mediaId" in el ? project.media[el.mediaId]?.name ?? el.type : el.type)}</div>
        <div className="muted small">
          {el.start.toFixed(2)}s → {(el.start + el.duration).toFixed(2)}s ({el.duration.toFixed(2)}s)
        </div>
        {el.type === "video" && el.multicam && <AngleStrip el={el} project={project} />}
        {el.type === "compound" && <CompoundStrip el={el} project={project} />}
      </div>
      {tabs.length > 1 && (
        <div className="inspector-tabs" role="tablist" aria-label={t("Inspector sections")}>
          {tabs.map((t) => (
            <button key={t.id} role="tab" className={t.id === tab.id ? "on" : ""} aria-selected={t.id === tab.id} title={t.label} onClick={() => openTab(t)}>
              <EditorIcon name={t.icon} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      )}
      {tab.panels.length > 1 && (
        <div className="panel-list">
          {tab.panels.map((p) => (
            <button key={p.id} className={p.id === panel.id ? "on" : ""} aria-pressed={p.id === panel.id} onClick={() => choose(p.id)}>
              {p.id === "textStyle" ? "Style" : p.name}
            </button>
          ))}
        </div>
      )}
      <div className="pane">
        <SelectedPanel id={panel.id} el={el} project={project} onMain={onMain} />
      </div>
    </div>
  );
}

/** What a compound clip holds, and the way back to its clips. */
function CompoundStrip({ el, project }: { el: Extract<Element, { type: "compound" }>; project: Project }) {
  const seq = project.sequences?.[el.sequenceId];
  if (!seq) return null;
  const count = Object.keys(seq.elements).length;
  const others = sequenceUsers(project, seq.id).length - 1;
  return (
    <div className="angle-strip compound-strip">
      <div className="angle-strip-title">
        <EditorIcon name="layers" /> Compound clip
      </div>
      <div className="compound-strip-row">
        <span className="muted small">
          {count} {count === 1 ? "clip" : "clips"} inside{others > 0 ? ` · shared with ${others} other${others === 1 ? "" : "s"}` : ""}
        </span>
        <button title={t("Put the clips inside back on the timeline")} onClick={() => void breakApart(el.id)}>{t("Break apart")}</button>
      </div>
    </div>
  );
}

async function breakApart(elementId: string) {
  const r = await live.run<{ elementIds: string[] }>("breakApartCompoundClip", { elementId });
  if (r?.elementIds.length) void live.call("setSelection", { elementIds: r.elementIds }).catch(() => {});
}

async function groupIntoCompound(elementIds: string[]) {
  const r = await live.run<{ elementId: string }>("createCompoundClip", { elementIds });
  if (r) void live.call("setSelection", { elementIds: [r.elementId] }).catch(() => {});
}

/** Camera angles of a multicam clip: click (or press 1-9) to cut to one at the playhead. */
function AngleStrip({ el, project }: { el: Extract<Element, { type: "video" }>; project: Project }) {
  const group = project.multicams?.[el.multicam!.groupId];
  if (!group) return null;
  return (
    <div className="angle-strip" role="group" aria-label={`Camera angles of ${group.name}`}>
      <div className="angle-strip-title">
        <EditorIcon name="camera" /> Multicam · {group.name}
      </div>
      <div className="angle-buttons">
        {group.angles.map((a, i) => (
          <button
            key={a.mediaId}
            className={i === el.multicam!.angle ? "on" : ""}
            aria-pressed={i === el.multicam!.angle}
            title={`Cut to ${a.label} at the playhead${i < 9 ? ` (${i + 1})` : ""}`}
            onClick={() => void cutToAngle(i, el)}
          >
            <span className="angle-key">{i + 1}</span>
            <span className="angle-label">{a.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ClipActions({ el }: { el: Element }) {
  const elementId = el.id;
  // Re-renders only when "the playhead is inside this clip" changes, not on every frame.
  const canSplit = useSyncExternalStore(ui.subscribe, () => {
    const { playhead } = ui.get();
    return playhead > el.start && playhead < el.start + el.duration;
  });
  const canFreeze = useSyncExternalStore(ui.subscribe, () => {
    const { playhead } = ui.get();
    return playhead >= el.start - 1e-3 && playhead <= el.start + el.duration + 1e-3;
  });
  return (
    <div className="inspector-actions" role="toolbar" aria-label={t("Clip actions")}>
      <button className="icon ghost" title={t("Split at playhead")} aria-label={t("Split at playhead")} disabled={!canSplit} onClick={() => run("split", { elementId, time: ui.get().playhead })}><EditorIcon name="split" /></button>
      <button className="icon ghost" title={t("Duplicate")} aria-label={t("Duplicate")} onClick={() => run("duplicate", { elementId })}><EditorIcon name="copy" /></button>
      {el.type === "video" && el.trackId === live.state.project?.tracks[0].id && <button className="icon ghost" title={t("Freeze frame: hold the frame at the playhead for 2 s")} aria-label={t("Freeze frame")} disabled={!canFreeze} onClick={() => run("freezeFrame", { elementId, atSeconds: ui.get().playhead })}><EditorIcon name="freeze" /></button>}
      {(el.type === "video" || el.type === "image" || el.type === "audio") && <button className="icon ghost" title={t("Replace media")} aria-label={t("Replace media")} onClick={() => openPanel(el.type, "replace")}><EditorIcon name="replace" /></button>}
      <button className="icon ghost danger" title={t("Delete")} aria-label={t("Delete")} onClick={() => run("delete", { elementIds: [elementId] })}><EditorIcon name="delete" /></button>
    </div>
  );
}

/** Split, Duplicate and Delete are one-click actions in the Inspector header, not panels. */
const HEADER_ACTIONS = ["split", "duplicate", "delete"];

/** Inspector sections. Panels are grouped by their catalog category, with a few moves for clarity. */
const INSPECTOR_TABS = [
  { id: "text", label: "Text", icon: "text" },
  { id: "layout", label: "Layout", icon: "transform" },
  { id: "time", label: "Speed", icon: "speed" },
  { id: "color", label: "Color", icon: "color" },
  { id: "effects", label: "Effects", icon: "effects" },
  { id: "audio", label: "Audio", icon: "audio" },
  { id: "animate", label: "Animate", icon: "animate" },
] as const satisfies readonly { id: string; label: string; icon: EditorIconName }[];

function tabOf(panelId: string, category: string): (typeof INSPECTOR_TABS)[number]["id"] {
  if (panelId === "keyframeEasing" || panelId === "textAnimation") return "animate";
  if (panelId === "replace") return "layout";
  if (category === "captions" || category === "text") return "text";
  return (INSPECTOR_TABS.some((t) => t.id === category) ? category : "layout") as (typeof INSPECTOR_TABS)[number]["id"];
}

/** The panel last opened in each section, so switching sections back and forth keeps your place. */
const lastPanelInTab = new Map<string, string>();
/** The panel last opened for each kind of clip (video, text, audio, ...). */
const panelForType = new Map<string, string>();
function openPanel(type: string, id: string) {
  panelForType.set(type, id);
  ui.set({ panel: id });
}

function SelectedPanel(props: Omit<Parameters<typeof PanelBody>[0], "playhead">) {
  const { el, id } = props;
  // Subscribe to visible changes only. Actions that use a timestamp read it when clicked.
  useSyncExternalStore(ui.subscribe, () => {
    const { playhead } = ui.get();
    if (id === "split") return playhead > el.start && playhead < el.start + el.duration;
    if (id === "keyframeEasing" && Object.values(el.keyframes ?? {}).some((frames) => frames?.length)) return Math.round((playhead - el.start) * 100);
    if (id === "opacity" && "opacity" in el && el.keyframes?.opacity?.length) return Math.round(propAt(el, "opacity", el.opacity, playhead) * 100);
    if (id === "transform" && "transform" in el) {
      const { x, y, scale, rotationDegrees } = el.transform;
      return [
        el.keyframes?.x?.length ? Math.round(propAt(el, "x", x, playhead) * 100) : 0,
        el.keyframes?.y?.length ? Math.round(propAt(el, "y", y, playhead) * 100) : 0,
        el.keyframes?.scale?.length ? Math.round(propAt(el, "scale", scale, playhead) * 100) : 0,
        el.keyframes?.rotationDegrees?.length ? Math.round(propAt(el, "rotationDegrees", rotationDegrees, playhead)) : 0,
      ].join(",");
    }
    return null;
  });
  return <PanelBody {...props} playhead={ui.get().playhead} />;
}

function ProjectPanel({ project }: { project: Project }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [brief, setBrief] = useState(project.brief);
  useEffect(() => setBrief(project.brief), [project.brief]);
  return (
    <div className="inspector">
      <div className="head">
        <div className="inspector-heading"><EditorIcon name="inspector" /> {t("Inspector")}</div>
      </div>
      {!settingsOpen ? <div className="inspector-empty">
        <EditorIcon name="timeline" />
        <strong>{t("Select a clip")}</strong>
        <button className="ghost" onClick={() => setSettingsOpen(true)}>{t("Project settings")}</button>
      </div> : <>
      <div className="pane">
        <button className="ghost inspector-back" onClick={() => setSettingsOpen(false)}><EditorIcon name="back" /> {t("Project settings")}</button>
        <Title>{t("Canvas")}</Title>
        <Select label={t("Aspect")} value={project.canvas.aspectRatio} options={[...ASPECT_RATIOS]} onChange={(v) => run("setCanvas", { aspectRatio: v })} />
        <Select label={t("Resolution")} value={project.canvas.resolution} options={["720p", "1080p", "4K"]} onChange={(v) => run("setCanvas", { resolution: v })} />
        <Select label={t("Frame rate")} value={String(project.canvas.fps)} options={FRAME_RATES.map(String)} onChange={(v) => run("setCanvas", { fps: Number(v) })} />
        <ColorField label={t("Background")} value={project.canvas.backgroundColor} onChange={(v) => run("setCanvas", { backgroundColor: v })} />
        <Title>{t("Timeline")}</Title>
        <Toggle label={t("Magnetic main")} value={project.rippleSettings.magnetEnabled} onChange={(v) => run("setRippleTiers", { magnetEnabled: v })} />
        <Toggle label={t("Snapping")} value={project.rippleSettings.snappingEnabled} onChange={(v) => run("setRippleTiers", { snappingEnabled: v })} />
        <Toggle label={t("Ripple linked")} value={project.rippleSettings.tier1RippleEnabled} onChange={(v) => run("setRippleTiers", { tier1RippleEnabled: v })} />
        <Toggle label={t("Ripple all")} value={project.rippleSettings.tier2RippleEnabled} onChange={(v) => run("setRippleTiers", { tier2RippleEnabled: v })} />
        <Select label={t("Beat markers")} value={project.beatDensity} options={["off", "lowest", "low", "medium", "high", "extreme"]} onChange={(v) => run("setBeatDensity", { density: v })} />
        <Title>{t("Brief")}</Title>
        <textarea rows={5} style={{ width: "100%" }} placeholder={t("What this video is for (agents read this)")} value={brief} onChange={(e) => setBrief(e.target.value)} onBlur={() => brief !== project.brief && run("setBrief", { brief })} />
        <TranscriptActions />
        <SpeakersPanel />
      </div>
      </>}
    </div>
  );
}

type EditResult = { results?: { op: string; removedSeconds?: number; pauses?: number }[]; notes?: string[]; status?: string; error?: { message: string }; result?: { results?: { op: string; removedSeconds?: number }[] } };

/** Transcript-driven clean-up. Long jobs show progress and report what they did (or why they could not). */
function TranscriptActions() {
  const features = useFeatures();
  const [busy, setBusy] = useState<string | null>(null);
  const hasMain = mainTrack(useLive().project!).elementIds.length > 0;
  const summarize = (results: { op: string; removedSeconds?: number }[] | undefined) => {
    const removed = (results ?? []).reduce((s, r) => s + (r.removedSeconds ?? 0), 0);
    return removed > 0 ? `Removed ${removed.toFixed(1)} s` : "Nothing to remove";
  };
  const go = async (label: string, tool: string, args: Args) => {
    if (busy) return;
    if (!hasMain) return live.toast("info", "Add a clip to the main track first");
    setBusy(label);
    try {
      const r = await live.call<EditResult>(tool, args);
      if (r.status === "failed") live.toast("error", r.error?.message ?? `${label} failed`);
      else if (r.status === "running") live.toast("info", `${label} is still running in the background`);
      else live.toast("info", `${label}: ${summarize(r.results ?? r.result?.results)}`);
      for (const note of r.notes ?? []) if (/audio \(no transcript/.test(note)) live.toast("info", "Found the silences from the audio (no transcript needed)");
    } catch (e) {
      live.toast("error", (e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const words = !features || features.transcription;
  return (
    <>
      <Title>{t("Transcript edits")}</Title>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button disabled={!!busy} onClick={() => void go("Remove silences", "edit", { ops: [{ op: "remove_silences" }] })}>
          {t("Remove silences")}
        </button>
        <button disabled={!!busy || !words} onClick={() => void go("Remove fillers", "edit", { ops: [{ op: "remove_fillers" }] })}>
          {t("Remove fillers")}
        </button>
        <button disabled={!!busy || !words} onClick={() => void go("Remove retakes", "edit", { ops: [{ op: "remove_retakes" }] })}>
          {t("Remove retakes")}
        </button>
        <button className="primary" disabled={!!busy || !words} onClick={() => void go("Auto edit", "auto_edit", { wait_seconds: 1800 })}>
          {t("Auto edit")}
        </button>
      </div>
      {busy && <div className="muted small" style={{ marginTop: 6 }}>{busy}… (transcribing first if needed)</div>}
      {!words && (
        <div className="muted small" style={{ marginTop: 6 }}>
          {t("Fillers, retakes, captions and auto edit need whisper.cpp (whisper-cli) and a Whisper model, which are not installed. Remove silences still works: it finds the pauses in the audio.")}
        </div>
      )}
    </>
  );
}

/** A note shown in panels that need software this computer does not have. */
function Unavailable({ features, need }: { features: Features | null; need: keyof Features }) {
  if (!features || features[need]) return null;
  const text = {
    vision: "Subject detection is not available on this computer.",
    speech: process.platform === "win32" ? "No Windows voice is available (System.Speech could not be loaded)." : "Text to speech needs eSpeak NG on Linux (sudo apt install espeak-ng), then restart the app.",
    transcription: "This needs whisper.cpp (whisper-cli) and a Whisper model.",
  }[need];
  return <div className="muted small" style={{ marginBottom: 8, color: "var(--accent)" }}>{text}</div>;
}

function MultiPanel({ project, ids }: { project: Project; ids: string[] }) {
  const media = ids.filter((id) => ["video", "image"].includes(project.elements[id]?.type));
  const videos = ids.filter((id) => project.elements[id]?.type === "video");
  const grouping = ids.filter((id) => project.elements[id]);
  const selectedCaption = project.elements[ids[0]];
  const allSelectedAreCaptions = selectedCaption?.type === "caption" && ids.every((id) => project.elements[id]?.type === "caption");
  return (
    <div className="inspector">
      <div className="head">
        <div className="kind">{t("Selection")}</div>
        <div style={{ fontWeight: 600, marginTop: 2 }}>{ids.length} items</div>
      </div>
      <div className="pane">
        {allSelectedAreCaptions && <TextStylePanel element={selectedCaption} selectedIds={ids} captionIds={Object.values(project.elements).filter((item) => item.type === "caption").map((item) => item.id)} />}
        <div className="row" style={{ flexWrap: "wrap" }}>
          <button onClick={() => run("splitAt", { times: [ui.get().playhead], elementIds: ids })}>{t("Split at playhead")}</button>
          {media.length === 2 && <button onClick={() => run("splitScreen", { elementIds: media })}>{t("Split screen")}</button>}
          {grouping.length === ids.length && <button title={t("Group these clips into one compound clip you can move, trim, grade and reuse as one")} onClick={() => void groupIntoCompound(ids)}>{t("Group into compound clip")}</button>}
          {videos.length >= 2 && videos.length <= 16 && <button title={t("Sync these clips by their sound and make one multicam clip you can cut between")} onClick={() => void createMulticamFrom(videos)}>{t("Create multicam")}</button>}
          <button onClick={() => run("delete", { elementIds: ids })}>{t("Delete")}</button>
        </div>
      </div>
    </div>
  );
}

async function createMulticamFrom(elementIds: string[]) {
  live.toast("info", "Syncing the angles by sound…");
  const r = await live.run<{ status: string; error?: { message: string }; result?: { videoElementId: string; warnings?: string[] } }>("createMulticam", { elementIds, waitSeconds: 600 });
  if (!r) return;
  if (r.status === "failed") return live.toast("error", r.error?.message ?? "Could not make a multicam clip");
  if (r.status !== "done" || !r.result) return;
  if (r.result.warnings?.length) live.toast("info", r.result.warnings[0]);
  else live.toast("info", "Multicam ready: press 1-9 to cut between angles");
  void live.call("setSelection", { elementIds: [r.result.videoElementId] }).catch(() => {});
}

/** Stabilize jobs still running, by element, so the panel picks their progress back up. */
const stabilizeJobs = new Map<string, string>();

interface JobView {
  jobId: string;
  status: "running" | "done" | "failed" | "cancelled";
  progress: number;
  message?: string;
  error?: { message: string };
  result?: { method?: string };
}

function StabilizePanel({ el }: { el: Extract<Element, { type: "video" }> }) {
  const on = !!el.stabilization;
  const [strength, setStrength] = useState(el.stabilization?.strength ?? 50);
  const [job, setJob] = useState<JobView | null>(null);
  useEffect(() => setStrength(el.stabilization?.strength ?? 50), [el.id, el.stabilization?.strength]);
  useEffect(() => {
    let alive = true;
    const follow = async (jobId: string) => {
      for (;;) {
        let view: JobView;
        try {
          view = await live.call<JobView>("jobStatus", { jobId, waitSeconds: 1 });
        } catch {
          stabilizeJobs.delete(el.id);
          return alive && setJob(null);
        }
        if (!alive) return;
        if (view.status === "running") {
          setJob(view);
          continue;
        }
        stabilizeJobs.delete(el.id);
        setJob(null);
        if (view.status === "failed") live.toast("error", view.error?.message ?? "Stabilizing failed");
        else if (view.status === "done") live.toast("info", view.result?.method === "deshake" ? "Stabilized (basic mode: this FFmpeg has no vid.stab)" : "Stabilized");
        return;
      }
    };
    const running = stabilizeJobs.get(el.id);
    if (running) {
      setJob({ jobId: running, status: "running", progress: 0 });
      void follow(running);
    }
    const onStart = (e: Event) => {
      const { elementId, jobId } = (e as CustomEvent<{ elementId: string; jobId: string }>).detail;
      if (elementId === el.id) void follow(jobId);
    };
    window.addEventListener("jamcut-stabilize", onStart);
    return () => {
      alive = false;
      window.removeEventListener("jamcut-stabilize", onStart);
    };
  }, [el.id]);
  const start = async (value: number) => {
    try {
      const view = await live.call<JobView>("stabilizeClip", { elementId: el.id, strength: value, waitSeconds: 0 });
      if (view.status === "failed") return live.toast("error", view.error?.message ?? "Stabilizing failed");
      stabilizeJobs.set(el.id, view.jobId);
      setJob(view);
      window.dispatchEvent(new CustomEvent("jamcut-stabilize", { detail: { elementId: el.id, jobId: view.jobId } }));
    } catch (e) {
      live.toast("error", (e as Error).message);
    }
  };
  const busy = !!job;
  return (
    <>
      <div className="muted small">{t("Smooths out camera shake. Stronger settings follow the shake less closely and zoom in a little more to hide the edges.")}</div>
      <Toggle label={t("Stabilize")} value={on || busy} onChange={(v) => (v ? void start(strength) : busy ? undefined : run("stabilizeClip", { elementId: el.id, off: true }))} />
      <Slider label={t("Strength")} value={strength} min={0} max={100} step={1} reset={50} format={(v) => String(Math.round(v))} onCommit={(v) => {
        setStrength(v);
        if (on && !busy) void start(v);
      }} />
      {busy && (
        <div className="stabilize-progress" role="status">
          <progress aria-label={t("Stabilizing")} max={1} value={job.progress} />
          <span className="muted small">{job.message ?? "Starting"} · {Math.round(job.progress * 100)}%</span>
        </div>
      )}
    </>
  );
}

function PanelBody({ id, el, project, playhead, onMain }: { id: string; el: Element; project: Project; playhead: number; onMain: boolean }) {
  const features = useFeatures();
  const noVision = !!features && !features.vision;
  const elementId = el.id;
  const call = (tool: string, args: Args = {}) => run(tool, { elementId, ...args });
  const isKeyframed = (prop: KeyframeProperty) => Boolean(el.keyframes?.[prop]?.length);
  const addKf = (prop: KeyframeProperty, fallback: number) => () => {
    const time = ui.get().playhead;
    call("setTransformKeyframe", { property: prop, time, value: propAt(el, prop, fallback, time) });
  };

  switch (id) {
    case "transform": {
      if (!("transform" in el)) return null;
      const tr = el.transform;
      const x = propAt(el, "x", tr.x, playhead);
      const y = propAt(el, "y", tr.y, playhead);
      const sc = propAt(el, "scale", tr.scale, playhead);
      const rot = propAt(el, "rotationDegrees", tr.rotationDegrees, playhead);
      const set = (prop: KeyframeProperty, v: number) => call("setTransform", { [prop]: v, ...(isKeyframed(prop) ? { time: ui.get().playhead } : {}) });
      return (
        <>
          <Slider reset={0.5} label={t("Position X")} value={x} min={-0.5} max={1.5} onCommit={(v) => set("x", v)} keyframed={isKeyframed("x")} onKeyframe={addKf("x", tr.x)} />
          <Slider reset={0.5} label={t("Position Y")} value={y} min={-0.5} max={1.5} onCommit={(v) => set("y", v)} keyframed={isKeyframed("y")} onKeyframe={addKf("y", tr.y)} />
          <Slider reset={1} label={t("Scale")} value={sc} min={0.05} max={5} format={(v) => `${Math.round(v * 100)}%`} onCommit={(v) => set("scale", v)} keyframed={isKeyframed("scale")} onKeyframe={addKf("scale", tr.scale)} />
          <Slider label={t("Rotation")} value={rot} min={-180} max={180} step={1} format={(v) => `${Math.round(v)}°`} onCommit={(v) => set("rotationDegrees", v)} keyframed={isKeyframed("rotationDegrees")} onKeyframe={addKf("rotationDegrees", tr.rotationDegrees)} />
          {(el.type === "video" || el.type === "image") && <Select label={t("Fit")} value={tr.fit} options={["cover", "contain"]} onChange={(v) => call("setTransform", { fit: v })} />}
          {el.type === "text" && (
            <div className="row" style={{ flexWrap: "wrap", marginTop: 8 }}>
              {["top", "upperThird", "center", "lowerThird", "bottom"].map((p) => (
                <button key={p} onClick={() => call("setTextPosition", { preset: p })}>
                  {p.replace(/([A-Z])/g, " $1").toLowerCase()}
                </button>
              ))}
            </div>
          )}
          <div className="row" style={{ marginTop: 10 }}>
            <button onClick={() => call("setTransform", { x: 0.5, y: 0.5, scale: 1, rotationDegrees: 0 })}>{t("Reset")}</button>
          </div>
        </>
      );
    }
    case "crop": {
      if (el.type !== "video" && el.type !== "image") return null;
      const c = el.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
      const set = (k: keyof typeof c, v: number) => call("setCrop", { ...c, [k]: v });
      return (
        <>
          {(["left", "top", "right", "bottom"] as const).map((k) => (
            <Slider key={k} label={k[0].toUpperCase() + k.slice(1)} value={c[k]} min={0} max={0.9} format={(v) => `${Math.round(v * 100)}%`} onCommit={(v) => set(k, v)} />
          ))}
          <div className="row" style={{ marginTop: 8 }}>
            <button onClick={() => ui.set({ cropping: el.id })} title={t("Drag the edges and corners on the preview (or double-click the clip)")}>{t("Crop on preview")}</button>
            <button onClick={() => call("clearCrop")}>{t("Clear crop")}</button>
          </div>
        </>
      );
    }
    case "mask": {
      if (!("mask" in el)) return null;
      const m = el.mask;
      const set = (patch: Args) => call("setMask", patch);
      return (
        <>
          <Select label={t("Shape")} value={m.type} options={["none", "rectangle", "ellipse", "line", "shutter"]} onChange={(v) => set({ type: v })} />
          {m.type !== "none" && (
            <>
              <Slider reset={0.5} label={t("Center X")} value={m.centerX} min={0} max={1} onCommit={(v) => set({ centerX: v })} />
              <Slider reset={0.5} label={t("Center Y")} value={m.centerY} min={0} max={1} onCommit={(v) => set({ centerY: v })} />
              <Slider reset={0.6} label={t("Width")} value={m.sizeW} min={0} max={1.5} onCommit={(v) => set({ sizeW: v })} />
              <Slider reset={0.6} label={t("Height")} value={m.sizeH} min={0} max={1.5} onCommit={(v) => set({ sizeH: v })} />
              <Slider label={t("Rotation")} value={m.rotation} min={-180} max={180} step={1} onCommit={(v) => set({ rotation: v })} />
              <Slider label={t("Feather")} value={m.feather} min={0} max={1} onCommit={(v) => set({ feather: v })} />
              <Slider label={t("Corners")} value={m.cornerRadius} min={0} max={1} onCommit={(v) => set({ cornerRadius: v })} />
              <Toggle label={t("Invert")} value={m.invert} onChange={(v) => set({ invert: v })} />
            </>
          )}
        </>
      );
    }
    case "flip":
      if (el.type !== "video" && el.type !== "image") return null;
      return (
        <>
          <Toggle label={t("Horizontal")} value={el.flip.horizontal} onChange={(v) => call("setFlip", { horizontal: v })} />
          <Toggle label={t("Vertical")} value={el.flip.vertical} onChange={(v) => call("setFlip", { vertical: v })} />
        </>
      );
    case "opacity": {
      if (!("opacity" in el)) return null;
      const o = propAt(el, "opacity", el.opacity, playhead);
      return <Slider reset={1} label={t("Opacity")} value={o} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onCommit={(v) => (isKeyframed("opacity") ? call("setTransformKeyframe", { property: "opacity", time: ui.get().playhead, value: v }) : call("setOpacity", { opacity: v }))} keyframed={isKeyframed("opacity")} onKeyframe={addKf("opacity", el.opacity)} />;
    }
    case "blend":
      if (!("blendMode" in el)) return null;
      return <Select label={t("Blend mode")} value={el.blendMode} options={["normal", "multiply", "screen", "overlay", "darken", "lighten", "colorDodge", "colorBurn", "softLight", "hardLight", "difference", "add"]} onChange={(v) => call("setBlendMode", { blendMode: v })} />;
    case "splitScreen":
      return (
        <>
          <div className="muted small">{t("Stacks this clip with the clip selected next to it (or duplicates it) in a two-panel vertical layout.")}</div>
          <div className="row" style={{ marginTop: 8 }}>
            <button onClick={() => run("splitScreen", { elementIds: [elementId], background: "blur" })}>{t("Stack (blur)")}</button>
            <button onClick={() => run("splitScreen", { elementIds: [elementId], background: "solid" })}>{t("Stack (solid)")}</button>
          </div>
        </>
      );
    case "autoReframe":
      return (
        <>
          <Unavailable features={features} need="vision" />
          <div className="muted small">{t("Tracks faces and people to keep them in frame for the project aspect.")}</div>
          <div className="row" style={{ marginTop: 8, flexWrap: "wrap" }}>
            <button className="primary" disabled={noVision} onClick={() => run("autoReframe", { elementIds: [elementId], mode: "follow" })}>
              {t("Follow subject")}
            </button>
            <button disabled={noVision} onClick={() => run("autoReframe", { elementIds: [elementId], mode: "static" })}>{t("Static")}</button>
            <button disabled={noVision} onClick={() => run("autoReframe", { elementIds: [elementId], splitTwoSpeakers: true })}>{t("Two speakers")}</button>
          </div>
        </>
      );
    case "stabilize":
      return el.type === "video" ? <StabilizePanel el={el} /> : null;
    case "speed": {
      if (el.type !== "video" && el.type !== "audio") return null;
      const rate = el.speed.mode === "constant" ? el.speed.rate : 1;
      return (
        <>
          <Slider reset={1} label={t("Speed")} value={rate} min={0.1} max={10} step={0.05} format={(v) => `${v.toFixed(2)}×`} onCommit={(v) => call("setSpeed", { rate: v })} />
          <div className="row" style={{ flexWrap: "wrap" }}>
            {[0.5, 1, 1.5, 2, 4].map((r) => (
              <button key={r} className={rate === r && el.speed.mode === "constant" ? "on" : ""} onClick={() => call("setSpeed", { rate: r })}>
                {r}×
              </button>
            ))}
          </div>
        </>
      );
    }
    case "speedCurve":
      if (el.type !== "video" && el.type !== "audio") return null;
      return (
        <Tiles
          items={[{ id: "none", name: "None" }, ...SPEED_PRESETS.map((p) => ({ id: p, name: p.replace("_", " ").toLowerCase() }))]}
          active={el.speed.mode === "curve" ? (el.speed as { preset?: string }).preset ?? "custom" : "none"}
          onPick={(p) => (p === "none" ? call("setSpeed", { rate: 1 }) : call("setSpeedCurve", { preset: p }))}
        />
      );
    case "reverse":
      if (el.type !== "video" && el.type !== "audio") return null;
      return (
        <>
          <Toggle label={t("Reverse")} value={el.reversed} onChange={(v) => call("setReversed", { reversed: v })} />
          {el.type === "video" && el.reverseStatus === "pending" && <div className="muted small">{t("Preparing reversed media…")}</div>}
        </>
      );
    case "split":
      return (
        <button className="primary" onClick={() => call("split", { time: ui.get().playhead })} disabled={playhead <= el.start || playhead >= el.start + el.duration}>
          {t("Split at playhead")}
        </button>
      );
    case "duplicate":
      return <button onClick={() => call("duplicate")}>{t("Duplicate")}</button>;
    case "delete":
      return <button onClick={() => run("delete", { elementIds: [elementId] })}>{t("Delete")}</button>;
    case "replace":
      return (
        <button
          onClick={() =>
            void ipcRenderer.invoke("pick-files", { multi: false }).then((f: string[]) => {
              if (f[0]) call("replaceElementMedia", { path: f[0] });
            })
          }
        >
          {t("Replace media…")}
        </button>
      );
    case "keyframeEasing":
      return <KeyframesPanel el={el} playhead={playhead} />;
    case "volume": {
      if (el.type !== "video" && el.type !== "audio") return null;
      return (
        <>
          <Slider label={t("Volume")} value={db(el.volume)} min={-60} max={20} step={0.5} format={(v) => `${v.toFixed(1)} dB`} onCommit={(v) => call("setSound", { volumeDb: v })} />
          <Toggle label={t("Mute")} value={el.muted} onChange={(v) => call("setSound", { muted: v })} />
        </>
      );
    }
    case "voiceEnhance":
    case "noiseReduction": {
      if (el.type !== "video" && el.type !== "audio") return null;
      const ve = el.voiceEnhance;
      return (
        <>
          <Toggle label={t("Enabled")} value={ve.enabled} onChange={(v) => call("setVoiceEnhance", { enabled: v })} />
          <Slider label={t("Reduce noise")} value={ve.reduceNoise} min={0} max={100} step={1} onCommit={(v) => call("setVoiceEnhance", { reduceNoise: v, enabled: true })} />
          {id === "voiceEnhance" && <Slider label={t("Enhance voice")} value={ve.enhanceVoice} min={0} max={100} step={1} onCommit={(v) => call("setVoiceEnhance", { enhanceVoice: v, enabled: true })} />}
        </>
      );
    }
    case "fade":
      if (el.type !== "video" && el.type !== "audio") return null;
      return (
        <>
          <Slider label={t("Fade in")} value={el.fadeInSeconds} min={0} max={Math.min(10, el.duration)} step={0.05} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => call("setFade", { fadeInSeconds: v })} />
          <Slider label={t("Fade out")} value={el.fadeOutSeconds} min={0} max={Math.min(10, el.duration)} step={0.05} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => call("setFade", { fadeOutSeconds: v })} />
        </>
      );
    case "ducking":
      if (el.type !== "audio") return null;
      return (
        <>
          <Toggle label={t("Duck under voice")} value={el.ducking.enabled} onChange={(v) => call("setDucking", { enabled: v })} />
          <Slider reset={-12} label={t("Amount")} value={el.ducking.amountDb} min={-40} max={0} step={0.5} format={(v) => `${v.toFixed(1)} dB`} onCommit={(v) => call("setDucking", { amountDb: v, enabled: true })} />
          <Slider reset={0.2} label={t("Attack")} value={el.ducking.attackSeconds} min={0} max={2} step={0.01} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => call("setDucking", { attackSeconds: v })} />
          <Slider reset={0.4} label={t("Release")} value={el.ducking.releaseSeconds} min={0} max={3} step={0.01} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => call("setDucking", { releaseSeconds: v })} />
        </>
      );
    case "extractAudio":
      if (el.type !== "video") return null;
      return el.audioDetached ? <div className="muted small">{t("Audio already extracted.")}</div> : <button onClick={() => call("extractAudio")}>{t("Extract audio")}</button>;
    case "beats":
      return (
        <>
          <button className="primary" onClick={() => call("audioOnsets", { addBeatMarkers: true })}>
            {t("Detect beats")}
          </button>
          <Select label={t("Density")} value={project.beatDensity} options={["off", "lowest", "low", "medium", "high", "extreme"]} onChange={(v) => run("setBeatDensity", { density: v })} />
          <button onClick={() => run("addBeatMarker", { time: ui.get().playhead })}>{t("Add marker at playhead")}</button>
          <div className="muted small" style={{ marginTop: 6 }}>
            {project.beatMarkers.length} markers
          </div>
        </>
      );
    case "adjust": {
      if (!("color" in el)) return null;
      const g = el.color.grade;
      return (
        <>
          {COLOR_GRADE_KEYS.map((k) => {
            const prop = `grade.${k}` as const;
            return (
              <Slider
                key={k}
                label={k[0].toUpperCase() + k.slice(1)}
                value={propAt(el, prop, g[k], playhead)}
                min={k === "fade" ? 0 : -100}
                max={100}
                step={1}
                onCommit={(v) => (isKeyframed(prop) ? call("setTransformKeyframe", { property: prop, time: ui.get().playhead, value: v }) : call("setColorGrade", { [k]: v }))}
                keyframed={isKeyframed(prop)}
                onKeyframe={addKf(prop, g[k])}
              />
            );
          })}
          <button onClick={() => call("setColorGrade", { reset: true })}>{t("Reset")}</button>
        </>
      );
    }
    case "adjustPresets":
      return <PreviewTiles kind="adjust" items={ADJUST_PRESETS} onPick={(p) => call("setColorGrade", { presetId: p })} />;
    case "colorWheels": {
      if (!("color" in el)) return null;
      return (
        <>
          {WHEELS.map((w) => (
            <div key={w}>
              <Title>{w}</Title>
              <Slider label={t("Hue")} value={el.color.wheels[w].hue} min={0} max={360} step={1} format={(v) => `${Math.round(v)}°`} onCommit={(v) => call("setColorWheel", { wheel: w, hue: v })} />
              <Slider label={t("Intensity")} value={el.color.wheels[w].intensity} min={0} max={100} step={1} onCommit={(v) => call("setColorWheel", { wheel: w, intensity: v })} />
            </div>
          ))}
        </>
      );
    }
    case "hsl":
      if (!("color" in el)) return null;
      return <HslPanel hsl={el.color.hsl} call={call} />;
    case "curves":
      if (!("color" in el)) return null;
      return <CurvesPanel points={el.color.curves} onCommit={(channel, points) => call("setCurve", { channel, points })} />;
    case "filters": {
      if (!("color" in el)) return null;
      const f = el.color.filter;
      return (
        <>
          {f && <Slider reset={100} label={t("Intensity")} value={f.intensity} min={0} max={100} step={1} onCommit={(v) => call("applyFilter", { filterId: f.id, intensity: v })} />}
          <PreviewTiles kind="filter" items={FILTERS_CATALOG} active={f?.id ?? "none"} onPick={(p) => call("applyFilter", { filterId: p })} />
        </>
      );
    }
    case "lut": {
      if (!("color" in el)) return null;
      const l = el.color.lut;
      return (
        <>
          {l && <Slider reset={100} label={t("Intensity")} value={l.intensity} min={0} max={100} step={1} onCommit={(v) => call("applyLUT", { lutId: l.id, ...(l.cubePath ? { cubePath: l.cubePath } : {}), intensity: v })} />}
          <PreviewTiles
            kind="lut"
            items={[{ id: "none", name: "None" }, ...LUTS_CATALOG]}
            active={l?.id ?? "none"}
            onPick={(p) =>
              p === "custom"
                ? void ipcRenderer.invoke("pick-files", { extensions: ["cube"], multi: false }).then((f: string[]) => f[0] && call("applyLUT", { lutId: "custom", cubePath: f[0] }))
                : call("applyLUT", { lutId: p })
            }
          />
        </>
      );
    }
    case "effects":
      if (!("effects" in el)) return null;
      return <EffectsPanel el={el} call={call} playhead={playhead} />;
    case "transitions": {
      const next = project.transitions.find((t) => t.fromElementId === elementId);
      if (!onMain) return <div className="muted small">{t("Transitions go between main-track clips.")}</div>;
      return (
        <>
          {next && (
            <>
              <Slider reset={0.5} label={t("Duration")} value={next.durationSeconds} min={0.1} max={2} step={0.05} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => call("addTransition", { fromElementId: elementId, type: next.type, durationSeconds: v })} />
              <button onClick={() => run("addTransition", { fromElementId: elementId, type: "none" })}>{t("Remove")}</button>
            </>
          )}
          <PreviewTiles kind="transition" items={TRANSITIONS_CATALOG} active={next?.type ?? "none"} onPick={(t) => run("addTransition", { fromElementId: elementId, type: t })} />
        </>
      );
    }
    case "cutout":
      return (
        <>
          <Unavailable features={features} need="vision" />
          <div className="muted small">{t("Lift the person or subject at the playhead into a sticker, or track it for the rest of the clip.")}</div>
          <div className="row" style={{ marginTop: 8, flexWrap: "wrap" }}>
            <button className="primary" disabled={noVision} onClick={() => call("addStickerFromCutout", { time: ui.get().playhead, kind: "person" })}>
              {t("Cut out person")}
            </button>
            <button disabled={noVision} onClick={() => call("addStickerFromCutout", { time: ui.get().playhead, kind: "subject" })}>{t("Cut out subject")}</button>
            <button disabled={noVision} onClick={() => call("trackObject", { target: "person" })}>{t("Track person")}</button>
          </div>
        </>
      );
    case "subjectEffect":
      return (
        <>
          <Unavailable features={features} need="vision" />
          <PreviewTiles
            kind="subject"
            items={EFFECTS_CATALOG.filter((e) => e.data.requiresSubjectMask)}
            onPick={(fx) =>
              noVision
                ? live.toast("info", "Subject effects need Apple's Vision framework (macOS)")
                : void live.run("applySubjectEffect", { elementId, effectId: fx, waitSeconds: 0 }).then((r) => r && live.toast("info", "Tracking the subject… the effect appears when it finishes"))
            }
          />
        </>
      );
    case "textEdit":
      if (el.type !== "text") return null;
      return <TextEdit key={el.id} text={el.text} onCommit={(text) => call("editText", { text })} />;
    case "textStyle":
      if (el.type !== "text" && el.type !== "caption") return null;
      return <TextStylePanel element={el} captionIds={el.type === "caption" ? Object.values(project.elements).filter((item) => item.type === "caption").map((item) => item.id) : []} />;
    case "textAnimation": {
      if (el.type !== "text") return null;
      return (
        <>
          {(["in", "out", "loop"] as const).map((slot) => (
            <Select
              key={slot}
              label={slot === "in" ? "In" : slot === "out" ? "Out" : "Loop"}
              value={el.animation[slot]?.id ?? "none"}
              options={[["none", "None"], ...TEXT_ANIMATIONS.filter((a) => a.data.slot === slot).map((a) => [a.id, a.name] as [string, string])]}
              onChange={(v) => call("setTextAnimation", { [slot]: { id: v } })}
            />
          ))}
        </>
      );
    }
    case "textToSpeech":
      if (el.type !== "text") return null;
      return (
        <>
          <Unavailable features={features} need="speech" />
          {(!features || features.speech) && <TtsPanel onSpeak={(voice, rate) => call("applyTextToSpeech", { ...(voice ? { voice } : {}), rate })} />}
        </>
      );
    case "captionsTranscript":
      if (el.type !== "caption") return null;
      return <CaptionWords el={el} />;
    default:
      return <div className="muted small">{t("No controls for this panel.")}</div>;
  }
}

function HslPanel({ hsl, call }: { hsl: Record<(typeof HSL_BANDS)[number], { hue: number; saturation: number; luminance: number }>; call: (tool: string, args: Args) => void }) {
  const [band, setBand] = useState<(typeof HSL_BANDS)[number]>("red");
  const b = hsl[band];
  return (
    <>
      <div className="chips">
        {HSL_BANDS.map((h) => (
          <button key={h} className={band === h ? "on" : ""} onClick={() => setBand(h)}>
            {h}
          </button>
        ))}
      </div>
      <Slider label={t("Hue")} value={b.hue} min={-100} max={100} step={1} onCommit={(v) => call("setHSL", { band, hue: v })} />
      <Slider label={t("Saturation")} value={b.saturation} min={-100} max={100} step={1} onCommit={(v) => call("setHSL", { band, saturation: v })} />
      <Slider label={t("Luminance")} value={b.luminance} min={-100} max={100} step={1} onCommit={(v) => call("setHSL", { band, luminance: v })} />
    </>
  );
}

/** Drag the points of a tone curve; click empty space to add, double-click a point to remove. */
function CurvesPanel({ points, onCommit }: { points: Record<"luma" | "red" | "green" | "blue", { x: number; y: number }[]>; onCommit: (channel: string, pts: { x: number; y: number }[]) => void }) {
  const [channel, setChannel] = useState<"luma" | "red" | "green" | "blue">("luma");
  const [drag, setDrag] = useState<{ x: number; y: number }[] | null>(null);
  const [idx, setIdx] = useState(-1);
  const pts = drag ?? points[channel];
  const S = 240;
  const color = { luma: "#ffffff", red: "#ff5a5a", green: "#5aff7a", blue: "#5a9bff" }[channel];
  const pos = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)) };
  };
  return (
    <>
      <div className="chips">
        {(["luma", "red", "green", "blue"] as const).map((c) => (
          <button key={c} className={channel === c ? "on" : ""} onClick={() => setChannel(c)}>
            {c}
          </button>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${S} ${S}`}
        style={{ width: "100%", aspectRatio: "1", background: "#19161a", borderRadius: 8, touchAction: "none" }}
        onPointerDown={(e) => {
          const p = pos(e);
          let i = pts.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.05);
          let next = [...pts];
          if (i < 0) {
            next = [...pts, p].sort((a, b) => a.x - b.x);
            i = next.indexOf(p);
          }
          capturePointer(e.currentTarget, e.pointerId);
          setDrag(next);
          setIdx(i);
        }}
        onPointerMove={(e) => {
          if (!drag || idx < 0) return;
          const p = pos(e);
          const next = [...drag];
          const lo = idx > 0 ? next[idx - 1].x + 0.01 : 0;
          const hi = idx < next.length - 1 ? next[idx + 1].x - 0.01 : 1;
          next[idx] = { x: Math.min(hi, Math.max(lo, p.x)), y: p.y };
          setDrag(next);
        }}
        onPointerUp={() => {
          if (drag) onCommit(channel, drag);
          setDrag(null);
          setIdx(-1);
        }}
        onDoubleClick={(e) => {
          const p = pos(e as unknown as React.PointerEvent<SVGSVGElement>);
          const i = points[channel].findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.05);
          if (i > 0 && i < points[channel].length - 1) onCommit(channel, points[channel].filter((_, j) => j !== i));
        }}
      >
        {[0.25, 0.5, 0.75].map((g) => (
          <g key={g} stroke="#2f292d">
            <line x1={g * S} y1={0} x2={g * S} y2={S} />
            <line x1={0} y1={g * S} x2={S} y2={g * S} />
          </g>
        ))}
        <line x1={0} y1={S} x2={S} y2={0} stroke="#3a3237" strokeDasharray="4 4" />
        <polyline fill="none" stroke={color} strokeWidth={2} points={pts.map((p) => `${p.x * S},${(1 - p.y) * S}`).join(" ")} />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x * S} cy={(1 - p.y) * S} r={5} fill={i === idx ? color : "#0f0c0e"} stroke={color} strokeWidth={2} />
        ))}
      </svg>
      <button style={{ marginTop: 8 }} onClick={() => onCommit(channel, [{ x: 0, y: 0 }, { x: 1, y: 1 }])}>
        Reset {channel}
      </button>
    </>
  );
}

function EffectsPanel({ el, call, playhead }: { el: Extract<Element, { effects: unknown }>; call: (tool: string, args: Args) => void; playhead: number }) {
  const eyedropper = useUi("eyedropper");
  /** Slider props for an effect setting that can change over time (◆ adds a keyframe at the playhead). */
  const animated = (fx: EffectInstance, param: string, stored: number, set: (v: number) => void) => {
    const prop = `effect.${fx.instanceId}.${param}` as const;
    const keyed = Boolean(el.keyframes?.[prop]?.length);
    return {
      value: propAt(el, prop, stored, playhead),
      keyframed: keyed,
      onKeyframe: () => {
        const time = ui.get().playhead;
        run("setTransformKeyframe", { elementId: el.id, property: prop, time, value: propAt(el, prop, stored, time) });
      },
      onCommit: (v: number) => (keyed ? run("setTransformKeyframe", { elementId: el.id, property: prop, time: ui.get().playhead, value: v }) : set(v)),
    };
  };
  return (
    <>
      {el.effects.map((fx) => {
        const def = EFFECTS_CATALOG.find((e) => e.id === fx.effectId);
        return (
          <div key={fx.instanceId} style={{ borderBottom: "1px solid var(--line)", paddingBottom: 6, marginBottom: 6 }}>
            <div className="row">
              <b className="grow" style={{ flex: 1 }}>
                {def?.name ?? fx.effectId}
              </b>
              <button className="icon ghost" title={t("Remove")} onClick={() => call("applyEffect", { effectId: fx.effectId, instanceId: fx.instanceId, remove: true })}>
                ✕
              </button>
            </div>
            <Slider reset={100} label={t("Intensity")} min={0} max={100} step={1} {...animated(fx, "intensity", fx.intensity, (v) => call("applyEffect", { effectId: fx.effectId, instanceId: fx.instanceId, intensity: v }))} />
            {def?.data.params
              .filter((p) => p.type === "color")
              .map((p) => {
                const value = String(fx.params[p.name] ?? p.default);
                const picking = eyedropper?.instanceId === fx.instanceId && eyedropper.param === p.name;
                return (
                  <div className="row effect-color" key={p.name}>
                    <span className="grow">{p.name === "keyColor" ? "Key color" : p.name}</span>
                    <input type="color" aria-label={p.name === "keyColor" ? "Key color" : p.name} value={value.slice(0, 7).toLowerCase()} onChange={(e) => call("applyEffect", { effectId: fx.effectId, instanceId: fx.instanceId, params: { [p.name]: e.target.value.toUpperCase() } })} />
                    {(el.type === "video" || el.type === "image") && (
                      <button
                        type="button"
                        className={`icon ghost${picking ? " on" : ""}`}
                        aria-pressed={picking}
                        title={t("Pick the color from the preview")}
                        aria-label={t("Pick the color from the preview")}
                        onClick={() => ui.set({ eyedropper: picking ? null : { elementId: el.id, effectId: fx.effectId, instanceId: fx.instanceId, param: p.name } })}
                      >
                        <EditorIcon name="eyedropper" />
                      </button>
                    )}
                  </div>
                );
              })}
            {def?.data.params
              .filter((p) => p.type === "number")
              .map((p) => (
                <Slider key={p.name} reset={Number(p.default)} label={p.name} min={p.min ?? 0} max={p.max ?? 100} {...animated(fx, p.name, Number(fx.params[p.name] ?? p.default), (v) => call("applyEffect", { effectId: fx.effectId, instanceId: fx.instanceId, params: { [p.name]: v } }))} />
              ))}
          </div>
        );
      })}
      <Title>{t("Add effect")}</Title>
      <PreviewTiles kind="effect" items={EFFECTS_CATALOG.filter((e) => !e.data.requiresSubjectMask)} onPick={(effectId) => call("applyEffect", { effectId })} />
    </>
  );
}

/** "Exposure · Adjust", "Vignette · softness", or the property name. */
function keyframeLabel(el: Element, prop: KeyframeProperty): string {
  if (prop.startsWith("grade.")) return `${prop[6].toUpperCase()}${prop.slice(7)} · Adjust`;
  const effect = parseEffectProperty(prop);
  if (effect) {
    const fx = "effects" in el ? el.effects.find((e) => e.instanceId === effect.instanceId) : undefined;
    const name = EFFECTS_CATALOG.find((e) => e.id === fx?.effectId)?.name ?? fx?.effectId ?? "Effect";
    return `${name} · ${effect.param === "intensity" ? "Intensity" : effect.param}`;
  }
  return prop;
}

function KeyframesPanel({ el, playhead }: { el: Element; playhead: number }) {
  const props = Object.entries(el.keyframes ?? {}).filter(([, k]) => k && k.length) as [KeyframeProperty, { offsetSeconds: number; value: number; easing?: { type: string } }[]][];
  if (!props.length) return <div className="muted small">No keyframes yet. Use the ◆ next to a slider (Transform, Opacity, Adjust, Effects) to add one at the playhead.</div>;
  return (
    <>
      {props.map(([prop, kfs]) => (
        <div key={prop}>
          <Title>{keyframeLabel(el, prop)}</Title>
          {kfs.map((k) => (
            <div key={k.offsetSeconds} className="list-row">
              <button className="icon ghost" title={t("Go to keyframe")} onClick={() => seek(el.start + k.offsetSeconds)}>
                ◆
              </button>
              <span className="grow small">
                {(el.start + k.offsetSeconds).toFixed(2)}s = {k.value.toFixed(3)}
              </span>
              <select value={k.easing?.type ?? "linear"} onChange={(e) => run("setKeyframeEasing", { elementId: el.id, property: prop, offsetSeconds: k.offsetSeconds, easing: { type: e.target.value } })}>
                {["linear", "easeIn", "easeOut", "easeInOut", "hold"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <button className="icon ghost" title={t("Remove")} onClick={() => run("removeTransformKeyframe", { elementId: el.id, property: prop, offsetSeconds: k.offsetSeconds })}>
                ✕
              </button>
            </div>
          ))}
        </div>
      ))}
      <div className="muted small" style={{ marginTop: 8 }}>
        Playhead at {(playhead - el.start).toFixed(2)}s into the clip.
      </div>
    </>
  );
}

function TextEdit({ text, onCommit }: { text: string; onCommit: (t: string) => void }) {
  const [v, setV] = useState(text);
  return <textarea rows={4} style={{ width: "100%" }} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== text && v.trim() && onCommit(v)} />;
}

function TtsPanel({ onSpeak }: { onSpeak: (voice: string, rate: number) => void }) {
  const [voices, setVoices] = useState<{ name: string; locale: string }[]>([]);
  const [voice, setVoice] = useState("");
  const [rate, setRate] = useState(180);
  useEffect(() => {
    void live.call<{ voices: { name: string; locale: string }[] }>("ttsVoices", { locale: "en" }).then((r) => setVoices(r.voices)).catch(() => {});
  }, []);
  return (
    <>
      <Select label={t("Voice")} value={voice} options={[["", "System default"], ...voices.map((v) => [v.name, `${v.name} (${v.locale})`] as [string, string])]} onChange={setVoice} />
      <Slider reset={180} label={t("Rate (wpm)")} value={rate} min={90} max={360} step={5} onCommit={setRate} />
      <button className="primary" onClick={() => onSpeak(voice, rate)}>
        {t("Generate voice")}
      </button>
    </>
  );
}

function CaptionWords({ el }: { el: Extract<Element, { type: "caption" }> }) {
  const [text, setText] = useState(el.words.map((w) => w.text).join(" "));
  return (
    <>
      <div className="row" style={{ flexWrap: "wrap", gap: 4 }}>
        {el.words.map((w) => (
          <span
            key={String(w.id)}
            className={`word${w.highlighted ? " on" : ""}`}
            title={t("Click to highlight · double-click to split before this word")}
            onClick={() => run("setCaptionHighlights", { elementId: el.id, wordIds: [w.id], highlighted: !w.highlighted })}
            onDoubleClick={() => run("splitCaption", { elementId: el.id, beforeWordId: w.id })}
          >
            {w.text}
          </span>
        ))}
      </div>
      <Title>{t("Edit text")}</Title>
      <textarea rows={3} style={{ width: "100%" }} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== el.words.map((w) => w.text).join(" ") && run("editCaption", { elementId: el.id, text })} />
      <button style={{ marginTop: 8 }} onClick={() => run("generateCaptions", {})}>
        {t("Regenerate all captions")}
      </button>
    </>
  );
}
