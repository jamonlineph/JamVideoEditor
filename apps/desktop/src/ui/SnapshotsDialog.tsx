import { useEffect, useRef, useState, type FormEvent } from "react";
import { EditorIcon } from "./EditorIcon.js";
import { live } from "./live.js";
import { t } from "./i18n.js";

interface Revision {
  revision: number;
  label: string;
  source: string;
  createdAt: number;
}

/** Save named project snapshots and revert to any previous revision (one undo step). */
export function SnapshotsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = () =>
    live.call<{ revisions: Revision[] }>("revisions").then(
      (r) => setRevisions([...r.revisions].sort((a, b) => b.revision - a.revision)),
      () => {},
    );

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      void refresh();
    }
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const text = label.trim() || `Snapshot ${new Date().toLocaleTimeString()}`;
    setBusy(true);
    try {
      const r = await live.run("saveRevision", { label: text });
      if (r) {
        setLabel("");
        live.toast("info", `Saved snapshot "${text}"`);
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const restore = async (rev: Revision) => {
    setBusy(true);
    try {
      const r = await live.run("revert", { revision: rev.revision });
      if (r) {
        live.toast("info", `Restored "${rev.label}"`);
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialog} className="dialog snapshots-dialog" aria-labelledby="snapshots-title" onClose={onClose}>
      <div className="dialog-heading">
        <div>
          <h3 id="snapshots-title">{t("Snapshots")}</h3>
          <p className="muted small">{t("Save a named checkpoint before big edits or agent runs.")}</p>
        </div>
        <button className="icon ghost" aria-label={t("Close")} title={t("Close")} onClick={() => dialog.current?.close()}>
          <EditorIcon name="close" />
        </button>
      </div>
      <form className="snapshot-form" onSubmit={save}>
        <input
          type="text"
          value={label}
          maxLength={120}
          placeholder={t("Snapshot name (optional)")}
          aria-label={t("Snapshot name")}
          disabled={busy}
          onChange={(e) => setLabel(e.target.value)}
        />
        <button type="submit" className="primary icon-btn" disabled={busy}>
          <EditorIcon name="history" size={14} /><span>{t("Save snapshot")}</span>
        </button>
      </form>
      <div className="snapshot-list">
        {revisions.length === 0 && <p className="muted small">{t("No snapshots yet.")}</p>}
        {revisions.map((rev) => (
          <div key={rev.revision} className="list-row">
            <div className="grow">
              <strong>#{rev.revision} · {rev.label}</strong>
              <div className="muted small">
                {new Date(rev.createdAt).toLocaleString()} · {rev.source.replace(/^mcp:/, "")}
              </div>
            </div>
            <button type="button" disabled={busy} onClick={() => void restore(rev)}>
              {t("Restore")}
            </button>
          </div>
        ))}
      </div>
    </dialog>
  );
}
