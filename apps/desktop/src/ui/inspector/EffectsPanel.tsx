import { EFFECTS_CATALOG, SAFE_FLASH_RATE, beatRate, flashRate, followsBeat, type EffectInstance, type Element, type Project } from "@jamcut/core";
import { EditorIcon } from "../EditorIcon.js";
import { t } from "../i18n.js";
import { live, useLive } from "../live.js";
import { ui, useUi } from "../uiStore.js";
import { type Args, run, Slider, PreviewTiles, Title, propAt } from "./controls.js";

// The effects stacked on a clip, with their settings and keyframes.

/** What a setting of an effect is called on screen; the ones not listed keep the catalog's name. */
const PARAM_NAMES: Record<string, () => string> = {
  amount: () => t("Amount"), strength: () => t("Strength"), frequency: () => t("Per second"), speed: () => t("Speed"), size: () => t("Size"), radius: () => t("Radius"),
  length: () => t("Length (s)"), zoom: () => t("Zoom"), travel: () => t("Distance"), sway: () => t("Sway"), height: () => t("Height"), density: () => t("How many"),
  grain: () => t("Grain"), dust: () => t("Dust"), gap: () => t("Gap"), columns: () => t("Columns"), rows: () => t("Rows"), angle: () => t("Direction"), softness: () => t("Softness"),
  color: () => t("Color"), keyColor: () => t("Key color"),
};
const paramName = (name: string) => PARAM_NAMES[name]?.() ?? name;
/** Whole numbers for counts, fine steps for small ranges. */
const stepOf = (p: { name: string; min?: number; max?: number }) => (p.name === "columns" || p.name === "rows" ? 1 : p.name === "length" ? 0.05 : (p.max ?? 100) - (p.min ?? 0) <= 2 ? 0.01 : undefined);

/** Off, every second beat, or every beat; and the way to get beats when there are none. */
function BeatChoice({ el, fx, project }: { el: Element; fx: EffectInstance; project: Project }) {
  const now = fx.timing?.mode !== "beat" ? "off" : (fx.timing.every ?? 1) > 1 ? "less" : "more";
  const choose = (timing: EffectInstance["timing"] | null) => run("applyEffect", { elementId: el.id, effectId: fx.effectId, instanceId: fx.instanceId, timing });
  const sounds = Object.values(project.elements).filter((e) => e.type === "audio");
  const music = sounds.find((e) => project.tracks.find((track) => track.id === e.trackId)?.kind === "music") ?? sounds[0];
  return (
    <div className="beat-choice">
      <div className="row">
        <span className="grow">{t("Follow the beat")}</span>
        <div className="segmented" role="radiogroup" aria-label={t("Follow the beat")}>
          <button role="radio" aria-checked={now === "off"} onClick={() => now !== "off" && choose(null)}>{t("Off")}</button>
          <button role="radio" aria-checked={now === "less"} title={t("On every second beat")} onClick={() => choose({ mode: "beat", every: 2 })}>{t("Less")}</button>
          <button role="radio" aria-checked={now === "more"} title={t("On every beat")} onClick={() => choose({ mode: "beat", every: 1 })}>{t("More")}</button>
        </div>
      </div>
      {now !== "off" && project.beatMarkers.length === 0 && (
        <div className="beat-missing">
          <span>{music ? t("There are no beats yet, so the effect does nothing.") : t("Add music first. Then its beats can be found here.")}</span>
          {music && <button className="primary" onClick={() => void live.run<{ markersAdded?: number }>("audioOnsets", { elementId: music.id, addBeatMarkers: true, maxOnsets: 1 }).then((r) => r && !r.markersAdded && live.toast("info", t("No steady beat was found in this music.")))}>{t("Detect beats")}</button>}
        </div>
      )}
    </div>
  );
}

export function EffectsPanel({ el, call, playhead }: { el: Extract<Element, { effects: unknown }>; call: (tool: string, args: Args) => void; playhead: number }) {
  const eyedropper = useUi("eyedropper");
  const project = useLive().project!;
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
      onPreview: (v: number) => ui.set({ inspectorDraft: { kind: "effect", elementId: el.id, instanceId: fx.instanceId, param, value: v } }),
      onCancel: () => { if (ui.get().inspectorDraft) ui.set({ inspectorDraft: null }); },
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
              <button className="icon ghost" title={t("Remove")} aria-label={t("Remove")} onClick={() => call("applyEffect", { effectId: fx.effectId, instanceId: fx.instanceId, remove: true })}>
                <EditorIcon name="close" size={14} />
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
                    <span className="grow">{paramName(p.name)}</span>
                    <input type="color" aria-label={paramName(p.name)} value={value.slice(0, 7).toLowerCase()} onChange={(e) => call("applyEffect", { effectId: fx.effectId, instanceId: fx.instanceId, params: { [p.name]: e.target.value.toUpperCase() } })} />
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
              // The beats take the place of its own rate.
              .filter((p) => p.type === "number" && !(p.name === "frequency" && fx.timing?.mode === "beat"))
              .map((p) => (
                <Slider key={p.name} reset={Number(p.default)} label={paramName(p.name)} min={p.min ?? 0} max={p.max ?? 100} step={stepOf(p)} {...animated(fx, p.name, Number(fx.params[p.name] ?? p.default), (v) => call("applyEffect", { effectId: fx.effectId, instanceId: fx.instanceId, params: { [p.name]: v } }))} />
              ))}
            {followsBeat(fx.effectId) && <BeatChoice el={el} fx={fx} project={project} />}
            {(flashRate(fx, beatRate(project.beatMarkers)) ?? 0) > SAFE_FLASH_RATE && (
              <div className="flash-warning" role="alert">
                <EditorIcon name="warning" size={16} />
                <span>{t("Fast flashing can trigger seizures in people with photosensitive epilepsy. Keep it at 3 times per second or less, or warn your viewers.")}</span>
              </div>
            )}
          </div>
        );
      })}
      <Title>{t("Add effect")}</Title>
      <PreviewTiles kind="effect" items={EFFECTS_CATALOG.filter((e) => !e.data.requiresSubjectMask)} onPick={(effectId) => call("applyEffect", { effectId })} />
    </>
  );
}
