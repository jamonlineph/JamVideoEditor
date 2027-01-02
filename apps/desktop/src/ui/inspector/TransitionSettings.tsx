import { TRANSITIONS_CATALOG, type Transition } from "@jamcut/core";
import { t } from "../i18n.js";
import { run, Select, Slider } from "./controls.js";

/** What the transition after a clip lets you adjust: its length, its own settings and how it moves. */
export function TransitionSettings({ transition: tr }: { transition: Transition }) {
  const change = (args: Record<string, unknown>) => run("addTransition", { fromElementId: tr.fromElementId, type: tr.type, durationSeconds: tr.durationSeconds, ...args });
  const names: Record<string, string> = { angle: t("Direction"), softness: t("Softness"), amount: t("Amount"), blur: t("Blur"), turns: t("Turns"), shake: t("Shake"), ripple: t("Ripple"), glow: t("Glow"), size: t("Size"), tiles: t("Tiles"), flashes: t("Flashes") };
  const item = TRANSITIONS_CATALOG.find((i) => i.id === tr.type);
  const settings = item?.settings ?? [];
  // How it moves when nothing was chosen. "" in the list stands for a plain ease in and out.
  const usual = item?.data.easing;
  const easing = tr.easing ?? usual;
  return (
    <>
      <Slider reset={0.5} label={t("Duration")} value={tr.durationSeconds} min={0.1} max={2} step={0.05} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => change({ durationSeconds: v })} />
      {settings.map((s) => (
        <Slider
          key={s.name}
          label={names[s.name] ?? s.name}
          value={tr.params?.[s.name] ?? Number(s.default)}
          reset={Number(s.default)}
          min={s.min ?? 0}
          max={s.max ?? 100}
          step={s.name === "angle" ? 5 : s.name === "turns" ? 0.25 : 1}
          format={s.name === "angle" ? (v) => `${Math.round(v)}°` : undefined}
          onCommit={(v) => change({ params: { [s.name]: v } })}
        />
      ))}
      <Select
        label={t("Movement")}
        value={!easing || easing === "easeInOut" ? "" : easing}
        options={[["", t("Gentle")], ["linear", t("Steady")], ["easeIn", t("Speeds up")], ["easeOut", t("Slows down")], ["overshoot", t("Swings past the end")], ["spring", t("Springs")]]}
        onChange={(v) => {
          const chosen = v || (usual ? "easeInOut" : null);
          change({ easing: chosen === usual ? null : chosen });
        }}
      />
      <div className="row" style={{ margin: "10px 0 12px" }}>
        <button onClick={() => run("addTransition", { everyCut: true, type: tr.type, durationSeconds: tr.durationSeconds, params: tr.params, easing: tr.easing ?? null })}>{t("Apply to all cuts")}</button>
        <button onClick={() => run("addTransition", { fromElementId: tr.fromElementId, type: "none" })}>{t("Remove")}</button>
      </div>
    </>
  );
}
