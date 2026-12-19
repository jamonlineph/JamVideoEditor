// Takes a picture of the whole desktop after a pause, with whatever this OS has:
//   node apps/tauri/ci/screenshot.mjs out.png [wait-ms]
// Linux: ImageMagick's `import` (the X display, Xvfb in CI); macOS: `screencapture`; Windows:
// .NET's CopyFromScreen through PowerShell. A Node script, so smoke.mjs --after can run it from
// cmd.exe on Windows as well as from sh.
import { spawnSync } from "node:child_process";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? "screenshot.png");
const wait = Number(process.argv[3] ?? 2000);
await new Promise((r) => setTimeout(r, wait));

const windows = `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)
$bmp.Save($env:JAMCUT_SHOT, [System.Drawing.Imaging.ImageFormat]::Png)
`;
const run =
  process.platform === "win32"
    ? spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", windows], { stdio: "inherit", env: { ...process.env, JAMCUT_SHOT: out } })
    : process.platform === "darwin"
      ? spawnSync("screencapture", ["-x", out], { stdio: "inherit" })
      : spawnSync("import", ["-window", "root", "-depth", "8", out], { stdio: "inherit" });
if (run.error || run.status !== 0) {
  console.error(`screenshot failed: ${run.error?.message ?? `exit ${run.status}`}`);
  process.exit(1);
}
console.log(`screenshot: ${out}`);
