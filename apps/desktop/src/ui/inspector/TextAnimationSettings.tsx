import { TEXT_ANIMATIONS, highlightFor, type Element } from "@jamcut/core";
import { t } from "../i18n.js";
import { groupName } from "../Library.js";
import { ColorField, run, Slider, Toggle } from "./controls.js";

type TitleElement = Extract<Element, { type: "text" }>;

/** The in, out and loop animation of a title: which one, how long it takes and what it lets you adjust. */
export function TextAnimationSettings({ el }: { el: TitleElement }) {
  return (
    <>
      {(["in", "out", "loop"] as const).map((slot) => {
        const label = slot === "in" ? t("In") : slot === "out" ? t("Out") : t("Loop");
        const ref = el.animation[slot];
        const all = TEXT_ANIMATIONS.filter((a) => a.data.slot === slot);
        const item = all.find((a) => a.id === ref?.id);
        const change = (args: Record<string, unknown>) => run("setTextAnimation", { elementId: el.id, [slot]: { ...ref, ...args } });
        const setting = (name: string, value: unknown) => change({ params: { ...ref?.params, [name]: value } });
        return (
          <div key={slot} className="text-animation">
            <div className="field wide">
              <label>{label}</label>
              <select aria-label={label} value={ref?.id ?? "none"} onChange={(e) => run("setTextAnimation", { elementId: el.id, [slot]: { id: e.target.value } })}>
                <option value="none">{t("None")}</option>
                {[...new Set(all.map((a) => a.group!))].map((group) => (
                  <optgroup key={group} label={groupName(group)}>
                    {all.filter((a) => a.group === group).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            {ref && item && <>
              <Slider reset={item.data.defaultDurationSeconds} label={slot === "loop" ? t("One round") : t("Duration")} value={ref.durationSeconds} min={0.1} max={slot === "out" ? 3 : 10} step={0.1} format={(v) => `${v.toFixed(1)}s`} onCommit={(durationSeconds) => change({ durationSeconds })} />
              {item.settings?.map((s) => {
                const value = ref.params?.[s.name];
                if (s.type === "color") return <ColorField key={s.name} label={t("Highlight")} value={typeof value === "string" ? value : highlightFor(el.style, item.id)} onChange={(v) => setting(s.name, v)} />;
                if (s.type === "boolean") return <Toggle key={s.name} label={t("Cursor")} value={value === true} onChange={(v) => setting(s.name, v)} />;
                return <Slider key={s.name} reset={Number(s.default)} label={t("Direction")} value={typeof value === "number" ? value : Number(s.default)} min={s.min ?? 0} max={s.max ?? 100} step={5} format={(v) => `${Math.round(v)}°`} onCommit={(v) => setting(s.name, v)} />;
              })}
            </>}
          </div>
        );
      })}
    </>
  );
}
