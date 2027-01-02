import { useEffect, useState } from "react";
import { live } from "../live.js";
import { setActiveJob, type ActiveJob } from "../uiStore.js";

export interface JobView {
  jobId: string;
  status: "running" | "done" | "failed" | "cancelled";
  progress: number;
  message?: string;
  error?: { message: string };
  result?: { method?: string };
}

/** Jobs still running, by kind and element, so a panel picks their progress back up when it opens again. */
const running = new Map<string, string>();

/** A background job that makes a new picture for one clip: its progress while it runs, and a way to start it. */
export function useClipJob(kind: ActiveJob["kind"], elementId: string, label: string, onDone: (view: JobView) => void) {
  const key = `${kind}:${elementId}`;
  const [job, setJob] = useState<JobView | null>(null);
  useEffect(() => {
    let alive = true;
    const follow = async (jobId: string) => {
      for (;;) {
        let view: JobView;
        try {
          view = await live.call<JobView>("jobStatus", { jobId, waitSeconds: 1 });
        } catch {
          running.delete(key);
          return alive && setJob(null);
        }
        if (!alive) return;
        if (view.status === "running") {
          setJob(view);
          setActiveJob(key, { label, progress: view.progress, kind });
          continue;
        }
        running.delete(key);
        setActiveJob(key, null);
        setJob(null);
        if (view.status === "failed") live.toast("error", view.error?.message ?? `${label} failed`);
        else if (view.status === "done") onDone(view);
        return;
      }
    };
    const started = running.get(key);
    setJob(started ? { jobId: started, status: "running", progress: 0 } : null);
    if (started) void follow(started);
    const onStart = (e: Event) => {
      const detail = (e as CustomEvent<{ key: string; jobId: string }>).detail;
      if (detail.key === key) void follow(detail.jobId);
    };
    window.addEventListener("jamcut-clip-job", onStart);
    return () => {
      alive = false;
      window.removeEventListener("jamcut-clip-job", onStart);
    };
  }, [key]);
  const start = async (tool: string, args: Record<string, unknown>) => {
    try {
      const view = await live.call<JobView>(tool, { elementId, ...args, waitSeconds: 0 });
      if (view.status === "failed") return live.toast("error", view.error?.message ?? `${label} failed`);
      running.set(key, view.jobId);
      setJob(view);
      window.dispatchEvent(new CustomEvent("jamcut-clip-job", { detail: { key, jobId: view.jobId } }));
    } catch (e) {
      live.toast("error", (e as Error).message);
    }
  };
  return { job, start };
}
