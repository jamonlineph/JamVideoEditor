import { EFFECTS_CATALOG, type EffectInstance, type Element } from "@jamcut/core";
import { EditorIcon } from "../EditorIcon.js";
import { t } from "../i18n.js";
import { ui, useUi } from "../uiStore.js";
import { type Args, run, Slider, PreviewTiles, Title, propAt } from "./controls.js";

// The effects stacked on a clip, with their settings and keyframes.

export function EffectsPanel({ el, call, playhead }: { el: Extract<Element, { effects: unknown }>; call: (tool: string, args: Args) => void; playhead: number }) {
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
