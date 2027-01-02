#!/usr/bin/env node
// Drives the editor running inside the Android app (through `adb forward`) the way its UI does:
// uploads a clip, builds a short edit over /live, renders a frame and a full export with the
// app's own engine, FFmpeg and WebView compositor, and checks the exported file.
//
// With a clip of a person it also checks the cutout and speaker models.
//
//   node apps/android/emulator-check.mjs <port> <token> <clip.mp4> <out-dir> [person.mp4]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import WebSocket from "ws";

const [port, token, clip, outDir, person] = process.argv.slice(2);
if (!port || !token || !clip || !outDir) throw new Error("usage: emulator-check.mjs <port> <token> <clip> <out-dir>");
const base = `http://127.0.0.1:${port}`;
const headers = { "x-jamcut-token": token };
fs.mkdirSync(outDir, { recursive: true });

class ConnectionLost extends Error {}

const step = (text) => console.log(`--- ${text}`);

step("upload a clip, as the UI's Import button does");
const up = await fetch(`${base}/web/upload?name=${encodeURIComponent(path.basename(clip))}`, { method: "POST", headers, body: fs.readFileSync(clip) });
const uploaded = await up.json();
if (!up.ok || !uploaded.path) throw new Error(`upload failed: ${JSON.stringify(uploaded)}`);
console.log(`uploaded to ${uploaded.path}`);

// The link runs through `adb forward`. If it drops, `connect` can only succeed again when the same
// app is still running: the engine runs inside it, and nothing here starts it again.
let ws;
let seq = 0;
const waiting = new Map();
async function connect() {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/live?token=${token}`, { handshakeTimeout: 10_000 });
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  socket.on("error", (e) => console.log(`editor connection error: ${e.message}`));
  socket.on("close", (code) => {
    console.log(`${new Date().toISOString()} editor connection closed (${code})`);
    for (const request of waiting.values()) request.reject(new ConnectionLost(`${request.tool}: editor connection closed (${code})`));
    waiting.clear();
  });
  socket.on("message", (data) => {
    const msg = JSON.parse(String(data));
    if (msg.type !== "result") return;
    const w = waiting.get(msg.id);
    if (!w) return;
    waiting.delete(msg.id);
    if (msg.ok) w.resolve(msg.result);
    else w.reject(new Error(`${w.tool}: ${JSON.stringify(msg.error)}`));
  });
  ws = socket;
}
const call = (tool, args = {}) =>
  new Promise((resolve, reject) => {
    // `ws` drops messages sent on a closed socket without an error, so the answer would never come.
    if (ws.readyState !== WebSocket.OPEN) return reject(new ConnectionLost(`${tool}: the editor connection is closed`));
    const id = ++seq;
    waiting.set(id, { resolve, reject, tool });
    ws.send(JSON.stringify({ type: "call", id, tool, args }));
  });
/** For calls that only read: if the link to the emulator dropped but the same engine still runs, reconnect and ask again. */
async function read(tool, args) {
  try {
    return await call(tool, args);
  } catch (e) {
    if (!(e instanceof ConnectionLost)) throw e;
    console.log(e.message);
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        execFileSync("adb", ["forward", `tcp:${port}`, `tcp:${port}`], { stdio: "ignore" });
        await connect();
      } catch {
        continue;
      }
      console.log("reconnected: the app's engine kept running, only the link to the emulator dropped");
      return call(tool, args);
    }
    throw new Error("The app's engine is gone: it stopped or Android killed it during the test. The log below shows why.");
  }
}
await connect();

step("new project with the clip, a title and a voiceover");
await call("newProject", { name: "Emulator check", canvas: { aspectRatio: "16:9" } });
const added = await call("addMedia", { path: uploaded.path });
console.log(`clip ${added.elementId}`);
const title = await call("addText", { text: "Made on Android", start: 0, duration: 3 });
console.log(`title ${title.elementId}`);
const voices = await call("ttsVoices", {});
console.log(`${voices.count} text-to-speech voices`);
if (!voices.count) throw new Error("eSpeak NG has no voices");
const tts = await call("applyTextToSpeech", { text: "Made on Android", start: 0.5 });
console.log(`voiceover ${tts.elementId} (${tts.durationSeconds}s)`);

if (process.env.JAMCUT_EMULATOR_SKIP_TRANSCRIPT !== "1") {
  // Whisper base (ONNX) comes with the app. A full sentence: a one-second phrase in eSpeak's voice is too little for the small model.
  step("transcribe a spoken sentence with Whisper on the device");
  const said = await call("applyTextToSpeech", { text: "This short video was edited on a phone. The captions come from the words you hear.", start: 3 });
  const tr = await call("transcribeClip", { elementId: said.elementId, waitSeconds: 1500 });
  if (tr.status !== "done") throw new Error(`transcription ${tr.status}: ${JSON.stringify(tr.error ?? tr.message)}`);
  const transcript = await call("get_transcript", { mediaId: tr.result.transcribed[0].mediaId });
  const text = transcript.words.map((w) => w.text).join(" ");
  console.log(`transcript (${transcript.model}): ${text}`);
  const heard = ["video", "edited", "phone", "captions", "words"].filter((w) => new RegExp(`\\b${w}\\b`, "i").test(text));
  if (heard.length < 4) throw new Error(`the transcript misses most of the sentence: ${text}`);
  const who = await call("diarizeSpeakers", { mediaIds: [tr.result.transcribed[0].mediaId], waitSeconds: 600 });
  if (who.status !== "done") throw new Error(`speaker detection ${who.status}: ${JSON.stringify(who.error ?? who.message)}`);
  console.log(`speakers: ${who.message}`);
  await call("undo");
}

if (person) {
  step("cut a person out of a picture with the models in the app");
  const sent = await fetch(`${base}/web/upload?name=person.mp4`, { method: "POST", headers, body: fs.readFileSync(person) });
  const added = await call("addMedia", { path: (await sent.json()).path });
  const sticker = await call("addStickerFromCutout", { elementId: added.elementId, kind: "person" });
  console.log(`cutout sticker ${sticker.elementId}`);
  await call("undo");
  await call("undo");
}

step("smooth slow motion");
{
  // FFmpeg on the phone has to have the filter that makes the frames in between.
  const el = (await call("elements", { type: "video" })).items[0];
  await call("trim", { elementId: added.elementId, side: "right", deltaSeconds: el.duration - 0.5 });
  await call("setSpeed", { elementId: added.elementId, rate: 0.5 });
  const estimate = await call("smoothSlowMotion", { elementId: added.elementId, estimate: true });
  console.log(`estimate ${JSON.stringify(estimate)}`);
  const started = Date.now();
  const job = await call("smoothSlowMotion", { elementId: added.elementId, waitSeconds: 600 });
  if (job.status !== "done") throw new Error(`smooth slow motion: ${JSON.stringify(job)}`);
  console.log(`made in ${Math.round((Date.now() - started) / 1000)} s`);
  for (let i = 0; i < 3; i++) await call("undo");
}

step("render a frame with the WebView compositor");
const frame = await call("captureFrame", { timeSeconds: 1 });
console.log(`frame ${frame.path} ${frame.width}x${frame.height}`);
const got = await fetch(`${base}/web/file?path=${encodeURIComponent(frame.path)}`, { headers });
if (!got.ok) throw new Error(`could not fetch the frame (${got.status})`);
fs.writeFileSync(path.join(outDir, "android-frame.jpg"), Buffer.from(await got.arrayBuffer()));

let exported;
async function checkExport(args, fileName) {
  const job = await call("export", args);
  console.log(`job ${job.jobId}`);
  let status;
  for (let i = 0; i < 600; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    status = await read("exportStatus", { jobId: job.jobId });
    if (i % 5 === 0) console.log(`  ${status.status} ${Math.round((status.progress ?? 0) * 100)}% ${status.message ?? ""}`);
    if (status.status !== "running" && status.status !== "queued") break;
  }
  if (status.status !== "done") throw new Error(`export ended ${status.status}: ${JSON.stringify(status)}`);
  const { output } = status;
  console.log(`exported ${output.width}x${output.height} (${output.frames} frames, ${output.sizeBytes} bytes, ${output.renderSeconds}s${output.encoder ? `, ${output.encoder}` : ""})`);
  const video = await fetch(`${base}/web/file?path=${encodeURIComponent(output.path)}`, { headers });
  if (!video.ok) throw new Error(`could not fetch the exported video (${video.status})`);
  const file = path.join(outDir, fileName);
  fs.writeFileSync(file, Buffer.from(await video.arrayBuffer()));
  const { streams } = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,nb_frames", "-of", "json", file], { encoding: "utf8" }));
  const picture = streams.find((stream) => stream.codec_type === "video");
  if (!picture || !streams.some((stream) => stream.codec_type === "audio")) throw new Error("the export is missing its video or audio");
  exported = output.path;
  return picture;
}

step("export with project settings");
await checkExport({}, "android-export.mp4");

step("export one second with the Fast 720p preset");
const fast = await checkExport({ preset: "fast-720p", from: 0, to: 1 }, "android-fast-export.mp4");
if (fast.codec_name !== "h264" || fast.width !== 1280 || fast.height !== 720 || Number(fast.nb_frames) !== 30) {
  throw new Error(`unexpected Fast 720p output: ${JSON.stringify(fast)}`);
}

step("save the export to the device, share it, and open it again from another app");
const device = await call("deviceFeatures", { checkLink: true });
console.log(JSON.stringify(device));
if (device.device !== "android" || !device.features.includes("share") || !device.features.includes("save")) throw new Error("the editor is not linked to the app");
if (!device.link.editor) throw new Error("a page of the editor did not get the link");
if (device.link.other) throw new Error("a page of another site got the link to the app");
const adb = (...args) => execFileSync("adb", args, { encoding: "utf8" });
const until = async (what, check) => {
  for (let i = 0; i < 30; i++) {
    const found = await check();
    if (found) return found;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`timed out waiting for ${what}`);
};
const saved = await call("saveToDevice", { path: exported });
console.log(`saved to ${saved.folder}`);
const row = await until("the saved video", () => /_id=(\d+), _display_name=(.*)/.exec(adb("shell", "content query --uri content://media/external/video/media --projection _id:_display_name")));
await call("shareFile", { path: exported });
const sheet = await until("the share sheet", () => /(Chooser|Resolver)Activity/.exec(adb("shell", "dumpsys activity activities | grep -iE 'ResumedActivity'")));
console.log(`share sheet: ${sheet[0]}`);
execFileSync("bash", ["-c", 'adb exec-out screencap -p >"$0"', path.join(outDir, "android-share.png")]);
adb("shell", "input keyevent KEYCODE_BACK");
const files = async () => (await call("mediaPanel", {})).items.length;
const before = await files();
adb("shell", `am start -a android.intent.action.VIEW -d content://media/external/video/media/${row[1]} -t video/mp4 -n app.jamcut.studio/.MainActivity`);
await until("the received file in the project", async () => (await files()) > before);
console.log(`received ${row[2]}`);

ws.close();
console.log("android editor OK");
