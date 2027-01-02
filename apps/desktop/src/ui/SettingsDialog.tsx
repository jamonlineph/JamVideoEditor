import { useEffect, useRef, useState, type ReactNode } from "react";
import { EditingCache, storageSize } from "./CacheSettings.js";
import { EditorIcon, type EditorIconName } from "./EditorIcon.js";
import { LANGUAGES, type LanguageId, languageChoice, setLanguage, t } from "./i18n.js";
import { live, useLive, WEB, WORKSPACE } from "./live.js";
import { McpSettings } from "./McpSettings.js";
import { ShortcutSettings } from "./ShortcutSettings.js";
import { THEMES, type ThemeId, themeChoice, setTheme } from "./theme.js";

/** Filled in by scripts/build.mjs: the version, and the tables of docs/ASSETS.md. */
declare const __JAMCUT_ABOUT__: { version: string; credits: { title: string; rows: { name: string; author: string; licence: string }[] }[] };

export type SettingsSection = "general" | "automation" | "shortcuts" | "storage" | "help" | "about";

/** Everything that belongs to the app rather than to one project, in one window. */
export function SettingsDialog({ section, onSection, onClose }: { section: SettingsSection; onSection: (section: SettingsSection) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  // On phones the sections are one row that scrolls.
  useEffect(() => { dialog.current?.querySelector("nav .on")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [section]);
  const sections: [SettingsSection, EditorIconName, string][] = [
    ["general", "sliders", t("General")],
    ["automation", "plug", t("Automation (MCP)")],
    ["shortcuts", "keyboard", t("Keyboard shortcuts")],
    ["storage", "storage", t("Storage")],
    ["help", "captions", t("Help")],
    ["about", "star", t("About")],
  ];
  const body: Record<SettingsSection, () => ReactNode> = {
    general: () => <General />,
    automation: () => <McpSettings />,
    shortcuts: () => <ShortcutSettings />,
    storage: () => <Storage />,
    help: () => <Help onSection={onSection} />,
    about: () => <About />,
  };
  return (
    <dialog ref={dialog} className="dialog settings-dialog" aria-labelledby="settings-title" onClose={onClose}>
      <header>
        <h3 id="settings-title">{t("Settings")}</h3>
        <button className="icon ghost" autoFocus aria-label={t("Close settings")} title={t("Close settings")} onClick={() => dialog.current?.close()}><EditorIcon name="close" /></button>
      </header>
      <nav aria-label={t("Settings")}>
        {sections.map(([id, icon, label]) => (
          <button key={id} className={id === section ? "on" : "ghost"} aria-current={id === section ? "page" : undefined} onClick={() => onSection(id)}><EditorIcon name={icon} size={16} /><span>{label}</span></button>
        ))}
      </nav>
      <div className="settings-body" key={section}>
        <h4 className="settings-heading">{sections.find(([id]) => id === section)![2]}</h4>
        {body[section]()}
      </div>
    </dialog>
  );
}

function General() {
  const [theme, setThemeState] = useState<ThemeId>(themeChoice);
  return (
    <>
      <div className="settings-row">
        <div><strong>{t("Language")}</strong><p className="muted small">{t("The language of menus and labels. Your projects, captions and transcripts keep their own language.")}</p></div>
        <select aria-label={t("Language")} value={languageChoice()} onChange={(e) => setLanguage(e.target.value as LanguageId | "auto")}>
          <option value="auto">{t("Same as the system")}</option>
          {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </div>
      <div className="settings-row">
        <div><strong>{t("Theme")}</strong><p className="muted small">{t("Choose between the Crimson look and Classic mint.")}</p></div>
        <select aria-label={t("Theme")} value={theme} onChange={(e) => {
          const next = e.target.value as ThemeId;
          setThemeState(next);
          setTheme(next);
        }}>
          {THEMES.map((th) => <option key={th.id} value={th.id}>{th.name}</option>)}
        </select>
      </div>
    </>
  );
}

function Storage() {
  const s = useLive();
  const [summary, setSummary] = useState<{ bytes: { projects: number; exports: number; cache: number }; freeBytes: number | null }>();
  useEffect(() => {
    if (s.connected) void live.call<typeof summary>("workspaceSummary", { recentExports: 1 }).then(setSummary).catch(() => {});
  }, [s.connected]);
  const rows: [string, number | null | undefined][] = [
    [t("Projects"), summary?.bytes.projects], [t("Exports"), summary?.bytes.exports], [t("Cache"), summary?.bytes.cache], [t("Free on disk"), summary?.freeBytes],
  ];
  return (
    <>
      <dl className="cache-sizes">
        {rows.map(([label, size]) => size !== null && <div key={label}><dt>{label}</dt><dd>{size === undefined ? "…" : storageSize(size)}</dd></div>)}
      </dl>
      {!WEB && <p className="muted small">{t("Everything is kept in {folder}.", { folder: WORKSPACE })}</p>}
      {s.project ? <EditingCache /> : <p className="muted">{t("Open a project to manage its proxies and previews.")}</p>}
    </>
  );
}

function Help({ onSection }: { onSection: (section: SettingsSection) => void }) {
  return (
    <div className="settings-help">
      <h5>{t("Make a video")}</h5>
      <ol>
        <li>{t("Import your clips, and keep only the part of each that you need.")}</li>
        <li>{t("Select a clip to trim, split or change it. Add text, sound and looks from the library.")}</li>
        <li>{t("Press Export. The file stays on this device.")}</li>
      </ol>
      <h5>{t("On a touch screen")}</h5>
      <ul>
        <li>{t("Hold a clip to move it. Pinch the timeline to see more or less of it.")}</li>
        <li>{t("Pinch the preview to look closer, and move it with two fingers. Press Fit to see it all again.")}</li>
      </ul>
      <h5>{t("Good to know")}</h5>
      <ul>
        <li>{t("Everything works without internet, and every edit can be undone.")}</li>
        <li>{t("Before a big change, save a snapshot from the editor’s menu, so you can come back to it.")}</li>
      </ul>
      <div className="row">
        <button onClick={() => onSection("shortcuts")}><EditorIcon name="keyboard" size={15} /><span>{t("Keyboard shortcuts")}</span></button>
        <button onClick={() => onSection("automation")}><EditorIcon name="plug" size={15} /><span>{t("Connect an AI tool")}</span></button>
      </div>
    </div>
  );
}

function About() {
  return (
    <div className="settings-about">
      <p><strong>{t("JamCut Studio")}</strong> <span className="muted">{t("Version {version}", { version: __JAMCUT_ABOUT__.version })}</span></p>
      <p className="muted small">{t("JamCut works entirely on this device. It has no account and contacts no server.")}</p>
      <p className="muted small">{t("It includes the work of others, under these licences. It also uses FFmpeg, Node.js and eSpeak NG.")}</p>
      {__JAMCUT_ABOUT__.credits.map(({ title, rows }) => (
        <details key={title} open={rows.length < 15}>
          <summary>{title} ({rows.length})</summary>
          <ul>
            {rows.map((r) => <li key={r.name}><strong>{r.name}</strong><span className="muted">{r.author} · {r.licence}</span></li>)}
          </ul>
        </details>
      ))}
    </div>
  );
}
