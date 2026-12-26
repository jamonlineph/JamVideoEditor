import { useEffect, useState } from "react";
import { live } from "./live.js";
import { setActiveJob } from "./uiStore.js";
import { t } from "./i18n.js";

type Speaker = { speaker: number; name: string; talkSeconds: number };
type JobResult = { status?: string; error?: { message: string }; result?: { speakers: number[] }[] };

/** Who speaks when: find the speakers in the project's audio and give them names. */
export function SpeakersPanel() {
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [count, setCount] = useState("auto");
  const [busy, setBusy] = useState(false);
  const refresh = () =>
    live.call<{ speakers: Speaker[] }>("getSpeakers").then(
      (r) => setSpeakers(r.speakers),
      () => {},
    );
  useEffect(() => void refresh(), []);

  const find = async () => {
    setBusy(true);
    setActiveJob("speakers", { label: t("Speakers"), progress: -1, kind: "speakers" });
    try {
      const r = await live.call<JobResult>("diarizeSpeakers", { waitSeconds: 900, ...(count === "auto" ? {} : { numSpeakers: Number(count) }) });
      if (r.status === "failed") live.toast("error", r.error?.message ?? "Finding speakers failed");
      else if (r.status === "running") live.toast("info", "Still finding speakers in the background");
      else {
        const n = new Set((r.result ?? []).flatMap((m) => m.speakers)).size;
        live.toast("info", `Found ${n} speaker${n === 1 ? "" : "s"}`);
      }
      await refresh();
    } catch (e) {
      live.toast("error", (e as Error).message);
    } finally {
      setBusy(false);
      setActiveJob("speakers", null);
    }
  };

  const rename = async (speaker: number, name: string) => {
    await live.call("renameSpeaker", { speaker, name }).catch((e) => live.toast("error", (e as Error).message));
    await refresh();
  };

  return (
    <>
      <div className="section-title">{t("Speakers")}</div>
      <div className="row speakers-find">
        <select aria-label={t("Number of speakers")} value={count} onChange={(e) => setCount(e.target.value)} disabled={busy}>
          <option value="auto">{t("Count automatically")}</option>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n} {n === 1 ? "person" : "people"}
            </option>
          ))}
        </select>
        <button disabled={busy} onClick={() => void find()}>
          {busy ? t("Listening…") : t("Find speakers")}
        </button>
      </div>
      {busy && <div className="muted small">{t("The first run downloads a 29 MB voice model.")}</div>}
      {speakers.length > 0 && (
        <div className="speaker-list">
          {speakers.map((s) => (
            <div className="field wide speaker-row" key={s.speaker}>
              <label>
                <span className={`speaker-dot s${((s.speaker - 1) % 6) + 1}`} />
                {s.talkSeconds.toFixed(0)} s
              </label>
              <input
                aria-label={`Name of speaker ${s.speaker}`}
                defaultValue={s.name}
                key={s.name}
                onBlur={(e) => e.target.value.trim() !== s.name && void rename(s.speaker, e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
            </div>
          ))}
        </div>
      )}
      <div className="muted small" style={{ marginTop: 6 }}>
        {t("Transcripts and generated captions show the speaker names; captions start a new line when the speaker changes.")}
      </div>
    </>
  );
}
