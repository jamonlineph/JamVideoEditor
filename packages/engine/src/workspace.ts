import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SavedTextStyleSchema, readShortcutChanges, type SavedTextStyle, type ShortcutChanges, type ShortcutMapId } from "@jamcut/core";

export interface WorkspacePaths {
  root: string;
  inbox: string;
  autoEdit: string;
  projects: string;
  outbox: string;
  brand: string;
  fonts: string;
  music: string;
  cache: string;
  trash: string;
  models: string;
  settingsFile: string;
  styleGuideFile: string;
  libraryDb: string;
  engineFile: string;
  sessionFile: string;
}

/** Where MCP clients find the engine, so they are set up once. (19501 is taken by Instagram Edits.) */
export const DEFAULT_HTTP_PORT = 19517;

export interface Settings {
  whisperModelPath: string;
  language: string;
  minSilenceSeconds: number;
  cutPaddingSeconds: number;
  defaultCaptionStyle: string;
  httpPort: number;
  shortcutMap: ShortcutMapId;
  /** Keys that differ from a layout. */
  shortcutChanges: ShortcutChanges;
  /** Looks and sounds the person saved or used lately, the same in every project. */
  saved: LibraryItems;
  recent: LibraryItems;
  /** Looks saved from titles and captions, newest first. */
  textStyles: SavedTextStyle[];
}

/** What can be saved: catalog kinds, and "sounds" (files under brand/, named like "music/intro.mp3"). */
export const LIBRARY_KINDS = ["filters", "effects", "transitions", "luts", "stickers", "textPresets", "captionStyles", "sounds"] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];
/** Item ids by kind, newest first. */
export type LibraryItems = Partial<Record<LibraryKind, string[]>>;
export const MAX_RECENT = 24;

/** Keeps what can be read from a settings file someone may have edited by hand. */
function libraryItems(raw: unknown): LibraryItems {
  const out: LibraryItems = {};
  for (const kind of LIBRARY_KINDS) {
    const ids = (raw as LibraryItems | undefined)?.[kind];
    if (Array.isArray(ids)) out[kind] = [...new Set(ids.filter((id) => typeof id === "string"))];
  }
  return out;
}

function savedTextStyles(raw: unknown): SavedTextStyle[] {
  return Array.isArray(raw) ? raw.flatMap((item) => SavedTextStyleSchema.safeParse(item).data ?? []) : [];
}

/**
 * ~/Movies/JamCut on macOS; ~/Videos/JamCut on Windows and Linux (their standard video folder),
 * unless a ~/Movies/JamCut workspace is already there. A workspace from before the rename
 * (~/Movies/OpenEdits or ~/Videos/OpenEdits) keeps being used when there is no JamCut one, so
 * existing projects stay where they are.
 */
export function defaultWorkspaceRoot(): string {
  if (process.env.JAMCUT_WORKSPACE) return process.env.JAMCUT_WORKSPACE;
  const home = os.homedir();
  const movies = path.join(home, "Movies", "JamCut");
  const videos = path.join(home, "Videos", "JamCut");
  if (fs.existsSync(movies)) return movies;
  if (process.platform !== "darwin" && fs.existsSync(videos)) return videos;
  for (const legacy of [path.join(home, "Movies", LEGACY_NAME), path.join(home, "Videos", LEGACY_NAME)]) {
    if (fs.existsSync(legacy)) return legacy;
  }
  return process.platform === "darwin" ? movies : videos;
}

/** The app was called OpenEdits Studio before it became JamCut Studio. */
const LEGACY_NAME = "OpenEdits";

export function resolveWorkspace(root = defaultWorkspaceRoot()): WorkspacePaths {
  const r = path.resolve(root);
  return {
    root: r,
    inbox: path.join(r, "inbox"),
    autoEdit: path.join(r, "auto-edit"),
    projects: path.join(r, "projects"),
    outbox: path.join(r, "outbox"),
    brand: path.join(r, "brand"),
    fonts: path.join(r, "brand", "fonts"),
    music: path.join(r, "brand", "music"),
    cache: path.join(r, ".cache"),
    trash: path.join(r, ".trash"),
    models: path.join(r, "models"),
    settingsFile: path.join(r, "settings.json"),
    styleGuideFile: path.join(r, "STYLE.md"),
    libraryDb: path.join(r, "Project.db"),
    engineFile: path.join(r, ".engine.json"),
    sessionFile: path.join(r, ".session.json"),
  };
}

const WHISPER_MODEL = "ggml-large-v3-turbo-q5_0.bin";

/** Prefer the Whisper model OpenCut already downloaded, so we don't fetch another 547 MB copy. */
export function defaultWhisperModelPath(paths: WorkspacePaths): string {
  const shared = path.join(os.homedir(), "Movies", "OpenCut", "models", WHISPER_MODEL);
  if (fs.existsSync(shared)) return shared;
  return path.join(paths.models, WHISPER_MODEL);
}

export function defaultSettings(paths: WorkspacePaths): Settings {
  return {
    whisperModelPath: defaultWhisperModelPath(paths),
    language: "auto",
    minSilenceSeconds: 0.35,
    cutPaddingSeconds: 0.08,
    defaultCaptionStyle: "default",
    httpPort: DEFAULT_HTTP_PORT,
    shortcutMap: "edits",
    shortcutChanges: {},
    saved: {},
    recent: {},
    textStyles: [],
  };
}

export const DEFAULT_STYLE_GUIDE = `# Style Guide

Agents read this file before editing. Change it to change how your videos are cut.

## About
- Niche / topic:
- Audience:
- Tone: clear, direct, friendly
- Usual call to action:

## Format
- Vertical 1080x1920 at 30 fps unless a project says otherwise.
- Aim for 30-60 seconds.

## Pacing
- Remove silences longer than 0.35 s and filler words.
- When a sentence is repeated, keep the cleanest, final take.
- Never cut in the middle of a word.

## Hook
- The first 2 seconds must earn attention. Move the strongest line to the start if needed.
- Add a short on-screen hook title (6 words max) for the first 2-3 seconds.

## Captions
- Captions on, style "bold", up to 3 words at a time, active word highlighted.

## Visuals
- Subtle punch-in zooms (about 1.1x) between cuts to hide jump cuts.
- Place dropped images where the transcript mentions them, for 2-4 seconds each.

## Audio
- Dialogue around -14 LUFS integrated; music ducked under speech.
- Only add music when a track is provided or requested.
`;

export function ensureWorkspace(paths: WorkspacePaths) {
  for (const dir of [paths.root, paths.inbox, paths.autoEdit, paths.projects, paths.outbox, paths.brand, paths.fonts, paths.music, paths.cache, paths.trash]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(paths.settingsFile)) fs.writeFileSync(paths.settingsFile, JSON.stringify(defaultSettings(paths), null, 2) + "\n");
  if (!fs.existsSync(paths.styleGuideFile)) fs.writeFileSync(paths.styleGuideFile, DEFAULT_STYLE_GUIDE);
}

export function loadSettings(paths: WorkspacePaths): Settings {
  const defaults = defaultSettings(paths);
  try {
    const raw = JSON.parse(fs.readFileSync(paths.settingsFile, "utf8"));
    // Settings files from before the Claude API support was removed still have its section.
    delete raw.claude;
    // Every settings file was written with the old default port; move it along with the default.
    if (raw.httpPort === 4417) raw.httpPort = DEFAULT_HTTP_PORT;
    return { ...defaults, ...raw, saved: libraryItems(raw.saved), recent: libraryItems(raw.recent), shortcutChanges: readShortcutChanges(raw.shortcutChanges), textStyles: savedTextStyles(raw.textStyles) };
  } catch {
    return defaults;
  }
}

export function saveSettings(paths: WorkspacePaths, settings: Settings) {
  fs.writeFileSync(paths.settingsFile, JSON.stringify(settings, null, 2) + "\n");
}
