/**
 * The app was called OpenEdits Studio before it became JamCut Studio. Settings from before the
 * rename keep working: OPENEDITS_FOO is read as JAMCUT_FOO when JAMCUT_FOO is not set.
 *
 * This module has no imports and is the first export of the engine, so it runs before any other
 * engine module reads the environment. Child processes inherit the result.
 */
export function applyLegacyEnv(env: NodeJS.ProcessEnv = process.env): void {
  for (const [key, value] of Object.entries(env)) {
    if (!key.startsWith("OPENEDITS_") || value === undefined) continue;
    const renamed = "JAMCUT_" + key.slice("OPENEDITS_".length);
    if (env[renamed] === undefined) env[renamed] = value;
  }
}

applyLegacyEnv();
