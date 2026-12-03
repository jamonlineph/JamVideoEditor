import { useEffect, useRef } from "react";
import { ACTION_GROUPS, keyLabel, SHORTCUT_MAPS, type ShortcutMapId } from "./shortcuts.js";
import { EditorIcon } from "./EditorIcon.js";
import { t } from "./i18n.js";

/** Cheat sheet of the active shortcut layout, opened with "?" or the keyboard button. */
export function ShortcutsDialog({ open, map, onClose }: { open: boolean; map: ShortcutMapId; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  const keys = SHORTCUT_MAPS[map].keys;
  return (
    <dialog ref={dialog} className="dialog shortcuts-dialog" aria-labelledby="shortcuts-title" onClose={onClose}>
      <div className="dialog-heading">
        <div>
          <h3 id="shortcuts-title">{t("Keyboard shortcuts")}</h3>
          <p className="muted small">{SHORTCUT_MAPS[map].name} layout. Change it in Settings.</p>
        </div>
        <button className="icon ghost" aria-label={t("Close")} title={t("Close")} onClick={() => dialog.current?.close()}><EditorIcon name="close" /></button>
      </div>
      <div className="shortcuts-sheet">
        {ACTION_GROUPS.map((group) => (
          <section key={group.title}>
            <h4>{t(group.title)}</h4>
            {group.actions.map(([action, label]) => (
              <div className="shortcut" key={action}><span>{t(label)}</span><kbd>{keyLabel(keys[action])}</kbd></div>
            ))}
            {group.title === "Timeline" && <div className="shortcut"><span>{t("Cut multicam to angle")}</span><kbd>1–9</kbd></div>}
          </section>
        ))}
      </div>
    </dialog>
  );
}
