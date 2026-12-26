import { EFFECTS_CATALOG, parseEffectProperty, type Element, type KeyframeProperty } from "@jamcut/core";
import { EditorIcon } from "../EditorIcon.js";
import { t } from "../i18n.js";
import { seek } from "../uiStore.js";
import { run, Title } from "./controls.js";

// The keyframes on a clip, with easing and jump-to.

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

export function KeyframesPanel({ el, playhead }: { el: Element; playhead: number }) {
  const props = Object.entries(el.keyframes ?? {}).filter(([, k]) => k && k.length) as [KeyframeProperty, { offsetSeconds: number; value: number; easing?: { type: string } }[]][];
  if (!props.length) return <div className="muted small">No keyframes yet. Use the ◆ next to a slider (Transform, Opacity, Adjust, Effects) to add one at the playhead.</div>;
  return (
    <>
      {props.map(([prop, kfs]) => (
        <div key={prop}>
          <Title>{keyframeLabel(el, prop)}</Title>
          {kfs.map((k) => (
            <div key={k.offsetSeconds} className="list-row">
              <button className="icon ghost" title={t("Go to keyframe")} aria-label={t("Go to keyframe")} onClick={() => seek(el.start + k.offsetSeconds)}>
                <EditorIcon name="keyframe" filled size={13} />
              </button>
              <span className="grow small">
                {(el.start + k.offsetSeconds).toFixed(2)}s = {k.value.toFixed(3)}
              </span>
              <select value={k.easing?.type ?? "linear"} onChange={(e) => run("setKeyframeEasing", { elementId: el.id, property: prop, offsetSeconds: k.offsetSeconds, easing: { type: e.target.value } })}>
                {["linear", "easeIn", "easeOut", "easeInOut", "hold"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <button className="icon ghost" title={t("Remove")} aria-label={t("Remove")} onClick={() => run("removeTransformKeyframe", { elementId: el.id, property: prop, offsetSeconds: k.offsetSeconds })}>
                <EditorIcon name="close" size={14} />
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
