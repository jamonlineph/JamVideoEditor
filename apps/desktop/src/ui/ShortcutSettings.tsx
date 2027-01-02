import { useEffect, useState } from "react";
import { ACTION_GROUPS, keyLabel, keyOf, SHORTCUT_MAPS, shortcutKeys, shortcutProblem, type Action, type ShortcutMapId } from "./shortcuts.js";
import { live, useLive } from "./live.js";
import { t } from "./i18n.js";

const NAMES = new Map(ACTION_GROUPS.flatMap((g) => g.actions));

/** The keyboard layout, and every action with its key. Press an action's key to give it another one. */
export function ShortcutSettings() {
  const s = useLive();
  const map = s.appState?.shortcutMap ?? "edits";
  const changes = s.appState?.shortcutChanges;
  const keys = shortcutKeys(map, changes);
  const own = changes?.[map] ?? {};
  const [listening, setListening] = useState<Action | null>(null);
  /** A key another action has, waiting for a yes. */
  const [conflict, setConflict] = useState<{ action: Action; key: string; by: Action } | null>(null);
  const [problem, setProblem] = useState<{ action: Action; text: string } | null>(null);

  const stop = () => {
    setListening(null);
    setConflict(null);
    setProblem(null);
  };
  const assign = (action: Action, key: string, replace = false) => {
    stop();
    void live.run("setShortcut", { action, key, replace });
  };
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      // Held modifiers alone are the start of a combination.
      if (["Shift", "Control", "Alt", "Meta", "AltGraph"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const key = keyOf(e);
      if (key === "Escape") return stop();
      setConflict(null);
      setProblem(null);
      const found = shortcutProblem(map, changes, listening, key);
      if (!found) return assign(listening, key);
      if (found.kind === "taken") setConflict({ action: listening, key, by: found.by });
      else setProblem({ action: listening, text: found.kind === "reserved" ? t("{key} is kept by the system or the editor. Press another key.", { key: keyLabel(key) }) : t("That key can’t be used. Press another key.") });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [listening, map, changes]);

  return (
    <div className="shortcut-settings">
      <div className="settings-row">
        <div><strong>{t("Shortcut layout")}</strong><p className="muted small">{t("Press an action’s key, then press the new one.")}</p></div>
        <select aria-label={t("Shortcut layout")} value={map} disabled={!s.connected} onChange={(e) => {
          stop();
          void live.run("updateSettings", { shortcutMap: e.target.value as ShortcutMapId });
        }}>
          {Object.entries(SHORTCUT_MAPS).map(([id, m]) => <option key={id} value={id}>{m.name}</option>)}
        </select>
        <button disabled={!Object.keys(own).length} onClick={() => { stop(); void live.run("resetShortcuts"); }}>{t("Reset all")}</button>
      </div>
      <div className="shortcuts-sheet">
        {ACTION_GROUPS.map((group) => (
          <section key={group.title}>
            <h4>{t(group.title)}</h4>
            {group.actions.map(([action, label]) => (
              <div className="shortcut" key={action} data-action={action}>
                <span>{t(label)}</span>
                {own[action] !== undefined && <button className="ghost small" aria-label={t("Reset {action}", { action: t(label) })} onClick={() => { stop(); void live.run("resetShortcuts", { action }); }}>{t("Reset")}</button>}
                <button className={`shortcut-key${listening === action ? " on" : ""}`} aria-pressed={listening === action} aria-label={t("Change the key for {action}", { action: t(label) })} disabled={!s.connected} onClick={() => {
                  const again = listening === action;
                  stop();
                  if (!again) setListening(action);
                }}>{listening === action ? t("Press a key…") : keys[action] ? <kbd>{keyLabel(keys[action])}</kbd> : t("None")}</button>
                {problem?.action === action && <p className="shortcut-note" role="alert">{problem.text}</p>}
                {conflict?.action === action && <div className="shortcut-note" role="alert">
                  <span>{t("{key} is already used for “{action}”.", { key: keyLabel(conflict.key), action: t(NAMES.get(conflict.by)!) })}</span>
                  <button className="primary" onClick={() => assign(action, conflict.key, true)}>{t("Use it here instead")}</button>
                  <button onClick={stop}>{t("Cancel")}</button>
                </div>}
              </div>
            ))}
            {group.title === "Timeline" && <div className="shortcut"><span>{t("Cut multicam to angle")}</span><kbd>1–9</kbd></div>}
          </section>
        ))}
      </div>
    </div>
  );
}
