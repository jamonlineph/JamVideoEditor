import { type Element } from "@jamcut/core";
import { useEffect, useState } from "react";
import { t } from "../i18n.js";
import { live } from "../live.js";
import { setActiveJob } from "../uiStore.js";
import { run, Slider, Toggle } from "./controls.js";

// Video stabilization settings and the progress of the analysis job.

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

export function StabilizePanel({ el }: { el: Extract<Element, { type: "video" }> }) {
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
          setActiveJob(`stabilize:${el.id}`, { label: t("Stabilizing"), progress: view.progress, kind: "stabilize" });
          continue;
        }
        stabilizeJobs.delete(el.id);
        setActiveJob(`stabilize:${el.id}`, null);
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
