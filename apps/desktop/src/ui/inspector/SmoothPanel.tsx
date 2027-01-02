import { MAX_SMOOTH_FPS, exactFps, pictureMediaId, smoothFits, smoothNeeds, smoothProblem, type Element, type Project } from "@jamcut/core";
import { useEffect, useState } from "react";
import { t } from "../i18n.js";
import { live } from "../live.js";
import { useClipJob } from "./clipJob.js";
import { run, Toggle } from "./controls.js";

// Smooth slow motion, under the speed settings of a clip that plays slowly somewhere.

/** "About 1 min 20 s" and "3 MB", rounded to what an estimate is worth. */
function estimateText({ seconds, bytes }: { seconds: number; bytes: number }) {
  const time = seconds < 60 ? `${seconds < 10 ? seconds : Math.round(seconds / 5) * 5} s` : `${Math.round(seconds / 60)} min`;
  return `${t("Takes about")} ${time} · ${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

export function SmoothPanel({ el, project }: { el: Extract<Element, { type: "video" }>; project: Project }) {
  const needs = smoothNeeds(project, el);
  const problem = smoothProblem(el, needs, project.media[pictureMediaId(el)]);
  const on = !!el.smooth;
  const fits = smoothFits(project, el);
  const { job, start } = useClipJob("smooth", el.id, t("Making frames"), () => live.toast("info", t("Slow motion is smooth now")));
  const [estimate, setEstimate] = useState<{ seconds: number; bytes: number } | null>(null);
  const wanted = needs && !problem && (!on || !fits) ? JSON.stringify([el.id, needs]) : null;
  useEffect(() => {
    setEstimate(null);
    if (!wanted) return;
    let alive = true;
    const timer = setTimeout(() => void live.call<{ seconds: number; bytes: number }>("smoothSlowMotion", { elementId: el.id, estimate: true }).then((r) => alive && setEstimate(r), () => {}), 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [wanted]);
  if (!needs) return null;
  if (problem && !on) return <div className="muted small smooth-note">{t("This clip has enough frames to be smooth at this speed.")}</div>;
  const repeats = exactFps(project.canvas.fps) / needs.slowestRate > MAX_SMOOTH_FPS + 1;
  return (
    <div className="smooth-panel">
      <Toggle label={t("Smooth slow motion")} value={on || !!job} onChange={(v) => (v ? void start("smoothSlowMotion", {}) : job ? run("cancelRender", { jobId: job.jobId }) : run("smoothSlowMotion", { elementId: el.id, off: true }))} />
      <div className="muted small">{t("Makes new frames in between, so slow parts do not stutter. You can keep editing meanwhile.")}</div>
      {!job && estimate && <div className="small smooth-estimate">{estimateText(estimate)}</div>}
      {repeats && <div className="muted small">{t("At a speed this low a few frames still repeat.")}</div>}
      {job && (
        <div className="stabilize-progress" role="status">
          <progress aria-label={t("Making frames")} max={1} value={job.progress} />
          <div className="row">
            <span className="muted small grow">{t("Making frames")} · {Math.round(job.progress * 100)}%</span>
            <button onClick={() => run("cancelRender", { jobId: job.jobId })}>{t("Cancel")}</button>
          </div>
        </div>
      )}
      {on && !fits && !problem && !job && (
        <div className="row smooth-update">
          <span className="small grow">{t("The clip changed, so part of it is not smooth.")}</span>
          <button onClick={() => void start("smoothSlowMotion", {})}>{t("Update")}</button>
        </div>
      )}
    </div>
  );
}
