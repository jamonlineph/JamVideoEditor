import { useEffect, useRef, useState } from "react";
import type { MediaAsset } from "@jamcut/core";
import { EditorIcon } from "./EditorIcon.js";
import { t } from "./i18n.js";
import { fileUrl, live, useLive } from "./live.js";
import { SourceFrame } from "./TimelineFilmstrip.js";

type Range = { from: number; to: number };
const SHORTEST = 0.1;
const clock = (s: number) => `${Math.floor(s / 60)}:${(Math.floor(s * 10 + 1e-6) / 10 % 60).toFixed(1).padStart(4, "0")}`;
const whole = (m: MediaAsset): Range => ({ from: 0, to: m.durationSourceSeconds ?? 0 });

/** Shown after files are chosen: which part of each goes on the timeline. The files stay whole, so clips can be made longer later. */
export function TrimImportDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const project = useLive().project!;
  const dialog = useRef<HTMLDialogElement>(null);
  const [ranges, setRanges] = useState<Record<string, Range>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const media = ids.flatMap((id) => project.media[id] ?? []);

  const add = async (trimmed: boolean) => {
    setBusy(true);
    const clips = media.map((m) => {
      const r = ranges[m.id];
      return { mediaId: m.id, ...(trimmed && r && { sourceInSourceSeconds: r.from, sourceDurationSourceSeconds: r.to - r.from }) };
    });
    const result = await live.run("addClips", { clips });
    setBusy(false);
    if (result) dialog.current?.close();
  };

  return (
    <dialog ref={dialog} className="dialog trim-dialog" aria-labelledby="trim-title" onClose={onClose}>
      <div className="dialog-heading">
        <div>
          <h3 id="trim-title">{t("Choose the part you need")}</h3>
          <p className="muted small">{t("Drag the ends of each clip. Nothing is cut from your files, so you can make a clip longer again later.")}</p>
        </div>
        <button className="icon ghost" aria-label={t("Only keep them in Media")} title={t("Only keep them in Media")} onClick={() => dialog.current?.close()}><EditorIcon name="close" /></button>
      </div>
      <div className="trim-clips">
        {media.map((m) => <TrimClip key={m.id} media={m} range={ranges[m.id] ?? whole(m)} onRange={(r) => setRanges((cur) => ({ ...cur, [m.id]: r }))} />)}
      </div>
      <div className="row dialog-actions">
        <button disabled={busy} onClick={() => void add(false)}>{media.length > 1 ? t("Skip, add whole clips") : t("Skip, add the whole clip")}</button>
        <button className="primary" autoFocus disabled={busy} onClick={() => void add(true)}>{media.length > 1 ? t("Add all") : t("Add to the timeline")}</button>
      </div>
    </dialog>
  );
}

function TrimClip({ media, range, onRange }: { media: MediaAsset; range: Range; onRange: (range: Range) => void }) {
  const length = media.durationSourceSeconds ?? 0;
  const player = useRef<HTMLVideoElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const grab = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  /** Some phone formats play in the editor but not in the browser. Then there are only pictures. */
  const [unplayable, setUnplayable] = useState(false);
  const latest = useRef(range);
  latest.current = range;

  useEffect(() => {
    if (!playing) return;
    const video = player.current!;
    let raf = 0;
    const tick = () => {
      setTime(video.currentTime);
      if (video.currentTime >= latest.current.to || video.ended) {
        video.pause();
        return setPlaying(false);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const show = (seconds: number) => {
    setPlaying(false);
    setTime(seconds);
    if (player.current) {
      player.current.pause();
      player.current.currentTime = Math.min(seconds, length - 0.05);
    }
  };
  const set = (end: keyof Range, seconds: number) => {
    const value = Math.round(seconds * 1000) / 1000;
    const next = end === "from" ? { ...range, from: Math.max(0, Math.min(range.to - SHORTEST, value)) } : { ...range, to: Math.min(length, Math.max(range.from + SHORTEST, value)) };
    onRange(next);
    show(next[end]);
  };
  const play = () => {
    const video = player.current!;
    if (playing) return show(video.currentTime);
    if (video.currentTime < range.from || video.currentTime >= range.to - 0.05) video.currentTime = range.from;
    void video.play().then(() => setPlaying(true)).catch(() => setUnplayable(true));
  };

  if (!length) return (
    <section className="trim-clip" aria-label={media.name}>
      <div className="trim-picture"><SourceFrame media={media} seconds={0} /></div>
      <div className="trim-name"><strong>{media.name}</strong><span className="muted small">{t("Picture")}</span></div>
    </section>
  );
  const handle = (end: keyof Range, label: string) => (
    <div
      className={`trim-handle ${end}`}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={length}
      aria-valuenow={range[end]}
      aria-valuetext={clock(range[end])}
      style={{ left: `${(range[end] / length) * 100}%` }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const r = track.current!.getBoundingClientRect();
        grab.current = e.clientX - (r.left + (range[end] / length) * r.width);
        show(range[end]);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const r = track.current!.getBoundingClientRect();
        set(end, ((e.clientX - grab.current - r.left) / r.width) * length);
      }}
      onKeyDown={(e) => {
        const step = e.key === "ArrowLeft" ? -0.1 : e.key === "ArrowRight" ? 0.1 : 0;
        if (!step) return;
        e.preventDefault();
        set(end, range[end] + step * (e.shiftKey ? 10 : 1));
      }}
    />
  );
  return (
    <section className="trim-clip" aria-label={media.name}>
      <div className={`trim-picture${media.kind === "audio" ? " sound" : ""}`}>
        {media.kind !== "audio" && unplayable && <SourceFrame media={media} seconds={Math.min(time, length - 0.05)} />}
        {media.kind === "audio" && <EditorIcon name="audio" size={28} />}
        <video ref={player} src={fileUrl(media.path)} hidden={unplayable || media.kind === "audio"} preload="auto" playsInline onError={() => setUnplayable(true)} />
      </div>
      <div className="trim-name"><strong title={media.name}>{media.name}</strong><span className="muted small">{clock(range.from)} – {clock(range.to)} · {(range.to - range.from).toFixed(1)} s</span></div>
      <div className="trim-row">
        <button className="icon" disabled={unplayable} aria-label={playing ? t("Pause") : t("Play")} onClick={play}><EditorIcon name={playing ? "pause" : "play"} size={16} filled /></button>
        <div className="trim-range">
          <div className="trim-track" ref={track} onPointerDown={(e) => {
            if (e.target !== e.currentTarget && (e.target as Element).getAttribute("role") === "slider") return;
            const r = e.currentTarget.getBoundingClientRect();
            show(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * length);
          }}>
            <i className="kept" style={{ left: `${(range.from / length) * 100}%`, right: `${(1 - range.to / length) * 100}%` }} />
            <i className="now" style={{ left: `${(time / length) * 100}%` }} />
            {handle("from", t("Start of the clip"))}
            {handle("to", t("End of the clip"))}
          </div>
        </div>
      </div>
    </section>
  );
}
