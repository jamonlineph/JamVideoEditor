import { useEffect, useRef, useState } from "react";
import { sourceTimeAt, type Element as TimelineElement, type ImageElement, type MediaAsset, type Project, type VideoElement } from "@jamcut/core";
import { fileUrl, live } from "./live.js";

/** One picture at a time. Those shown while dragging do not wait for the timeline's own. */
const queues = { strip: Promise.resolve(), drag: Promise.resolve() };
const cachedUrls = new Map<string, string>();
const visibleCallbacks = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | undefined;

function onVisible(target: Element, callback: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    callback();
    return () => {};
  }
  observer ??= new IntersectionObserver((entries, self) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      self.unobserve(entry.target);
      visibleCallbacks.get(entry.target)?.();
    }
  });
  visibleCallbacks.set(target, callback);
  observer.observe(target);
  return () => {
    visibleCallbacks.delete(target);
    observer?.unobserve(target);
  };
}

function useThumbnail(projectId: string | undefined, media: MediaAsset | undefined, time: number, exact = false) {
  const target = useRef<HTMLElement>(null);
  const [result, setResult] = useState<{ key: string; url: string }>();
  const step = exact ? Math.min(30, media?.fps ?? 30) : 4;
  const sourceSeconds = Math.floor(time * step + 1e-6) / step;
  const mediaId = media?.kind === "audio" ? undefined : media?.id;
  const key = JSON.stringify([projectId, mediaId, media?.path, media?.sizeBytes, sourceSeconds, exact]);
  useEffect(() => {
    if (!target.current || !mediaId || !projectId) return;
    let active = true;
    const disconnect = onVisible(target.current, () => {
      const load = async () => {
        if (!active || live.state.project?.id !== projectId) return;
        let url = cachedUrls.get(key);
        if (!url) {
          const response = await live.call<{ path: string }>("mediaThumbnail", { mediaId, sourceSeconds, ...(exact && { exact }) });
          url = fileUrl(response.path);
          cachedUrls.set(key, url);
          if (cachedUrls.size > 128) cachedUrls.delete(cachedUrls.keys().next().value!);
        }
        if (active) setResult({ key, url });
      };
      const line = exact ? "drag" : "strip";
      queues[line] = queues[line].then(load).catch(() => {});
    });
    return () => {
      active = false;
      disconnect();
    };
  }, [key, projectId, mediaId, sourceSeconds]);
  return { target, url: result?.key === key ? result.url : undefined, forget: () => cachedUrls.delete(key) };
}

export function invalidateMediaThumbnails() {
  cachedUrls.clear();
}

export function MediaThumbnail({ media }: { media: MediaAsset }) {
  const { target, url, forget } = useThumbnail(live.state.project?.id, media, 0);
  return <span className="media-thumbnail" ref={target} aria-hidden="true">{url && <img src={url} alt="" draggable={false} onError={forget} />}</span>;
}

/** One moment of a media file, for when the browser cannot play the file itself. */
export function SourceFrame({ media, seconds }: { media: MediaAsset; seconds: number }) {
  const { target, url } = useThumbnail(live.state.project?.id, media, seconds, true);
  return <span className="source-frame" ref={target}>{url && <img src={url} alt="" draggable={false} />}</span>;
}

function Cell({ projectId, media, time }: { projectId: string; media: MediaAsset | undefined; time: number }) {
  const { target, url } = useThumbnail(projectId, media, time);
  return <span ref={target} style={url ? { backgroundImage: `url(${JSON.stringify(url)})` } : undefined} />;
}

/** The picture of a clip at a timeline time, kept while the next one loads. Past its ends it shows the spare footage. */
function EdgeFrame({ el, project, time, label }: { el: TimelineElement; project: Project; time: number; label: string }) {
  const media = "mediaId" in el ? project.media[el.mediaId] : undefined;
  const { target, url } = useThumbnail(project.id, media, el.type === "video" ? sourceTimeAt(project, el, time, { extrapolate: true }) : 0, true);
  const shown = useRef<string>(undefined);
  if (url) shown.current = url;
  return <figure><span ref={target}>{shown.current && <img src={shown.current} alt="" draggable={false} />}</span><figcaption>{label}</figcaption></figure>;
}

/** Two frames over the timeline while an edit is dragged: the last one before a cut and the first after it, or a clip's first and last. */
export function EdgeFrames({ project, x, y, frames, note }: { project: Project; x: number; y: number; frames: { el: TimelineElement; time: number; label: string }[]; note: string }) {
  const left = Math.max(8, Math.min(window.innerWidth - 228, x - 110));
  return (
    <div className="edge-frames" style={{ left, bottom: window.innerHeight - y + 6 }}>
      <div>{frames.map((f) => <EdgeFrame key={f.label} project={project} {...f} />)}</div>
      <span>{note}</span>
    </div>
  );
}

export function TimelineFilmstrip({ el, project, pps }: { el: VideoElement | ImageElement; project: Project; pps: number }) {
  const count = el.type === "image" ? 1 : Math.min(12, Math.max(1, Math.ceil(el.duration * pps / 76)));
  const media = project.media[el.mediaId];
  return <div className="timeline-filmstrip" aria-hidden="true">{
    Array.from({ length: count }, (_, i) => {
      const t = el.start + el.duration * ((i + 0.5) / count);
      return <Cell key={i} projectId={project.id} media={media} time={el.type === "video" ? sourceTimeAt(project, el, t) : 0} />;
    })
  }</div>;
}
