import { useEffect, useRef, useState, type FormEvent } from "react";
import path from "node:path";
import { ipcRenderer } from "electron";
import { EditorIcon } from "./EditorIcon.js";
import { additiveClick, fileUrl, live, useLive, WEB, WORKSPACE } from "./live.js";
import { ACTION_GROUPS, keyLabel, SHORTCUT_MAPS, type ShortcutMapId } from "./shortcuts.js";
import { LANGUAGES, type LanguageId, languageChoice, setLanguage, t } from "./i18n.js";
import { THEMES, type ThemeId, themeChoice, setTheme } from "./theme.js";

interface ProjectRow {
  id: string;
  name: string;
  updatedAt: number;
  openedAt: number | null;
  pinned: boolean;
  favorite: boolean;
  durationSeconds: number;
  aspectRatio: string;
  thumbnailPath: string | null;
}

interface InboxFile {
  name: string;
  path: string;
  kind: string;
}

interface AutopilotJob {
  id: string;
  files: string[];
  status: string;
  step: string;
  output?: string;
  error?: string;
  projectName?: string;
}

const sections = [
  { id: "projects", label: "Projects", icon: "projects" },
  { id: "inbox", label: "Inbox", icon: "inbox" },
  { id: "settings", label: "Settings", icon: "settings" },
] as const;

const filters = [
  { id: "all", label: "All projects" },
  { id: "pinned", label: "Pinned" },
  { id: "favorites", label: "Favorites" },
] as const;

const aspects = [
  { id: "9:16", label: "Vertical" },
  { id: "16:9", label: "Widescreen" },
  { id: "1:1", label: "Square" },
  { id: "4:5", label: "Portrait" },
  { id: "4:3", label: "Classic" },
  { id: "3:4", label: "Tall" },
  { id: "21:9", label: "Cinema" },
  { id: "2:3", label: "Pin" },
] as const;

type Section = (typeof sections)[number]["id"];
type Filter = (typeof filters)[number]["id"];
type Aspect = (typeof aspects)[number]["id"];
type CreationMode = "empty" | "files";

interface WorkspaceSummary {
  bytes: { projects: number; exports: number; cache: number };
  freeBytes: number | null;
  recentExports: { name: string; path: string; sizeBytes: number; modifiedAt: number }[];
}

function bytes(n: number) {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

function editedLabel(time: number) {
  const date = new Date(time);
  return `Edited ${date.toDateString() === new Date().toDateString() ? "today" : date.toLocaleDateString(undefined, { dateStyle: "medium" })}`;
}

function duration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#bc243c" />
      <path d="M8 5.5v13l10.5-6.5z" fill="#ffffff" />
    </svg>
  );
}

export function Home({ onOpenProject, onOpenMcp }: { onOpenProject: () => void; onOpenMcp: () => void }) {
  const { connected, appState } = useLive();
  const openProjectId = appState?.openProjectId;
  const [projects, setProjects] = useState<ProjectRow[]>();
  const [projectsError, setProjectsError] = useState("");
  const [section, setSection] = useState<Section>("projects");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<"updated" | "name">("updated");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [inbox, setInbox] = useState<InboxFile[]>();
  const [inboxError, setInboxError] = useState(false);
  const [jobs, setJobs] = useState<AutopilotJob[]>([]);
  const [waiting, setWaiting] = useState<string[]>([]);
  const [shortcutMap, setShortcutMap] = useState<ShortcutMapId>("edits");
  const [aspect, setAspect] = useState<Aspect>("9:16");
  const [createMode, setCreateMode] = useState<CreationMode | null>(null);
  const [opening, setOpening] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [workspace, setWorkspace] = useState<WorkspaceSummary>();
  const [theme, setThemeState] = useState<ThemeId>(themeChoice);
  const [pendingDelete, setPendingDelete] = useState<{ ids: string[]; label: string } | null>(null);

  useEffect(() => {
    if (!connected) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      const tasks = [
        live.call<{ projects: ProjectRow[] }>("projects").then((result) => {
          if (stopped) return;
          setProjects(result.projects);
          setProjectsError("");
          const ids = new Set(result.projects.map((project) => project.id));
          setSelected((current) => current.filter((id) => ids.has(id)));
        }).catch(() => { if (!stopped) setProjectsError("Couldn’t load projects."); }),
        live.call<{ files: InboxFile[] }>("list_inbox").then((result) => {
          if (stopped) return;
          setInbox(result.files);
          setInboxError(false);
        }).catch(() => { if (!stopped) setInboxError(true); }),
        live.call<{ jobs: AutopilotJob[]; waiting: string[] }>("list_autopilot_jobs", { limit: 8 }).then((result) => {
          if (stopped) return;
          setJobs(result.jobs);
          setWaiting(result.waiting);
        }),
        live.call<WorkspaceSummary>("workspaceSummary", { recentExports: 4 }).then((result) => { if (!stopped) setWorkspace(result); }),
        live.call<{ shortcutMap: ShortcutMapId }>("getSettings").then((result) => { if (!stopped) setShortcutMap(result.shortcutMap); }),
      ];
      await Promise.allSettled(tasks);
      if (!stopped) timer = setTimeout(refresh, 5000);
    };
    void refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [connected, refreshKey, openProjectId]);

  const refresh = () => setRefreshKey((key) => key + 1);
  const toggleSelection = (id: string) => setSelected((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const open = async (id: string) => {
    if (!connected || opening) return;
    setOpening(true);
    try {
      const result = await live.run("openProject", { projectId: id });
      if (result && live.state.appState?.openProjectId === id) onOpenProject();
    } finally {
      setOpening(false);
    }
  };

  const currentProject = projects?.find((project) => project.id === openProjectId);
  const lastProject = projects?.reduce<ProjectRow | undefined>((latest, project) =>
    (project.openedAt ?? 0) > (latest?.openedAt ?? 0) ? project : latest, undefined);
  const recent = currentProject ?? lastProject;
  const matching = (projects ?? []).filter((project) => {
    if (filter === "pinned" && !project.pinned) return false;
    if (filter === "favorites" && !project.favorite) return false;
    return project.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  });
  if (sort === "name") matching.sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name));
  const selectedProjects = matching.filter((project) => selected.includes(project.id));
  const pinSelection = selectedProjects.some((project) => !project.pinned);
  const showAutopilot = !WEB || jobs.length > 0 || waiting.length > 0;

  return (
    <div className="home-shell">
      <header className="titlebar home-titlebar">
        <span className="brand"><Logo />{t("JamCut Studio")}</span>
        <div className="spacer" />
        <span className="connection-status" role="status">
          <i className={`status-dot ${connected ? "" : "off"}`} />
          <span>{connected ? t("Engine online") : t("Reconnecting")}</span>
        </span>
        <button className="home-mcp" aria-haspopup="dialog" onClick={onOpenMcp}><EditorIcon name="plug" />{t("MCP settings")}</button>
      </header>
      <div className="home">
        <nav className="home-nav" aria-label={t("Home")}>
          {sections.map((item) => (
            <button key={item.id} className={section === item.id ? "on" : "ghost"} aria-current={section === item.id ? "page" : undefined} onClick={() => setSection(item.id)}>
              <EditorIcon name={item.icon} />{t(item.label)}
              {item.id === "inbox" && !!inbox?.length && <span className="nav-count">{inbox.length}</span>}
            </button>
          ))}
          {workspace && <div className="home-nav-footer">
            {workspace.recentExports.length > 0 && <section aria-labelledby="recent-exports">
              <h2 id="recent-exports">{t("Recent exports")}</h2>
              <ul>
                {workspace.recentExports.map((file) => (
                  <li key={file.path}>
                    <button className="ghost" title={`${file.name}\n${WEB ? "Download" : "Show in folder"}`} onClick={() => void import("electron").then(({ ipcRenderer }) => ipcRenderer.invoke("reveal", file.path)).catch((error: Error) => live.toast("error", error.message))}>
                      <EditorIcon name={/\.(mp3|wav|m4a)$/i.test(file.name) ? "audio" : /\.(srt|vtt|txt)$/i.test(file.name) ? "captions" : "export"} />
                      <span>{file.name}</span>
                      <small>{bytes(file.sizeBytes)}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </section>}
            <section className="home-storage" aria-label={t("Storage")}>
              <div className="storage-bar" aria-hidden="true">
                {(["projects", "exports", "cache"] as const).map((k) => <i key={k} className={k} style={{ flexGrow: workspace.bytes[k] }} />)}
              </div>
              <dl>
                <div><dt><i className="projects" />{t("Projects")}</dt><dd>{bytes(workspace.bytes.projects)}</dd></div>
                <div><dt><i className="exports" />{t("Exports")}</dt><dd>{bytes(workspace.bytes.exports)}</dd></div>
                <div><dt><i className="cache" />{t("Cache")}</dt><dd>{bytes(workspace.bytes.cache)}</dd></div>
                {workspace.freeBytes !== null && <div><dt>{t("Free on disk")}</dt><dd>{bytes(workspace.freeBytes)}</dd></div>}
              </dl>
            </section>
          </div>}
        </nav>
        <main className="home-content" key={section}>
          {section === "projects" && <>
            <header className="home-heading">
              <div><h1>{t("Projects")}</h1><p>{t("Find a past edit or start a new one.")}</p></div>
              <div className="home-actions">
                <button onClick={() => setCreateMode("files")} disabled={!connected || opening}><EditorIcon name="import" />{t("Start from files")}</button>
                <button className="primary" onClick={() => setCreateMode("empty")} disabled={!connected || opening}><EditorIcon name="plus" />{t("New project")}</button>
              </div>
            </header>
            {recent && <div className="resume-project">
              <ProjectArt project={recent} />
              <div>
                <span className="muted small">{currentProject ? t("Current project") : t("Last opened")}</span>
                <strong title={recent.name}>{recent.name}</strong>
                <span className="muted small">{recent.aspectRatio} · {duration(recent.durationSeconds)}</span>
              </div>
              <button disabled={!connected || opening} onClick={() => void open(recent.id)}><EditorIcon name="play" />{t("Resume editing")}</button>
            </div>}
            <div className="project-toolbar">
              <div className="segmented" role="group" aria-label={t("Filter projects")}>
                {filters.map((item) => (
                  <button key={item.id} className={filter === item.id ? "on" : ""} aria-pressed={filter === item.id} onClick={() => {
                    setFilter(item.id);
                    setSelected([]);
                  }}>{t(item.label)}</button>
                ))}
              </div>
              <label className="project-search">
                <EditorIcon name="search" />
                <input type="search" aria-label={t("Search projects")} placeholder={t("Search projects")} value={query} onChange={(e) => {
                  setQuery(e.target.value);
                  setSelected([]);
                }} />
              </label>
              <select aria-label={t("Sort projects")} value={sort} onChange={(e) => setSort(e.target.value === "name" ? "name" : "updated")}>
                <option value="updated">{t("Last edited")}</option>
                <option value="name">{t("Name")}</option>
              </select>
            </div>
            {!!selectedProjects.length && <div className="selection-bar">
              <span>{selectedProjects.length} selected</span>
              <button className="icon-btn" disabled={!connected} onClick={async () => {
                await Promise.all(selectedProjects.filter((project) => project.pinned !== pinSelection)
                  .map((project) => live.run("togglePin", { projectId: project.id })));
                refresh();
              }}><EditorIcon name="pin" size={14} /><span>{pinSelection ? t("Pin selection") : t("Unpin selection")}</span></button>
              <button className="danger icon-btn" disabled={!connected} onClick={() => {
                const label = selectedProjects.length === 1 ? `"${selectedProjects[0].name}"` : `${selectedProjects.length} projects`;
                setPendingDelete({ ids: selectedProjects.map((project) => project.id), label });
              }}><EditorIcon name="delete" size={14} /><span>{t("Move to trash")}</span></button>
              <button className="ghost" onClick={() => setSelected([])}>{t("Clear selection")}</button>
            </div>}
            {projectsError && <div className="home-message" role="status">
              <span>{projectsError}</span>
              <button disabled={!connected} onClick={refresh}>{t("Retry")}</button>
            </div>}
            {!projects && !projectsError && <div className="home-message" role="status">{connected ? "Loading projects…" : "Waiting for the engine…"}</div>}
            {projects && !matching.length && <div className="home-empty">
              <EditorIcon name="projects" />
              <h2>{filter !== "all" || query.trim() ? t("No matching projects") : t("No projects yet")}</h2>
              <p>{filter !== "all" || query.trim() ? t("Try another search or filter.") : t("Create a project or start with media from your device.")}</p>
            </div>}
            {!!matching.length && <div className="project-grid">
              {matching.map((project) => <ProjectCard key={project.id} project={project} busy={!connected || opening}
                selected={selected.includes(project.id)} onOpen={() => void open(project.id)}
                onSelect={() => toggleSelection(project.id)} onDelete={() => setPendingDelete({ ids: [project.id], label: `"${project.name}"` })} onChange={refresh} />)}
            </div>}
          </>}
          {section === "inbox" && <>
            <header className="home-heading"><div><h1>{t("Inbox")}</h1><p>{t("Media shared with your workspace.")}</p></div></header>
            <section className="home-settings-card" aria-label={t("Shared media")}>
              {inboxError && <div className="home-message" role="status">
                <span>{t("Couldn’t load the inbox.")}</span><button disabled={!connected} onClick={refresh}>{t("Retry")}</button>
              </div>}
              {!inbox && !inboxError && <p className="muted" role="status">{connected ? "Loading inbox…" : "Waiting for the engine…"}</p>}
              {inbox?.length === 0 && <p className="muted">{WEB ? "Files shared to JamCut Studio from other apps appear here." : <>{t("Drop media into")} <code>{path.join(WORKSPACE, "inbox")}</code>.</>}</p>}
              {inbox?.map((file) => (
                <div className="list-row" key={file.path}>
                  <EditorIcon name={file.kind === "audio" ? "audio" : "media"} />
                  <span className="grow" title={file.name}>{file.name}</span>
                  <button disabled={!connected || opening} onClick={async () => {
                    setOpening(true);
                    try {
                      await live.run("create_project", { files: [file.name], canvas: { aspectRatio: aspect } });
                    } finally {
                      setOpening(false);
                    }
                  }}>{t("Edit")}</button>
                </div>
              ))}
            </section>
            {showAutopilot && <section className="home-settings-card">
              <h2>{t("Autopilot")}</h2>
              <p className="muted">{t("Videos in the auto-edit folder get a first pass based on STYLE.md.")}</p>
              {waiting.map((file) => <div className="list-row" key={file}><span className="grow">{file}</span>{t("Waiting")}</div>)}
              {jobs.map((job) => <div className="list-row" key={job.id} title={job.error ?? job.output}>
                <span className="grow">{job.projectName ?? path.basename(job.files[0] ?? "")}</span>
                <span className="muted">{job.status === "running" ? job.step : job.status}</span>
              </div>)}
              {!jobs.length && !waiting.length && <p className="muted">{t("No jobs yet.")}</p>}
              <StyleGuideEditor connected={connected} />
            </section>}
          </>}
          {section === "settings" && <>
            <header className="home-heading"><div><h1>{t("Settings")}</h1><p>{t("Manage connections, language and keyboard shortcuts.")}</p></div></header>
            <section className="home-settings-card settings-mcp">
              <div><h2>{t("MCP connection")}</h2><p className="muted">{t("Connect Antigravity or another Streamable HTTP MCP client to your editor.")}</p></div>
              <button aria-haspopup="dialog" onClick={onOpenMcp}><EditorIcon name="plug" />{t("MCP settings")}</button>
            </section>
            <section className="home-settings-card settings-mcp">
              <div><h2>{t("Language")}</h2><p className="muted">{t("The language of menus and labels. Your projects, captions and transcripts keep their own language.")}</p></div>
              <select aria-label={t("Language")} value={languageChoice()} onChange={(e) => setLanguage(e.target.value as LanguageId | "auto")}>
                <option value="auto">{t("Same as the system")}</option>
                {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </section>
            <section className="home-settings-card settings-mcp">
              <div><h2>{t("Theme")}</h2><p className="muted">{t("Choose between the Crimson look and Classic mint.")}</p></div>
              <select aria-label={t("Theme")} value={theme} onChange={(e) => {
                const next = e.target.value as ThemeId;
                setThemeState(next);
                setTheme(next);
              }}>
                {THEMES.map((th) => <option key={th.id} value={th.id}>{th.name}</option>)}
              </select>
            </section>
            <section className="home-settings-card">
              <div className="settings-mcp">
                <h2>{t("Keyboard shortcuts")}</h2>
                <select aria-label={t("Shortcut layout")} value={shortcutMap} disabled={!connected} onChange={(e) => {
                  const value = e.target.value as ShortcutMapId;
                  setShortcutMap(value);
                  void live.run("updateSettings", { shortcutMap: value }).then(refresh);
                }}>
                  {Object.entries(SHORTCUT_MAPS).map(([id, map]) => <option key={id} value={id}>{map.name}</option>)}
                </select>
              </div>
              <div className="shortcuts">
                {ACTION_GROUPS.flatMap((group) => group.actions).map(([action, label]) => (
                  <div className="shortcut" key={action}><span>{t(label)}</span><kbd>{keyLabel(SHORTCUT_MAPS[shortcutMap].keys[action])}</kbd></div>
                ))}
              </div>
            </section>
          </>}
        </main>
      </div>
      {createMode && <CreateProjectDialog mode={createMode} aspect={aspect} setAspect={setAspect} onClose={() => setCreateMode(null)} />}
      {pendingDelete && (
        <ConfirmTrashDialog
          label={pendingDelete.label}
          onCancel={() => setPendingDelete(null)}
          onConfirm={async () => {
            const ids = pendingDelete.ids;
            setPendingDelete(null);
            await Promise.all(ids.map((projectId) => live.run("deleteProject", { projectId })));
            setSelected((cur) => cur.filter((id) => !ids.includes(id)));
            refresh();
          }}
        />
      )}
    </div>
  );
}

function ProjectArt({ project }: { project: ProjectRow }) {
  const [failed, setFailed] = useState(false);
  const tone = [...project.id].reduce((total, char) => (total * 31 + char.charCodeAt(0)) % 6, 0);
  return (
    <span className={`project-art tone-${tone}`} aria-hidden="true">
      {project.thumbnailPath && !failed
        ? <img loading="lazy" src={fileUrl(project.thumbnailPath)} alt="" onError={() => setFailed(true)} />
        : <span className="project-frame" style={{ aspectRatio: project.aspectRatio.replace(":", " / ") }}><EditorIcon name="timeline" /></span>}
    </span>
  );
}

function ProjectCard({ project, busy, selected, onOpen, onSelect, onDelete, onChange }: {
  project: ProjectRow;
  busy: boolean;
  selected: boolean;
  onOpen: () => void;
  onSelect: () => void;
  onDelete: () => void;
  onChange: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const actions = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  function run(tool: "togglePin" | "toggleFavorite") {
    if (actions.current) actions.current.open = false;
    trigger.current?.focus();
    void live.run(tool, { projectId: project.id }).then(onChange);
  }

  async function rename(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim()) return;
    const result = await live.run("renameProject", { projectId: project.id, name: name.trim() });
    if (!result) return;
    setEditing(false);
    onChange();
  }

  return (
    <article className={`project-card ${selected ? "selected" : ""}`}>
      <button className="project-open" aria-label={`Open ${project.name}`} disabled={busy} onClick={(e) => additiveClick(e) ? onSelect() : onOpen()}>
        <ProjectArt project={project} />
        <span className="project-duration">{duration(project.durationSeconds)}</span>
        <span className="project-meta">
          <strong title={project.name}>{project.name}</strong>
          <span className="muted small">{project.aspectRatio} · {editedLabel(project.updatedAt)}</span>
        </span>
      </button>
      <button className={`project-select icon ${selected ? "on" : ""}`} aria-label={`Select ${project.name}`} aria-pressed={selected} disabled={busy} onClick={onSelect}>
        {selected && <EditorIcon name="check" />}
      </button>
      <div className="project-actions">
        {project.pinned && <span title={t("Pinned")}><EditorIcon name="pin" /></span>}
        {project.favorite && <span title={t("Favorite")}><EditorIcon name="star" /></span>}
        <details ref={actions} className="editor-more" onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
        }} onKeyDown={(e) => {
          if (e.key !== "Escape" || !e.currentTarget.open) return;
          e.currentTarget.open = false;
          trigger.current?.focus();
        }}>
          <summary ref={trigger} aria-label={`Actions for ${project.name}`} title={t("Project actions")}><EditorIcon name="more" /></summary>
          <div className="editor-menu">
            <button disabled={busy} onClick={() => {
              if (actions.current) actions.current.open = false;
              setName(project.name);
              setEditing(true);
            }}><EditorIcon name="edit" size={15} /><span>{t("Rename")}</span></button>
            <button disabled={busy} onClick={async () => {
              if (actions.current) actions.current.open = false;
              const r = await live.run("duplicateProject", { projectId: project.id });
              if (r) {
                live.toast("info", `Duplicated "${project.name}"`);
                onChange();
              }
            }}><EditorIcon name="copy" size={15} /><span>{t("Duplicate")}</span></button>
            <button disabled={busy} onClick={() => run("togglePin")}><EditorIcon name="pin" size={15} /><span>{project.pinned ? t("Unpin") : t("Pin to projects")}</span></button>
            <button disabled={busy} onClick={() => run("toggleFavorite")}><EditorIcon name="star" size={15} /><span>{project.favorite ? t("Remove favorite") : t("Add to favorites")}</span></button>
            <button className="danger" disabled={busy} onClick={() => {
              if (actions.current) actions.current.open = false;
              onDelete();
            }}><EditorIcon name="delete" size={15} /><span>{t("Move to trash")}</span></button>
          </div>
        </details>
      </div>
      {editing && <form className="project-rename" onSubmit={rename} onKeyDown={(e) => {
        if (e.key === "Escape") setEditing(false);
      }}>
        <input autoFocus required aria-label={t("Project name")} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="primary">{t("Save")}</button>
        <button type="button" className="icon ghost" aria-label={t("Cancel rename")} onClick={() => setEditing(false)}><EditorIcon name="close" /></button>
      </form>}
    </article>
  );
}

function CreateProjectDialog({ mode, aspect, setAspect, onClose }: {
  mode: CreationMode;
  aspect: Aspect;
  setAspect: (aspect: Aspect) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fromFiles = mode === "files";

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "").trim();
    setBusy(true);
    setError("");
    try {
      const options = { ...(name ? { name } : {}), canvas: { aspectRatio: aspect } };
      if (fromFiles) {
        const files = await ipcRenderer.invoke("pick-files", { multi: true }) as string[];
        if (files.length) await live.call("create_project", { ...options, files });
      } else {
        await live.call("newProject", options);
      }
    } catch (cause) {
      const message = (cause as Error).message;
      if (dialog.current?.open) setError(message);
      else live.toast("error", message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog className="dialog setup-dialog" ref={dialog} aria-labelledby="create-title" onClose={onClose} onCancel={(e) => {
      if (busy) e.preventDefault();
    }}>
      <h3 id="create-title">{fromFiles ? t("Start from files") : t("New project")}</h3>
      <form onSubmit={create}>
        <label className="setup-field">{t("Project name")}<input name="name" placeholder={t("Optional")} maxLength={160} autoFocus disabled={busy} /></label>
        <label className="setup-field">Canvas format
          <select value={aspect} onChange={(e) => setAspect(e.target.value as Aspect)} disabled={busy}>
            {aspects.map((item) => <option key={item.id} value={item.id}>{item.label} · {item.id}</option>)}
          </select>
        </label>
        {error && <p className="setup-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{t("Cancel")}</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Opening…" : fromFiles ? "Choose files" : "Create project"}</button>
        </div>
      </form>
    </dialog>
  );
}

function StyleGuideEditor({ connected }: { connected: boolean }) {
  const [open, setOpen] = useState(false);
  const [markdown, setMarkdown] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open || !connected) return;
    void live.call<{ markdown: string }>("get_style_guide").then((r) => setMarkdown(r.markdown)).catch(() => {});
  }, [open, connected]);
  const save = async () => {
    if (!markdown.trim()) return;
    setSaving(true);
    try {
      const r = await live.run("save_style_guide", { markdown });
      if (r) live.toast("info", "Style guide saved");
    } finally {
      setSaving(false);
    }
  };
  return (
    <details className="style-guide-editor" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>{t("Edit STYLE.md")}</summary>
      <textarea rows={6} value={markdown} placeholder={t("Write editing rules for agents and autopilot…")} onChange={(e) => setMarkdown(e.target.value)} disabled={saving} />
      <div className="dialog-actions">
        <button type="button" className="primary" disabled={saving || !connected || !markdown.trim()} onClick={() => void save()}>{saving ? t("Saving…") : t("Save")}</button>
      </div>
    </details>
  );
}

function ConfirmTrashDialog({ label, onCancel, onConfirm }: { label: string; onCancel: () => void; onConfirm: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} className="dialog confirm-dialog" aria-labelledby="trash-title" onClose={onCancel}>
      <div className="dialog-heading">
        <div className="confirm-symbol danger"><EditorIcon name="delete" /></div>
        <h3 id="trash-title">{t("Move to trash")}</h3>
      </div>
      <p className="muted">{t("Move {name} to the workspace trash?", { name: label })}</p>
      <div className="dialog-actions">
        <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{t("Cancel")}</button>
        <button type="button" className="danger icon-btn" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await onConfirm(); } finally { setBusy(false); }
        }}><EditorIcon name="delete" size={14} /><span>{t("Move to trash")}</span></button>
      </div>
    </dialog>
  );
}
