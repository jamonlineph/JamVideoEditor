import { useEffect, useState } from "react";
import { editingCache, useEditingCache, useProxyJob, watchProxyJob, type ProxyJob } from "./editingCache.js";
import { live } from "./live.js";
import { invalidateMediaThumbnails } from "./TimelineFilmstrip.js";
import { t } from "./i18n.js";

export function storageSize(bytes: number) {
  if (bytes === 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KiB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
}

/** Smaller copies of the open project's clips, and its generated previews. */
export function EditingCache() {
  const cache = useEditingCache();
  const job = useProxyJob();
  const [pending, setPending] = useState(false);
  const activeId = job?.status === "running" ? job.jobId : null;
  const proxyCount = Object.keys(cache.proxies).length;
  const previewBytes = cache.previewBytes + cache.thumbnailBytes;

  useEffect(() => { void editingCache.refresh(); }, []);

  async function proxyAction() {
    setPending(true);
    try {
      const result = activeId
        ? await live.run<ProxyJob>("cancelEditingProxies", { jobId: activeId })
        : await live.run<ProxyJob>("generateEditingProxies");
      if (result) watchProxyJob(result);
    } finally {
      setPending(false);
    }
  }

  async function clear(scope: "proxies" | "previews") {
    setPending(true);
    try {
      const result = await live.run("clearEditingCache", { scope });
      if (result) {
        if (scope === "previews") invalidateMediaThumbnails();
        await editingCache.refresh();
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="editing-cache">
      <h4>{t("Editing cache")}</h4>
      <p className="muted">{t("Proxies are smaller copies of your clips for editing. Exports use the original media.")}</p>
      <label className="cache-toggle">
        <input type="checkbox" checked={cache.enabled} onChange={(e) => editingCache.setEnabled(e.target.checked)} />
        {t("Use proxies in preview when available")}
      </label>
      <dl className="cache-sizes">
        <div><dt>{t("Editing proxies")} <span className="muted">({proxyCount} of {cache.eligibleVideos} videos)</span></dt><dd>{storageSize(cache.proxyBytes)}</dd></div>
        <div><dt>{t("Generated previews and thumbnails")}</dt><dd>{storageSize(previewBytes)}</dd></div>
      </dl>
      {job && <div className="cache-progress">
        {activeId && <progress aria-label={t("Proxy generation progress")} value={job.progress} max={1} />}
        <span role="status">{job.error?.message ?? (job.status === "done" ? "Proxies ready" : job.status === "cancelled" ? "Proxy generation cancelled" : job.message ?? "Preparing proxies…")}</span>
      </div>}
      <div className="row cache-actions">
        <button className={activeId ? "" : "primary"} disabled={pending || (!activeId && cache.eligibleVideos <= proxyCount)} onClick={() => void proxyAction()}>{activeId ? "Cancel generation" : "Generate proxies"}</button>
        <button disabled={pending || !!activeId || !cache.proxyBytes} onClick={() => void clear("proxies")}>{t("Clear proxies")}</button>
        <button disabled={pending || !previewBytes} onClick={() => void clear("previews")}>{t("Clear previews")}</button>
      </div>
    </section>
  );
}
