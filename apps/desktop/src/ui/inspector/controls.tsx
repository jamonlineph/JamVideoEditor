import { evaluateKeyframes, type Element, type KeyframeProperty } from "@jamcut/core";
import { useId, useState, type ReactNode } from "react";
import { EditorIcon } from "../EditorIcon.js";
import { PreviewTile } from "../PreviewTile.js";
import { t } from "../i18n.js";
import { live, type Features } from "../live.js";
import type { PreviewKind } from "../thumbs.js";
import { ui } from "../uiStore.js";

// Small form controls shared by the inspector panels: sliders, toggles, selects, color fields and preview tiles.

export type Args = Record<string, unknown>;

export const run = (tool: string, args: Args) => void live.run(tool, args);

export const db = (gain: number) => (gain <= 0 ? -60 : 20 * Math.log10(gain));

/** A slider that previews locally and commits once, on release (one undo step per gesture). */
export function Slider(props: { label: string; value: number; min: number; max: number; step?: number; format?: (v: number) => string; onCommit: (v: number) => void; onPreview?: (v: number) => void; onCancel?: () => void; keyframed?: boolean; onKeyframe?: () => void; /** Value a double-click restores (default: 0 when in range, else the minimum). */ reset?: number }) {
  const [local, setLocal] = useState<number | null>(null);
  const inputId = useId();
  const v = local ?? props.value;
  const commit = () => {
    props.onCancel?.();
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
            <EditorIcon name="keyframe" filled={!!props.keyframed} size={13} />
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
        onChange={(e) => {
          const next = Number(e.target.value);
          setLocal(next);
          props.onPreview?.(next);
        }}
        onPointerUp={commit}
        onPointerCancel={() => {
          setLocal(null);
          props.onCancel?.();
        }}
        onKeyUp={commit}
        onBlur={commit}
        onDoubleClick={() => {
          const r = props.reset ?? (props.min <= 0 && props.max >= 0 ? 0 : props.min);
          setLocal(null);
          props.onCancel?.();
          if (r !== props.value) props.onCommit(r);
        }}
      />
      <span className="val">{props.format ? props.format(v) : Math.abs(v) >= 10 || Number.isInteger(v) ? Math.round(v) : v.toFixed(2)}</span>
    </div>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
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

export function Select({ label, value, options, onChange }: { label: string; value: string; options: (string | [string, string])[]; onChange: (v: string) => void }) {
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

export function ColorField({ label, value, onChange }: { label: string; value: string | undefined; onChange: (v: string) => void }) {
  return (
    <div className="field wide">
      <label>{label}</label>
      <input type="color" value={(value ?? "#ffffff").slice(0, 7)} onChange={(e) => onChange(e.target.value.toUpperCase())} />
    </div>
  );
}

export function Tiles({ items, active, onPick }: { items: { id: string; name: string }[]; active?: string; onPick: (id: string) => void }) {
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
export function PreviewTiles({ kind, items, active, onPick }: { kind: PreviewKind; items: { id: string; name: string; category?: string }[]; active?: string; onPick: (id: string) => void }) {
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

export const Title = ({ children }: { children: ReactNode }) => <div className="section-title">{children}</div>;

/** Value of a (possibly keyframed) property at the playhead. */
export function propAt(el: Element, prop: KeyframeProperty, fallback: number, playhead: number) {
  return evaluateKeyframes(el.keyframes?.[prop], Math.min(Math.max(playhead - el.start, 0), el.duration), fallback);
}

/** A note shown in panels that need software this computer does not have. */
export function Unavailable({ features, need }: { features: Features | null; need: keyof Features }) {
  if (!features || features[need]) return null;
  const text = {
    vision: "Subject detection is not available on this computer.",
    speech: process.platform === "win32" ? "No Windows voice is available (System.Speech could not be loaded)." : "Text to speech needs eSpeak NG on Linux (sudo apt install espeak-ng), then restart the app.",
    transcription: "This needs whisper.cpp (whisper-cli) and a Whisper model.",
  }[need];
  return <div className="muted small" style={{ marginBottom: 8, color: "var(--accent)" }}>{text}</div>;
}

/** The panel last opened for each kind of clip (video, text, audio, ...). */
export const panelForType = new Map<string, string>();

export function openPanel(type: string, id: string) {
  panelForType.set(type, id);
  // Counted, so the Inspector follows even when another kind of clip had the same panel open.
  ui.set({ panel: id, panelPicks: ui.get().panelPicks + 1 });
}
