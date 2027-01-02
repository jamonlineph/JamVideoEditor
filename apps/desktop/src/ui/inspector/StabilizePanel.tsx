import { type Element } from "@jamcut/core";
import { useEffect, useState } from "react";
import { t } from "../i18n.js";
import { live } from "../live.js";
import { useClipJob } from "./clipJob.js";
import { run, Slider, Toggle } from "./controls.js";

// Video stabilization settings and the progress of the analysis job.

export function StabilizePanel({ el }: { el: Extract<Element, { type: "video" }> }) {
  const on = !!el.stabilization;
  const [strength, setStrength] = useState(el.stabilization?.strength ?? 50);
  useEffect(() => setStrength(el.stabilization?.strength ?? 50), [el.id, el.stabilization?.strength]);
  const { job, start: startJob } = useClipJob("stabilize", el.id, t("Stabilizing"), (view) => live.toast("info", view.result?.method === "deshake" ? "Stabilized (basic mode: this FFmpeg has no vid.stab)" : "Stabilized"));
  const start = (value: number) => startJob("stabilizeClip", { strength: value });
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
