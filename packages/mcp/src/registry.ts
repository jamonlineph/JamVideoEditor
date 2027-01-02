import type { PlannedTool, ToolDef } from "./defineTool.js";
import { discoveryTools } from "./tools/discovery.js";
import { projectTools } from "./tools/project.js";
import { timelineTools } from "./tools/timeline.js";
import { transformTools } from "./tools/transform.js";
import { colorTools } from "./tools/color.js";
import { textTools } from "./tools/text.js";
import { audioTools, exportTools } from "./tools/audio.js";
import { analysisTools } from "./tools/analysis.js";
import { renderTools } from "./tools/render.js";
import { transcriptTools } from "./tools/transcript.js";
import { visionTools } from "./tools/vision.js";
import { uiTools, voiceoverTools } from "./tools/ui.js";
import { editingCacheTools } from "./tools/editingCache.js";
import { thumbnailTools } from "./tools/thumbnails.js";
import { markerTools } from "./tools/markers.js";
import { multicamTools } from "./tools/multicam.js";
import { compoundTools } from "./tools/compound.js";
import { speakerTools } from "./tools/speakers.js";

export const VERSION = "0.1.0";

/** Every registered tool, in a stable order. */
export function allTools(): ToolDef[] {
  return [
    ...discoveryTools, ...projectTools, ...timelineTools, ...transformTools, ...colorTools, ...textTools, ...transcriptTools, ...visionTools, ...audioTools, ...analysisTools, ...exportTools, ...renderTools, ...uiTools, ...voiceoverTools,
    ...markerTools,
    ...multicamTools,
    ...compoundTools,
    ...speakerTools,
    ...thumbnailTools,
    ...editingCacheTools,
  ] as unknown as ToolDef[];
}

/** Tools that work with no project open (the Home screen). Every other tool is about the open project. */
const HOME_TOOLS = new Set([
  "getCapabilities", "appState", "listCatalogKinds", "listCatalog", "getCatalogItem", "saveLibraryItem",
  "projects", "newProject", "openProject", "create_project", "renameProject", "duplicateProject", "togglePin", "toggleFavorite", "deleteProject",
  "list_inbox", "workspaceSummary", "get_style_guide", "save_style_guide", "list_autopilot_jobs", "jobStatus",
  "getSettings", "updateSettings", "setShortcut", "resetShortcuts", "listUserFonts", "importFont", "removeFont", "ttsVoices", "deviceFeatures", "shareFile", "saveToDevice",
]);
export const toolScreen = (name: string): "home" | "editor" => (HOME_TOOLS.has(name) ? "home" : "editor");

const p = (name: string, phase: 3 | 4 | 5, category: string, summary: string): PlannedTool => ({ name, phase, category, summary });

/** Tools from the spec that land in later phases (not registered yet). */
export const PLANNED_TOOLS: PlannedTool[] = [
];
