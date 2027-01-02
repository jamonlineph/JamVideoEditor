import { COLOR_GRADE_KEYS, TOOL_PANELS, mainTrack, type Element } from "@jamcut/core";
import { useState, useSyncExternalStore } from "react";
import { EditorIcon, type EditorIconName } from "./EditorIcon.js";
import { t } from "./i18n.js";
import { CompoundStrip, AngleStrip, ClipActions } from "./inspector/ClipStrips.js";
import { MultiPanel } from "./inspector/MultiPanel.js";
import { PanelBody } from "./inspector/PanelBody.js";
import { ProjectPanel } from "./inspector/ProjectPanel.js";
import { openPanel, panelForType, propAt } from "./inspector/controls.js";
import { live, selectedElements, useLive } from "./live.js";
import { ui, useUi } from "./uiStore.js";

/** The sections a clip has, and the panel that is open. The Inspector and the phone toolbar share it. */
export function clipSections(el: Element, activePanel: string | null, activeTool?: string | null) {
  const styleAliases = ["textFont", "textPreset", "captionStyle", "textAnimation", "textToSpeech"];
  const panels = TOOL_PANELS.filter((p) => p.data.appliesTo.includes(el.type) && !styleAliases.includes(p.id) && !HEADER_ACTIONS.includes(p.id));
  const defaultPanel = el.type === "text" || el.type === "caption" ? "textStyle" : panels[0]?.id;
  // The panel you last opened for this kind of clip; another kind's choice does not carry over
  // (grading several videos keeps Color open, but selecting a title opens its text style).
  const chosen = activePanel && panelForType.get(el.type) === activePanel ? activePanel : undefined;
  const requestedPanel = chosen ?? activeTool ?? panelForType.get(el.type) ?? defaultPanel;
  const panel = panels.find((p) => p.id === (styleAliases.includes(requestedPanel) ? "textStyle" : requestedPanel)) ?? panels.find((p) => p.id === defaultPanel) ?? panels[0];
  const tabs = INSPECTOR_TABS.map((t) => ({ ...t, panels: panels.filter((p) => tabOf(p.id, p.category) === t.id) })).filter((t) => t.panels.length);
  const tab = tabs.find((t) => t.panels.some((p) => p.id === panel?.id)) ?? tabs[0];
  const openTab = (t: (typeof tabs)[number]) => openPanel(el.type, t.panels.find((p) => p.id === lastPanelInTab.get(t.id))?.id ?? t.panels[0].id);
  return { panel, tabs, tab, openTab };
}

/** settingsFirst: with nothing selected, show the project settings at once (they have their own button on a phone). */
export function Inspector({ settingsFirst = false }: { settingsFirst?: boolean }) {
  const s = useLive();
  const activePanel = useUi("panel");
  useUi("panelPicks");
  const project = s.project!;
  const sel = selectedElements(s);

  if (sel.length === 0) return <ProjectPanel project={project} startOpen={settingsFirst} />;
  if (sel.length > 1) return <MultiPanel project={project} ids={sel.map((e) => e.id)} />;

  const el = sel[0];
  const { panel, tabs, tab, openTab } = clipSections(el, activePanel, s.appState?.activeTool);
  const onMain = mainTrack(project).elementIds.includes(el.id);
  if (panel) lastPanelInTab.set(tab.id, panel.id);
  if (el.locked)
    return (
      <div className="inspector">
        <div className="head">
          <div className="kind">{el.type}</div>
          <div className="inspector-locked-name">{el.name ?? (el.type === "text" ? el.text : "mediaId" in el ? project.media[el.mediaId]?.name ?? el.type : el.type)}</div>
        </div>
        <div className="pane clip-locked">
          <EditorIcon name="lock" size={22} />
          <p>{t("This clip is locked, so nothing can change it.")}</p>
          <button className="primary" onClick={() => void live.run("setClipLock", { elementIds: [el.id], locked: false })}>{t("Unlock clip")}</button>
        </div>
      </div>
    );
  const choose = (id: string) => openPanel(el.type, id);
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
        <ClipName el={el} project={project} />
        <div className="muted small">
          {el.start.toFixed(2)}s → {(el.start + el.duration).toFixed(2)}s ({el.duration.toFixed(2)}s)
        </div>
        {el.type === "video" && el.multicam && <AngleStrip el={el} project={project} />}
        {el.type === "compound" && <CompoundStrip el={el} project={project} />}
      </div>
      {tabs.length > 1 && (
        <div className="inspector-tabs" role="tablist" aria-label={t("Inspector sections")}>
          {tabs.map((tabItem) => (
            <button key={tabItem.id} role="tab" className={tabItem.id === tab.id ? "on" : ""} aria-selected={tabItem.id === tab.id} title={t(tabItem.label)} onClick={() => openTab(tabItem)}>
              <EditorIcon name={tabItem.icon} />
              <span>{t(tabItem.label)}</span>
            </button>
          ))}
        </div>
      )}
      {tab.panels.length > 1 && (
        <div className="panel-list">
          {tab.panels.map((p) => {
            const icon = PANEL_ICONS[p.id];
            return (
              <button key={p.id} className={p.id === panel.id ? "on" : ""} aria-pressed={p.id === panel.id} onClick={() => choose(p.id)}>
                {icon && <EditorIcon name={icon} size={13} />}
                <span>{p.id === "textStyle" ? "Style" : p.name}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="pane">
        <SelectedPanel id={panel.id} el={el} project={project} onMain={onMain} />
      </div>
    </div>
  );
}

/** Click the clip name in the Inspector header to rename it inline. */
function ClipName({ el, project }: { el: Parameters<typeof PanelBody>[0]["el"]; project: Parameters<typeof PanelBody>[0]["project"] }) {
  const display = el.name ?? (el.type === "text" ? el.text : "mediaId" in el ? project.media[el.mediaId]?.name ?? el.type : el.type);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(display);
  if (editing) {
    return (
      <input
        className="inspector-name-input"
        autoFocus
        maxLength={120}
        aria-label={t("Rename clip")}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={() => {
          setEditing(false);
          if (value.trim() !== (el.name ?? display)) void live.run("renameElement", { elementId: el.id, name: value.trim() });
        }}
      />
    );
  }
  return (
    <button
      type="button"
      className="ghost inspector-selection-name"
      title={t("Click to rename clip")}
      onClick={() => {
        setValue(el.name ?? display);
        setEditing(true);
      }}
    >
      {display}
    </button>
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
  if (panelId === "keyframeEasing") return "animate";
  if (panelId === "replace") return "layout";
  if (category === "captions" || category === "text") return "text";
  return (INSPECTOR_TABS.some((t) => t.id === category) ? category : "layout") as (typeof INSPECTOR_TABS)[number]["id"];
}

/** Compact icons for Inspector sub-panel pills. */
const PANEL_ICONS: Record<string, EditorIconName> = {
  transform: "transform",
  crop: "crop",
  mask: "mask",
  flip: "flip",
  opacity: "opacity",
  blend: "blend",
  splitScreen: "splitScreen",
  autoReframe: "camera",
  stabilize: "fit",
  replace: "replace",
  speed: "speed",
  speedCurve: "curve",
  reverse: "undo",
  volume: "sound",
  voiceEnhance: "voice",
  noiseReduction: "waveform",
  fade: "opacity",
  ducking: "muted",
  extractAudio: "audio",
  beats: "spark",
  adjust: "sliders",
  adjustPresets: "color",
  colorWheels: "filters",
  hsl: "eyedropper",
  curves: "curve",
  filters: "filters",
  lut: "luts",
  effects: "effects",
  transitions: "transitions",
  cutout: "layers",
  subjectEffect: "spark",
  textEdit: "edit",
  textStyle: "text",
  captionsTranscript: "captions",
  keyframeEasing: "keyframe",
};

/** The panel last opened in each section, so switching sections back and forth keeps your place. */
const lastPanelInTab = new Map<string, string>();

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
    if (id === "adjust" && "color" in el) {
      const keys = COLOR_GRADE_KEYS.filter((k) => el.keyframes?.[`grade.${k}`]?.length);
      if (keys.length) return keys.map((k) => Math.round(propAt(el, `grade.${k}`, el.color.grade[k], playhead))).join(",");
    }
    if (id === "effects" && "effects" in el) {
      const parts: string[] = [];
      for (const fx of el.effects) {
        const ip = `effect.${fx.instanceId}.intensity` as const;
        if (el.keyframes?.[ip]?.length) parts.push(`${fx.instanceId}:i:${Math.round(propAt(el, ip, fx.intensity, playhead))}`);
        for (const [param, val] of Object.entries(fx.params)) {
          if (typeof val !== "number") continue;
          const pp = `effect.${fx.instanceId}.${param}` as const;
          if (el.keyframes?.[pp]?.length) parts.push(`${fx.instanceId}:${param}:${Math.round(propAt(el, pp, val, playhead) * 100)}`);
        }
      }
      if (parts.length) return parts.join(",");
    }
    return null;
  });
  return <PanelBody {...props} playhead={ui.get().playhead} />;
}

